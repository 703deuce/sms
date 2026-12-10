"""Clips CPU worker: claim ClipJob rows, full M3–M4 pipeline."""
from __future__ import annotations

import hashlib
import hmac
import json
import os
import sys
import tempfile
import time
import traceback
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

import psycopg2
from psycopg2.extras import RealDictCursor

from clips_worker.job_types import bind_ai_producer_agent_dispatch, job_types_sql_in
from clips_worker.streamer.job_failure import terminal_failure_progress_payload
from clips_worker.streamer.lanes import lane_types_sql_in, worker_lane
from clips_worker.pipeline import extract_wav_for_picker, run_m4_pipeline
from clips_worker.render_job import run_render_clip_job
from clips_worker.probe import format_subprocess_error, probe_duration
from clips_worker.storage import download_object
from clips_worker.transcribe_source import transcribe_video_file

V3 = Path(os.environ.get("SPEAKERCROP_DIR", "/app/v3"))


def env(name: str, default: str | None = None) -> str:
    v = os.environ.get(name, default)
    if not v:
        raise RuntimeError(f"Missing env {name}")
    return v


def log(msg: str) -> None:
    print(msg, flush=True)


def db_host_label(dsn: str) -> str:
    try:
        parsed = urllib.parse.urlparse(dsn)
        host = parsed.hostname or "unknown"
        port = parsed.port or 5432
        db = (parsed.path or "").lstrip("/") or "postgres"
        return f"{host}:{port}/{db}"
    except Exception:
        return "unknown"


def log_models() -> None:
    yunet = V3 / "yunet.onnx"
    land = V3 / "face_landmarker.task"
    sface = V3 / "face_recognition_sface_2021dec.onnx"
    fonts = V3 / "fonts" / "Poppins-ExtraBold.ttf"
    log(
        f"models yunet={yunet.exists()} face_landmarker={land.exists()} "
        f"sface={sface.exists()} poppins={fonts.exists()} v3_dir={V3.is_dir()}"
    )


def log_export_sfx_assets() -> None:
    from clips_worker.export_sfx import bundled_sfx_available, sfx_assets_dir

    d = sfx_assets_dir()
    log(f"[clipper:worker] export_sfx_dir={d} bundled={bundled_sfx_available()}")


def log_picker_config() -> None:
    try:
        from clips_worker.picker.config import genres_config, load_core_rubric

        cfg = genres_config()
        genres = sorted((cfg.get("genres") or {}).keys())
        ui = sorted((cfg.get("ui_genre_map") or {}).keys())
        core_ok = bool(load_core_rubric())
        log(
            f"picker config loaded core_rubric={core_ok} playbook_genres={','.join(genres)} ui_genres={','.join(ui)}"
        )
    except Exception as exc:
        log(f"picker config load failed: {exc}")


def mark_generation_failed(conn, job: dict, message: str) -> None:
    from clips_worker.user_errors import user_facing_job_error

    user_msg = user_facing_job_error(message)
    payload = job.get("payload") or {}
    if isinstance(payload, str):
        payload = json.loads(payload)
    generation_id = payload.get("generationId")
    if generation_id:
        with conn.cursor() as cur:
            cur.execute(
                'UPDATE ai_generations SET status=%s, error=%s, "updatedAt"=NOW() WHERE id=%s',
                ("FAILED", user_msg[:4000], generation_id),
            )
    with conn.cursor() as cur:
        cur.execute(
            'UPDATE clip_jobs SET status=%s, error=%s, "finishedAt"=NOW() WHERE id=%s',
            ("FAILED", user_msg[:4000], job["id"]),
        )
    if job.get("type") == "T2V_ASSEMBLE":
        if "Canceled" not in message and message.strip() != "job_canceled":
            from clips_worker.t2v.draft_status import mark_t2v_assemble_failed

            mark_t2v_assemble_failed(conn, job, message)
    conn.commit()
    post_progress_terminal(job["id"], {"jobStatus": "FAILED", "error": user_msg})


def count_queued_jobs(conn) -> int:
    with conn.cursor() as cur:
        cur.execute(
            f"""
            SELECT count(*)::int FROM clip_jobs
            WHERE status = 'QUEUED' AND type IN ({lane_types_sql_in()})
              AND "runAfter" <= (NOW() AT TIME ZONE 'UTC')
            """,
        )
        return int(cur.fetchone()[0])


def sign_body(secret: str, body: str) -> str:
    return hmac.new(secret.encode(), body.encode(), hashlib.sha256).hexdigest()


def progress_base_urls() -> list[str]:
    """Progress callback bases. Use stable WORKER_CALLBACK_URL (e.g. https://transovo.ai), then APP_URL."""
    urls: list[str] = []
    for key in ("WORKER_CALLBACK_URL", "TRANSOVO_BACKEND_URL"):
        v = (os.environ.get(key) or "").strip().rstrip("/")
        if v and v not in urls:
            urls.append(v)
    app = (os.environ.get("APP_URL") or "").strip().rstrip("/")
    if app and app not in urls:
        urls.append(app)
    if not urls:
        raise RuntimeError("Missing APP_URL / WORKER_CALLBACK_URL for progress callbacks")
    return urls


