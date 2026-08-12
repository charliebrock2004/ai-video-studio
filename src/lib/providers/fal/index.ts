import { dimensionsFor, type ModelTier } from "@/lib/domain/options";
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
 * fal.ai adapter — uses the queue API:
 *   POST   https://queue.fal.run/{model}                     -> { request_id }
 *   GET    https://queue.fal.run/{model}/requests/{id}/status
 *   GET    https://queue.fal.run/{model}/requests/{id}
 *   PUT    https://queue.fal.run/{model}/requests/{id}/cancel
 *
 * Model slugs move fast at fal, so each quality tier reads its slug from the
 * environment with a current default. Retargeting a tier is an env change, not
 * a code change.
 */

const QUEUE = "https://queue.fal.run";

const MODEL_ENV: Record<ModelTier, { key: string; fallback: string }> = {
  fast: { key: "FAL_MODEL_FAST", fallback: "fal-ai/ltx-video" },
  quality: {
    key: "FAL_MODEL_QUALITY",
    fallback: "fal-ai/kling-video/v1.6/standard/text-to-video",
  },
  cinematic: {
    key: "FAL_MODEL_CINEMATIC",
    fallback: "fal-ai/kling-video/v1.6/pro/text-to-video",
  },
};

/** Image-to-video variants, when the tier's model has one. */
const IMAGE_MODEL_ENV: Record<ModelTier, { key: string; fallback: string }> = {
  fast: { key: "FAL_IMAGE_MODEL_FAST", fallback: "fal-ai/ltx-video/image-to-video" },
  quality: {
    key: "FAL_IMAGE_MODEL_QUALITY",
    fallback: "fal-ai/kling-video/v1.6/standard/image-to-video",
  },
  cinematic: {
    key: "FAL_IMAGE_MODEL_CINEMATIC",
    fallback: "fal-ai/kling-video/v1.6/pro/image-to-video",
  },
};

interface FalSubmitResponse {
  request_id: string;
  status?: string;
}

interface FalStatusResponse {
  status: "IN_QUEUE" | "IN_PROGRESS" | "COMPLETED" | "FAILED" | string;
  queue_position?: number;
  error?: unknown;
}

interface FalResultResponse {
  video?: { url?: string; content_type?: string };
  // Some models return a list instead of a single asset.
  videos?: { url?: string }[];
  image?: { url?: string };
  error?: unknown;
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
  aspectRatios: ["16:9", "9:16", "1:1", "4:5"],
  maxResolution: "hd",
};

export class FalVideoProvider implements VideoProvider {
  readonly id = "fal";
  readonly displayName = "fal.ai";
  readonly capabilities = capabilities;

  isConfigured(): boolean {
    return Boolean(process.env.FAL_API_KEY);
  }

  private key(): string {
    const key = process.env.FAL_API_KEY;
    if (!key) throw new ProviderError("FAL_API_KEY is not configured.");
    return key;
  }

  private headers(): HeadersInit {
    return {
      Authorization: `Key ${this.key()}`,
      "Content-Type": "application/json",
    };
  }

  private modelFor(request: GenerationRequest): string {
    const table = request.imageUrl ? IMAGE_MODEL_ENV : MODEL_ENV;
    const entry = table[request.model];
    return process.env[entry.key] ?? entry.fallback;
  }

  async generateVideo(request: GenerationRequest): Promise<ProviderJobHandle> {
    const model = this.modelFor(request);
    const { width, height } = dimensionsFor(request.aspectRatio, request.resolution);

    const input: Record<string, unknown> = {
      prompt: composePrompt(request),
      aspect_ratio: request.aspectRatio,
      duration: String(request.duration),
      width,
      height,
    };
    if (request.negativePrompt) input.negative_prompt = request.negativePrompt;
    if (typeof request.seed === "number") input.seed = request.seed;
    if (request.imageUrl) input.image_url = request.imageUrl;

    const url = request.webhookUrl
      ? `${QUEUE}/${model}?fal_webhook=${encodeURIComponent(request.webhookUrl)}`
      : `${QUEUE}/${model}`;

    const submitted = await providerFetch<FalSubmitResponse>(url, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify(input),
    });

    if (!submitted.request_id) {
      throw new ProviderError("fal did not return a request id.");
    }

