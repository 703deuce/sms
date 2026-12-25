## AgentLab Rust Gateway & Regular Agent Gap Fixes (Dec 25, 2026)

### What changed
1. **Rust gateway service `agent-ember-gw-rs`** (`services/agent-ember-gw-rs/`, deployed on Contabo `77.216.244.28` as `agent-ember-gw.service` listening on `127.0.0.1:6218` and `0.0.0.0:6219` restricted to `77.216.245.0` via peer IP allowlist + UFW + `X-Session-API-Key`):
   - Injects `reasoning.summary = "auto"` on `/v1/responses` and streams live `response.reasoning_summary_text.delta` events on `GET :6219/v1/reasoning/stream/{chat_id}`.
   - Reads `[AGENTLAB_MEDIA:<path>|mime=<mime>]` lines in user turns and injects actual native multimodal parts (`input_image`, `input_video`, `input_audio`, `input_file`, `input_text`) directly into the agent's own Muse Ember 1.1 turn.
   - Serves `POST :6219/v1/explain` (Muse Ember 1.1 plain-English code explainer) and `POST :6219/v1/live-session` (LiveKit room + signed participant JWT using `/opt/agent/secrets/phone.env`, without touching receptionist config or phone numbers).
   - Switched `/opt/agentlab-clean/chats/customers/tony/home/cordis.patch.yml` `llm-pi-ai-ember` `baseURL` from `http://127.0.0.1:6100/v1` to `http://127.0.0.1:6218/v1` (backup at `/opt/agentlab-clean/backups/agent-pass-dec25/tony-cordis.patch.yml`).
2. **Next.js thin proxies & UI fixes** (branch `cursor/menu-agents-back-dec24`, `master` untouched, NOT deployed):
   - Deleted `new-app/lib/server/agent-lab-ember-media.ts` (no Node description-only substitute or Node explain helper).
   - Updated `attachmentNote` in `new-app/lib/server/agent-lab.ts` + `conversations/route.ts` + `conversations/[id]/messages/route.ts` to pass structured `[AGENTLAB_MEDIA:...]` tags for native Rust injection.
   - Converted `/api/agent-lab/explain` and `/api/agent-lab/voice/live-session` into thin proxies to Rust `:6219`.
   - Subscribed `/api/agent-lab/conversations/[id]/live` to Rust `:6219/v1/reasoning/stream/{id}` to stream `event: reasoning` deltas to the right panel.
   - Replaced the `"chat-voice"` fallback in `agent-voice-call-dialog.tsx` with direct `livekit-client` room connection, mic publish, remote audio playback, live captions, and chat continuation (honest error on failure; no fake fallback, no GPT Live).
   - Removed the `120ms` `setInterval` in `takeover-viewer.tsx` (event-driven input flush).
   - Added honest idle states to `LiveScreen` (`agent-lab-extras.tsx`) and `ComputerPage` (`ops/more-pages.tsx`) when nothing is running on the virtual desktop.

### How to roll back
- **Contabo `agent-ember-gw-rs`:**
  ```bash
  ssh root@77.216.244.28 '
    cp /opt/agentlab-clean/backups/agent-pass-dec25/tony-cordis.patch.yml /opt/agentlab-clean/chats/customers/tony/home/cordis.patch.yml
    systemctl disable --now agent-ember-gw.service
    rm -f /etc/systemd/system/agent-ember-gw.service
    systemctl daemon-reload
    ufw delete allow from 77.216.245.0 to any port 6219 proto tcp || true
  '
  ```
- **Next.js repo (`cursor/menu-agents-back-dec24`):**
  ```bash
  cd /workspace/menu-nav-dec24 && git revert HEAD
  ```

---

# AgentLab Agent Page Full Pass Rollback (Fri Dec 25, 2026)

- Branch: `cursor/menu-agents-back-dec24` (master untouched, not pushed)
- Frontend & Next.js route backups: `/workspace/menu-nav-dec24-notes/backup-agent-pass-dec25/`
- Contabo (`77.216.244.28`) Rust backend backups: `/opt/agentlab-clean/backups/agent-pass-dec25/`

