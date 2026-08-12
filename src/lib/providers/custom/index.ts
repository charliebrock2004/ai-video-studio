import { dimensionsFor } from "@/lib/domain/options";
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
 * Bring-your-own-endpoint adapter.
 *
 * Point CUSTOM_VIDEO_API_URL at any service — a self-hosted model, an internal
 * gateway, a vendor we have not written a dedicated adapter for — that speaks
 * this three-route contract:
 *
 *   POST {base}/generate      { prompt, ... }  -> { id }
 *   GET  {base}/status/{id}                    -> { status, progress?, video_url?, error? }
 *   POST {base}/cancel/{id}
 *
 * `status` is one of queued | processing | completed | failed | cancelled.
 * Authentication is a bearer token from CUSTOM_VIDEO_API_KEY when set.
 */

interface CustomStatusPayload {
  status?: string;
  progress?: number;
  video_url?: string | null;
  thumbnail_url?: string | null;
  error?: string | null;
}

const capabilities: ProviderCapabilities = {
  textToVideo: true,
  imageToVideo: true,
  videoToVideo: false,
  negativePrompt: true,
  seed: true,
  cancel: true,
  webhooks: false,
  durations: [5, 10, 15],
  aspectRatios: ["16:9", "9:16", "1:1", "4:5"],
  maxResolution: "max",
};

export class CustomVideoProvider implements VideoProvider {
  readonly id = "custom";
  readonly displayName = "Custom endpoint";
  readonly capabilities = capabilities;

  isConfigured(): boolean {
    return Boolean(process.env.CUSTOM_VIDEO_API_URL);
  }

  private base(): string {
    const base = process.env.CUSTOM_VIDEO_API_URL;
    if (!base) throw new ProviderError("CUSTOM_VIDEO_API_URL is not configured.");
    return base.replace(/\/$/, "");
  }

  private headers(): HeadersInit {
    const key = process.env.CUSTOM_VIDEO_API_KEY;
    return {
      "Content-Type": "application/json",
      ...(key ? { Authorization: `Bearer ${key}` } : {}),
    };
  }

  async generateVideo(request: GenerationRequest): Promise<ProviderJobHandle> {
    const { width, height } = dimensionsFor(request.aspectRatio, request.resolution);
    const payload = await providerFetch<{ id?: string }>(`${this.base()}/generate`, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify({
        reference_id: request.referenceId,
        prompt: composePrompt(request),
        raw_prompt: request.prompt,
        negative_prompt: request.negativePrompt ?? null,
        duration: request.duration,
        aspect_ratio: request.aspectRatio,
        resolution: request.resolution,
        width,
        height,
        style: request.style,
        camera: request.cameraMovement,
        seed: request.seed ?? null,
        image_url: request.imageUrl ?? null,
      }),
    });

    if (!payload.id) {
      throw new ProviderError("The custom endpoint did not return a job id.");
    }
    return { providerJobId: payload.id, status: "QUEUED" };
  }

  async getGenerationStatus(job: {
    providerJobId: string;
  }): Promise<ProviderStatusResult> {
    const payload = await providerFetch<CustomStatusPayload>(
      `${this.base()}/status/${job.providerJobId}`,
      { headers: this.headers() },
    );
    return normalise(payload);
  }

  async getGeneratedVideo(job: {
    providerJobId: string;
  }): Promise<{ url: string; contentType: string } | null> {
    const payload = await providerFetch<CustomStatusPayload>(
      `${this.base()}/status/${job.providerJobId}`,
      { headers: this.headers() },
    );
    return payload.video_url
      ? { url: payload.video_url, contentType: "video/mp4" }
      : null;
  }

  async cancelGeneration(job: { providerJobId: string }): Promise<void> {
    await providerFetch(`${this.base()}/cancel/${job.providerJobId}`, {
      method: "POST",
      headers: this.headers(),
    }).catch(() => {});
  }
}

function normalise(payload: CustomStatusPayload): ProviderStatusResult {
  const status = (payload.status ?? "").toLowerCase();
  const progress = clamp(payload.progress);

  if (status === "completed" || status === "succeeded") {
    return payload.video_url
      ? {
          status: "COMPLETED",
          progress: 100,
          videoUrl: payload.video_url,
          thumbnailUrl: payload.thumbnail_url ?? null,
        }
      : {
          status: "FAILED",
          progress: 100,
          error: "The custom endpoint completed without a video URL.",
        };
  }
  if (status === "cancelled" || status === "canceled") {
    return { status: "CANCELLED", progress: 100 };
  }
  if (status === "failed" || status === "error") {
    return {
      status: "FAILED",
      progress: 100,
      error: payload.error ?? "The custom endpoint reported a failure.",
    };
  }
  if (status === "processing" || status === "running") {
    return { status: "PROCESSING", progress: progress ?? 55 };
  }
  return { status: "QUEUED", progress: progress ?? 5 };
}

function clamp(value: number | undefined): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value)) return undefined;
  // Accept either 0..1 or 0..100 and normalise to percent.
  const percent = value <= 1 ? value * 100 : value;
  return Math.min(100, Math.max(0, Math.round(percent)));
}