# Progress callbacks are best-effort status pings. They must never block or
# fail the job: the worker writes terminal job state itself (clip_jobs), and a
# web handler that is slow (or waiting on a row lock) must not hold the slot.
# Before this, terminal posts used a 120s read timeout x 60 attempts (~2h).
_PROGRESS_DEFAULT_TIMEOUT_SEC = 10.0
_PROGRESS_DEFAULT_ATTEMPTS_TERMINAL = 4
_PROGRESS_DEFAULT_ATTEMPTS = 2
_PROGRESS_DEFAULT_BACKOFF_SEC = 0.5
_PROGRESS_BACKOFF_CAP_SEC = 4.0


def _env_float(name: str, default: float) -> float:
    raw = (os.environ.get(name) or "").strip()
    if not raw:
        return default
    try:
        return float(raw)
    except ValueError:
        return default


def _progress_timeout_sec() -> float:
    return max(1.0, _env_float("WORKER_PROGRESS_TIMEOUT_SEC", _PROGRESS_DEFAULT_TIMEOUT_SEC))


def _progress_max_attempts(*, terminal: bool) -> int:
    default = _PROGRESS_DEFAULT_ATTEMPTS_TERMINAL if terminal else _PROGRESS_DEFAULT_ATTEMPTS
    return max(1, int(_env_float("WORKER_PROGRESS_MAX_ATTEMPTS", float(default))))


def _post_progress_once(job_id: str, payload: dict, base_url: str, timeout: float | None = None) -> None:
    secret = env("WORKER_SHARED_SECRET")
    body = json.dumps(payload)
    req = urllib.request.Request(
        f"{base_url}/api/internal/jobs/{job_id}/progress",
        data=body.encode(),
        headers={"Content-Type": "application/json", "x-worker-signature": sign_body(secret, body)},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=timeout if timeout is not None else _progress_timeout_sec()) as resp:
        resp.read()


def _progress_retryable(exc: BaseException) -> bool:
    if isinstance(exc, urllib.error.HTTPError):
        return exc.code in (502, 503, 504, 429, 408)
    return isinstance(exc, (urllib.error.URLError, TimeoutError, ConnectionError, OSError))


def _record_terminal_status_fallback(job_id: str, payload: dict) -> None:
    """A terminal progress post failed: write the job's terminal status ourselves.

    Only touches a clip_jobs row this worker slot still owns and that is still
    RUNNING, so it never overrides web state, a cancel or a newer attempt.
    """
    from clips_worker.job_reliability import bound_job_connection
    from clips_worker.worker_identity import worker_instance_id

    status = payload.get("jobStatus")
    if status not in ("DONE", "FAILED"):
        return
    conn = bound_job_connection(job_id)
    if conn is None:
        log(f"[clipper:progress] terminal_fallback_skipped job={job_id} status={status} reason=no_bound_connection")
        return
    error = payload.get("error") if status == "FAILED" else None
    try:
        with conn.cursor() as cur:
            cur.execute(
                """
                UPDATE clip_jobs
                SET status = %s,
                    "finishedAt" = NOW(),
                    error = COALESCE(%s, error)
                WHERE id = %s AND status = 'RUNNING' AND "lockedBy" = %s
                """,
                (status, (str(error)[:4000] if error else None), job_id, worker_instance_id()),
            )
            updated = cur.rowcount
        conn.commit()
        log(f"[clipper:progress] terminal_fallback_written job={job_id} status={status} rows={updated}")
    except Exception as exc:
        try:
            conn.rollback()
        except Exception:
            pass
        log(f"[clipper:progress] terminal_fallback_failed job={job_id} status={status} exception={type(exc).__name__}")


def post_progress(job_id: str, payload: dict, *, must_succeed: bool = False) -> None:
    """Best-effort progress callback. Never raises on HTTP/network failure.

    ``must_succeed`` (and terminal jobStatus DONE/FAILED) only buys a few more
    short attempts; on give-up the terminal status is written via the worker's
    own DB connection instead of failing or stranding the job.
    """
    from clips_worker.job_reliability import commit_before_progress

    stage = str(payload.get("stage") or payload.get("projectStatus") or "unknown")
    # All worker callback variants funnel through here. Commit any SQL writes
    # before the first network attempt, including terminal callbacks and retries.
    # (A failed commit still raises: that is a DB failure, not a callback failure.)
    commit_before_progress(job_id, stage)
    log(f"[clipper:progress] http_send_begin job={job_id} stage={stage[:120]}")
    terminal = payload.get("jobStatus") in ("DONE", "FAILED")
    if "workerId" not in payload:
        # FV4a: lets the web ignore heartbeats from a copy whose job was requeued / re-claimed.
        from clips_worker.worker_identity import worker_instance_id

        payload = {**payload, "workerId": worker_instance_id()}
    max_attempts = _progress_max_attempts(terminal=bool(terminal or must_succeed))
    urls = progress_base_urls()
    delay = _env_float("WORKER_PROGRESS_BACKOFF_SEC", _PROGRESS_DEFAULT_BACKOFF_SEC)
    last_err: BaseException | None = None
    started = time.monotonic()

    def _elapsed_ms() -> int:
        return int((time.monotonic() - started) * 1000)

    for attempt in range(max_attempts):
        for base in urls:
            try:
                _post_progress_once(job_id, payload, base)
                log(
                    f"[clipper:progress] http_send_ok job={job_id} stage={stage[:120]} "
                    f"attempt={attempt + 1} latency_ms={_elapsed_ms()}"
                )
                return
            except Exception as exc:
                last_err = exc
                log(
                    f"[clipper:progress] http_send_error job={job_id} stage={stage[:120]} "
                    f"attempt={attempt + 1} exception={type(exc).__name__} latency_ms={_elapsed_ms()}"
                )
                if not _progress_retryable(exc):
                    log(f"progress post failed (continuing) job={job_id} exception={type(exc).__name__}")
                    if terminal:
                        _record_terminal_status_fallback(job_id, payload)
                    return
        if attempt < max_attempts - 1:
            log(
                f"progress post retry job={job_id} attempt={attempt + 1}/{max_attempts} "
                f"exception={type(last_err).__name__} sleep={delay:.1f}s"
            )
            time.sleep(delay)
            delay = min(delay * 2, _PROGRESS_BACKOFF_CAP_SEC)

    log(
        f"progress post gave up (non-fatal) job={job_id} attempts={max_attempts} "
        f"exception={type(last_err).__name__} latency_ms={_elapsed_ms()}"
    )
    if terminal:
        _record_terminal_status_fallback(job_id, payload)