## Restore local frontend files
```bash
cd /workspace/menu-nav-dec24
git checkout 9452185cd -- new-app/ services/code-terminal-rs/
rm -f new-app/lib/server/agent-lab-ember-media.ts new-app/app/api/agent-lab/explain/route.ts new-app/app/api/agent-lab/voice/live-session/route.ts
```

## Restore Contabo Rust backend services
```bash
ssh -i ~/.ssh/contabo_ed25519 -o IdentitiesOnly=yes root@77.216.244.28 '
cp /opt/agentlab-clean/backups/agent-pass-dec25/shared-rs-voice-main.rs /opt/agentlab-clean/shared-rs-voice/src/main.rs
cd /opt/agentlab-clean/shared-rs-voice && /root/.cargo/bin/cargo build --release && systemctl restart agent-lab-voice.service
systemctl disable --now agent-lab-terminal.service || true
cp /opt/agentlab-clean/backups/agent-pass-dec25/code-terminal-rs-main.rs /opt/agentlab-clean/scratch/code-terminal-rs/src/main.rs
'
```

---

# Lockfile fix for Coolify web build

Fri Dec 25, 2026, about 7:55 AM ET. Backup of the lockfile and package.json before the fix: `/workspace/menu-nav-dec24-notes/backup-lockfile-dec25/`.

Coolify web deploys 6673 and 6674 failed because `new-app/package.json` lists `@xterm/xterm` 6.0.0 and `@xterm/addon-fit` 0.11.0, and `new-app/pnpm-lock.yaml` did not. To undo only this lockfile change: `git checkout 19f2926de -- new-app/pnpm-lock.yaml`. That puts the failed build back.

# Code Screen Front-End Rollback Guide

Updated Thu Dec 24, 2026 (ET) on local branch `cursor/menu-agents-back-dec24` in `/workspace/menu-nav-dec24`. Nothing has been pushed or deployed, `master` is untouched, and no agent server or Node/Python backend files were modified.

## Backups
- Pre-feature-pass backup: `/workspace/menu-nav-dec24-notes/backup-code-features-dec24/`
- Pre-polish-pass backup (11:11 PM ET): `/workspace/menu-nav-dec24-notes/backup-code-polish-dec24-2315/`

## Roll back polish pass only
```bash
cp /workspace/menu-nav-dec24-notes/backup-code-polish-dec24-2315/code/*.tsx /workspace/menu-nav-dec24/new-app/components/agent-lab/code/
cp /workspace/menu-nav-dec24-notes/backup-code-polish-dec24-2315/code-panel.tsx /workspace/menu-nav-dec24/new-app/components/agent-lab/builder/code-mode/code-panel.tsx
cp /workspace/menu-nav-dec24-notes/backup-code-polish-dec24-2315/agent-lab-chat.tsx /workspace/menu-nav-dec24/new-app/components/agent-lab/agent-lab-chat.tsx
```

## Roll back entire feature pass (back to fix7)
```bash
cp /workspace/menu-nav-dec24-notes/backup-code-features-dec24/code/*.tsx /workspace/menu-nav-dec24/new-app/components/agent-lab/code/
cp /workspace/menu-nav-dec24-notes/backup-code-features-dec24/code-panel.tsx /workspace/menu-nav-dec24/new-app/components/agent-lab/builder/code-mode/code-panel.tsx
cp /workspace/menu-nav-dec24-notes/backup-code-features-dec24/agent-lab-chat.tsx /workspace/menu-nav-dec24/new-app/components/agent-lab/agent-lab-chat.tsx
rm -f /workspace/menu-nav-dec24/new-app/components/agent-lab/code/code-command-palette.tsx /workspace/menu-nav-dec24/new-app/components/agent-lab/code/code-workspace-hub.tsx
```

## Roll back finish pass (started 11:25 PM ET, Dec 24)
Backup of the Code files as they were at 11:25 PM ET: `/workspace/menu-nav-dec24-notes/backup-code-finish-dec24-2325/`
```bash
cp /workspace/menu-nav-dec24-notes/backup-code-finish-dec24-2325/code/*.tsx /workspace/menu-nav-dec24/new-app/components/agent-lab/code/
cp /workspace/menu-nav-dec24-notes/backup-code-finish-dec24-2325/code-panel.tsx /workspace/menu-nav-dec24/new-app/components/agent-lab/builder/code-mode/code-panel.tsx
cp /workspace/menu-nav-dec24-notes/backup-code-finish-dec24-2325/agent-lab-chat.tsx /workspace/menu-nav-dec24/new-app/components/agent-lab/agent-lab-chat.tsx
```

