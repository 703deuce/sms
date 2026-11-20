# Modal render scripts (current producer path)

These are the Motion Studio producer scripts that submit a finished film to Modal today. They are the current path the self-hosted render worker will replace.

They were copied from the producer box (`/workspace/motion_kit/modal/`) on Nov 20, 2026. `venv/`, the `sms/` checkout, env files, caches, logs and job outputs were left out. Credentials are read from the environment or from mode-600 files at run time; nothing secret belongs in this folder.

Until the self-hosted worker is live, this is what the producer uses: build the bundle, submit once, and stop. Modal renders, runs QA, uploads, publishes and completes. Check status once. Do not watch or poll a running render.

## What each file does

- `make_bundle.py` — Builds and validates `render_bundle_v1.zip` (the composed film page plus the editable package). No network and no credentials. `--validate-only` checks an existing zip. `--check-page` also loads the page in a local headless browser.
- `check_page.mjs` — Used by `make_bundle.py --check-page`. Loads the page the same way the renderer does, seeks the first, middle and last frame, and fails if the page is not self-contained or not ready.
- `submit.sh` — Hands the render to Modal once and exits. Needs the bundle already built. Refuses a second submit unless `FORCE_RESUBMIT=1`. Writes `submit.json`. Production mode: Modal uploads the master and share copies, approves the master, publishes the editable version and completes the job.
- `status.sh` — Prints a redacted job `render-status` once (queued, rendering n/N, QA, uploaded, completed). No polling.
- `render_status.py` — The one `render-status` request used by `status.sh`.
- `reuse.sh` / `reuse_assets.py` — On a Rick-approved retry job for the same project, borrows the earlier job's ready bundle and rendered segments through the job API, before `submit.sh`.
- `lib_env.sh` — Loads job and Modal credentials into the environment. Never prints them.
- `setup.sh` — Makes sure the Modal Python environment and a sparse checkout of the public renderer code exist.
- `patches/publish_editable_remap_live_project.patch` — Historical note: the live-timeline id remap already on master. Not applied by these scripts.

## Environment variables (names only)

Set or loaded at run time. Never commit values.

**Job API (usually loaded by `lib_env.sh` from the job folder's secret files):**

- `MOTION_JOB_ID`
- `MOTION_JOB_URL`
- `MOTION_JOB_TOKEN`

**Modal (usually loaded from `MODAL_ENV_FILE`, or a mode-600 Modal credentials file):**

- `MODAL_ENV_FILE`
- `MODAL_TOKEN_ID`
- `MODAL_TOKEN_SECRET`

**Optional overrides:**

- `MODAL_VENV`, `SMS_DIR` — where the Modal Python environment and the renderer checkout live
- `MOTION_SEGMENT_FRAMES` — segment size; required to match the source job on a retry
- `MOTION_BENCHMARK_ONLY` — `1` for a test that does not approve, publish or complete
- `MODAL_DISABLED` — `1` (or a `.modal_disabled` file next to `submit.sh`) blocks Modal submits
- `FORCE_RESUBMIT`, `DRY_RUN`, `BUNDLE`
- `PUPPETEER_DIR`, `CHROMIUM_BIN` — only for `make_bundle.py --check-page`

`submit.sh` also sets `MOTION_MODE`, `MOTION_BUNDLE_PATH`, `MOTION_BUNDLE_FILENAME` and the Modal estimate variables for the submit helper. Those are not secrets.
