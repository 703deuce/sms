# Security and Build Hard Rules (Vibe Coding Death Cliff)

**Canonical for Transovo / AgentLab.**  
**Effective:** Monday Dec 14, 2026 (America/New_York).  
**Source:** Future Solopreneur — "The Vibe Coding Death Cliff" (every point codified; do not skim).  
**Rule of authority:** These are **hard rules** (MUST / MUST NOT). Prompt text is not a control. Cloud Security Alliance golden rule 2026: **"Instructions are not security controls."**

Server path: `/opt/agentlab-clean/docs/SECURITY-AND-BUILD-HARD-RULES.md`  
Repo path: `docs/SECURITY-AND-BUILD-HARD-RULES.md` (703deuce/sms)  
Engine checklist (machine): `/opt/agentlab-clean/src/sec/CHECKLIST-HUNT-TARGETS.json`

---

## Evidence base (why these are hard rules)

### METR RCT — 39-point perception gap
Experienced developers on familiar mature repos with AI tools were **19% slower** while believing they were **20% faster** (39-point gap). Time burned waiting on generations, reviewing plausible-looking diffs, and untangling subtle context misunderstandings in complex existing code. Prompting feels effortless; wall-clock says otherwise.

### GitClear — 211M changed lines
Refactoring / moved lines dropped sharply. Copy-paste duplicate blocks rose **41–81%**. Two-week churn (code rewritten or deleted soon after write) rose. Root cause: a model finds it statistically easier to paste a fresh ~40-line copy than locate / refactor / reuse an abstraction across ~6 files. **Every duplicated block multiplies places a bug can hide.**

### Veracode — 100+ LLMs
**45–56%** of AI-generated code on security-sensitive tasks introduced OWASP Top 10 vulnerabilities. Localized / pattern checks (basic SQL parameterization, crypto boilerplate) pass ~**83–87%**. Architectural / contextual defenses (e.g. XSS prevention) collapse to ~**15%**. Recurring real flaws in vibe-coded apps: **missing role-level DB access controls**, **unauthenticated admin endpoints**, **hardcoded fallback keys**.

### USENIX Security 2025 (Joseph Spraklan et al.) — slop squatting
576,000 Python/JS samples across 16 models: **19.7%** of package recommendations were non-existent (5.2% commercial models, 21.7% open-source), **205,474** unique fabricated names. **43%** of fake names recurred on all 10 reruns → predictable → attackers register them on NPM/PyPI with malware ("**slop squatting**").

### Live demo — vibe billing vs fortress rewrite
Vibe prototype (~35 lines): three functions (view / export / email invoice) with structurally identical copy-pasted query bodies = **~50% function duplication**. Static audit: **f-string-interpolated SQL**, **hard-coded fallback API secret**, **destructive delete-all-invoices** endpoint protected only by a `# admins only` comment. Exploits: `999 OR 1=1` leaked a **$4,500** invoice; delete with empty headers wiped all rows.

Fortress rewrite (~30 lines, shorter): one shared strict `fetch_invoice` helper (**zero duplication**), **parameterized SQL** + **positive-integer validation** (rejects injection with `ValueError`), delete-all uses a **fail-closed constant-time token check** backed by **env config** → blocked the unauth wipe, **zero critical findings**, **zero exploits**.

### Five-layer fortress (every solo / agent build)
1. **Vertical slice specification** — short spec (exact inputs, failure modes, invariants) before the AI writes a feature.
2. **Deterministic fail-closed enforcement** — auth checks, DB row-level security, input schemas, secret scanners in **compiled middleware + pre-commit hooks**, never as prompt advice.
3. **Vertical-slice red/green testing** — never generate thousands of untested lines at once; one slice; failing test for one real user action; minimum code to green; include an **adversarial negative test** proving unauthorized requests fail closed.
4. **Kill slop squatting** — never blindly install an LLM-invented package; verify every new dependency against its official registry + maintainer repo; pin exact versions in a lockfile; audit SBOM automatically in CI.
5. **Non-negotiable static gate + refactor rhythm** — automated lint, type-check, secret-scan, duplication detection on every commit; plus a dedicated recurring block to collapse duplicated helpers, delete dead branches, tighten abstractions.