## Roll back finish pass 2 (started 11:36 PM ET, Dec 24)
Backup of the Code files as they were at 11:36 PM ET: `/workspace/menu-nav-dec24-notes/backup-code-finish-dec24-2336/`
```bash
cp /workspace/menu-nav-dec24-notes/backup-code-finish-dec24-2336/code/*.tsx /workspace/menu-nav-dec24/new-app/components/agent-lab/code/
cp /workspace/menu-nav-dec24-notes/backup-code-finish-dec24-2336/code-panel.tsx /workspace/menu-nav-dec24/new-app/components/agent-lab/builder/code-mode/code-panel.tsx
cp /workspace/menu-nav-dec24-notes/backup-code-finish-dec24-2336/agent-lab-chat.tsx /workspace/menu-nav-dec24/new-app/components/agent-lab/agent-lab-chat.tsx
```

## Roll back finish pass 3 (started 11:44 PM ET, Dec 24)
Backup of the Code files as they were at 11:44 PM ET: `/workspace/menu-nav-dec24-notes/backup-code-finish-dec24-2344/`
```bash
cp /workspace/menu-nav-dec24-notes/backup-code-finish-dec24-2344/*.tsx /tmp/  # see per-file copies below
B=/workspace/menu-nav-dec24-notes/backup-code-finish-dec24-2344
D=/workspace/menu-nav-dec24/new-app/components/agent-lab
cp $B/code-workspace.tsx $B/code-preview.tsx $B/code-terminal.tsx $B/code-workspace-hub.tsx $B/code-command-palette.tsx $B/code-inline-diff.tsx $B/code-step-note.tsx $D/code/
cp $B/code-panel.tsx $D/builder/code-mode/code-panel.tsx
cp $B/agent-lab-chat.tsx $D/agent-lab-chat.tsx
```

## Roll back finish pass 4 (started 11:51 PM ET, Dec 24)
Backup of the Code files as they were at 11:51 PM ET: `/workspace/menu-nav-dec24-notes/backup-code-finish-dec24-2351/`
```bash
B=/workspace/menu-nav-dec24-notes/backup-code-finish-dec24-2351
D=/workspace/menu-nav-dec24/new-app/components/agent-lab
cp $B/code-workspace.tsx $B/code-preview.tsx $B/code-terminal.tsx $B/code-workspace-hub.tsx $B/code-command-palette.tsx $B/code-inline-diff.tsx $B/code-step-note.tsx $D/code/
cp $B/code-panel.tsx $D/builder/code-mode/code-panel.tsx
cp $B/agent-lab-chat.tsx $D/agent-lab-chat.tsx
```

## Roll back finish pass 5 (started 11:59 PM ET, Dec 24)
Backup of the Code files as they were at 11:59 PM ET: `/workspace/menu-nav-dec24-notes/backup-code-finish-dec24-2359/`
```bash
B=/workspace/menu-nav-dec24-notes/backup-code-finish-dec24-2359
D=/workspace/menu-nav-dec24/new-app/components/agent-lab
cp $B/code-workspace.tsx $B/code-preview.tsx $B/code-terminal.tsx $B/code-workspace-hub.tsx $B/code-command-palette.tsx $B/code-inline-diff.tsx $B/code-step-note.tsx $D/code/
cp $B/code-panel.tsx $D/builder/code-mode/code-panel.tsx
cp $B/agent-lab-chat.tsx $D/agent-lab-chat.tsx
```

## Roll back finish pass 6 (started 12:03 AM ET, Dec 25)
Backup of the Code files as they were at 12:02 AM ET: `/workspace/menu-nav-dec24-notes/backup-code-finish-dec25-0003/`
```bash
B=/workspace/menu-nav-dec24-notes/backup-code-finish-dec25-0003
D=/workspace/menu-nav-dec24/new-app/components/agent-lab
cp $B/code/*.tsx $D/code/
cp $B/code-mode/code-panel.tsx $D/builder/code-mode/code-panel.tsx
cp $B/agent-lab-chat.tsx $D/agent-lab-chat.tsx
```

