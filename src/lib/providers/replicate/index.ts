import { createHmac, timingSafeEqual } from "node:crypto";
import type { ModelTier } from "@/lib/domain/options";
import { providerFetch } from "@/lib/providers/http";
import { composePrompt } from "@/lib/providers/prompt";
import {
  ProviderError,
  type GenerationRequest,
  type ProviderCapabilities,
  type ProviderJobHandle,
  type ProviderStatusResult,
  type VideoProvider,
} from "@/lib/providers/types";

/**
 * Replicate adapter — official-model predictions API:
 *   POST https://api.replicate.com/v1/models/{owner}/{name}/predictions
 *   GET  https://api.replicate.com/v1/predictions/{id}
 *   POST https://api.replicate.com/v1/predictions/{id}/cancel
 *
 * Webhooks follow the standard-webhooks spec, which we verify properly with
 * HMAC-SHA256 over `{id}.{timestamp}.{body}`.
 */

const API = "https://api.replicate.com/v1";

const MODEL_ENV: Record<ModelTier, { key: string; fallback: string }> = {
  fast: { key: "REPLICATE_MODEL_FAST", fallback: "wan-video/wan-2.5-t2v-fast" },
  quality: { key: "REPLICATE_MODEL_QUALITY", fallback: "kwaivgi/kling-v1.6-standard" },
  cinematic: { key: "REPLICATE_MODEL_CINEMATIC", fallback: "kwaivgi/kling-v1.6-pro" },
};

interface Prediction {
  id: string;
  status: "starting" | "processing" | "succeeded" | "failed" | "canceled" | string;
  output?: unknown;
  error?: unknown;
  urls?: { get?: string; cancel?: string };
}

const capabilities: ProviderCapabilities = {
  textToVideo: true,
  imageToVideo: true,
  videoToVideo: false,
  negativePrompt: true,
  seed: true,
  cancel: true,
  webhooks: true,
  durations: [5, 10],
  aspectRatios: ["16:9", "9:16", "1:1"],
  maxResolution: "hd",
};

export class ReplicateVideoProvider implements VideoProvider {
  readonly id = "replicate";
  readonly displayName = "Replicate";
  readonly capabilities = capabilities;

  isConfigured(): boolean {
    return Boolean(process.env.REPLICATE_API_TOKEN);
  }

  private headers(): HeadersInit {
    const token = process.env.REPLICATE_API_TOKEN;
    if (!token) throw new ProviderError("REPLICATE_API_TOKEN is not configured.");
    return {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    };
  }

  async generateVideo(request: GenerationRequest): Promise<ProviderJobHandle> {
    const entry = MODEL_ENV[request.model];
    const model = process.env[entry.key] ?? entry.fallback;

    const input: Record<string, unknown> = {
      prompt: composePrompt(request),
      aspect_ratio: request.aspectRatio,
      duration: request.duration,
    };
    if (request.negativePrompt) input.negative_prompt = request.negativePrompt;
    if (typeof request.seed === "number") input.seed = request.seed;
    if (request.imageUrl) {
      // Different Replicate models name this differently; sending both is
      // harmless because unknown keys are ignored by the schema validator only
      // when present in the schema, so we prefer the most common one.
      input.start_image = request.imageUrl;
      input.image = request.imageUrl;
    }

    const body: Record<string, unknown> = { input };
    if (request.webhookUrl) {
      body.webhook = request.webhookUrl;
      body.webhook_events_filter = ["completed"];
    }

    const prediction = await providerFetch<Prediction>(
      `${API}/models/${model}/predictions`,
      { method: "POST", headers: this.headers(), body: JSON.stringify(body) },
    );

    if (!prediction.id) {
      throw new ProviderError("Replicate did not return a prediction id.");
    }

    return {
      providerJobId: prediction.id,
      status: mapStatus(prediction.status).status,
      meta: { model },
    };
  }

  async getGenerationStatus(job: {
    providerJobId: string;
  }): Promise<ProviderStatusResult> {
    const prediction = await providerFetch<Prediction>(
      `${API}/predictions/${job.providerJobId}`,
      { headers: this.headers() },
    );
    return toStatusResult(prediction);
  }

