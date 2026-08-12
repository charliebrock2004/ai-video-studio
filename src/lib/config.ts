/**
 * Runtime configuration resolution.
 *
 * Every externally-provided setting is read through this module so that a
 * missing or wrong value produces one specific, actionable message naming the
 * environment variable — instead of a generic 500 from deep inside a driver.
 *
 * This matters most on a serverless host (Netlify), where the previous failure
 * mode was an opaque "Something went wrong" for what is really "you haven't set
 * DATABASE_URL yet".
 */

/** A deployment/setup problem, not a user error. Surfaces as HTTP 503. */
export class ConfigurationError extends Error {
  constructor(
    message: string,
    /** Environment variables the operator must set to resolve this. */
    readonly requiredEnv: string[] = [],
  ) {
    super(message);
    this.name = "ConfigurationError";
  }
}

const trimmed = (value: string | undefined): string | undefined => {
  const result = value?.trim();
  return result ? result : undefined;
};

/**
 * The database is managed by Netlify Database.
 *
 * There is deliberately no DATABASE_URL setting to validate: `@netlify/database`
 * resolves the connection for the current environment on its own — the main
 * database on production, and an isolated branch for each deploy preview. The
 * only meaningful check is whether a query actually succeeds, which
 * `inspectSetup()` performs at runtime.
 */

/**
 * Public origin of this deployment.
 *
 * Netlify sets URL (the production site address) and DEPLOY_PRIME_URL (the
 * address of the specific deploy) automatically, so APP_URL is optional there.
 */
export function appUrl(): string {
  const explicit =
    trimmed(process.env.APP_URL) ??
    trimmed(process.env.URL) ??
    trimmed(process.env.DEPLOY_PRIME_URL);

  if (explicit) return explicit.replace(/\/$/, "");
  return "http://localhost:3000";
}

/** True when the origin is publicly reachable, i.e. webhooks can be delivered. */
export function isPublicOrigin(): boolean {
  const url = appUrl();
  return url.startsWith("https://") && !url.includes("localhost");
}

export function authSecret(): string {
  const secret = trimmed(process.env.AUTH_SECRET);
  if (!secret) {
    throw new ConfigurationError(
      "AUTH_SECRET is not set. It is required to sign session metadata.",
      ["AUTH_SECRET"],
    );
  }
  if (secret.length < 24) {
    throw new ConfigurationError(
      "AUTH_SECRET is too short. Use at least 24 characters of random data.",
      ["AUTH_SECRET"],
    );
  }
  return secret;
}

export function hasAuthSecret(): boolean {
  try {
    authSecret();
    return true;
  } catch {
    return false;
  }
}

export type StorageDriverId = "local" | "s3";

/**
 * Storage driver selection.
 *
 * The local-disk driver is a development convenience. On a serverless host the
 * bundle is read-only and instances are discarded between requests, so anything
 * written to disk is lost — we refuse to start with it rather than accepting
 * uploads that will silently disappear.
 */
export function storageDriverId(): StorageDriverId {
  const configured = trimmed(process.env.STORAGE_DRIVER)?.toLowerCase();

  if (configured === "s3") return "s3";

  if (configured === "local" || configured === undefined) {
    if (isServerless()) {
      throw new ConfigurationError(
        "Local disk storage cannot be used on a serverless host — uploaded images and generated videos would be discarded between requests. Set STORAGE_DRIVER=s3 and provide S3-compatible credentials (Cloudflare R2, AWS S3 or Supabase Storage).",
        [
          "STORAGE_DRIVER",
          "S3_BUCKET",
          "S3_ACCESS_KEY_ID",
          "S3_SECRET_ACCESS_KEY",
          "S3_ENDPOINT",
        ],
      );
    }
    return "local";
  }

  throw new ConfigurationError(
    `STORAGE_DRIVER is "${configured}", which is not a supported driver. Use "s3" or "local".`,
    ["STORAGE_DRIVER"],
  );
}

export interface S3Config {
  bucket: string;
  region: string;
  endpoint?: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle: boolean;
}

export function s3Config(): S3Config {
  const bucket = trimmed(process.env.S3_BUCKET);
  const accessKeyId = trimmed(process.env.S3_ACCESS_KEY_ID);
  const secretAccessKey = trimmed(process.env.S3_SECRET_ACCESS_KEY);

  const missing = [
    !bucket && "S3_BUCKET",
    !accessKeyId && "S3_ACCESS_KEY_ID",
    !secretAccessKey && "S3_SECRET_ACCESS_KEY",
  ].filter((value): value is string => Boolean(value));

  if (missing.length > 0 || !bucket || !accessKeyId || !secretAccessKey) {
    throw new ConfigurationError(
      `Object storage is selected but incomplete. Missing: ${missing.join(", ")}.`,
      missing,
    );
  }

  return {
    bucket,
    region: trimmed(process.env.S3_REGION) ?? "auto",
    endpoint: trimmed(process.env.S3_ENDPOINT),
    accessKeyId,
    secretAccessKey,
    forcePathStyle: process.env.S3_FORCE_PATH_STYLE !== "false",
  };
}

export function hasS3Config(): boolean {
  try {
    s3Config();
    return true;
  } catch {
    return false;
  }
}

/**
 * True when running on a platform whose filesystem is ephemeral and read-only.
 * Netlify sets NETLIFY=true during build and at function runtime; AWS_LAMBDA_*
 * covers the underlying runtime and other Lambda-based hosts.
 */
export function isServerless(): boolean {
  return Boolean(
    process.env.NETLIFY ||
      process.env.AWS_LAMBDA_FUNCTION_NAME ||
      process.env.VERCEL ||
      process.env.FORCE_SERVERLESS_CHECKS,
  );
}

/** Build-time contexts must not fail on missing runtime configuration. */
export function isBuildPhase(): boolean {
  return process.env.NEXT_PHASE === "phase-production-build";
}