## Roll back finish pass 7 (started 12:08 AM ET, Dec 25)
Backup of the Code files as they were at 12:07 AM ET: `/workspace/menu-nav-dec24-notes/backup-code-finish-dec25-0008/`
```bash
B=/workspace/menu-nav-dec24-notes/backup-code-finish-dec25-0008
D=/workspace/menu-nav-dec24/new-app/components/agent-lab
cp $B/code/*.tsx $D/code/
cp $B/code-mode/code-panel.tsx $D/builder/code-mode/code-panel.tsx
cp $B/agent-lab-chat.tsx $D/agent-lab-chat.tsx
```

## Roll back finish pass 8 (started 12:10 AM ET, Dec 25)
Backup of the Code files as they were at 12:09 AM ET: `/workspace/menu-nav-dec24-notes/backup-code-finish-dec25-0010/`
```bash
B=/workspace/menu-nav-dec24-notes/backup-code-finish-dec25-0010
D=/workspace/menu-nav-dec24/new-app/components/agent-lab
cp $B/code/*.tsx $D/code/
cp $B/code-mode/code-panel.tsx $D/builder/code-mode/code-panel.tsx
cp $B/agent-lab-chat.tsx $D/agent-lab-chat.tsx
```

## Roll back finish pass 9 (started 12:13 AM ET, Dec 25)
Backup of the Code files as they were at 12:12 AM ET: `/workspace/menu-nav-dec24-notes/backup-code-finish-dec25-0013/`
```bash
B=/workspace/menu-nav-dec24-notes/backup-code-finish-dec25-0013
D=/workspace/menu-nav-dec24/new-app/components/agent-lab
cp $B/code/*.tsx $D/code/
cp $B/code-mode/code-panel.tsx $D/builder/code-mode/code-panel.tsx
cp $B/agent-lab-chat.tsx $D/agent-lab-chat.tsx
```

## Code Premium Restyle Pass (Dec 25, 2026 — 4:57 AM ET)
- Backup directory: `/workspace/menu-nav-dec24-notes/backup-code-premium-dec25-0457/`
- Files backed up:
  - `new-app/components/agent-lab/code/*`
  - `new-app/components/agent-lab/builder/code-mode/code-panel.tsx`
  - `new-app/components/agent-lab/agent-lab-chat.tsx`
- To roll back this pass:
```bash
cp -a /workspace/menu-nav-dec24-notes/backup-code-premium-dec25-0457/code/* /workspace/menu-nav-dec24/new-app/components/agent-lab/code/
cp -a /workspace/menu-nav-dec24-notes/backup-code-premium-dec25-0457/builder-code-mode/code-panel.tsx /workspace/menu-nav-dec24/new-app/components/agent-lab/builder/code-mode/code-panel.tsx
cp -a /workspace/menu-nav-dec24-notes/backup-code-premium-dec25-0457/agent-lab/agent-lab-chat.tsx /workspace/menu-nav-dec24/new-app/components/agent-lab/agent-lab-chat.tsx
```

## Code Premium Clipping Fix Pass (Dec 25, 2026 — 5:10 AM ET)
- Backup directory: `/workspace/menu-nav-dec24-notes/backup-code-premium-dec25-0510/`
- Files backed up (state after the premium restyle, before the clipping fixes):
  - `new-app/components/agent-lab/code/*`
  - `new-app/components/agent-lab/builder/code-mode/code-panel.tsx`
  - `new-app/components/agent-lab/agent-lab-chat.tsx`
  - `ROLLBACK.md` (copy of this file before this section)
- To roll back this pass (restores the premium restyle as it was at 5:10 AM ET):
```bash
B=/workspace/menu-nav-dec24-notes/backup-code-premium-dec25-0510
D=/workspace/menu-nav-dec24/new-app/components/agent-lab
cp -a $B/code/*.tsx $D/code/
cp -a $B/code-panel.tsx $D/builder/code-mode/code-panel.tsx
cp -a $B/agent-lab-chat.tsx $D/agent-lab-chat.tsx
```