def post_progress_resilient(job_id: str, payload: dict) -> None:
    """Never abort the worker job on progress ping failure."""
    try:
        post_progress(job_id, payload, must_succeed=False)
    except Exception as exc:
        log(f"progress post failed (continuing) job={job_id}: {exc}")


def post_progress_terminal(job_id: str, payload: dict) -> None:
    """Best-effort terminal callback; logs if exhausted but does not re-raise to callers that must not fail."""
    try:
        post_progress(job_id, payload, must_succeed=True)
    except Exception as exc:
        log(f"progress terminal post failed (job may already be DONE in DB) job={job_id}: {exc}")


def release_job_claim(conn, job_id: str) -> None:
    from clips_worker.job_contract import requeue_job_immediate

    with conn.cursor(cursor_factory=RealDictCursor) as cur:
        cur.execute('SELECT * FROM clip_jobs WHERE id=%s', (job_id,))
        row = cur.fetchone()
    if row:
        requeue_job_immediate(conn, dict(row), note="Drain release")


def claim_job(conn) -> dict | None:
    from clips_worker.worker_identity import worker_instance_id

    worker_id = worker_instance_id()
    with conn.cursor(cursor_factory=RealDictCursor) as cur:
        cur.execute(
            f"""
            UPDATE clip_jobs
            SET status = 'RUNNING',
                "lockedBy" = %s,
                "lockedAt" = NOW(),
                attempts = attempts + 1
            WHERE id = (
              SELECT id FROM clip_jobs
              WHERE status = 'QUEUED'
                AND type IN ({lane_types_sql_in()})
                AND "runAfter" <= (NOW() AT TIME ZONE 'UTC')
                AND (
                  type <> 'STREAM_ANALYZE'
                  OR NOT EXISTS (
                    SELECT 1 FROM clip_jobs r
                    JOIN clip_projects p ON p.id = r."projectId"
                    WHERE r.status = 'RUNNING' AND r.type = 'STREAM_ANALYZE'
                      AND p."workspaceId" = (
                        SELECT p2."workspaceId" FROM clip_projects p2 WHERE p2.id = clip_jobs."projectId"
                      )
                  )
                )
              ORDER BY priority DESC,
                (type = 'RENDER_CLIP') DESC,
                (
                  SELECT COUNT(*)::int FROM clip_jobs j3
                  JOIN clip_projects p3 ON p3.id = j3."projectId"
                  JOIN clip_projects pj ON pj.id = clip_jobs."projectId"
                  WHERE j3.status = 'QUEUED'
                    AND p3."createdById" = pj."createdById"
                    AND j3."createdAt" <= clip_jobs."createdAt"
                ) ASC,
                "runAfter" ASC,
                "createdAt" ASC
              FOR UPDATE SKIP LOCKED
              LIMIT 1
            )
            RETURNING *
            """,
            (worker_id,),
        )
        row = cur.fetchone()
    conn.commit()
    return dict(row) if row else None


def load_project(conn, project_id: str) -> dict:
    with conn.cursor(cursor_factory=RealDictCursor) as cur:
        cur.execute(
            """
            SELECT p.*, u.key AS source_key, u.filename
            FROM clip_projects p
            LEFT JOIN clip_uploads u ON u.id = p."uploadId"
            WHERE p.id = %s
            """,
            (project_id,),
        )
        row = cur.fetchone()
    if not row:
        raise RuntimeError("project missing")
    return dict(row)


from clips_worker.process_helpers import is_captions_only_project, job_payload, resolve_transcript_for_job


