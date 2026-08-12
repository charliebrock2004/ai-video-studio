import { json, route } from "@/lib/api/http";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { generationJobs } from "@/db/schema";
import { safeEquals } from "@/lib/auth/session";
import {
  applyStatus,
  isTerminal,
  loadGeneration,
} from "@/lib/generation/service";
import { getProvider } from "@/lib/providers/registry";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Provider callbacks.
 *
 * Two independent checks must pass before a payload is trusted:
 *   1. the per-job token in the callback URL matches the stored secret, and
 *   2. the provider's own signature verification (where it offers one).
 *
 * Failures return 200 with an `ignored` flag: a provider that retries on non-2xx
 * would otherwise hammer this endpoint over a payload we will never accept.
 */
export const POST = route(
  async (request: Request, context: { params: Promise<{ provider: string }> }) => {
    const { provider: providerId } = await context.params;
    const provider = getProvider(providerId);

    const rawBody = await request.text();
    const token = new URL(request.url).searchParams.get("token");

    if (!provider.parseWebhook) {
      return json({ ignored: true, reason: "Provider does not send webhooks." });
    }

    const parsed = await provider.parseWebhook({
      rawBody,
      headers: request.headers,
    });
    if (!parsed) {
      return json({ ignored: true, reason: "Unrecognised payload." });
    }

    const job = await db.query.generationJobs.findFirst({
      where: and(
        eq(generationJobs.providerJobId, parsed.providerJobId),
        eq(generationJobs.provider, providerId),
      ),
    });
    if (!job) {
      return json({ ignored: true, reason: "Unknown job." });
    }

    if (!token || !job.webhookSecret || !safeEquals(token, job.webhookSecret)) {
      console.warn("[webhook] token mismatch", { providerId });
      return json({ ignored: true, reason: "Invalid callback token." });
    }

    if (provider.verifyWebhook) {
      const verification = await provider.verifyWebhook({
        rawBody,
        headers: request.headers,
        secret: job.webhookSecret,
      });
      if (!verification.ok) {
        console.warn("[webhook] verification failed", {
          providerId,
          reason: verification.reason,
        });
        return json({ ignored: true, reason: "Signature verification failed." });
      }
    }

    const generation = await loadGeneration(job.generationId);

    if (!generation) return json({ ignored: true, reason: "Unknown generation." });
    if (isTerminal(generation.status)) return json({ ok: true, alreadyFinal: true });

    await db
      .update(generationJobs)
      .set({ webhookReceived: true })
      .where(eq(generationJobs.id, job.id));

    await applyStatus(generation, parsed);

    return json({ ok: true });
  },
);