## Code shadcn conversion and slim pass (Dec 25, 2026, 5:28 AM ET)
- Backup directory: `/workspace/menu-nav-dec24-notes/backup-code-shadcn-dec25-0528/` (taken before any edit in this pass, includes the terminal fix state of 5:22 AM ET)
- Audit: `/workspace/menu-nav-dec24-notes/code-shadcn-audit.md`
- To roll back only this pass:
```bash
B=/workspace/menu-nav-dec24-notes/backup-code-shadcn-dec25-0528
D=/workspace/menu-nav-dec24/new-app/components/agent-lab
cp -a $B/code/*.tsx $D/code/
cp -a $B/code-mode/code-panel.tsx $D/builder/code-mode/code-panel.tsx
cp -a $B/panels/github-export-panel.tsx $D/builder/panels/github-export-panel.tsx
cp -a $B/agent-lab-chat.tsx $B/agent-lab-voice.tsx $B/agent-lab-progress.tsx $B/agent-lab-question-card.tsx $B/agent-lab-file-cards.tsx $D/
```

## Code shadcn finish and desktop slim pass (Dec 25, 2026, 5:37 AM ET)
- Backup directory: `/workspace/menu-nav-dec24-notes/backup-code-shadcn-dec25-0537/` (taken before any edit in this pass, state after the 5:28 AM shadcn pass)
- Changed in this pass: `new-app/components/agent-lab/code/code-workspace.tsx`, `new-app/components/agent-lab/code/code-preview.tsx`, `new-app/components/agent-lab/builder/code-mode/code-panel.tsx`. Shared chat files, `code-terminal.tsx`, and the Rust service were not changed.
- To roll back only this pass:
```bash
B=/workspace/menu-nav-dec24-notes/backup-code-shadcn-dec25-0537
D=/workspace/menu-nav-dec24/new-app/components/agent-lab
cp -a $B/code/code-workspace.tsx $B/code/code-preview.tsx $D/code/
cp -a $B/code-mode/code-panel.tsx $D/builder/code-mode/code-panel.tsx
```

## Roll back Regular Agent Page Revamp (started 6:59 AM ET, Dec 25, 2026)
Backup of the original files before this pass: `/workspace/menu-nav-dec24-notes/backup-agent-revamp-dec25/`

To undo all changes from this pass:
```bash
B=/workspace/menu-nav-dec24-notes/backup-agent-revamp-dec25
APP=/workspace/menu-nav-dec24/new-app
cp "$B/agent-lab-chat.tsx" "$APP/components/agent-lab/agent-lab-chat.tsx"
cp "$B/agent-settings-drawer.tsx" "$APP/components/agent-lab/agent-settings-drawer.tsx"
cp "$B/sidebar-nav.ts" "$APP/lib/sidebar-nav.ts"
rm -f "$APP/components/agent-lab/agent-voice-call-dialog.tsx"       "$APP/components/agent-lab/agent-meetings-sheet.tsx"       "$APP/components/agent-lab/agent-group-chat-dialog.tsx"       "$APP/components/agent-lab/agent-file-code-viewer.tsx"       "$APP/components/agent-lab/agent-activity-panel.tsx" \
      "$APP/components/agent-lab/agent-workspace-dock.tsx"
```

### Follow-up: header, terminal, and shadcn fixes (7:19 AM ET, Dec 25, 2026)
Backup of the first revamp batch, taken before this follow-up: `/workspace/menu-nav-dec24-notes/backup-agent-revamp-dec25/before-header-terminal-fix-0719/`

What changed in this follow-up:
- `agent-lab-chat.tsx`: desktop header stays on one row and no longer shrinks the agent name. When the chat column is narrower than 900px (for example with the right dock open), the header action labels hide and the buttons become icons. The Panels menu now also lists Voice call, Meetings, Group chat, Connections, Settings, Import memory, and Usage. Its labels are wrapped in `DropdownMenuGroup`, which fixes a Base UI menu error.
- `agent-lab-chat.tsx`: the terminal receives `activeId` only when it is a UUID. Otherwise it shows a calm empty state ("The terminal opens once this chat starts") instead of "Invalid project id".
- `agent-lab-chat.tsx`: the pinned and unpinned thread rows now use the shadcn `Button`.
- `agent-settings-drawer.tsx`: the Import Memory upload control is a shadcn `Button` that opens a hidden file input.