    return {
      providerJobId: submitted.request_id,
      status: "QUEUED",
      meta: { model },
    };
  }

  private base(meta: Record<string, unknown> | undefined, jobId: string): string {
    const model = typeof meta?.model === "string" ? meta.model : null;
    if (!model) {
      throw new ProviderError("Missing fal model reference for this job.");
    }
    return `${QUEUE}/${model}/requests/${jobId}`;
  }

  async getGenerationStatus(job: {
    providerJobId: string;
    meta?: Record<string, unknown>;
  }): Promise<ProviderStatusResult> {
    const status = await providerFetch<FalStatusResponse>(
      `${this.base(job.meta, job.providerJobId)}/status`,
      { headers: this.headers() },
    );

    switch (status.status) {
      case "IN_QUEUE":
        return { status: "QUEUED", progress: 5 };
      case "IN_PROGRESS":
        return { status: "PROCESSING", progress: 55 };
      case "COMPLETED": {
        const result = await this.fetchResult(job);
        const videoUrl = pickVideoUrl(result);
        if (!videoUrl) {
          return {
            status: "FAILED",
            progress: 100,
            error: "fal completed without returning a video.",
          };
        }
        return { status: "COMPLETED", progress: 100, videoUrl };
      }
      default:
        return {
          status: "FAILED",
          progress: 100,
          error: describeError(status.error) ?? "fal reported a failed job.",
        };
    }
  }

  private fetchResult(job: {
    providerJobId: string;
    meta?: Record<string, unknown>;
  }): Promise<FalResultResponse> {
    return providerFetch<FalResultResponse>(
      this.base(job.meta, job.providerJobId),
      { headers: this.headers() },
    );
  }

  async getGeneratedVideo(job: {
    providerJobId: string;
    meta?: Record<string, unknown>;
  }): Promise<{ url: string; contentType: string } | null> {
    const result = await this.fetchResult(job);
    const url = pickVideoUrl(result);
    if (!url) return null;
    return { url, contentType: result.video?.content_type ?? "video/mp4" };
  }

  async cancelGeneration(job: {
    providerJobId: string;
    meta?: Record<string, unknown>;
  }): Promise<void> {
    await providerFetch(`${this.base(job.meta, job.providerJobId)}/cancel`, {
      method: "PUT",
      headers: this.headers(),
    }).catch(() => {
      // Cancellation is best-effort: fal rejects it once a job is in flight.
    });
  }

  /**
   * fal signs webhooks with ED25519 keys fetched from their JWKS endpoint. We
   * do not depend on that here — instead every callback URL carries a
   * per-job secret that only fal and this server ever see, and the route
   * compares it against the stored value. An attacker who cannot guess a
   * 256-bit token cannot forge a completion.
   */
  async verifyWebhook(input: {
    rawBody: string;
    headers: Headers;
    secret: string | null;
  }) {
    return input.secret
      ? { ok: true }
      : { ok: false, reason: "Missing webhook secret." };
  }

  async parseWebhook(input: { rawBody: string }) {
    const payload = JSON.parse(input.rawBody) as {
      request_id?: string;
      status?: string;
      payload?: FalResultResponse;
      error?: unknown;
    };
    if (!payload.request_id) return null;

    if (payload.status === "OK" || payload.status === "COMPLETED") {
      const videoUrl = pickVideoUrl(payload.payload ?? {});
      return videoUrl
        ? {
            providerJobId: payload.request_id,
            status: "COMPLETED" as const,
            progress: 100,
            videoUrl,
          }
        : {
            providerJobId: payload.request_id,
            status: "FAILED" as const,
            progress: 100,
            error: "fal completed without returning a video.",
          };
    }

    return {
      providerJobId: payload.request_id,
      status: "FAILED" as const,
      progress: 100,
      error: describeError(payload.error) ?? "fal reported a failed job.",
    };
  }
}

function pickVideoUrl(result: FalResultResponse): string | null {
  if (result.video?.url) return result.video.url;
  const first = result.videos?.[0]?.url;
  return first ?? null;
}

function describeError(error: unknown): string | null {
  if (!error) return null;
  if (typeof error === "string") return error.slice(0, 300);
  if (typeof error === "object" && error !== null) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string") return message.slice(0, 300);
  }
  return null;
}
