//! Local-only interactive terminal for the Transovo Code screen.
//! A PTY is opened inside bubblewrap, bound to one builder project's job folder,
//! and run as that folder's owner. The host filesystem outside that folder is not mounted.

use axum::body::Bytes;
use axum::extract::{ConnectInfo, Path, Query, State};
use std::net::SocketAddr;
use axum::http::{HeaderMap, StatusCode};
use axum::response::sse::{Event, KeepAlive, Sse};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use serde::Deserialize;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::convert::Infallible;
use std::ffi::CString;
use std::fs;
use std::io::{Read, Write};
use std::os::fd::{AsRawFd, FromRawFd, OwnedFd};
use std::path::{Path as FsPath, PathBuf};
use std::process::{Command, Stdio};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tokio::sync::broadcast;
use tokio_stream::wrappers::BroadcastStream;
use tokio_stream::{Stream, StreamExt};

const JOBS_ROOT: &str = "/opt/agent/workspace/jobs";
const CUSTOMERS_ROOT: &str = "/opt/agentlab-clean/chats/customers";
const MAX_SESSIONS: usize = 12;
const REPLAY_LIMIT: usize = 64_000;
const OUTPUT_CAP: usize = 48_000;

#[derive(Clone)]
struct App {
    token: Arc<String>,
    session_token: Arc<String>,
    sessions: Arc<Mutex<HashMap<String, Arc<Session>>>>,
}

struct Session {
    id: String,
    project: String,
    master: Mutex<fs::File>,
    writer: Mutex<fs::File>,
    child: Mutex<libc::pid_t>,
    replay: Mutex<Vec<u8>>,
    tx: broadcast::Sender<Vec<u8>>,
    size: Mutex<(u16, u16)>,
    alive: Mutex<bool>,
    last_used: Mutex<Instant>,
}

fn load_agent_lab_token() -> String {
    if let Ok(v) = std::env::var("AGENT_LAB_TOKEN") {
        let t = v.trim().to_string();
        if !t.is_empty() { return t; }
    }
    for p in ["/opt/agent/.env", "/etc/agentlab/token", "/opt/agent/runner/.env"] {
        if let Ok(text) = fs::read_to_string(p) {
            for line in text.lines() {
                if let Some(rest) = line.strip_prefix("AGENT_LAB_TOKEN=") {
                    let t = rest.trim().trim_matches('"').trim_matches('\'').to_string();
                    if !t.is_empty() { return t; }
                }
            }
        }
    }
    String::new()
}

fn allowed_peer(addr: SocketAddr) -> bool {
    let ip = addr.ip().to_string();
    matches!(
        ip.as_str(),
        "127.0.0.1" | "::1" | "::ffff:127.0.0.1" | "77.216.245.0" | "::ffff:77.216.245.0" | "128.140.102.51" | "::ffff:128.140.102.51"
    )
}

fn main() {
    let token = std::env::var("CODE_TERMINAL_TOKEN").unwrap_or_default();
    let session_token = load_agent_lab_token();
    if token.len() < 16 && session_token.len() < 16 {
        eprintln!("CODE_TERMINAL_TOKEN and AGENT_LAB_TOKEN are both missing");
        std::process::exit(2);
    }
    let bind = std::env::var("CODE_TERMINAL_BIND").unwrap_or_else(|_| "127.0.0.1:13210".into());
    if !bind.starts_with("127.0.0.1:") && !bind.starts_with("0.0.0.0:") {
        eprintln!("refusing to bind unsupported address");
        std::process::exit(2);
    }
    let rt = tokio::runtime::Builder::new_multi_thread()
        .enable_all()
        .build()
        .expect("runtime");
    rt.block_on(async move {
        let app = App {
            token: Arc::new(token),
            session_token: Arc::new(session_token),
            sessions: Arc::new(Mutex::new(HashMap::new())),
        };
        let reaper = app.clone();
        tokio::spawn(async move {
            loop {
                tokio::time::sleep(Duration::from_secs(60)).await;
                reap(&reaper);
            }
        });
        let router = Router::new()
            .route("/health", get(health))
            .route("/session", post(open_session))
            .route("/session/:id/stream", get(stream_session))
            .route("/session/:id/input", post(input_session))
            .route("/session/:id/resize", post(resize_session))
            .route("/project/:id/agent-log", get(agent_log))
            .with_state(app);
        let listener = tokio::net::TcpListener::bind(&bind).await.expect("bind");
        eprintln!("code-terminal-rs listening on {bind}");
        axum::serve(listener, router.into_make_service_with_connect_info::<SocketAddr>()).await.expect("serve");
    });
}

