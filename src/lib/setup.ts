import { sql } from "drizzle-orm";
import {
  appUrl,
  hasAuthSecret,
  hasS3Config,
  isPublicOrigin,
  isServerless,
} from "@/lib/config";
import { db } from "@/lib/db";
import { defaultProviderId, listProviders } from "@/lib/providers/registry";

export interface SetupCheck {
  id: string;
  label: string;
  ok: boolean;
  /** Blocking checks make the app unusable; non-blocking ones degrade it. */
  blocking: boolean;
  detail: string;
  requiredEnv: string[];
}

export interface SetupReport {
  ready: boolean;
  serverless: boolean;
  appUrl: string;
  checks: SetupCheck[];
}

/**
 * Inspects the deployment and reports precisely what is missing.
 *
 * This exists because the previous failure mode on Netlify was a generic
 * "Something went wrong" for what was really an unset environment variable.
 * Both /api/health and the in-app setup banner read from here.
 */
export async function inspectSetup(): Promise<SetupReport> {
  const checks: SetupCheck[] = [];

  // --- Database -----------------------------------------------------------
  // Netlify provisions and connects this automatically, so the only useful
  // signal is whether a query succeeds. There is no variable to set.
  let dbReachable = false;
  let dbDetail = "Connected (Netlify Database).";

  try {
    await db.execute(sql`SELECT 1`);
    dbReachable = true;
  } catch (error) {
    dbDetail =
      error instanceof Error
        ? `Netlify Database is not reachable: ${error.message.split("\n")[0]}`
        : "Netlify Database is not reachable.";
  }

  checks.push({
    id: "database",
    label: "Netlify Database",
    ok: dbReachable,
    blocking: true,
    detail: dbDetail,
    requiredEnv: [],
  });

  // --- Session secret -----------------------------------------------------
  checks.push({
    id: "auth",
    label: "Session secret",
    ok: hasAuthSecret(),
    blocking: true,
    detail: hasAuthSecret()
      ? "Set."
      : "AUTH_SECRET is missing or shorter than 24 characters.",
    requiredEnv: ["AUTH_SECRET"],
  });

  // --- Storage ------------------------------------------------------------
  const s3Ready = hasS3Config();
  const storageOk = isServerless() ? s3Ready : true;
  checks.push({
    id: "storage",
    label: "Object storage",
    ok: storageOk,
    blocking: isServerless(),
    detail: s3Ready
      ? "S3-compatible storage configured."
      : isServerless()
        ? "Serverless hosting requires S3-compatible storage; local disk is discarded between requests."
        : "Using local disk (development only).",
    requiredEnv: [
      "STORAGE_DRIVER",
      "S3_BUCKET",
      "S3_ACCESS_KEY_ID",
      "S3_SECRET_ACCESS_KEY",
      "S3_ENDPOINT",
    ],
  });

  // --- AI provider --------------------------------------------------------
  const providerId = defaultProviderId();
  const provider = listProviders().find((entry) => entry.id === providerId);
  const simulated = providerId === "mock";

  checks.push({
    id: "provider",
    label: "AI video provider",
    ok: Boolean(providerId),
    blocking: true,
    detail: !providerId
      ? "No provider is configured, so no video can be generated. Set VIDEO_PROVIDER plus that provider's API key."
      : simulated
        ? "Development provider selected: it returns a bundled sample clip and does NOT generate video with AI."
        : `${provider?.displayName ?? providerId} is configured.`,
    requiredEnv: ["VIDEO_PROVIDER", "FAL_API_KEY"],
  });

  // --- Public origin ------------------------------------------------------
  checks.push({
    id: "origin",
    label: "Public URL",
    ok: true,
    blocking: false,
    detail: isPublicOrigin()
      ? `${appUrl()} — provider webhooks enabled.`
      : `${appUrl()} — not a public https origin, so status is tracked by polling instead of webhooks.`,
    requiredEnv: ["APP_URL"],
  });

  return {
    ready: checks.every((check) => check.ok || !check.blocking),
    serverless: isServerless(),
    appUrl: appUrl(),
    checks,
  };
}