def process_job(conn, job: dict) -> None:
    from clips_worker.stage_log import bind_stage_context, stage_event, stage_span

    bind_stage_context(project_id=str(job["projectId"]), job_id=str(job["id"]))
    with stage_span("project_load"):
        project = load_project(conn, job["projectId"])
    captions_only = is_captions_only_project(project)
    if project.get("status") == "CANCELED":
        post_progress(job["id"], {"jobStatus": "FAILED", "error": "canceled"})
        return

    key = project["source_key"]
    if not key:
        raise RuntimeError("missing source key")

    payload = job_payload(job)
    words = resolve_transcript_for_job(project, payload)

    if captions_only:
        stage_event("captions_ingest", "begin", project_id=project["id"], job_id=job["id"], mode="transcribe_only")
    if str(job.get("type") or "") == "PROCESS_PROJECT" and not captions_only:
        from clips_worker.gpu.render_warmup import schedule_modal_warmup_background

        schedule_modal_warmup_background()
    log(f"processing job={job['id']} project={project['id']}")
    post_progress(
        job["id"],
        {"projectStatus": "PREPARING", "stage": "preparing", "progress": 2, "jobStatus": "RUNNING"},
    )

    with tempfile.TemporaryDirectory() as td:
        td_path = Path(td)
        src = td_path / "source.mp4"
        if payload.get("blank") is True and not captions_only:
            # G1b3: blank project — black, silent canvas; no download, no transcription, no credits.
            from clips_worker.blank_project import prepare_blank_source
            from clips_worker.byo_clip_job import finalize_byo_clip

            prepare_blank_source(conn, project, payload, src)
            finalize_byo_clip(conn, job, project, [], src, post_progress)
            log(f"finished blank job={job['id']}")
            return
        with stage_span("source_download", heartbeat=True):
            download_object(key, src)
        post_progress(job["id"], {"projectStatus": "PREPARING", "stage": "preparing", "progress": 8})

        if captions_only:
            with stage_span("captions_source_probe"):
                _ = probe_duration(src)
        else:
            _ = probe_duration(src)
        audio_wav = td_path / "audio.wav"
        if not captions_only and payload.get('agentOnly') is not True and not (payload.get("byo") is True and words):
            extract_wav_for_picker(src, audio_wav)
        elif payload.get("byo") is True and words:
            print(f"[clipper:fullvideo] step=skip_audio_extract project={project['id']} cachedWords={len(words)}", flush=True)
        byo_job = payload.get("byo") is True
        if words:
            log(f"resume: skipping transcribe ({len(words)} words on project)")
            print(
                f"[clipper:transcribe] project={project['id']} skipped=true words={len(words)}",
                flush=True,
            )
            stage_event("transcribe", "skipped", project_id=project["id"], job_id=job["id"], transcriptWords=len(words))
            resume_progress = {
                "projectStatus": "PREPARING" if payload.get("preseededFullVideo") else ("TRANSCRIBING" if (byo_job or captions_only) else "FINDING_CLIPS"),
                "stage": "assets" if payload.get("preseededFullVideo") else ("transcribing" if (byo_job or captions_only) else "finding_clips"),
                "progress": 45,
                "transcriptWords": words,
                "jobStatus": "RUNNING",
            }
            post_progress(job["id"], resume_progress)
        else:
            post_progress(
                job["id"],
                {"projectStatus": "TRANSCRIBING", "stage": "transcribing", "progress": 12, "jobStatus": "RUNNING"},
            )

            model = os.environ.get("ASR_MODEL", "small.en")
            with stage_span("transcribe", heartbeat=True, model=model):
                words, tx_meta = transcribe_video_file(conn, project, src, model=model)
            print(
                f"[clipper:transcribe] project={project['id']} words={len(words)} "
                f"engine={getattr(tx_meta, 'transcription_engine', 'unknown')}",
                flush=True,
            )
            stage_event(
                "transcribe",
                "done",
                project_id=project["id"],
                job_id=job["id"],
                transcriptWords=len(words),
                engine=getattr(tx_meta, "transcription_engine", "unknown"),
            )

            post_progress(
                job["id"],
                {
                    "projectStatus": "TRANSCRIBING",
                    "stage": "transcribing",
                    "progress": 45,
                    "transcriptWords": words,
                    "jobStatus": "RUNNING",
                    **tx_meta.as_progress_fields(),
                },
            )

        if captions_only:
            # Persist the transcript, project terminal state and completed job in
            # one SQL transaction BEFORE the HTTP callback. This remains READY even
            # if web deploys interrupt a callback; never fall through to a picker.
            with stage_span("captions_ready_commit"):
                with conn.cursor() as cur:
                    cur.execute(
                        """UPDATE clip_projects
                           SET status='READY', stage='ready', progress=100,
                               error=NULL, "transcriptWords"=%s::jsonb,
                               "updatedAt"=NOW()
                           WHERE id=%s AND status <> 'CANCELED'
                           RETURNING id""",
                        (json.dumps(words), project["id"]),
                    )
                    marked_ready = cur.fetchone() is not None
                _mark_job_done(conn, job["id"])
            if not marked_ready:
                stage_event("captions_ingest", "canceled", transcriptWords=len(words))
                return
            stage_event("captions_ingest", "ready", transcriptWords=len(words))
            with stage_span("captions_ready_callback"):
                post_progress_terminal(job["id"], {
                    "projectStatus": "READY", "stage": "ready", "progress": 100,
                    "transcriptWords": words, "jobStatus": "DONE", "error": None,
                })
            log(f"finished captions-only job={job['id']} project={project['id']} words={len(words)}")
            return

        if payload.get('agentOnly') is True:
            # Do not mark READY here. READY-with-0-clips is what made the UI say
            # "finished, no clips" while the unified agent run was still going
            # (proj_f32e136d, 2026-11-10). Leave FINDING_CLIPS so the progress
            # hook can start clip_unified_v1 and the UI stays in progress until
            # that run is terminal.
            with conn.cursor() as cur:
                cur.execute(
                    """UPDATE clip_projects
                       SET status='FINDING_CLIPS', stage='finding_clips', progress=50,
                           "updatedAt"=NOW()
                       WHERE id=%s""",
                    (project["id"],),
                )
            # Commit project + job terminal state BEFORE the HTTP callback (same
            # pattern as captions-only above). The web progress handler updates the
            # same clip_projects row; holding the row lock while waiting on it was
            # the worker<->web deadlock (job_b10ed571, 2026-11-10).
            _mark_job_done(conn, job['id'])
            post_progress(job['id'], {
                'projectStatus': 'FINDING_CLIPS', 'stage': 'finding_clips', 'progress': 50,
                'transcriptWords': words, 'jobStatus': 'DONE', 'error': None,
            })
            log(f"finished agent-only job={job['id']} (classic picker skipped; awaiting unified run)")
            return

        if byo_job:
            from clips_worker.byo_clip_job import finalize_byo_clip

            finalize_byo_clip(conn, job, project, words, src, post_progress)
            log(f"finished byo job={job['id']}")
            return

        run_m4_pipeline(
            conn,
            job["id"],
            project,
            words,
            key,
            post_progress,
            job=job,
            local_src=src,
            local_audio_wav=audio_wav,
        )
    log(f"finished job={job['id']}")


