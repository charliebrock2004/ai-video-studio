-- Lumen Studio — initial schema.
--
-- Netlify Database applies this automatically during deploys: on production
-- immediately before publishing, and on every deploy preview against that
-- branch's isolated database copy. No manual connection string is involved.

CREATE TABLE IF NOT EXISTS "users" (
  "id" text PRIMARY KEY,
  "email" text NOT NULL,
  "password_hash" text NOT NULL,
  "name" text,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS "users_email_key" ON "users" ("email");

CREATE TABLE IF NOT EXISTS "sessions" (
  "id" text PRIMARY KEY,
  "user_id" text NOT NULL REFERENCES "users" ("id") ON DELETE CASCADE,
  "token_hash" text NOT NULL,
  "user_agent" text,
  "ip_hash" text,
  "expires_at" timestamptz NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "last_seen_at" timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS "sessions_token_hash_key" ON "sessions" ("token_hash");
CREATE INDEX IF NOT EXISTS "sessions_user_id_idx" ON "sessions" ("user_id");
CREATE INDEX IF NOT EXISTS "sessions_expires_at_idx" ON "sessions" ("expires_at");

CREATE TABLE IF NOT EXISTS "password_reset_tokens" (
  "id" text PRIMARY KEY,
  "user_id" text NOT NULL REFERENCES "users" ("id") ON DELETE CASCADE,
  "token_hash" text NOT NULL,
  "expires_at" timestamptz NOT NULL,
  "used_at" timestamptz,
  "created_at" timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS "password_reset_tokens_token_hash_key" ON "password_reset_tokens" ("token_hash");
CREATE INDEX IF NOT EXISTS "password_reset_tokens_user_id_idx" ON "password_reset_tokens" ("user_id");

CREATE TABLE IF NOT EXISTS "credit_balances" (
  "id" text PRIMARY KEY,
  "user_id" text NOT NULL REFERENCES "users" ("id") ON DELETE CASCADE,
  "available" integer NOT NULL DEFAULT 0,
  "reserved" integer NOT NULL DEFAULT 0,
  "lifetime_in" integer NOT NULL DEFAULT 0,
  "lifetime_out" integer NOT NULL DEFAULT 0,
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS "credit_balances_user_id_key" ON "credit_balances" ("user_id");

CREATE TABLE IF NOT EXISTS "credit_ledger_entries" (
  "id" text PRIMARY KEY,
  "user_id" text NOT NULL REFERENCES "users" ("id") ON DELETE CASCADE,
  "kind" text NOT NULL,
  "amount" integer NOT NULL,
  "balance_after" integer NOT NULL,
  "generation_id" text,
  "reason" text,
  "created_at" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "credit_ledger_entries_user_created_idx" ON "credit_ledger_entries" ("user_id", "created_at");

CREATE TABLE IF NOT EXISTS "user_settings" (
  "id" text PRIMARY KEY,
  "user_id" text NOT NULL REFERENCES "users" ("id") ON DELETE CASCADE,
  "default_provider" text,
  "default_model" text NOT NULL DEFAULT 'fast',
  "default_aspect_ratio" text NOT NULL DEFAULT '16:9',
  "default_duration" integer NOT NULL DEFAULT 5,
  "default_resolution" text NOT NULL DEFAULT 'hd',
  "default_style" text NOT NULL DEFAULT 'cinematic',
  "default_camera" text NOT NULL DEFAULT 'static',
  "autoplay_previews" boolean NOT NULL DEFAULT true,
  "reduce_motion" boolean NOT NULL DEFAULT false,
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS "user_settings_user_id_key" ON "user_settings" ("user_id");

CREATE TABLE IF NOT EXISTS "video_generations" (
  "id" text PRIMARY KEY,
  "user_id" text NOT NULL REFERENCES "users" ("id") ON DELETE CASCADE,
  "prompt" text NOT NULL,
  "negative_prompt" text,
  "provider" text NOT NULL,
  "model" text NOT NULL,
  "status" text NOT NULL DEFAULT 'QUEUED',
  "progress" integer NOT NULL DEFAULT 0,
  "input_image" text,
  "output_video" text,
  "thumbnail" text,
  "source_url" text,
  "duration" integer NOT NULL,
  "aspect_ratio" text NOT NULL,
  "resolution" text NOT NULL,
  "style" text NOT NULL,
  "camera_movement" text NOT NULL,
  "seed" integer,
  "credit_cost" integer NOT NULL DEFAULT 0,
  "credits_settled" boolean NOT NULL DEFAULT false,
  "error" text,
  -- Self-reference for remix/variation lineage. ON DELETE SET NULL keeps a
  -- derived generation alive when its parent is deleted.
  "parent_id" text REFERENCES "video_generations" ("id") ON DELETE SET NULL,
  "derived_as" text,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "started_at" timestamptz,
  "completed_at" timestamptz
);
CREATE INDEX IF NOT EXISTS "video_generations_user_created_idx" ON "video_generations" ("user_id", "created_at");
CREATE INDEX IF NOT EXISTS "video_generations_user_status_idx" ON "video_generations" ("user_id", "status");
CREATE INDEX IF NOT EXISTS "video_generations_parent_idx" ON "video_generations" ("parent_id");

CREATE TABLE IF NOT EXISTS "generation_jobs" (
  "id" text PRIMARY KEY,
  "generation_id" text NOT NULL REFERENCES "video_generations" ("id") ON DELETE CASCADE,
  "provider" text NOT NULL,
  "provider_job_id" text,
  "provider_meta" text,
  "status" text NOT NULL DEFAULT 'QUEUED',
  "attempts" integer NOT NULL DEFAULT 0,
  "last_polled_at" timestamptz,
  "webhook_secret" text,
  "webhook_received" boolean NOT NULL DEFAULT false,
  "last_error" text,
  "expires_at" timestamptz NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS "generation_jobs_generation_id_key" ON "generation_jobs" ("generation_id");
CREATE INDEX IF NOT EXISTS "generation_jobs_status_expires_idx" ON "generation_jobs" ("status", "expires_at");
CREATE INDEX IF NOT EXISTS "generation_jobs_provider_job_idx" ON "generation_jobs" ("provider_job_id");

CREATE TABLE IF NOT EXISTS "favorites" (
  "id" text PRIMARY KEY,
  "user_id" text NOT NULL REFERENCES "users" ("id") ON DELETE CASCADE,
  "generation_id" text NOT NULL REFERENCES "video_generations" ("id") ON DELETE CASCADE,
  "created_at" timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS "favorites_generation_id_key" ON "favorites" ("generation_id");
CREATE INDEX IF NOT EXISTS "favorites_user_created_idx" ON "favorites" ("user_id", "created_at");

CREATE TABLE IF NOT EXISTS "stored_assets" (
  "id" text PRIMARY KEY,
  "user_id" text NOT NULL REFERENCES "users" ("id") ON DELETE CASCADE,
  "key" text NOT NULL,
  "driver" text NOT NULL,
  "content_type" text NOT NULL,
  "byte_size" integer NOT NULL,
  "kind" text NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS "stored_assets_key_key" ON "stored_assets" ("key");
CREATE INDEX IF NOT EXISTS "stored_assets_user_id_idx" ON "stored_assets" ("user_id");

CREATE TABLE IF NOT EXISTS "rate_limit_hits" (
  "id" text PRIMARY KEY,
  "bucket" text NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "rate_limit_hits_bucket_created_idx" ON "rate_limit_hits" ("bucket", "created_at");