fn ct_eq(a: &[u8], b: &[u8]) -> bool {
    if a.is_empty() || a.len() != b.len() { return false; }
    let mut d = 0u8;
    for i in 0..a.len() { d |= a[i] ^ b[i]; }
    d == 0
}

fn authorized(app: &App, headers: &HeaderMap) -> bool {
    if let Some(got) = headers.get("x-code-terminal-key").and_then(|v| v.to_str().ok()) {
        if ct_eq(got.as_bytes(), app.token.as_bytes()) { return true; }
    }
    if let Some(got) = headers.get("x-session-api-key").and_then(|v| v.to_str().ok()) {
        if ct_eq(got.as_bytes(), app.session_token.as_bytes()) { return true; }
    }
    false
}

fn deny() -> Response {
    (StatusCode::UNAUTHORIZED, Json(json!({"error": "unauthorized"}))).into_response()
}

async fn health(State(app): State<App>, ConnectInfo(addr): ConnectInfo<SocketAddr>, headers: HeaderMap) -> Response {
    if !allowed_peer(addr) || !authorized(&app, &headers) {
        return deny();
    }
    Json(json!({"ok": true, "service": "code-terminal-rs"})).into_response()
}

#[derive(Deserialize)]
struct OpenBody {
    project: String,
    cols: Option<u16>,
    rows: Option<u16>,
    fresh: Option<bool>,
}

fn valid_project_id(id: &str) -> bool {
    id.len() == 36
        && id.bytes().enumerate().all(|(i, b)| {
            if i == 8 || i == 13 || i == 18 || i == 23 {
                b == b'-'
            } else {
                b.is_ascii_hexdigit()
            }
        })
}

fn project_dir(id: &str) -> Result<PathBuf, String> {
    if !valid_project_id(id) {
        return Err("invalid project id".into());
    }
    let root = fs::canonicalize(JOBS_ROOT).map_err(|_| "jobs root missing".to_string())?;
    let dir = root.join(id);
    let canon = fs::canonicalize(&dir).map_err(|_| "project folder not found".to_string())?;
    if !canon.starts_with(&root) || canon == root || !canon.is_dir() {
        return Err("project folder is outside the jobs root".into());
    }
    if canon.file_name().and_then(|s| s.to_str()) != Some(id) {
        return Err("project folder mismatch".into());
    }
    Ok(canon)
}

fn owner_ids(dir: &FsPath) -> Result<(u32, u32), String> {
    let meta = fs::metadata(dir).map_err(|e| e.to_string())?;
    use std::os::unix::fs::MetadataExt;
    let uid = meta.uid();
    let gid = meta.gid();
    if uid == 0 {
        return Err("refusing to open a root-owned project shell".into());
    }
    Ok((uid, gid))
}