def _mark_job_done(conn, job_id: str) -> None:
    with conn.cursor() as cur:
        cur.execute(
            'UPDATE clip_jobs SET status = %s, "finishedAt" = NOW(), error = NULL WHERE id = %s',
            ("DONE", job_id),
        )
    conn.commit()


def handle_render_clip(conn, job: dict) -> None:
    run_render_clip_job(conn, job, post_progress)


def handle_replace_clip(conn, job: dict) -> None:
    from clips_worker.replace_clip_job import run_replace_clip_job

    run_replace_clip_job(conn, job, post_progress)
    _mark_job_done(conn, job["id"])


def handle_thumbnail(conn, job: dict) -> None:
    from clips_worker.thumbnail_job import run_thumbnail_job

    run_thumbnail_job(conn, job, post_progress)
    _mark_job_done(conn, job["id"])

def handle_card_thumbnail(conn, job: dict) -> None:
    from clips_worker.card_thumbnail_job import run_card_thumbnail_job

    run_card_thumbnail_job(conn, job)
    _mark_job_done(conn, job["id"])


def handle_dub(conn, job: dict) -> None:
    from clips_worker.dub_job import run_dub_job

    run_dub_job(conn, job, post_progress)
    _mark_job_done(conn, job["id"])


def handle_music(conn, job: dict) -> None:
    from clips_worker.music_job import run_music_job

    run_music_job(conn, job, post_progress)
    _mark_job_done(conn, job["id"])


def handle_studio_sound(conn, job: dict) -> None:
    from clips_worker.studio_sound_job import run_studio_sound_job

    run_studio_sound_job(conn, job, post_progress)
    _mark_job_done(conn, job["id"])


def handle_reframe_crop(conn, job: dict) -> None:
    from clips_worker.reframe_crop import run_reframe_crop_job

    run_reframe_crop_job(conn, job)
    post_progress(job["id"], {"jobStatus": "DONE"})


def handle_stream_import(conn, job: dict) -> None:
    from clips_worker.streamer.import_job import run_stream_import_job

    run_stream_import_job(conn, job, post_progress_resilient)
    _mark_job_done(conn, job["id"])


def handle_stream_agent_prepare(conn, job: dict) -> None:
    from clips_worker.streamer.agent_prepare_job import run_stream_agent_prepare_job
    run_stream_agent_prepare_job(conn, job, post_progress_resilient)
    _mark_job_done(conn, job["id"])


def handle_stream_agent_batch(conn, job: dict) -> None:
    from clips_worker.streamer.agent_batch_job import handle_stream_agent_batch as advance
    advance(conn, job)


def handle_stream_analyze(conn, job: dict) -> None:
    from clips_worker.streamer.analyze_job import run_stream_analyze_job

    run_stream_analyze_job(conn, job, post_progress_resilient)
    _mark_job_done(conn, job["id"])


def handle_stream_render(conn, job: dict) -> None:
    from clips_worker.decision_log import bind_decision_log, flush_decision_log, unbind_decision_log
    from clips_worker.streamer.render_job import run_stream_render_job

    bind_decision_log(conn, str(job.get("id") or ""))
    try:
        run_stream_render_job(conn, job, post_progress)
    finally:
        flush_decision_log(force=True)
        unbind_decision_log()
    _mark_job_done(conn, job["id"])


