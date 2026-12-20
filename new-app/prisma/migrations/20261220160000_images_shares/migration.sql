-- Images 11/10 BE (IMG-UX-011): public shareable image permalinks.
-- Additive only: creates a new table, touches nothing that already exists.
CREATE TABLE IF NOT EXISTS "images_shares" (
  "id" TEXT NOT NULL,
  "dedupe_key" TEXT NOT NULL,
  "source_id" TEXT,
  "owner_user_id" TEXT,
  "prompt" TEXT NOT NULL DEFAULT '',
  "style_id" TEXT,
  "style_label" TEXT NOT NULL DEFAULT '',
  "width" INTEGER NOT NULL DEFAULT 0,
  "height" INTEGER NOT NULL DEFAULT 0,
  "aspect_ratio" TEXT NOT NULL DEFAULT '1:1',
  "transparent" BOOLEAN NOT NULL DEFAULT false,
  "mime" TEXT NOT NULL,
  "byte_size" INTEGER NOT NULL DEFAULT 0,
  "image_bytes" BYTEA NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "images_shares_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "images_shares_dedupe_key_key" ON "images_shares"("dedupe_key");
CREATE INDEX IF NOT EXISTS "images_shares_owner_user_id_created_at_idx" ON "images_shares"("owner_user_id", "created_at");