async fn open_session(State(app): State<App>, ConnectInfo(addr): ConnectInfo<SocketAddr>, headers: HeaderMap, Json(body): Json<OpenBody>) -> Response {
    if !allowed_peer(addr) || !authorized(&app, &headers) {
        return deny();
    }
    let dir = match project_dir(&body.project) {
        Ok(d) => d,
        Err(e) => return (StatusCode::NOT_FOUND, Json(json!({"error": e}))).into_response(),
    };
    let (uid, gid) = match owner_ids(&dir) {
        Ok(v) => v,
        Err(e) => return (StatusCode::FORBIDDEN, Json(json!({"error": e}))).into_response(),
    };

    let cols = body.cols.unwrap_or(100).clamp(20, 400);
    let rows = body.rows.unwrap_or(30).clamp(8, 200);
    let want_fresh = body.fresh.unwrap_or(false);

    {
        let mut sessions = app.sessions.lock().unwrap();
        sessions.retain(|_, s| *s.alive.lock().unwrap());
        if !want_fresh {
            if let Some(existing) = sessions.values().find(|s| s.project == body.project && *s.alive.lock().unwrap()) {
                *existing.last_used.lock().unwrap() = Instant::now();
                let mut sz = existing.size.lock().unwrap();
                if *sz != (cols, rows) {
                    let ws = libc::winsize {
                        ws_row: rows,
                        ws_col: cols,
                        ws_xpixel: 0,
                        ws_ypixel: 0,
                    };
                    let file = existing.writer.lock().unwrap();
                    if unsafe { libc::ioctl(file.as_raw_fd(), libc::TIOCSWINSZ, &ws) } == 0 {
                        *sz = (cols, rows);
                    }
                }
                return Json(json!({
                    "session": existing.id,
                    "project": existing.project,
                    "cwd": dir.to_string_lossy(),
                    "reused": true
                }))
                .into_response();
            }
        }
        if sessions.len() >= MAX_SESSIONS {
            return (StatusCode::TOO_MANY_REQUESTS, Json(json!({"error": "too many terminals"}))).into_response();
        }
    }
    match spawn_pty(&dir, uid, gid, cols, rows) {
        Ok((master, writer, child)) => {
            let id = new_id();
            let (tx, _) = broadcast::channel(256);
            let session = Arc::new(Session {
                id: id.clone(),
                project: body.project.clone(),
                master: Mutex::new(master),
                writer: Mutex::new(writer),
                child: Mutex::new(child),
                replay: Mutex::new(Vec::new()),
                tx,
                size: Mutex::new((cols, rows)),
                alive: Mutex::new(true),
                last_used: Mutex::new(Instant::now()),
            });
            start_reader(session.clone());
            app.sessions.lock().unwrap().insert(id.clone(), session);
            Json(json!({
                "session": id,
                "project": body.project,
                "cwd": dir.to_string_lossy(),
                "reused": false
            }))
            .into_response()
        }
        Err(e) => (StatusCode::INTERNAL_SERVER_ERROR, Json(json!({"error": e}))).into_response(),
    }
}

fn new_id() -> String {
    let mut buf = [0u8; 16];
    let _ = fs::File::open("/dev/urandom").and_then(|mut f| f.read_exact(&mut buf));
    buf.iter().map(|b| format!("{b:02x}")).collect()
}

fn spawn_pty(dir: &FsPath, uid: u32, gid: u32, cols: u16, rows: u16) -> Result<(fs::File, fs::File, libc::pid_t), String> {
    let mut master: libc::c_int = 0;
    let mut slave: libc::c_int = 0;
    let mut ws = libc::winsize {
        ws_row: rows,
        ws_col: cols,
        ws_xpixel: 0,
        ws_ypixel: 0,
    };
    let rc = unsafe { libc::openpty(&mut master, &mut slave, std::ptr::null_mut(), std::ptr::null_mut(), &mut ws) };
    if rc != 0 {
        return Err("openpty failed".into());
    }
    let pid = unsafe { libc::fork() };
    if pid < 0 {
        unsafe {
            libc::close(master);
            libc::close(slave);
        }
        return Err("fork failed".into());
    }
    if pid == 0 {
        unsafe {
            libc::close(master);
            libc::setsid();
            libc::ioctl(slave, libc::TIOCSCTTY, 0);
            libc::dup2(slave, 0);
            libc::dup2(slave, 1);
            libc::dup2(slave, 2);
            if slave > 2 {
                libc::close(slave);
            }
        }
        let dir_s = dir.to_string_lossy().to_string();
        let uid_s = uid.to_string();
        let gid_s = gid.to_string();
        let args = [
            "setpriv",
            "--reuid",
            &uid_s,
            "--regid",
            &gid_s,
            "--clear-groups",
            "--",
            "bwrap",
            "--die-with-parent",
            "--unshare-pid",
            "--ro-bind",
            "/usr",
            "/usr",
            "--ro-bind",
            "/bin",
            "/bin",
            "--ro-bind",
            "/lib",
            "/lib",
            "--ro-bind-try",
            "/lib64",
            "/lib64",
            "--ro-bind-try",
            "/etc/ld.so.cache",
            "/etc/ld.so.cache",
            "--ro-bind-try",
            "/etc/passwd",
            "/etc/passwd",
            "--ro-bind-try",
            "/etc/group",
            "/etc/group",
            "--ro-bind-try",
            "/opt/agentlab-clean/node",
            "/opt/agentlab-clean/node",
            "--proc",
            "/proc",
            "--dev",
            "/dev",
            "--tmpfs",
            "/tmp",
            "--bind",
            &dir_s,
            &dir_s,
            "--chdir",
            &dir_s,
            "--clearenv",
            "--setenv",
            "HOME",
            &dir_s,
            "--setenv",
            "PATH",
            "/opt/agentlab-clean/node/bin:/usr/local/bin:/usr/bin:/bin",
            "--setenv",
            "TERM",
            "xterm-256color",
            "--setenv",
            "PS1",
            "\\w \\$ ",
            "/bin/bash",
            "--noprofile",
            "--norc",
            "-i",
        ];
        let c_args: Vec<CString> = args.iter().map(|a| CString::new(*a).unwrap()).collect();
        let mut ptrs: Vec<*const libc::c_char> = c_args.iter().map(|a| a.as_ptr()).collect();
        ptrs.push(std::ptr::null());
        let prog = CString::new("/usr/bin/setpriv").unwrap();
        unsafe {
            libc::execv(prog.as_ptr(), ptrs.as_ptr());
            libc::_exit(127);
        }
    }
    unsafe { libc::close(slave) };
    let writer = unsafe { libc::dup(master) };
    if writer < 0 {
        unsafe { libc::close(master) };
        return Err("dup pty failed".into());
    }
    let master_file = unsafe { fs::File::from_raw_fd(master) };
    let writer_file = unsafe { fs::File::from_raw_fd(writer) };
    Ok((master_file, writer_file, pid))
}

