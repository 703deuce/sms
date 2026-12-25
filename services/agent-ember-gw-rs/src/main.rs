//! Rust backend gateway for AgentLab regular agent turns:
//! 1. Internal Responses API gateway (127.0.0.1:6218) for Muse Ember 1.1:
//!    - Forces `reasoning.summary = "auto"` on every Responses API request
//!    - Attaches native multimodal parts (image, video, audio, PDF, text) from the chat's
//!      `inputs/` folder directly into the agent's own user message `content` array
//!    - Taps upstream SSE `response.reasoning_summary_text.delta` events and broadcasts them
//! 2. Host-restricted API (0.0.0.0:6219, UFW + peer IP + X-Session-API-Key):
//!    - GET  /healthz
//!    - GET  /v1/reasoning/stream/{chat_id}  (SSE of live reasoning summaries)
//!    - POST /v1/explain                     (Plain-English code explanation via Muse Ember 1.1)
//!    - POST /v1/live-session                (LiveKit room + signed JWT token for live browser voice)

use axum::{
    body::Body,
    extract::{ConnectInfo, Path, State},
    http::{header, HeaderMap, StatusCode},
    response::{
        sse::{Event, KeepAlive, Sse},
        IntoResponse, Response,
    },
    routing::{get, post},
    Json, Router,
};
use base64::{engine::general_purpose::{STANDARD as B64_STD, URL_SAFE_NO_PAD as B64_URL}, Engine};
use bytes::Bytes;
use futures_util::{StreamExt, TryStreamExt};
use ring::hmac;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::convert::Infallible;
use std::fs;
use std::net::SocketAddr;
use std::path::{Path as FsPath, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use subtle::ConstantTimeEq;
use tokio::sync::broadcast;
use tokio_stream::wrappers::BroadcastStream;
use uuid::Uuid;

const JOBS_ROOT: &str = "/opt/agent/workspace/jobs";
const MAX_MEDIA_BYTES: u64 = 20 * 1024 * 1024;
const MAX_TEXT_BYTES: u64 = 64 * 1024;

#[derive(Clone, Debug, Serialize)]
struct ReasoningEvent {
    phase: String,
    text: String,
}

#[derive(Clone)]
struct LiveKitCfg {
    url: String,
    http_url: String,
    api_key: String,
    api_secret: String,
    agent_name: String,
}

struct AppState {
    client: reqwest::Client,
    direct_http: reqwest::Client,
    upstream_base: String,
    upstream_key: String,
    expected_client_key: String,
    session_api_key: String,
    livekit: Option<LiveKitCfg>,
    reasoning_channels: Mutex<HashMap<String, broadcast::Sender<ReasoningEvent>>>,
}

impl AppState {
    fn channel_for(&self, chat_id: &str) -> broadcast::Sender<ReasoningEvent> {
        let mut map = self.reasoning_channels.lock().unwrap();
        map.entry(chat_id.to_string())
            .or_insert_with(|| broadcast::channel(128).0)
            .clone()
    }
}

fn ct_eq(a: &str, b: &str) -> bool {
    !b.is_empty() && a.len() == b.len() && bool::from(a.as_bytes().ct_eq(b.as_bytes()))
}

fn read_secret_trimmed(path: &str) -> String {
    fs::read_to_string(path)
        .unwrap_or_default()
        .trim()
        .to_string()
}

fn read_env_from_file(path: &str, key_name: &str) -> String {
    let Ok(raw) = fs::read_to_string(path) else {
        return String::new();
    };
    for line in raw.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() || trimmed.starts_with('#') {
            continue;
        }
        if let Some((k, v)) = trimmed.split_once('=') {
            if k.trim() == key_name {
                return v.trim().trim_matches('"').trim_matches('\'').to_string();
            }
        }
    }
    String::new()
}

fn load_livekit_cfg() -> Option<LiveKitCfg> {
    let env_file = std::env::var("PHONE_ENV_FILE").unwrap_or_else(|_| "/opt/agent/secrets/phone.env".into());
    let url = read_env_from_file(&env_file, "LIVEKIT_URL");
    let api_key = read_env_from_file(&env_file, "LIVEKIT_API_KEY");
    let api_secret = read_env_from_file(&env_file, "LIVEKIT_API_SECRET");
    if url.is_empty() || api_key.is_empty() || api_secret.is_empty() {
        return None;
    }
    let http_url = url
        .replacen("wss://", "https://", 1)
        .replacen("ws://", "http://", 1)
        .trim_end_matches('/')
        .to_string();
    let agent_name = std::env::var("PHONE_AGENT_NAME").unwrap_or_else(|_| "agentlab-phone".into());
    Some(LiveKitCfg {
        url,
        http_url,
        api_key,
        api_secret,
        agent_name,
    })
}

