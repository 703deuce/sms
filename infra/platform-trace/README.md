# Platform trace + PR previews (Platform Supervisor prerequisites, 2026-11-30)

Source of the tools installed on the Coolify host (`/home/cursor-agent/bin/`) and the Agent Lab host
(`/opt/agent/tools/ptrace` = `agentlab-ptrace`). The interface is documented in `/opt/agent/improve/PLATFORM_API.md`
on the Agent Lab server. Web-side code: `new-app/lib/trace/`, `new-app/middleware.ts`, `new-app/instrumentation.ts`,
`new-app/components/trace-bridge.tsx`, `new-app/app/api/trace/client/route.ts`, `new-app/lib/server/db.ts` (enqueue rows),
`new-app/scripts/preview-shots.mjs`.

These files are copies; editing them here does not deploy them. Copy to the host after review.
