-- Agent Lab Two-Way Slack Integration (additive only).
CREATE TABLE IF NOT EXISTS "slack_installs" (
  "id" TEXT NOT NULL,
  "customer_id" TEXT NOT NULL,
  "team_id" TEXT NOT NULL,
  "team_name" TEXT NOT NULL,
  "bot_user_id" TEXT NOT NULL,
  "installer_slack_user_id" TEXT,
  "mode" TEXT NOT NULL DEFAULT 'manual',
  "bot_token_enc" TEXT NOT NULL,
  "signing_secret_enc" TEXT,
  "approvals_in_slack" BOOLEAN NOT NULL DEFAULT true,
  "allowed_slack_user_ids" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "default_agent_id" TEXT,
  "status" TEXT NOT NULL DEFAULT 'connected',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "slack_installs_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "slack_installs_team_id_key" ON "slack_installs"("team_id");
CREATE INDEX IF NOT EXISTS "slack_installs_customer_id_idx" ON "slack_installs"("customer_id");

CREATE TABLE IF NOT EXISTS "slack_routes" (
  "id" TEXT NOT NULL,
  "install_id" TEXT NOT NULL,
  "customer_id" TEXT NOT NULL,
  "team_id" TEXT NOT NULL,
  "channel_id" TEXT NOT NULL,
  "channel_name" TEXT NOT NULL DEFAULT '',
  "agent_id" TEXT NOT NULL,
  "project_slug" TEXT,
  "require_mention" BOOLEAN NOT NULL DEFAULT true,
  "post_responsibility_updates" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "slack_routes_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "slack_routes_install_id_fkey" FOREIGN KEY ("install_id") REFERENCES "slack_installs"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "slack_routes_install_id_channel_id_key" ON "slack_routes"("install_id", "channel_id");
CREATE INDEX IF NOT EXISTS "slack_routes_customer_id_team_id_idx" ON "slack_routes"("customer_id", "team_id");

CREATE TABLE IF NOT EXISTS "slack_threads" (
  "id" TEXT NOT NULL,
  "install_id" TEXT NOT NULL,
  "customer_id" TEXT NOT NULL,
  "team_id" TEXT NOT NULL,
  "channel_id" TEXT NOT NULL,
  "thread_ts" TEXT NOT NULL,
  "conversation_id" TEXT NOT NULL,
  "agent_id" TEXT NOT NULL,
  "project_slug" TEXT,
  "unmapped_noticed" BOOLEAN NOT NULL DEFAULT false,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "slack_threads_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "slack_threads_install_id_fkey" FOREIGN KEY ("install_id") REFERENCES "slack_installs"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "slack_threads_install_id_channel_id_thread_ts_key" ON "slack_threads"("install_id", "channel_id", "thread_ts");
CREATE INDEX IF NOT EXISTS "slack_threads_conversation_id_idx" ON "slack_threads"("conversation_id");

CREATE TABLE IF NOT EXISTS "slack_events_seen" (
  "event_id" TEXT NOT NULL,
  "received_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "slack_events_seen_pkey" PRIMARY KEY ("event_id")
);

CREATE INDEX IF NOT EXISTS "slack_events_seen_received_at_idx" ON "slack_events_seen"("received_at");