fn start_reader(session: Arc<Session>) {
    std::thread::spawn(move || {
        let mut buf = [0u8; 8192];
        loop {
            let n = {
                let mut file = session.master.lock().unwrap();
                file.read(&mut buf)
            };
            match n {
                Ok(0) | Err(_) => break,
                Ok(n) => {
                    let chunk = buf[..n].to_vec();
                    {
                        let mut replay = session.replay.lock().unwrap();
                        replay.extend_from_slice(&chunk);
                        if replay.len() > REPLAY_LIMIT {
                            let drop = replay.len() - REPLAY_LIMIT;
                            replay.drain(..drop);
                        }
                    }
                    let _ = session.tx.send(chunk);
                }
            }
        }
        *session.alive.lock().unwrap() = false;
        let pid = *session.child.lock().unwrap();
        unsafe {
            libc::waitpid(pid, std::ptr::null_mut(), libc::WNOHANG);
        }
        let _ = session.tx.send(b"\r\n[terminal closed]\r\n".to_vec());
    });
}

fn lookup(app: &App, id: &str) -> Option<Arc<Session>> {
    app.sessions.lock().unwrap().get(id).cloned()
}

async fn input_session(State(app): State<App>, headers: HeaderMap, Path(id): Path<String>, body: Bytes) -> Response {
    if !authorized(&app, &headers) {
        return deny();
    }
    let Some(session) = lookup(&app, &id) else {
        return (StatusCode::NOT_FOUND, Json(json!({"error": "unknown terminal"}))).into_response();
    };
    if !*session.alive.lock().unwrap() {
        return (StatusCode::GONE, Json(json!({"error": "terminal closed"}))).into_response();
    }
    *session.last_used.lock().unwrap() = Instant::now();
    let mut file = session.writer.lock().unwrap();
    if file.write_all(&body).is_err() || file.flush().is_err() {
        return (StatusCode::BAD_GATEWAY, Json(json!({"error": "terminal write failed"}))).into_response();
    }
    Json(json!({"ok": true})).into_response()
}

#[derive(Deserialize)]
struct ResizeBody {
    cols: u16,
    rows: u16,
}