def handle_stream_relayout(conn, job: dict) -> None:
    from clips_worker.decision_log import bind_decision_log, flush_decision_log, unbind_decision_log
    from clips_worker.streamer.relayout_job import run_stream_relayout_job

    bind_decision_log(conn, str(job.get("id") or ""))
    try:
        run_stream_relayout_job(conn, job, post_progress)
    finally:
        flush_decision_log(force=True)
        unbind_decision_log()
    _mark_job_done(conn, job["id"])


def handle_stream_cleanup(conn, job: dict) -> None:
    from clips_worker.decision_log import bind_decision_log, flush_decision_log, unbind_decision_log
    from clips_worker.streamer.cleanup_job import run_stream_cleanup_job

    bind_decision_log(conn, str(job.get("id") or ""))
    try:
        run_stream_cleanup_job(conn, job, post_progress)
    finally:
        flush_decision_log(force=True)
        unbind_decision_log()
    _mark_job_done(conn, job["id"])


def handle_stream_montage(conn, job: dict) -> None:
    from clips_worker.streamer.montage_job import run_stream_montage_job

    run_stream_montage_job(conn, job, post_progress)
    _mark_job_done(conn, job["id"])


def handle_stream_autopull(conn, job: dict) -> None:
    from clips_worker.streamer.autopull_job import run_stream_autopull_job

    run_stream_autopull_job(conn, job, post_progress)
    _mark_job_done(conn, job["id"])


def handle_import_url(conn, job: dict) -> None:
    from clips_worker.import_url import run_import_url_job

    project = load_project(conn, job["projectId"])
    run_import_url_job(conn, job, project, post_progress)
    _mark_job_done(conn, job["id"])


def handle_find_clips_entry(conn, job: dict) -> None:
    from clips_worker.find_clips_job import handle_find_clips

    handle_find_clips(conn, job)


def handle_bg_matte_preview(conn, job: dict) -> None:
    from clips_worker.bg_matte_preview_job import run_bg_matte_preview_job

    run_bg_matte_preview_job(conn, job, post_progress_resilient)
    _mark_job_done(conn, job["id"])


DISPATCH: dict[str, object] = {
    "IMPORT_URL": handle_import_url,
    "STREAM_IMPORT": handle_stream_import,
    "STREAM_AGENT_PREPARE": handle_stream_agent_prepare,
    "STREAM_AGENT_BATCH": handle_stream_agent_batch,
    "STREAM_ANALYZE": handle_stream_analyze,
    "STREAM_RENDER": handle_stream_render,
    "STREAM_RELAYOUT": handle_stream_relayout,
    "STREAM_CLEANUP": handle_stream_cleanup,
    "STREAM_MONTAGE": handle_stream_montage,
    "STREAM_AUTOPULL": handle_stream_autopull,
    "FIND_CLIPS": handle_find_clips_entry,
    "PROCESS_PROJECT": process_job,
    "REPLACE_CLIP": handle_replace_clip,
    "RENDER_CLIP": handle_render_clip,
    "BG_MATTE_PREVIEW": handle_bg_matte_preview,
    "REFRAME_CROP": handle_reframe_crop,
    "MUSIC": handle_music,
    "STUDIO_SOUND": handle_studio_sound,
    "THUMBNAIL": handle_thumbnail,
    "CARD_THUMBNAIL": handle_card_thumbnail,
    "DUB": handle_dub,
}

from clips_worker.script_composition_render import run_script_composition_render_job  # noqa: E402


def handle_script_composition_render(conn, job: dict) -> None:
    def progress(job_id: str, payload: dict) -> None:
        terminal = payload.get("jobStatus") in ("DONE", "FAILED")
        if terminal:
            post_progress_terminal(job_id, payload)
        else:
            post_progress_resilient(job_id, payload)

    run_script_composition_render_job(conn, job, progress)


DISPATCH["RENDER_SCRIPT_COMPOSITION"] = handle_script_composition_render


def handle_t2v_assemble(conn, job: dict) -> None:
    from clips_worker.t2v.job import run_t2v_assemble_job

    def progress(job_id: str, payload: dict) -> None:
        terminal = payload.get("jobStatus") in ("DONE", "FAILED")
        if terminal:
            post_progress_terminal(job_id, payload)
        else:
            post_progress_resilient(job_id, payload)

    run_t2v_assemble_job(conn, job, progress)


DISPATCH["T2V_ASSEMBLE"] = handle_t2v_assemble


def handle_t2v_verify_stock(conn, job: dict) -> None:
    """Prompt-to-Video: single-pass, visual-only Gemini check of stock candidates (marks job DONE)."""
    from clips_worker.t2v.verify_stock import run_t2v_verify_stock_job

    run_t2v_verify_stock_job(conn, job)


DISPATCH["T2V_VERIFY_STOCK"] = handle_t2v_verify_stock


def handle_media_sync(conn, job: dict) -> None:
    """E5: audio-sync an uploaded angle to the project's main source."""
    from clips_worker.media_sync_job import run_media_sync_job

    run_media_sync_job(conn, job)
    _mark_job_done(conn, job["id"])


DISPATCH["MEDIA_SYNC"] = handle_media_sync


def handle_media_transcribe(conn, job: dict) -> None:
    """E5b: on-demand transcript of an uploaded clip / Rooms take (cost accepted in the editor)."""
    from clips_worker.media_transcribe_job import run_media_transcribe_job

    run_media_transcribe_job(conn, job)
    _mark_job_done(conn, job["id"])


