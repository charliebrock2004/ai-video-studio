import type {
  AspectRatio,
  CameraMove,
  Duration,
  GenerationStatus,
  ModelTier,
  Resolution,
  Style,
} from "@/lib/domain/options";

/**
 * The contract every video backend implements. Nothing above this layer knows
 * which vendor is in play: the API routes, the job runner and the UI all speak
 * only in these types.
 */

export interface ProviderCapabilities {
  textToVideo: boolean;
  imageToVideo: boolean;
  /** Not implemented by any adapter yet; the seam exists so it can be added. */
  videoToVideo: boolean;
  negativePrompt: boolean;
  seed: boolean;
  cancel: boolean;
  webhooks: boolean;
  /** Durations the provider can actually produce, in seconds. */
  durations: readonly number[];
  aspectRatios: readonly AspectRatio[];
  maxResolution: Resolution;
}

export interface GenerationRequest {
  /** Our generation id. Used for idempotency and webhook correlation. */
  referenceId: string;
  prompt: string;
  negativePrompt?: string | null;
  model: ModelTier;
  duration: Duration;
  aspectRatio: AspectRatio;
  resolution: Resolution;
  style: Style;
  cameraMovement: CameraMove;
  seed?: number | null;
  /** Absolute, provider-fetchable URL of the reference image, if any. */
  imageUrl?: string | null;
  /** Absolute callback URL, present only when the provider supports webhooks. */
  webhookUrl?: string | null;
}

export interface ProviderJobHandle {
  providerJobId: string;
  status: GenerationStatus;
  /** Opaque provider state persisted on GenerationJob.providerMeta. */
  meta?: Record<string, unknown>;
}

export interface ProviderStatusResult {
  status: GenerationStatus;
  /** 0-100. Providers that do not report progress return a coarse estimate. */
  progress: number;
  videoUrl?: string | null;
  thumbnailUrl?: string | null;
  error?: string | null;
  meta?: Record<string, unknown>;
}

export interface WebhookVerification {
  ok: boolean;
  reason?: string;
}

export interface VideoProvider {
  readonly id: string;
  readonly displayName: string;
  readonly capabilities: ProviderCapabilities;

  /** True when the credentials this provider needs are present in the env. */
  isConfigured(): boolean;

  generateVideo(request: GenerationRequest): Promise<ProviderJobHandle>;

  getGenerationStatus(job: {
    providerJobId: string;
    meta?: Record<string, unknown>;
  }): Promise<ProviderStatusResult>;

  /**
   * Resolve the final video to a URL our storage layer can download. Separate
   * from getGenerationStatus because some providers require a second call to
   * mint a download link.
   */
  getGeneratedVideo(job: {
    providerJobId: string;
    meta?: Record<string, unknown>;
  }): Promise<{ url: string; contentType: string } | null>;

  cancelGeneration(job: {
    providerJobId: string;
    meta?: Record<string, unknown>;
  }): Promise<void>;

  /** Present only when `capabilities.webhooks` is true. */
  verifyWebhook?(input: {
    rawBody: string;
    headers: Headers;
    secret: string | null;
  }): Promise<WebhookVerification>;

  parseWebhook?(input: {
    rawBody: string;
    headers: Headers;
  }): Promise<(ProviderStatusResult & { providerJobId: string }) | null>;
}

/** Raised by adapters for expected, user-presentable failures. */
export class ProviderError extends Error {
  constructor(
    message: string,
    readonly retryable = false,
    readonly cause?: unknown,
  ) {
    super(message);
    this.name = "ProviderError";
  }
}