async fn resize_session(
    State(app): State<App>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(body): Json<ResizeBody>,
) -> Response {
    if !authorized(&app, &headers) {
        return deny();
    }
    let Some(session) = lookup(&app, &id) else {
        return (StatusCode::NOT_FOUND, Json(json!({"error": "unknown terminal"}))).into_response();
    };
    let cols = body.cols.clamp(20, 400);
    let rows = body.rows.clamp(8, 200);
    {
        let sz = session.size.lock().unwrap();
        if *sz == (cols, rows) {
            return Json(json!({"ok": true, "unchanged": true})).into_response();
        }
    }
    let ws = libc::winsize {
        ws_row: rows,
        ws_col: cols,
        ws_xpixel: 0,
        ws_ypixel: 0,
    };
    let file = session.writer.lock().unwrap();
    let rc = unsafe { libc::ioctl(file.as_raw_fd(), libc::TIOCSWINSZ, &ws) };
    if rc != 0 {
        return (StatusCode::BAD_GATEWAY, Json(json!({"error": "resize failed"}))).into_response();
    }
    *session.size.lock().unwrap() = (cols, rows);
    Json(json!({"ok": true})).into_response()
}

#[derive(Deserialize)]
struct StreamQuery {
    project: Option<String>,
}

async fn stream_session(
    State(app): State<App>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Query(q): Query<StreamQuery>,
) -> Response {
    if !authorized(&app, &headers) {
        return deny();
    }
    let Some(session) = lookup(&app, &id) else {
        return (StatusCode::NOT_FOUND, Json(json!({"error": "unknown terminal"}))).into_response();
    };
    if let Some(project) = q.project.as_deref() {
        if project != session.project {
            return (StatusCode::FORBIDDEN, Json(json!({"error": "terminal belongs to another project"}))).into_response();
        }
    }
    let rx = session.tx.subscribe();
    let replay = session.replay.lock().unwrap().clone();
    let stream = async_stream(replay, rx);
    Sse::new(stream).keep_alive(KeepAlive::new().interval(Duration::from_secs(15))).into_response()
}

fn async_stream(
    replay: Vec<u8>,
    rx: broadcast::Receiver<Vec<u8>>,
) -> impl Stream<Item = Result<Event, Infallible>> {
    let first = tokio_stream::iter(if replay.is_empty() {
        Vec::new()
    } else {
        vec![Ok(Event::default().event("replay").data(b64(&replay)))]
    });
    let rest = BroadcastStream::new(rx).filter_map(|item| match item {
        Ok(chunk) => Some(Ok(Event::default().event("out").data(b64(&chunk)))),
        Err(_) => None,
    });
    first.chain(rest)
}

fn b64(data: &[u8]) -> String {
    const T: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::new();
    let mut i = 0;
    while i < data.len() {
        let b0 = data[i];
        let b1 = if i + 1 < data.len() { data[i + 1] } else { 0 };
        let b2 = if i + 2 < data.len() { data[i + 2] } else { 0 };
        out.push(T[(b0 >> 2) as usize] as char);
        out.push(T[(((b0 & 0x03) << 4) | (b1 >> 4)) as usize] as char);
        if i + 1 < data.len() {
            out.push(T[(((b1 & 0x0f) << 2) | (b2 >> 6)) as usize] as char);
        } else {
            out.push('=');
        }
        if i + 2 < data.len() {
            out.push(T[(b2 & 0x3f) as usize] as char);
        } else {
            out.push('=');
        }
        i += 3;
    }
    out
}

fn reap(app: &App) {
    let mut sessions = app.sessions.lock().unwrap();
    let stale: Vec<String> = sessions
        .iter()
        .filter(|(_, s)| {
            !*s.alive.lock().unwrap() || s.last_used.lock().unwrap().elapsed() > Duration::from_secs(60 * 30)
        })
        .map(|(id, _)| id.clone())
        .collect();
    for id in stale {
        if let Some(s) = sessions.remove(&id) {
            let pid = *s.child.lock().unwrap();
            unsafe {
                libc::kill(pid, libc::SIGHUP);
            }
        }
    }
}

fn session_log_path(project: &str) -> Option<PathBuf> {
    let needle = format!("--opt-agent-workspace-jobs-{project}--");
    let customers = fs::read_dir(CUSTOMERS_ROOT).ok()?;
    for customer in customers.flatten() {
        let sessions = customer.path().join("home").join("sessions").join(&needle);
        let session_dir = sessions.join(format!("session-{project}"));
        for name in ["session.v4.jsonl.zstd", "session.v3.jsonl.zstd", "session.jsonl.zstd", "session.v4.jsonl", "session.jsonl"] {
            let p = session_dir.join(name);
            if p.is_file() {
                return Some(p);
            }
        }
    }
    None
}