DISPATCH["MEDIA_TRANSCRIBE"] = handle_media_transcribe


def handle_producer_transcribe(conn, job: dict) -> None:
    from clips_worker.producer_transcribe_job import run_producer_transcribe_job
    run_producer_transcribe_job(conn, job)
    _mark_job_done(conn, job["id"])


DISPATCH["PRODUCER_TRANSCRIBE"] = handle_producer_transcribe


def _t2v_m9_progress_wrapper(run_fn):
    def handler(conn, job: dict) -> None:
        def progress(job_id: str, payload: dict) -> None:
            terminal = payload.get("jobStatus") in ("DONE", "FAILED")
            if terminal:
                post_progress_terminal(job_id, payload)
            else:
                post_progress_resilient(job_id, payload)

        run_fn(conn, job, progress)

    return handler


def handle_t2v_extract_deck(conn, job: dict) -> None:
    from clips_worker.t2v.m9_jobs import run_t2v_extract_deck_job

    _t2v_m9_progress_wrapper(run_t2v_extract_deck_job)(conn, job)


def handle_t2v_voice_clone(conn, job: dict) -> None:
    from clips_worker.t2v.m9_jobs import run_t2v_voice_clone_job

    _t2v_m9_progress_wrapper(run_t2v_voice_clone_job)(conn, job)


def handle_t2v_scene_ai_image(conn, job: dict) -> None:
    from clips_worker.t2v.m9_jobs import run_t2v_scene_ai_image_job

    _t2v_m9_progress_wrapper(run_t2v_scene_ai_image_job)(conn, job)


def handle_t2v_scene_ai_video(conn, job: dict) -> None:
    from clips_worker.t2v.m9_jobs import run_t2v_scene_ai_video_job

    _t2v_m9_progress_wrapper(run_t2v_scene_ai_video_job)(conn, job)


DISPATCH["T2V_EXTRACT_DECK"] = handle_t2v_extract_deck
DISPATCH["T2V_VOICE_CLONE"] = handle_t2v_voice_clone
DISPATCH["T2V_SCENE_AI_IMAGE"] = handle_t2v_scene_ai_image
DISPATCH["T2V_SCENE_AI_VIDEO"] = handle_t2v_scene_ai_video

bind_ai_producer_agent_dispatch(DISPATCH)

# B2: reserve the new ad-studio job type in the normal clips-worker dispatch.
# B3 will enqueue AD_STUDIO_RUN only after a real clip project exists.
def handle_ad_studio_run(conn, job: dict) -> None:
    from clips_worker.ad_studio.job import run_ad_studio_job

    log(f"[ad-studio:worker] dispatch_begin job={job['id']}")
    run_ad_studio_job(conn, job)
    _mark_job_done(conn, job["id"])
    log(f"[ad-studio:worker] dispatch_complete job={job['id']}")


DISPATCH["AD_STUDIO_RUN"] = handle_ad_studio_run
log("[ad-studio:worker] dispatch_registered type=AD_STUDIO_RUN")


# Motion Studio (documentaries): new job types; handlers own their job status (maxAttempts=1, no retry).
def handle_motion_studio(conn, job: dict) -> None:
    from clips_worker.motion_studio.pipeline.jobs import handle

    handle(conn, job)


for _ms_type in ("DOC_PLAN", "DOC_PRODUCE", "MGD_RENDER_SEGMENT", "DOC_ASSEMBLE"):
    DISPATCH[_ms_type] = handle_motion_studio
log("[motion-studio:worker] dispatch_registered types=DOC_PLAN,DOC_PRODUCE,MGD_RENDER_SEGMENT,DOC_ASSEMBLE")



def _enable_t2v_info_logs() -> None:
    """Emit INFO from clips_worker.t2v.* (verify/assemble diagnostics, no URLs) to stdout.

    The worker has no root logging config, so log.info() lines were dropped in prod. Scoped to the
    T2V package on purpose: enabling root INFO would surface third-party loggers that can include URLs.
    """
    import logging

    t2v_log = logging.getLogger("clips_worker.t2v")
    if any(getattr(h, "_transovo_t2v", False) for h in t2v_log.handlers):
        return
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(logging.Formatter("%(message)s"))
    handler._transovo_t2v = True  # type: ignore[attr-defined]
    t2v_log.addHandler(handler)
    t2v_log.setLevel(logging.INFO)
    t2v_log.propagate = False