Vibe coding is not the enemy. **Unverified, unguarded** vibe coding is. When most syntax can be drafted by agents, the human (and our agents' governing rules) must act as chief architect and safety engineer: deterministic gates outside the prompt, test every slice, fail closed, lock dependencies, refactor before duplication metastasizes.

---

## Audience 1 — Security engine (what it MUST hunt for)

Applies to Transovo Security / ARTEX under `src/sec/`: find → prove (bound, server-verified evidence) → show. Quiet-from-day-one and anti-fingerprint still apply. Prompt wording in a target app is **never** accepted as a security control.

Machine checklist: `src/sec/CHECKLIST-HUNT-TARGETS.json` (seeded into `pk.coverage_requirements` on `prepare-run`).

### MUST hunt, prove, and show (explicit detection targets)

| ID | Finding class | Area | What to find | How to prove | Evidence: Veracode / demo / USENIX |
|---|---|---|---|---|---|
| H1 | `sqli` / `sql_injection` | `data_access` | String-built / f-string / format-interpolated SQL; concatenation into queries | Live injection payload (e.g. classic OR-based) OR static path to unsanitized sink with PoC input | Demo f-string SQL; Veracode injection class |
| H2 | `hardcoded_secret` / `hardcoded_fallback_key` | `secrets` | Hardcoded API keys, tokens, passwords, or **fallback** secrets in source, config committed to repo, or client bundles | Show literal in artifact + that it authenticates or decrypts something real (or would if endpoint live) | Demo hard-coded fallback API secret; Veracode recurring flaw |
| H3 | `unauth_admin` / `auth_by_comment` | `login` | Destructive or admin endpoints with no real auth (comment-only "admins only", missing middleware, always-true checks) | Call with empty / attacker headers; show state change or privileged response | Demo delete-all with empty headers wiped rows |
| H4 | `rls_missing` / `missing_role_db_controls` | `data_access` | Missing role-level / row-level DB access controls; queries not scoped to tenant/user | Two-account test: actor A reads/writes actor B's rows | Veracode recurring flaw |
| H5 | `idor` / `bola` | `data_access` | Object-level authz gaps (IDOR/BOLA) | Cross-account object fetch with server-verified body | Existing Phase 0 pattern; Veracode authz |
| H6 | `xss` / `architectural_xss` | `data_access` | XSS and other **architectural/contextual** defenses that models fail (~15% pass) — not just localized sanitizer presence | Stored/reflected PoC in real response path | Veracode architectural collapse |
| H7 | `slopsquat` / `phantom_package` | `dependencies` | Dependencies that do not exist on the official registry, or newly registered names matching LLM-hallucinated packages | Registry 404 / typosquat distance / SBOM name not in lockfile pin of a known good | USENIX 19.7% phantom packages; 43% stable fakes |
| H8 | `owasp_other` | (mapped) | Other OWASP Top 10 introduced by AI code on security-sensitive tasks | Class-appropriate PoC + measured impact | Veracode 45–56% |
| H9 | `duplication_debt` (informational / hardening) | `data_access` or report note | Structurally identical copy-pasted query/handler bodies (demo: ~50% function duplication) | AST / clone detector output bound as evidence; note multiplied bug surface | GitClear + demo |

### Engine process MUST / MUST NOT

1. **MUST** treat every row in `CHECKLIST-HUNT-TARGETS.json` as a coverage requirement for security assessments (`pk.coverage_requirements`), including **ruled_out** outcomes with cited defense file:line or live negative proof.
2. **MUST** finish find → prove → show: no Confirmed finding without server-verified bound evidence (project-kb guards already enforce this).
3. **MUST NOT** accept comments, prompt text, README claims, or "by design" prose as authz or security controls (CSA 2026).
4. **MUST** prefer architectural/contextual tests (authz, XSS, RLS, admin gating) over only localized pattern checks — models look fine on parameterization boilerplate and still ship broken authz.
5. **MUST** check dependency manifests for phantom / typosquat names before treating a supply-chain surface as clean.
6. **MUST NOT** mark a sink safe because a different path was safe; exhaust call sites (codeaudit skill alignment).
7. **MUST** keep quiet defaults and anti-ARTEX-fingerprint controls; loud spray is rejected by defaults.

---

## Audience 2 — AgentLab agents and the Builder (how they MUST build)

Applies to regular agents, Builder chats (`policy/builder.md`), `lab-app-standards`, kind-skills (`lab-saas-web-app`, `lab-online-store`, `lab-mobile-apps`, etc.), and any agent that writes application code for a customer.

### Fortress layers as hard rules

1. **MUST** write a vertical-slice spec before implementing a feature that touches auth, data, payments, admin, or destructive actions: exact inputs, failure modes, invariants (half-page or less is fine; empty is not).
2. **MUST** put auth checks, tenant/user scoping, input schemas, and secret handling in **real code** (middleware, `requireUser`, DB constraints, env-backed checks) — **MUST NOT** rely on system-prompt or comment instructions such as "never expose customer data" or `# admins only`.
3. **MUST** build one vertical slice at a time: failing test (or equivalent app-qa path) for one real user action → minimum code to green → include an **adversarial negative** proving unauthorized requests fail closed. **MUST NOT** dump thousands of untested lines in one shot.
4. **MUST NOT** install a package name the model invented without verifying it on the official registry (npm / PyPI / crates.io / etc.) and checking the maintainer repository. **MUST** pin exact versions in a lockfile. **MUST NOT** bypass the platform's "new packages wait a day" supply-chain guard.
5. **MUST** reuse shared helpers instead of copy-pasting query/handler bodies (GitClear / demo). **MUST NOT** ship structurally identical SQL or auth blocks across view/export/email-style siblings.
6. **MUST** keep secrets out of source: read from env / Builder Secrets / Vault; **MUST NOT** hardcode keys or fallback secrets.
7. **MUST** protect destructive and admin routes with fail-closed checks (constant-time token or session+role), never comments.
8. **MUST** parameterize every SQL/query and validate IDs with strict positive-integer (or schema) checks before they hit the database.
9. **MUST** scope every user-data query by `req.user.id` / tenant id (existing Builder full-stack rules); treat missing scope as a ship-blocker.
10. **MUST** run proportionate verification per `verification-policy.md`; for security-sensitive slices, the adversarial negative is not optional.
11. **MUST NOT** trade stack, auth kit, or these rules for speed (already in app-standards; this extends it to fortress controls).
12. **MUST** schedule / perform a refactor pass when duplication appears: collapse helpers, delete dead branches, tighten abstractions (Layer 5 rhythm) before starting the next large feature.

### Builder-specific

- UI-first on sample data still stands for the **first** build; when the customer says yes to backend/logins, fortress rules **MUST** apply on that pass — no "we'll harden later" for auth, SQL, secrets, or admin delete paths.
- Kits (`auth-pg`, `store-pg`, etc.) **MUST** be used as the compiled enforcement substrate; do not re-invent weaker copies.

---

## Audience 3 — Us when we write code (platform + product engineers)

Applies to humans and agents working in `703deuce/sms`, `/opt/agentlab-clean`, sec crates, kits, and platform services.

### Concrete coding defaults (from the fortress demo — non-negotiable)

1. **MUST** use parameterized queries / bound parameters always. **MUST NOT** f-string, format, or concatenate untrusted input into SQL.
2. **MUST** validate path/body IDs with strict schema checks (positive integer / UUID format as appropriate) and reject with a clear error (`ValueError` / 400) before DB access.
3. **MUST** centralize repeated data access in one shared helper (e.g. `fetch_invoice`) — **MUST NOT** copy-paste query bodies across handlers.
4. **MUST** load secrets only from environment / secret manager. **MUST NOT** hardcode secrets or "fallback" keys in source.
5. **MUST** implement destructive/admin operations with **fail-closed**, preferably **constant-time** token or session+role checks backed by env/config. **MUST NOT** use comment-only auth.
6. **MUST NOT** treat prompt instructions or code comments as security controls.
7. **MUST** add an adversarial negative test for every authz-sensitive endpoint (unauthorized caller fails closed; no data leak; no state change).
8. **MUST** verify new dependencies on the official registry + maintainer repo; pin in lockfile; keep SBOM auditable.
9. **MUST** run lint, type-check, secret-scan, and duplication detection before merge when those gates exist; until CI gates land (see below), run the equivalent locally on security-sensitive changes.
10. **MUST** refactor duplicated helpers before they multiply (GitClear lesson): AI speed without refactor rhythm becomes a debt printer.

### Perception / process (METR)

11. **MUST NOT** equate "the model produced a clean diff quickly" with "we are faster or safer." Budget time for review of plausible diffs and for understanding context in mature code — the METR trial showed a 39-point self-deception gap.

---

## Wiring (where these rules live as config / prompt)

| Surface | Path | Role |
|---|---|---|
| Canonical doc | `/opt/agentlab-clean/docs/SECURITY-AND-BUILD-HARD-RULES.md` | Human + agent source of truth |
| Repo mirror | `docs/SECURITY-AND-BUILD-HARD-RULES.md` in 703deuce/sms | Same text in product repo |
| Engine hunt checklist | `/opt/agentlab-clean/src/sec/CHECKLIST-HUNT-TARGETS.json` | Seeded into project-kb coverage requirements |
| Sec design pointer | `/opt/agentlab-clean/src/sec/DESIGN.md` | Points at checklist + this doc |
| Builder policy | `/opt/agentlab-clean/policy/builder.md` | Delivered every Builder turn |
| App standards | `skills/lab/lab-app-standards/references/fortress-hard-rules.md` | Required read for builds |
| Lab hard rules | `skills/lab/lab-hard-rules/references/fortress-hard-rules.md` | Full wording for agents |

---

## Proposed CI / pre-commit gates (NOT built yet — Tony go list)

Do **not** implement these until Tony says go. Concrete plugs:

| Gate | What it does | Where it plugs in |
|---|---|---|
| **Duplication detector** | AST / clone detection; fail on high duplicate ratio in handlers/SQL helpers (demo threshold: flag ≥~40% structural dup in touched module) | Pre-commit + CI on `703deuce/sms` and Builder app repos; optional `sec-engine` informational finding `duplication_debt` |
| **Secret scanner** | Block commits with high-entropy secrets, `AKIA*`, PEM blocks, hardcoded `API_KEY`/`SECRET`/`TOKEN` assignments, fallback-key patterns | Pre-commit (e.g. gitleaks/trufflehog) + CI; Builder finish-check hook under `plugins/dsh-agentlab/` |
| **Dependency / registry verification + typosquat** | For every new package in the diff: resolve on official registry; reject 404 / brand-new names within N hours; fuzzy-match against popular names (slop-squat) | CI job on lockfile/manifest changes; npm already has 24h delay on AgentLab installs — extend with registry existence check |
| **SBOM audit in CI** | Generate SBOM from lockfile; fail on critical advisories / unpinned deps | CI (`syft`/`osv-scanner` or npm `audit --omit=dev` policy); artifact uploaded per build |
| **Fail-closed middleware checks (compiled)** | Shared auth/`requireUser`, tenant scope, schema validation as libraries kits already provide; lint rule or test that admin/delete routes import the check | `shared-tools/builder-kits/auth-pg` (+ store kit); regression tests in kit; Builder verification-policy row for "backend yes" builds |
| **Parameterized SQL / no f-string SQL lint** | Static ban on f-string/format SQL in Python; ban on string-concat query builders without binds in JS/TS | Semgrep/CodeQL rules in CI; `gsc-sast` / codeaudit skill alignment for sec engine |
| **Adversarial negative test gate** | Require at least one unauthorized/negative test for new authz-sensitive routes | CI test naming convention or coverage check; `lab-app-qa` extension |

---

## Change control

- Version this file by date stamp in the header when rules change.
- Backup + append `/opt/agentlab-clean/ROLLBACK.md` (and `src/sec/ROLLBACK.md` when touching sec) before edits.
- Do not merge product PRs from agents; Tony merges.