fn verify_bearer(headers: &HeaderMap, expected: &str) -> bool {
    let Some(val) = headers.get(header::AUTHORIZATION).and_then(|v| v.to_str().ok()) else {
        return false;
    };
    let token = val
        .strip_prefix("Bearer ")
        .or_else(|| val.strip_prefix("bearer "))
        .unwrap_or("");
    ct_eq(token, expected)
}

fn verify_session_key(headers: &HeaderMap, expected: &str) -> bool {
    let Some(val) = headers.get("x-session-api-key").and_then(|v| v.to_str().ok()) else {
        return false;
    };
    ct_eq(val.trim(), expected)
}

fn allowed_peer(addr: SocketAddr) -> bool {
    let ip = addr.ip().to_string();
    matches!(
        ip.as_str(),
        "127.0.0.1"
            | "::1"
            | "::ffff:127.0.0.1"
            | "77.216.245.0"
            | "::ffff:77.216.245.0"
            | "128.140.102.51"
            | "::ffff:128.140.102.51"
    )
}

fn is_valid_uuid(s: &str) -> bool {
    s.len() == 36
        && s.bytes().enumerate().all(|(i, b)| {
            if i == 8 || i == 13 || i == 18 || i == 23 {
                b == b'-'
            } else {
                b.is_ascii_hexdigit()
            }
        })
}

/// Extract the chat UUID from any `/opt/agent/workspace/jobs/<uuid>` or `/workspace/jobs/<uuid>` path in the payload.
fn extract_chat_id(payload: &Value) -> Option<String> {
    let s = payload.to_string();
    for prefix in ["/opt/agent/workspace/jobs/", "/workspace/jobs/"] {
        if let Some(idx) = s.find(prefix) {
            let rest = &s[idx + prefix.len()..];
            if rest.len() >= 36 && is_valid_uuid(&rest[..36]) {
                return Some(rest[..36].to_string());
            }
        }
    }
    None
}

/// Ensure `reasoning.summary` is requested on every Responses API call to Muse Ember 1.1.
fn inject_reasoning_summary(payload: &mut Value) {
    let Some(obj) = payload.as_object_mut() else {
        return;
    };
    match obj.get_mut("reasoning") {
        Some(Value::Object(r)) => {
            if !r.contains_key("summary") {
                r.insert("summary".to_string(), Value::String("auto".to_string()));
            }
        }
        None => {
            obj.insert(
                "reasoning".to_string(),
                json!({ "effort": "medium", "summary": "auto" }),
            );
        }
        _ => {}
    }
}

fn infer_mime(path: &FsPath, explicit_mime: &str) -> String {
    if !explicit_mime.is_empty() && explicit_mime != "application/octet-stream" {
        return explicit_mime.to_ascii_lowercase();
    }
    match path.extension().and_then(|e| e.to_str()).unwrap_or("").to_ascii_lowercase().as_str() {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "gif" => "image/gif",
        "mp4" | "m4v" => "video/mp4",
        "mov" => "video/quicktime",
        "webm" => "video/webm",
        "mkv" => "video/x-matroska",
        "mp3" => "audio/mpeg",
        "wav" => "audio/wav",
        "m4a" => "audio/mp4",
        "ogg" | "oga" => "audio/ogg",
        "flac" => "audio/flac",
        "aac" => "audio/aac",
        "pdf" => "application/pdf",
        "json" => "application/json",
        "csv" => "text/csv",
        "md" | "markdown" => "text/markdown",
        "txt" | "log" | "py" | "rs" | "ts" | "tsx" | "js" | "jsx" | "html" | "css" | "sql" | "yaml" | "yml" | "toml" | "xml" | "sh" => "text/plain",
        _ => "application/octet-stream",
    }
    .to_string()
}

fn resolve_safe_input_path(raw_path: &str, jobs_root: &FsPath) -> Option<PathBuf> {
    let normalized = raw_path
        .trim()
        .strip_prefix("/workspace/jobs/")
        .map(|rest| jobs_root.join(rest))
        .unwrap_or_else(|| PathBuf::from(raw_path.trim()));
    let root_canon = fs::canonicalize(jobs_root).ok()?;
    let file_canon = fs::canonicalize(&normalized).ok()?;
    if !file_canon.starts_with(&root_canon) || !file_canon.is_file() {
        return None;
    }
    // Must be inside <jobs_root>/<uuid>/inputs/...
    let rel = file_canon.strip_prefix(&root_canon).ok()?;
    let mut comps = rel.components();
    let chat_dir = comps.next()?.as_os_str().to_str()?;
    let sub_dir = comps.next()?.as_os_str().to_str()?;
    if !is_valid_uuid(chat_dir) || sub_dir != "inputs" {
        return None;
    }
    Some(file_canon)
}