  async getGeneratedVideo(job: {
    providerJobId: string;
  }): Promise<{ url: string; contentType: string } | null> {
    const prediction = await providerFetch<Prediction>(
      `${API}/predictions/${job.providerJobId}`,
      { headers: this.headers() },
    );
    const url = pickOutputUrl(prediction.output);
    return url ? { url, contentType: "video/mp4" } : null;
  }

  async cancelGeneration(job: { providerJobId: string }): Promise<void> {
    await providerFetch(`${API}/predictions/${job.providerJobId}/cancel`, {
      method: "POST",
      headers: this.headers(),
    }).catch(() => {
      // Already terminal — nothing to do.
    });
  }

  async verifyWebhook(input: {
    rawBody: string;
    headers: Headers;
    secret: string | null;
  }) {
    const signingKey = process.env.REPLICATE_WEBHOOK_SECRET;
    if (!signingKey) {
      // Without the signing secret we fall back to the unguessable per-job
      // token embedded in the callback URL.
      return input.secret
        ? { ok: true }
        : { ok: false, reason: "No webhook secret available." };
    }

    const id = input.headers.get("webhook-id");
    const timestamp = input.headers.get("webhook-timestamp");
    const signatureHeader = input.headers.get("webhook-signature");
    if (!id || !timestamp || !signatureHeader) {
      return { ok: false, reason: "Missing standard-webhooks headers." };
    }

    // Reject replays outside a five-minute window.
    const skew = Math.abs(Date.now() / 1000 - Number(timestamp));
    if (!Number.isFinite(skew) || skew > 300) {
      return { ok: false, reason: "Webhook timestamp outside tolerance." };
    }

    const secretBytes = Buffer.from(signingKey.replace(/^whsec_/, ""), "base64");
    const expected = createHmac("sha256", secretBytes)
      .update(`${id}.${timestamp}.${input.rawBody}`)
      .digest("base64");

    const provided = signatureHeader
      .split(" ")
      .map((part) => part.split(",")[1] ?? "")
      .filter(Boolean);

    const match = provided.some((candidate) => {
      const a = Buffer.from(candidate);
      const b = Buffer.from(expected);
      return a.length === b.length && timingSafeEqual(a, b);
    });

    return match ? { ok: true } : { ok: false, reason: "Signature mismatch." };
  }

  async parseWebhook(input: { rawBody: string }) {
    const prediction = JSON.parse(input.rawBody) as Prediction;
    if (!prediction.id) return null;
    return { providerJobId: prediction.id, ...toStatusResult(prediction) };
  }
}

function mapStatus(status: string): { status: ProviderStatusResult["status"]; progress: number } {
  switch (status) {
    case "starting":
      return { status: "QUEUED", progress: 5 };
    case "processing":
      return { status: "PROCESSING", progress: 55 };
    case "succeeded":
      return { status: "COMPLETED", progress: 100 };
    case "canceled":
      return { status: "CANCELLED", progress: 100 };
    default:
      return { status: "FAILED", progress: 100 };
  }
}

function toStatusResult(prediction: Prediction): ProviderStatusResult {
  const mapped = mapStatus(prediction.status);
  if (mapped.status === "COMPLETED") {
    const url = pickOutputUrl(prediction.output);
    return url
      ? { ...mapped, videoUrl: url }
      : {
          status: "FAILED",
          progress: 100,
          error: "Replicate succeeded without returning a video URL.",
        };
  }
  if (mapped.status === "FAILED") {
    const error =
      typeof prediction.error === "string"
        ? prediction.error.slice(0, 300)
        : "Replicate reported a failed prediction.";
    return { ...mapped, error };
  }
  return mapped;
}

/** Replicate returns either a string URL or an array of them. */
function pickOutputUrl(output: unknown): string | null {
  if (typeof output === "string") return output;
  if (Array.isArray(output)) {
    const last = [...output].reverse().find((v) => typeof v === "string");
    return typeof last === "string" ? last : null;
  }
  if (output && typeof output === "object") {
    const video = (output as { video?: unknown }).video;
    if (typeof video === "string") return video;
  }
  return null;
}