def main() -> None:
    _enable_t2v_info_logs()
    from clips_worker.startup_check import validate_worker_env
    from clips_worker.worker_drain import drain_requested, install_drain_handlers

    validate_worker_env()
    install_drain_handlers()
    dsn = env("DATABASE_URL")
    host = db_host_label(dsn)
    from clips_worker.worker_identity import worker_instance_id

    from clips_worker.build_info import clips_worker_git_sha_short

    log(
        f"clips-worker starting worker_id={os.environ.get('WORKER_ID', 'worker-1')} "
        f"instance={worker_instance_id()} lane={worker_lane()} "
        f"git_sha={clips_worker_git_sha_short(12)} db={host}"
    )
    log_models()
    log_export_sfx_assets()
    log_picker_config()
    if worker_lane() == "stream":
        from clips_worker.streamer.disk_guard import ensure_streamer_scratch_dir

        scratch_path = ensure_streamer_scratch_dir()
        log(f"streamer scratch ready path={scratch_path}")
    try:
        boot_conn = psycopg2.connect(dsn)
        try:
            with boot_conn as conn:
                from clips_worker.boot_recovery import requeue_running_lane_jobs_on_boot

                requeue_running_lane_jobs_on_boot(conn)
                queued = count_queued_jobs(conn)
                log(f"connected to db host={host} queued_jobs={queued}")
        finally:
            # E6: never hand an open libpq socket to forked job slots.
            boot_conn.close()
    except Exception as exc:
        log(f"FATAL database startup failed: {exc}")
        traceback.print_exc()
        sys.exit(1)

    from clips_worker.worker_slots import maybe_run_slots

    # E6: boot recovery ran once above (parent instance); each slot polls with its own instance id.
    maybe_run_slots(lambda: _poll_loop(dsn), worker_instance_id())


def _poll_loop(dsn: str) -> None:
    from clips_worker.worker_drain import drain_requested

    idle_polls = 0
    poll_error_streak = 0
    last_poll_error: str | None = None
    while True:
        try:
            if drain_requested():
                log("[clipper:worker] drain complete — exiting")
                return
            with psycopg2.connect(dsn) as conn:
                from clips_worker.job_lock import requeue_stale_running_jobs, run_job_with_lock_heartbeat

                requeue_stale_running_jobs(conn)
                poll_error_streak = 0
                last_poll_error = None
                if drain_requested():
                    log("[clipper:worker] drain complete — exiting")
                    return
                job = claim_job(conn)
                if job:
                    from clips_worker.job_contract import stream_job_needs_disk_guard

                    if stream_job_needs_disk_guard(job.get("type") or ""):
                        from clips_worker.streamer.disk_guard import disk_guard_blocks_new_stream_work

                        try:
                            blocked = disk_guard_blocks_new_stream_work()
                        except Exception as guard_exc:
                            log(f"disk_guard check failed (continuing): {guard_exc}")
                            blocked = False
                        if blocked:
                            from clips_worker.job_contract import defer_job_for_disk_pressure

                            defer_job_for_disk_pressure(conn, job)
                            job = None
                if not job:
                    idle_polls += 1
                    if worker_lane() == "stream" and idle_polls % 60 == 1:
                        try:
                            from clips_worker.streamer.maintenance import maybe_run_streamer_maintenance

                            maybe_run_streamer_maintenance(conn)
                        except Exception as maint_exc:
                            log(f"streamer maintenance failed: {maint_exc}")
                    if idle_polls % 30 == 1:
                        try:
                            n = count_queued_jobs(conn)
                            log(f"poll idle queued_jobs={n}")
                        except Exception as poll_exc:
                            log(f"poll count failed: {poll_exc}")
                    time.sleep(2)
                    continue
                idle_polls = 0
                log(f"claimed job={job['id']} type={job.get('type')} lane={worker_lane()}")
                from clips_worker.ai_producer_agent.feature_gate import (
                    AI_PRODUCER_AGENT_JOB_TYPES,
                    ai_producer_agent_enabled,
                )
                from clips_worker.t2v.feature_gate import T2V_JOB_TYPES, ai_video_enabled

                job_type = job.get("type") or ""
                if job_type in AI_PRODUCER_AGENT_JOB_TYPES and not ai_producer_agent_enabled():
                    from clips_worker.job_contract import fail_job

                    msg = "ai_producer_agent_disabled"
                    log(f"[ai-producer-agent:feature-gate] refusing job id={job['id']} type={job_type}")
                    fail_job(conn, job, msg, post_progress_fn=post_progress)
                    continue
                if job_type in T2V_JOB_TYPES and not ai_video_enabled():
                    from clips_worker.job_contract import fail_job

                    msg = "ai_video_disabled"
                    log(f"[t2v:feature-gate] refusing job id={job['id']} type={job_type}")
                    fail_job(conn, job, msg, post_progress_fn=post_progress)
                    continue
                handler = DISPATCH.get(job_type)
                if not handler:
                    from clips_worker.job_contract import fail_job

                    fail_job(conn, job, f"unknown job type {job_type}", post_progress_fn=post_progress)
                    continue
                try:
                    run_job_with_lock_heartbeat(dsn, conn, job, handler, post_progress_fn=post_progress)
                except Exception as drain_exc:
                    if type(drain_exc).__name__ != "WorkerDrainExit":
                        raise
                    log(f"job {job['id']} paused for drain: {drain_exc}")
                    from clips_worker.job_contract import requeue_job_immediate

                    requeue_job_immediate(conn, job, note="Drain release")
                    log("[clipper:worker] drain complete — exiting")
                    return
        except Exception as exc:
            msg = str(exc)
            log(f"worker loop error: {exc}")
            traceback.print_exc()
            if msg == last_poll_error:
                poll_error_streak += 1
            else:
                poll_error_streak = 1
                last_poll_error = msg
            if poll_error_streak >= 5:
                log(f"FATAL: poll loop failed {poll_error_streak} times with same error: {msg}")
                sys.exit(1)
            time.sleep(5)


if __name__ == "__main__":
    main()
