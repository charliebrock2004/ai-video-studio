import type { Resolution } from "@/lib/domain/options";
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
 * Luma Dream Machine adapter:
 *   POST   https://api.lumalabs.ai/dream-machine/v1/generations
 *   GET    https://api.lumalabs.ai/dream-machine/v1/generations/{id}
 *   DELETE https://api.lumalabs.ai/dream-machine/v1/generations/{id}
 *
 * Image-to-video is expressed through keyframes rather than a separate
 * endpoint: frame0 seeds the clip with the reference image.
 */

const API =
  process.env.LUMA_API_BASE ?? "https://api.lumalabs.ai/dream-machine/v1";

const RESOLUTION_MAP: Record<Resolution, string> = {
  standard: "540p",
  hd: "720p",
  max: "1080p",
};

interface LumaGeneration {
  id: string;
  state: "queued" | "dreaming" | "completed" | "failed" | string;
  failure_reason?: string | null;
  assets?: { video?: string; image?: string } | null;
}

const capabilities: ProviderCapabilities = {
  textToVideo: true,
  imageToVideo: true,
  videoToVideo: false,
  negativePrompt: false,
  seed: false,
  cancel: true,
  webhooks: true,
  durations: [5, 9],
  aspectRatios: ["16:9", "9:16", "1:1", "4:5"],
  maxResolution: "max",
};

export class LumaVideoProvider implements VideoProvider {
  readonly id = "luma";
  readonly displayName = "Luma Dream Machine";
  readonly capabilities = capabilities;

  isConfigured(): boolean {
    return Boolean(process.env.LUMA_API_KEY);
  }

  private headers(): HeadersInit {
    const key = process.env.LUMA_API_KEY;
    if (!key) throw new ProviderError("LUMA_API_KEY is not configured.");
    return {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    };
  }

  async generateVideo(request: GenerationRequest): Promise<ProviderJobHandle> {
    // Luma accepts 5s or 9s clips; anything longer is clamped to its maximum.
    const seconds = request.duration >= 10 ? 9 : 5;

    const body: Record<string, unknown> = {
      prompt: composePrompt(request),
      model: process.env.LUMA_MODEL ?? "ray-2",
      aspect_ratio: request.aspectRatio,
      resolution: RESOLUTION_MAP[request.resolution],
      duration: `${seconds}s`,
    };
    if (request.imageUrl) {
      body.keyframes = {
        frame0: { type: "image", url: request.imageUrl },
      };
    }
    if (request.webhookUrl) body.callback_url = request.webhookUrl;

    const generation = await providerFetch<LumaGeneration>(`${API}/generations`, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify(body),
    });

    if (!generation.id) {
      throw new ProviderError("Luma did not return a generation id.");
    }

    return { providerJobId: generation.id, status: "QUEUED" };
  }

  async getGenerationStatus(job: {
    providerJobId: string;
  }): Promise<ProviderStatusResult> {
    const generation = await providerFetch<LumaGeneration>(
      `${API}/generations/${job.providerJobId}`,
      { headers: this.headers() },
    );
    return toStatusResult(generation);
  }

  async getGeneratedVideo(job: {
    providerJobId: string;
  }): Promise<{ url: string; contentType: string } | null> {
    const generation = await providerFetch<LumaGeneration>(
      `${API}/generations/${job.providerJobId}`,
      { headers: this.headers() },
    );
    const url = generation.assets?.video;
    return url ? { url, contentType: "video/mp4" } : null;
  }

  async cancelGeneration(job: { providerJobId: string }): Promise<void> {
    await providerFetch(`${API}/generations/${job.providerJobId}`, {
      method: "DELETE",
      headers: this.headers(),
    }).catch(() => {
      // Best effort — Luma refuses to remove generations already in flight.
    });
  }

  async verifyWebhook(input: { secret: string | null }) {
    // Luma posts to the callback URL without a signature, so authenticity comes
    // from the unguessable per-job token embedded in that URL.
    return input.secret
      ? { ok: true }
      : { ok: false, reason: "Missing webhook secret." };
  }

  async parseWebhook(input: { rawBody: string }) {
    const generation = JSON.parse(input.rawBody) as LumaGeneration;
    if (!generation.id) return null;
    return { providerJobId: generation.id, ...toStatusResult(generation) };
  }
}

function toStatusResult(generation: LumaGeneration): ProviderStatusResult {
  switch (generation.state) {
    case "queued":
      return { status: "QUEUED", progress: 5 };
    case "dreaming":
      return { status: "PROCESSING", progress: 55 };
    case "completed": {
      const url = generation.assets?.video;
      return url
        ? { status: "COMPLETED", progress: 100, videoUrl: url }
        : {
            status: "FAILED",
            progress: 100,
            error: "Luma completed without returning a video.",
          };
    }
    default:
      return {
        status: "FAILED",
        progress: 100,
        error: generation.failure_reason ?? "Luma reported a failed generation.",
      };
  }
}