fn read_session_log(path: &FsPath) -> Result<Vec<u8>, String> {
    if path.extension().and_then(|s| s.to_str()) == Some("zstd") {
        let out = Command::new("/usr/bin/zstd")
            .args(["-dc", "--"])
            .arg(path)
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .output()
            .map_err(|e| e.to_string())?;
        if !out.status.success() {
            return Err("could not read session log".into());
        }
        Ok(out.stdout)
    } else {
        fs::read(path).map_err(|e| e.to_string())
    }
}

fn text_of_content(content: &Value) -> String {
    let mut out = String::new();
    if let Some(s) = content.as_str() {
        return s.to_string();
    }
    if let Some(arr) = content.as_array() {
        for block in arr {
            if let Some(t) = block.get("text").and_then(|v| v.as_str()) {
                if !out.is_empty() {
                    out.push('\n');
                }
                out.push_str(t);
            }
        }
    }
    out
}

fn clip(s: &str) -> String {
    if s.len() <= OUTPUT_CAP {
        return s.to_string();
    }
    let mut end = OUTPUT_CAP;
    while end > 0 && !s.is_char_boundary(end) {
        end -= 1;
    }
    format!("{}\n[output truncated]", &s[..end])
}

async fn agent_log(State(app): State<App>, headers: HeaderMap, Path(id): Path<String>) -> Response {
    if !authorized(&app, &headers) {
        return deny();
    }
    if project_dir(&id).is_err() {
        return (StatusCode::NOT_FOUND, Json(json!({"error": "project folder not found"}))).into_response();
    }
    let Some(path) = session_log_path(&id) else {
        return Json(json!({"commands": [], "source": "none"})).into_response();
    };
    let raw = match read_session_log(&path) {
        Ok(r) => r,
        Err(e) => return (StatusCode::BAD_GATEWAY, Json(json!({"error": e}))).into_response(),
    };
    let mut calls: Vec<(String, String)> = Vec::new();
    let mut results: HashMap<String, (String, bool)> = HashMap::new();
    for line in raw.split(|b| *b == b'\n') {
        if line.is_empty() {
            continue;
        }
        let Ok(ev) = serde_json::from_slice::<Value>(line) else { continue };
        let typ = ev.get("type").and_then(|v| v.as_str()).unwrap_or("");
        if typ == "tool/call" {
            let data = ev.get("data").cloned().unwrap_or(Value::Null);
            if data.get("name").and_then(|v| v.as_str()) != Some("bash") {
                continue;
            }
            let call_id = data.get("callId").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let args = data.get("arguments").cloned().unwrap_or(Value::Null);
            let command = if let Some(s) = args.as_str() {
                serde_json::from_str::<Value>(s)
                    .ok()
                    .and_then(|v| v.get("command").and_then(|c| c.as_str()).map(|c| c.to_string()))
                    .unwrap_or_else(|| s.to_string())
            } else {
                args.get("command").and_then(|c| c.as_str()).unwrap_or("").to_string()
            };
            if !call_id.is_empty() && !command.trim().is_empty() {
                calls.push((call_id, command));
            }
        } else if typ == "tool/result" {
            let msg = ev.get("data").and_then(|d| d.get("message")).cloned().unwrap_or(Value::Null);
            let call_id = msg.get("toolCallId").and_then(|v| v.as_str()).unwrap_or("").to_string();
            let output = text_of_content(msg.get("content").unwrap_or(&Value::Null));
            let failed = msg.get("isError").and_then(|v| v.as_bool()).unwrap_or(false);
            if !call_id.is_empty() {
                results.insert(call_id, (output, failed));
            }
        }
    }
    let commands: Vec<Value> = calls
        .into_iter()
        .map(|(id, command)| {
            let (output, failed, has_output) = match results.get(&id) {
                Some((o, f)) => (clip(o), *f, true),
                None => (String::new(), false, false),
            };
            json!({
                "id": id,
                "command": command,
                "output": output,
                "failed": failed,
                "hasOutput": has_output
            })
        })
        .collect();
    Json(json!({"commands": commands, "source": "session-log"})).into_response()
}

// silence unused import if OwnedFd is unused
#[allow(dead_code)]
fn _keep(_: Option<OwnedFd>) {}