To undo only this follow-up and keep the first revamp batch:
```bash
B=/workspace/menu-nav-dec24-notes/backup-agent-revamp-dec25/before-header-terminal-fix-0719
APP=/workspace/menu-nav-dec24/new-app
cp "$B/agent-lab-chat.tsx" "$APP/components/agent-lab/agent-lab-chat.tsx"
cp "$B/agent-settings-drawer.tsx" "$APP/components/agent-lab/agent-settings-drawer.tsx"
```
To undo the whole revamp, use the commands in the section above.

### Follow-up: professional chat restyle (7:30 AM ET, Dec 25, 2026)
Backup taken before this follow-up: `/workspace/menu-nav-dec24-notes/backup-agent-revamp-dec25/before-chat-tighten-0730/` (contains `agent-lab-chat.tsx`, `agent-lab-markdown.css`, `ROLLBACK.md` as they were after the 7:19 AM header/terminal fix).

What changed in this follow-up:
- `agent-lab-chat.tsx`: the page root now has `data-agent-lab-page`, used to scope the chat styles below to the regular agent page only.
- `agent-lab-markdown.css`: new scoped rules. User messages are a light blue gradient with dark navy text and a thin blue border instead of a bright blue pill. Agent messages are a white card with a hairline border and soft shadow instead of a gray box. Corners are 14px with a small 6px tail corner, text is 14px. Dark mode user messages get a soft blue tint.
- `agent-lab-chat.tsx`: the composer is slightly slimmer with a soft blue lift shadow. The message column is a bit narrower with tighter gaps. The empty-state shortcut chips are slimmer rounded rectangles instead of pills.
- `agent-lab-chat.tsx`: raw `<button>` elements were switched to the shadcn `Button` (variant ghost, same classes): Show earlier, file rows, error Dismiss, mobile New Agent, mobile new-chat agent rows, empty-state starter chips, Load older messages, Jump to latest, worker Steer and Stop, and remove attachment.

To undo only this follow-up and keep the earlier revamp work:
```bash
B=/workspace/menu-nav-dec24-notes/backup-agent-revamp-dec25/before-chat-tighten-0730
APP=/workspace/menu-nav-dec24/new-app
cp "$B/agent-lab-chat.tsx" "$APP/components/agent-lab/agent-lab-chat.tsx"
cp "$B/agent-lab-markdown.css" "$APP/components/agent-lab/agent-lab-markdown.css"
```

## Regular Agent Page Visual Elevation, Header/Composer/Card Revamp & shadcn Pass (Dec 25, 2026 ~7:36 AM ET)
- **Backup folder**: `/workspace/menu-nav-dec24-notes/backups/agent-lab-revamp-20261225-0735/`
- **Files modified**:
  - `new-app/components/agent-lab/agent-lab-chat.tsx`
  - `new-app/components/agent-lab/agent-lab-markdown.css`
  - `new-app/components/agent-lab/agent-settings-drawer.tsx`
  - `new-app/components/agent-lab/agent-workspace-dock.tsx`
- **Summary**: Added Transovo soft-blue gradient canvas and raised surfaces/shadows, uncluttered header to one royal-blue primary Call CTA + unified Terminal/Files/Panels strip + compact Settings icon (with Meetings & Connections in Panels), converted empty-state loose pills to a 2x3 (phone) / 3x2 (desktop) grid of raised shadcn cards, upgraded composer to a slim raised rounded card, fixed oversized mobile copy icons, refined bubble contrast/elevation, and converted all remaining visible raw `<button>` elements in `agent-lab-chat.tsx` and `agent-settings-drawer.tsx` to shadcn `Button`.
- **Restore command**:
  ```bash
  cp /workspace/menu-nav-dec24-notes/backups/agent-lab-revamp-20261225-0735/* /workspace/menu-nav-dec24/new-app/components/agent-lab/
  ```