fn build_media_part(file_path: &FsPath, explicit_mime: &str) -> Option<Value> {
    let meta = fs::metadata(file_path).ok()?;
    let mime = infer_mime(file_path, explicit_mime);
    let file_name = file_path.file_name().and_then(|s| s.to_str()).unwrap_or("attachment");

    if mime.starts_with("text/") || mime == "application/json" {
        if meta.len() > MAX_TEXT_BYTES {
            return None;
        }
        let text = fs::read_to_string(file_path).ok()?;
        return Some(json!({
            "type": "input_text",
            "text": format!("[Attached file: {file_name}]
{text}")
        }));
    }

    if meta.len() == 0 || meta.len() > MAX_MEDIA_BYTES {
        return None;
    }
    let bytes = fs::read(file_path).ok()?;
    let b64 = B64_STD.encode(&bytes);

    if mime.starts_with("image/") {
        return Some(json!({
            "type": "input_image",
            "image_url": format!("data:{mime};base64,{b64}")
        }));
    }
    if mime.starts_with("video/") {
        return Some(json!({
            "type": "input_video",
            "video_url": format!("data:{mime};base64,{b64}")
        }));
    }
    if mime.starts_with("audio/") {
        let fmt = match mime.as_str() {
            "audio/mpeg" | "audio/mp3" => "mp3",
            "audio/wav" | "audio/x-wav" => "wav",
            "audio/ogg" => "ogg",
            "audio/flac" => "flac",
            "audio/mp4" | "audio/m4a" | "audio/aac" => "m4a",
            "audio/webm" => "webm",
            _ => "mp3",
        };
        return Some(json!({
            "type": "input_audio",
            "input_audio": { "data": b64, "format": fmt }
        }));
    }
    if mime == "application/pdf" {
        return Some(json!({
            "type": "input_file",
            "filename": file_name,
            "file_data": format!("data:application/pdf;base64,{b64}")
        }));
    }
    None
}

/// Scans structured system-generated `[AGENTLAB_MEDIA:<path>|mime=<mime>]` lines inside
/// `input` user messages and attaches the actual native Ember multimodal parts directly
/// into that message's `content` array so the agent itself receives the media on its own turn.
fn inject_media_attachments(payload: &mut Value, jobs_root: &FsPath) -> usize {
    let Some(items) = payload.get_mut("input").and_then(|v| v.as_array_mut()) else {
        return 0;
    };
    let mut attached_count = 0usize;

    for item in items.iter_mut() {
        let role = item.get("role").and_then(|r| r.as_str()).unwrap_or("");
        if role != "user" {
            continue;
        }
        // Normalize string content to array of parts if needed
        if let Some(text) = item.get("content").and_then(|c| c.as_str()).map(|s| s.to_string()) {
            if text.contains("[AGENTLAB_MEDIA:") {
                item.as_object_mut().unwrap().insert(
                    "content".to_string(),
                    json!([{ "type": "input_text", "text": text }]),
                );
            }
        }
        let Some(parts) = item.get_mut("content").and_then(|c| c.as_array_mut()) else {
            continue;
        };

        let mut new_parts: Vec<Value> = Vec::new();
        for part in parts.iter_mut() {
            let Some(text) = part.get("text").and_then(|t| t.as_str()).map(|s| s.to_string()) else {
                continue;
            };
            if !text.contains("[AGENTLAB_MEDIA:") {
                continue;
            }
            let mut kept_lines: Vec<String> = Vec::new();
            for line in text.lines() {
                let trimmed = line.trim();
                if let Some(inner) = trimmed.strip_prefix("[AGENTLAB_MEDIA:").and_then(|s| s.strip_suffix(']')) {
                    let (raw_path, explicit_mime) = match inner.split_once("|mime=") {
                        Some((p, m)) => (p.trim(), m.trim()),
                        None => (inner.trim(), ""),
                    };
                    if let Some(safe_path) = resolve_safe_input_path(raw_path, jobs_root) {
                        if let Some(media_part) = build_media_part(&safe_path, explicit_mime) {
                            new_parts.push(media_part);
                            attached_count += 1;
                            continue;
                        }
                    }
                }
                kept_lines.push(line.to_string());
            }
            if let Some(obj) = part.as_object_mut() {
                obj.insert("text".to_string(), Value::String(kept_lines.join("
")));
            }
        }
        parts.extend(new_parts);
    }
    attached_count
}

/// Extract reasoning summary text delta from a single SSE `data: {...}` JSON line.
fn extract_sse_reasoning_delta(data_json: &str) -> Option<(String, String)> {
    let v: Value = serde_json::from_str(data_json).ok()?;
    let kind = v.get("type").and_then(|t| t.as_str())?;
    match kind {
        "response.reasoning_summary_part.added" => Some(("start".into(), String::new())),
        "response.reasoning_summary_text.delta" => {
            let delta = v.get("delta").and_then(|d| d.as_str()).unwrap_or("");
            if delta.is_empty() { None } else { Some(("delta".into(), delta.to_string())) }
        }
        "response.reasoning_summary_text.done" => {
            let text = v.get("text").and_then(|d| d.as_str()).unwrap_or("");
            Some(("done".into(), text.to_string()))
        }
        _ => None,
    }
}

async fn healthz() -> impl IntoResponse {
    Json(json!({ "ok": true, "service": "agent-ember-gw-rs", "model": "muse-ember-1.1" }))
}

async fn list_models(State(st): State<Arc<AppState>>, headers: HeaderMap) -> Response {
    if !verify_bearer(&headers, &st.expected_client_key) {
        return (StatusCode::UNAUTHORIZED, Json(json!({ "error": { "message": "unauthorized" } }))).into_response();
    }
    Json(json!({
        "object": "list",
        "data": [{ "id": "muse-ember-1.1", "object": "model", "owned_by": "meta" }]
    }))
    .into_response()
}

async fn proxy_post(st: Arc<AppState>, headers: HeaderMap, path: &str, body: Bytes) -> Response {
    if !verify_bearer(&headers, &st.expected_client_key) {
        return (StatusCode::UNAUTHORIZED, Json(json!({ "error": { "message": "unauthorized" } }))).into_response();
    }

    let mut payload: Value = match serde_json::from_slice(&body) {
        Ok(v) => v,
        Err(_) => return (StatusCode::BAD_REQUEST, Json(json!({ "error": { "message": "invalid JSON body" } }))).into_response(),
    };

    let model = payload.get("model").and_then(|m| m.as_str()).unwrap_or("");
    match model {
        "muse-ember-1.1" => {}
        "muse-ember-1.0" => {
            if let Some(obj) = payload.as_object_mut() {
                obj.insert("model".to_string(), Value::String("muse-ember-1.1".to_string()));
            }
        }
        _ => {
            return (StatusCode::BAD_REQUEST, Json(json!({ "error": { "message": "only muse-ember-1.1 is allowed" } }))).into_response();
        }
    }

    let chat_id = extract_chat_id(&payload);
    if path == "/responses" {
        inject_reasoning_summary(&mut payload);
        let _attached = inject_media_attachments(&mut payload, FsPath::new(JOBS_ROOT));
    }

    let url = format!("{}{}", st.upstream_base, path);
    let mut req = st
        .client
        .post(&url)
        .header(header::AUTHORIZATION, format!("Bearer {}", st.upstream_key))
        .header(header::CONTENT_TYPE, "application/json")
        .json(&payload);

    if let Some(accept) = headers.get(header::ACCEPT) {
        req = req.header(header::ACCEPT, accept);
    }

    let upstream = match req.send().await {
        Ok(r) => r,
        Err(_) => {
            return (StatusCode::BAD_GATEWAY, Json(json!({ "error": { "message": "upstream request failed" } }))).into_response();
        }
    };

    let status = StatusCode::from_u16(upstream.status().as_u16()).unwrap_or(StatusCode::BAD_GATEWAY);
    let content_type = upstream.headers().get(header::CONTENT_TYPE).cloned();
    let is_sse = content_type
        .as_ref()
        .and_then(|v| v.to_str().ok())
        .map(|s| s.contains("text/event-stream"))
        .unwrap_or(false);

    if is_sse && path == "/responses" {
        let tx_chat = chat_id.as_deref().map(|id| st.channel_for(id));
        let tx_any = st.channel_for("*");
        if let Some(tx) = &tx_chat {
            let _ = tx.send(ReasoningEvent { phase: "start".into(), text: String::new() });
        }
        let mut line_buf = String::new();
        let mut acc = String::new();
        let stream = upstream.bytes_stream().map(move |chunk| {
            if let Ok(ref b) = chunk {
                if let Ok(s) = std::str::from_utf8(b) {
                    line_buf.push_str(s);
                    while let Some(pos) = line_buf.find('\n') {
                        let line = line_buf[..pos].trim_end_matches('\r').to_string();
                        line_buf.drain(..=pos);
                        if let Some(data) = line.strip_prefix("data:") {
                            let trimmed = data.trim();
                            if trimmed != "[DONE]" && !trimmed.is_empty() {
                                if let Some((phase, delta)) = extract_sse_reasoning_delta(trimmed) {
                                    if phase == "start" {
                                        acc.clear();
                                    } else if phase == "delta" {
                                        acc.push_str(&delta);
                                    } else if phase == "done" && !delta.is_empty() {
                                        acc = delta;
                                    }
                                    let ev = ReasoningEvent { phase, text: acc.clone() };
                                    if let Some(tx) = &tx_chat {
                                        let _ = tx.send(ev.clone());
                                    }
                                    let _ = tx_any.send(ev);
                                }
                            }
                        }
                    }
                }
            }
            chunk.map_err(|e| std::io::Error::new(std::io::ErrorKind::Other, e))
        });

        let mut builder = Response::builder().status(status);
        if let Some(ct) = content_type {
            builder = builder.header(header::CONTENT_TYPE, ct);
        }
        builder = builder.header(header::CACHE_CONTROL, "no-cache");
        return builder
            .body(Body::from_stream(stream))
            .unwrap_or_else(|_| StatusCode::INTERNAL_SERVER_ERROR.into_response());
    }

    let stream = upstream
        .bytes_stream()
        .map_err(|e| std::io::Error::new(std::io::ErrorKind::Other, e));
    let mut builder = Response::builder().status(status);
    if let Some(ct) = content_type {
        builder = builder.header(header::CONTENT_TYPE, ct);
    }
    builder = builder.header(header::CACHE_CONTROL, "no-cache");
    builder
        .body(Body::from_stream(stream))
        .unwrap_or_else(|_| StatusCode::INTERNAL_SERVER_ERROR.into_response())
}

async fn post_responses(State(st): State<Arc<AppState>>, headers: HeaderMap, body: Bytes) -> Response {
    proxy_post(st, headers, "/responses", body).await
}

async fn post_chat_completions(State(st): State<Arc<AppState>>, headers: HeaderMap, body: Bytes) -> Response {
    proxy_post(st, headers, "/chat/completions", body).await
}

// ---- Host-restricted endpoints (:6219) ----

async fn reasoning_stream(
    State(st): State<Arc<AppState>>,
    ConnectInfo(addr): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    Path(chat_id): Path<String>,
) -> Response {
    if !allowed_peer(addr) || !verify_session_key(&headers, &st.session_api_key) {
        return (StatusCode::UNAUTHORIZED, Json(json!({ "error": "unauthorized" }))).into_response();
    }
    let rx = st.channel_for(&chat_id).subscribe();
    let stream = BroadcastStream::new(rx).filter_map(|res| async move {
        match res {
            Ok(ev) => Some(Ok::<Event, Infallible>(Event::default().event("reasoning").data(serde_json::to_string(&ev).unwrap_or_default()))),
            Err(_) => None,
        }
    });
    Sse::new(stream)
        .keep_alive(KeepAlive::new().interval(Duration::from_secs(15)).text("ping"))
        .into_response()
}

#[derive(Deserialize)]
struct ExplainReq {
    code: Option<String>,
    #[serde(rename = "filePath")]
    file_path: Option<String>,
    selection: Option<String>,
}

async fn post_explain(
    State(st): State<Arc<AppState>>,
    ConnectInfo(addr): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    Json(req): Json<ExplainReq>,
) -> Response {
    if !allowed_peer(addr) || !verify_session_key(&headers, &st.session_api_key) {
        return (StatusCode::UNAUTHORIZED, Json(json!({ "error": "unauthorized" }))).into_response();
    }
    let snippet = req
        .selection
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .or_else(|| req.code.as_deref().map(str::trim))
        .unwrap_or("");
    if snippet.is_empty() {
        return Json(json!({ "explanation": "Select a file or highlight lines of code to see a plain-English explanation." })).into_response();
    }
    let clipped: String = snippet.chars().take(14_000).collect();
    let target = if req.selection.as_deref().map(str::trim).map(|s| !s.is_empty()).unwrap_or(false) {
        "this highlighted code".to_string()
    } else if let Some(fp) = req.file_path.as_deref().filter(|s| !s.is_empty()) {
        format!("the file \"{fp}\"")
    } else {
        "this code".to_string()
    };

    let prompt = format!(
        "Explain {target} in plain, everyday English as if talking to a smart eighth grader who does not code. Keep it short (3-5 bullet points max): what it does, what inputs it uses, and what changes on screen or behind the scenes. No jargon.

Code:
```
{clipped}
```"
    );

    let payload = json!({
        "model": "muse-ember-1.1",
        "reasoning": { "effort": "low", "summary": "auto" },
        "max_output_tokens": 600,
        "input": [{ "role": "user", "content": [{ "type": "input_text", "text": prompt }] }]
    });

    let url = format!("{}/responses", st.upstream_base);
    let upstream = match st
        .client
        .post(&url)
        .header(header::AUTHORIZATION, format!("Bearer {}", st.upstream_key))
        .header(header::CONTENT_TYPE, "application/json")
        .json(&payload)
        .send()
        .await
    {
        Ok(r) => r,
        Err(_) => return (StatusCode::BAD_GATEWAY, Json(json!({ "error": "Could not reach Muse Ember" }))).into_response(),
    };

    let data: Value = upstream.json().await.unwrap_or(Value::Null);
    let mut explanation = data.get("output_text").and_then(|v| v.as_str()).unwrap_or("").trim().to_string();
    if explanation.is_empty() {
        if let Some(outputs) = data.get("output").and_then(|v| v.as_array()) {
            for item in outputs {
                if item.get("type").and_then(|t| t.as_str()) == Some("message") {
                    if let Some(parts) = item.get("content").and_then(|c| c.as_array()) {
                        for p in parts {
                            if let Some(t) = p.get("text").and_then(|t| t.as_str()) {
                                if !explanation.is_empty() {
                                    explanation.push('\n');
                                }
                                explanation.push_str(t);
                            }
                        }
                    }
                }
            }
        }
    }
    if explanation.is_empty() {
        explanation = "Could not generate an explanation right now.".to_string();
    }
    Json(json!({ "explanation": explanation })).into_response()
}

// ---- LiveKit Live Voice Session (:6219 POST /v1/live-session) ----

#[derive(Serialize)]
struct VideoGrant {
    room: String,
    #[serde(rename = "roomJoin")]
    room_join: bool,
    #[serde(rename = "canPublish")]
    can_publish: bool,
    #[serde(rename = "canSubscribe")]
    can_subscribe: bool,
    #[serde(rename = "canPublishData")]
    can_publish_data: bool,
    #[serde(rename = "roomCreate")]
    room_create: bool,
    #[serde(rename = "roomAdmin")]
    room_admin: bool,
}

#[derive(Serialize)]
struct ParticipantClaims {
    iss: String,
    sub: String,
    iat: i64,
    nbf: i64,
    exp: i64,
    jti: String,
    video: VideoGrant,
    #[serde(rename = "roomConfig", skip_serializing_if = "Option::is_none")]
    room_config: Option<Value>,
}

#[derive(Serialize)]
struct ServiceGrant {
    #[serde(rename = "roomCreate")]
    room_create: bool,
    #[serde(rename = "roomList")]
    room_list: bool,
    #[serde(rename = "roomAdmin")]
    room_admin: bool,
}

#[derive(Serialize)]
struct ServiceClaims {
    iss: String,
    sub: String,
    iat: i64,
    nbf: i64,
    exp: i64,
    video: ServiceGrant,
}

fn encode_hs256(claims: &impl Serialize, secret: &[u8]) -> Result<String, String> {
    let header = B64_URL.encode(br#"{"alg":"HS256","typ":"JWT"}"#);
    let payload = B64_URL.encode(serde_json::to_vec(claims).map_err(|e| e.to_string())?);
    let signing = format!("{header}.{payload}");
    let key = hmac::Key::new(hmac::HMAC_SHA256, secret);
    let tag = hmac::sign(&key, signing.as_bytes());
    Ok(format!("{signing}.{}", B64_URL.encode(tag.as_ref())))
}

fn sign_livekit_participant(lk: &LiveKitCfg, identity: &str, room: &str, metadata: &str) -> Result<String, String> {
    let now = chrono::Utc::now().timestamp();
    let claims = ParticipantClaims {
        iss: lk.api_key.clone(),
        sub: identity.to_string(),
        iat: now,
        nbf: now - 5,
        exp: now + 600,
        jti: Uuid::new_v4().to_string(),
        video: VideoGrant {
            room: room.to_string(),
            room_join: true,
            can_publish: true,
            can_subscribe: true,
            can_publish_data: true,
            room_create: true,
            room_admin: false,
        },
        room_config: Some(json!({
            "name": room,
            "metadata": metadata,
            "agents": [{ "agentName": lk.agent_name, "metadata": metadata }]
        })),
    };
    encode_hs256(&claims, lk.api_secret.as_bytes())
}

#[derive(Deserialize)]
struct LiveVoiceContextMsg {
    role: String,
    text: String,
}

#[derive(Deserialize)]
struct LiveSessionReq {
    #[serde(rename = "conversationId")]
    conversation_id: Option<String>,
    #[serde(rename = "agentName")]
    agent_name: Option<String>,
    #[serde(rename = "recentContext")]
    recent_context: Option<Vec<LiveVoiceContextMsg>>,
}

async fn post_live_session(
    State(st): State<Arc<AppState>>,
    ConnectInfo(addr): ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    Json(req): Json<LiveSessionReq>,
) -> Response {
    if !allowed_peer(addr) || !verify_session_key(&headers, &st.session_api_key) {
        return (StatusCode::UNAUTHORIZED, Json(json!({ "error": "unauthorized" }))).into_response();
    }
    let Some(lk) = st.livekit.as_ref() else {
        return (StatusCode::SERVICE_UNAVAILABLE, Json(json!({ "error": "Live voice is not configured on this server" }))).into_response();
    };

    let agent_name = req.agent_name.unwrap_or_else(|| "Agent".into());
    let context_summary = req
        .recent_context
        .unwrap_or_default()
        .into_iter()
        .rev()
        .take(8)
        .collect::<Vec<_>>()
        .into_iter()
        .rev()
        .map(|m| {
            let who = if m.role == "user" { "User" } else { agent_name.as_str() };
            let txt: String = m.text.chars().take(300).collect();
            format!("{who}: {txt}")
        })
        .collect::<Vec<_>>()
        .join("
");

    let session_id = format!("av_{}", Uuid::new_v4().simple());
    let room = format!("agent-chat-{}", Uuid::new_v4());
    let identity = format!("web-user-{}", &session_id[3..11]);
    let meta = json!({
        "mode": "agent-chat",
        "conversation_id": req.conversation_id,
        "agent_name": agent_name,
        "context": context_summary,
        "session_id": session_id
    })
    .to_string();

    // Best-effort Twirp CreateRoom (token also carries roomCreate + roomConfig.agents)
    let now = chrono::Utc::now().timestamp();
    if let Ok(svc_tok) = encode_hs256(
        &ServiceClaims {
            iss: lk.api_key.clone(),
            sub: lk.api_key.clone(),
            iat: now,
            nbf: now - 5,
            exp: now + 300,
            video: ServiceGrant { room_create: true, room_list: true, room_admin: true },
        },
        lk.api_secret.as_bytes(),
    ) {
        let _ = st
            .direct_http
            .post(format!("{}/twirp/livekit.RoomService/CreateRoom", lk.http_url))
            .header(header::AUTHORIZATION, format!("Bearer {svc_tok}"))
            .json(&json!({
                "name": room,
                "metadata": meta,
                "empty_timeout": 300,
                "departure_timeout": 20,
                "max_participants": 4,
                "agents": [{ "agent_name": lk.agent_name, "metadata": meta }]
            }))
            .send()
            .await;
    }

    let token = match sign_livekit_participant(lk, &identity, &room, &meta) {
        Ok(t) => t,
        Err(_) => return (StatusCode::INTERNAL_SERVER_ERROR, Json(json!({ "error": "Failed to sign live voice token" }))).into_response(),
    };

    Json(json!({
        "ok": true,
        "id": session_id,
        "room": room,
        "url": lk.url,
        "token": token,
        "identity": identity,
        "ttl_seconds": 600,
        "context_loaded": !context_summary.is_empty()
    }))
    .into_response()
}

#[tokio::main]
async fn main() {
    let internal_bind = std::env::var("AGENT_EMBER_GW_BIND").unwrap_or_else(|_| "127.0.0.1:6218".into());
    let host_bind = std::env::var("AGENT_EMBER_HOST_BIND").unwrap_or_else(|_| "0.0.0.0:6219".into());
    let upstream_base = "https://api.meta.ai/v1".to_string();
    let upstream_key = read_secret_trimmed("/opt/agent/secrets/meta-ember.key");
    let expected_client_key = read_env_from_file(
        "/opt/agentlab-clean/chats/customers/tony/home/.env",
        "EMBER_GATEWAY_KEY",
    );
    let session_api_key = std::env::var("AGENT_LAB_TOKEN")
        .ok()
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| read_env_from_file("/opt/agent/.env", "AGENT_LAB_TOKEN"));

    let proxy = reqwest::Proxy::all("socks5h://127.0.0.1:6086").expect("socks proxy");
    let client = reqwest::Client::builder()
        .proxy(proxy)
        .connect_timeout(Duration::from_secs(20))
        .timeout(Duration::from_secs(600))
        .pool_idle_timeout(Duration::from_secs(90))
        .tcp_keepalive(Duration::from_secs(30))
        .build()
        .expect("socks http client");

    let direct_http = reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(10))
        .timeout(Duration::from_secs(20))
        .build()
        .expect("direct http client");

    let state = Arc::new(AppState {
        client,
        direct_http,
        upstream_base,
        upstream_key,
        expected_client_key,
        session_api_key,
        livekit: load_livekit_cfg(),
        reasoning_channels: Mutex::new(HashMap::new()),
    });

    let internal_app = Router::new()
        .route("/healthz", get(healthz))
        .route("/v1/models", get(list_models))
        .route("/v1/responses", post(post_responses))
        .route("/v1/chat/completions", post(post_chat_completions))
        .with_state(state.clone());

    let host_app = Router::new()
        .route("/healthz", get(healthz))
        .route("/v1/reasoning/stream/{chat_id}", get(reasoning_stream))
        .route("/v1/explain", post(post_explain))
        .route("/v1/live-session", post(post_live_session))
        .with_state(state);

    let l_int = tokio::net::TcpListener::bind(&internal_bind).await.expect("bind internal");
    let l_host = tokio::net::TcpListener::bind(&host_bind).await.expect("bind host");
    eprintln!("agent-ember-gw-rs listening internal={internal_bind} host={host_bind}");

    let t1 = tokio::spawn(async move {
        axum::serve(l_int, internal_app).await.expect("serve internal");
    });
    let t2 = tokio::spawn(async move {
        axum::serve(l_host, host_app.into_make_service_with_connect_info::<SocketAddr>())
            .await
            .expect("serve host");
    });
    let _ = tokio::join!(t1, t2);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_inject_reasoning_summary() {
        let mut p = json!({ "model": "muse-ember-1.1", "reasoning": { "effort": "high" } });
        inject_reasoning_summary(&mut p);
        assert_eq!(p["reasoning"]["effort"], "high");
        assert_eq!(p["reasoning"]["summary"], "auto");

        let mut p2 = json!({ "model": "muse-ember-1.1" });
        inject_reasoning_summary(&mut p2);
        assert_eq!(p2["reasoning"]["summary"], "auto");
    }

    #[test]
    fn test_extract_sse_reasoning_delta() {
        let d = r#"{"type":"response.reasoning_summary_text.delta","delta":"Checking the file"}"#;
        let out = extract_sse_reasoning_delta(d);
        assert_eq!(out, Some(("delta".into(), "Checking the file".into())));
    }

    #[test]
    fn test_inject_media_attachments_native_parts() {
        let tmp = std::env::temp_dir().join(format!("agent_ember_gw_test_{}", Uuid::new_v4()));
        let cid = "11111111-2222-3333-4444-555555555555";
        let inputs = tmp.join(cid).join("inputs");
        fs::create_dir_all(&inputs).unwrap();
        fs::write(inputs.join("clip.mp4"), b"FAKEVIDEO").unwrap();
        fs::write(inputs.join("voice.mp3"), b"FAKEAUDIO").unwrap();
        fs::write(inputs.join("doc.pdf"), b"%PDF-1.4").unwrap();
        fs::write(inputs.join("notes.txt"), b"hello world").unwrap();
        fs::write(inputs.join("pic.png"), b"\x89PNG").unwrap();

        let mut payload = json!({
            "model": "muse-ember-1.1",
            "input": [{
                "role": "user",
                "content": [{
                    "type": "input_text",
                    "text": format!(
                        "Look at these
[AGENTLAB_MEDIA:/workspace/jobs/{cid}/inputs/clip.mp4|mime=video/mp4]
[AGENTLAB_MEDIA:/workspace/jobs/{cid}/inputs/voice.mp3|mime=audio/mpeg]
[AGENTLAB_MEDIA:/workspace/jobs/{cid}/inputs/doc.pdf|mime=application/pdf]
[AGENTLAB_MEDIA:/workspace/jobs/{cid}/inputs/notes.txt|mime=text/plain]
[AGENTLAB_MEDIA:/workspace/jobs/{cid}/inputs/pic.png|mime=image/png]"
                    )
                }]
            }]
        });

        let n = inject_media_attachments(&mut payload, &tmp);
        assert_eq!(n, 5);
        let parts = payload["input"][0]["content"].as_array().unwrap();
        let types: Vec<&str> = parts.iter().filter_map(|p| p.get("type").and_then(|t| t.as_str())).collect();
        assert!(types.contains(&"input_video"));
        assert!(types.contains(&"input_audio"));
        assert!(types.contains(&"input_file"));
        assert!(types.contains(&"input_image"));
        assert!(types.iter().filter(|&&t| t == "input_text").count() >= 2);
        let _ = fs::remove_dir_all(&tmp);
    }

    #[test]
    fn test_livekit_jwt_signing() {
        let lk = LiveKitCfg {
            url: "wss://lk.example.com".into(),
            http_url: "https://lk.example.com".into(),
            api_key: "APIkey123".into(),
            api_secret: "secret_value_for_unit_test_only".into(),
            agent_name: "agentlab-phone".into(),
        };
        let tok = sign_livekit_participant(&lk, "web-user-1", "agent-chat-1", "{}").unwrap();
        assert_eq!(tok.split('.').count(), 3);
    }
}
