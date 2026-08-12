import type { AspectRatio } from "@/lib/domain/options";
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
 * Runway adapter — the public developer API:
 *   POST   https://api.dev.runwayml.com/v1/image_to_video
 *   POST   https://api.dev.runwayml.com/v1/text_to_video
 *   GET    https://api.dev.runwayml.com/v1/tasks/{id}
 *   DELETE https://api.dev.runwayml.com/v1/tasks/{id}
 *
 * Runway requires an explicit API version header and expresses aspect ratio as
 * concrete pixel pairs rather than ratios, so we map ours onto its accepted set.
 */

const API = process.env.RUNWAY_API_BASE ?? "https://api.dev.runwayml.com/v1";
const API_VERSION = process.env.RUNWAY_API_VERSION ?? "2024-11-06";

/** Runway accepts a fixed list of "width:height" strings. */
const RATIO_MAP: Record<AspectRatio, string> = {
  "16:9": "1280:720",
  "9:16": "720:1280",
  "1:1": "960:960",
  "4:5": "832:1104",
};

interface RunwayTask {
  id: string;
  status: "PENDING" | "THROTTLED" | "RUNNING" | "SUCCEEDED" | "FAILED" | string;
  progress?: number;
  output?: string[];
  failure?: string;
  failureCode?: string;
}

const capabilities: ProviderCapabilities = {
  textToVideo: true,
  imageToVideo: true,
  videoToVideo: false,
  // Runway's video endpoints take a single prompt string only.
  negativePrompt: false,
  seed: true,
  cancel: true,
  webhooks: false,
  durations: [5, 10],
  aspectRatios: ["16:9", "9:16", "1:1", "4:5"],
  maxResolution: "hd",
};

export class RunwayVideoProvider implements VideoProvider {
  readonly id = "runway";
  readonly displayName = "Runway";
  readonly capabilities = capabilities;

  isConfigured(): boolean {
    return Boolean(process.env.RUNWAY_API_KEY);
  }

  private headers(): HeadersInit {
    const key = process.env.RUNWAY_API_KEY;
    if (!key) throw new ProviderError("RUNWAY_API_KEY is not configured.");
    return {
      Authorization: `Bearer ${key}`,
      "X-Runway-Version": API_VERSION,
      "Content-Type": "application/json",
    };
  }

  async generateVideo(request: GenerationRequest): Promise<ProviderJobHandle> {
    // Runway's duration options are 5 or 10 seconds; 15 is rounded down rather
    // than silently failing at the API boundary.
    const duration = request.duration >= 10 ? 10 : 5;
    const promptText = composePrompt(request);

    const imageModel =
      process.env.RUNWAY_IMAGE_MODEL ?? "gen4_turbo";
    const textModel = process.env.RUNWAY_TEXT_MODEL ?? "veo3";

    const [endpoint, body] = request.imageUrl
      ? [
          "image_to_video",
          {
            model: imageModel,
            promptImage: request.imageUrl,
            promptText,
            ratio: RATIO_MAP[request.aspectRatio],
            duration,
            ...(typeof request.seed === "number" ? { seed: request.seed } : {}),
          },
        ]
      : [
          "text_to_video",
          {
            model: textModel,
            promptText,
            ratio: RATIO_MAP[request.aspectRatio],
            duration,
            ...(typeof request.seed === "number" ? { seed: request.seed } : {}),
          },
        ];

    const task = await providerFetch<RunwayTask>(`${API}/${endpoint}`, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify(body),
    });

    if (!task.id) throw new ProviderError("Runway did not return a task id.");

    return {
      providerJobId: task.id,
      status: "QUEUED",
      meta: { endpoint, model: request.imageUrl ? imageModel : textModel },
    };
  }

  async getGenerationStatus(job: {
    providerJobId: string;
  }): Promise<ProviderStatusResult> {
    const task = await providerFetch<RunwayTask>(
      `${API}/tasks/${job.providerJobId}`,
      { headers: this.headers() },
    );
    return toStatusResult(task);
  }

  async getGeneratedVideo(job: {
    providerJobId: string;
  }): Promise<{ url: string; contentType: string } | null> {
    const task = await providerFetch<RunwayTask>(
      `${API}/tasks/${job.providerJobId}`,
      { headers: this.headers() },
    );
    const url = task.output?.[0];
    return url ? { url, contentType: "video/mp4" } : null;
  }

  async cancelGeneration(job: { providerJobId: string }): Promise<void> {
    await providerFetch(`${API}/tasks/${job.providerJobId}`, {
      method: "DELETE",
      headers: this.headers(),
    }).catch(() => {
      // Runway rejects cancellation of finished tasks; that is not an error here.
    });
  }
}

function toStatusResult(task: RunwayTask): ProviderStatusResult {
  switch (task.status) {
    case "PENDING":
    case "THROTTLED":
      return { status: "QUEUED", progress: 5 };
    case "RUNNING":
      return {
        status: "PROCESSING",
        // Runway reports progress as 0..1.
        progress: Math.max(10, Math.round((task.progress ?? 0.5) * 100)),
      };
    case "SUCCEEDED": {
      const url = task.output?.[0];
      return url
        ? { status: "COMPLETED", progress: 100, videoUrl: url }
        : {
            status: "FAILED",
            progress: 100,
            error: "Runway succeeded without returning a video.",
          };
    }
    case "CANCELLED":
      return { status: "CANCELLED", progress: 100 };
    default:
      return {
        status: "FAILED",
        progress: 100,
        error: task.failure ?? task.failureCode ?? "Runway reported a failed task.",
      };
  }
}
