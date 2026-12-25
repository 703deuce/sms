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
