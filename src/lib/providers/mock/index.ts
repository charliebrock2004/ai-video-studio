import { createHash, randomBytes } from "node:crypto";
import { appUrl } from "@/lib/config";
import type {
  GenerationRequest,
  ProviderCapabilities,
  ProviderJobHandle,
  ProviderStatusResult,
  VideoProvider,
} from "@/lib/providers/types";

/**
 * Development provider.
 *
 * It does NOT generate anything with AI — it replays a bundled CC0 clip after a
 * simulated wait, so the full pipeline (queueing, progress, storage, credits,
 * library) can be exercised without spending money. Everything it returns is
 * labelled as simulated, and the app never presents its output as a real
 * generation: `provider` is stored as "mock" on the record.
 *
 * State lives entirely in the job id, which encodes the start time and the
 * simulated latency. That makes status a pure function of the clock — it
 * survives dev hot-reloads, server restarts and multiple processes, where an
 * in-memory job map would not.
 */

const SAMPLES = ["/samples/flower.mp4", "/samples/friday.mp4"] as const;

const envInt = (raw: string | undefined, fallback: number) => {
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

const envFloat = (raw: string | undefined, fallback: number) => {
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 && n <= 1 ? n : fallback;
};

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

interface DecodedJob {
  startedAt: number;
  latencyMs: number;
  shouldFail: boolean;
  sampleIndex: number;
}

function decode(providerJobId: string): DecodedJob | null {
  const [prefix, start, latency, fail, sample] = providerJobId.split("_");
  if (prefix !== "mock") return null;
  const startedAt = Number(start);
  const latencyMs = Number(latency);
  if (!Number.isFinite(startedAt) || !Number.isFinite(latencyMs)) return null;
  return {
    startedAt,
    latencyMs,
    shouldFail: fail === "1",
    sampleIndex: Number(sample) === 1 ? 1 : 0,
  };
}

/** Deterministic 0..1 from a string, so the same prompt always behaves alike. */
function hashUnit(value: string): number {
  const digest = createHash("sha256").update(value).digest();
  return (digest.readUInt32BE(0) % 10_000) / 10_000;
}

export class MockVideoProvider implements VideoProvider {
  readonly id = "mock";
  readonly displayName = "Development (simulated)";
  readonly capabilities = capabilities;

  isConfigured(): boolean {
    return true;
  }

  async generateVideo(
    request: GenerationRequest,
  ): Promise<ProviderJobHandle> {
    const base = envInt(process.env.MOCK_LATENCY_MS, 14_000);
    // Longer clips and heavier tiers "take longer", so progress UI is realistic.
    const tierFactor =
      request.model === "cinematic" ? 1.6 : request.model === "quality" ? 1.25 : 1;
    const latencyMs = Math.round(base * tierFactor * (request.duration / 5));

    // Deterministic failure injection lets the failure path be tested on demand:
    // any prompt containing "trigger-failure" always fails.
    const forced = /trigger-failure/i.test(request.prompt);
    const rate = envFloat(process.env.MOCK_FAILURE_RATE, 0);
    const shouldFail = forced || hashUnit(request.referenceId) < rate;

    const sampleIndex =
      request.aspectRatio === "9:16" || request.aspectRatio === "4:5" ? 1 : 0;

    const nonce = randomBytes(4).toString("hex");
    return {
      providerJobId: `mock_${Date.now()}_${latencyMs}_${shouldFail ? 1 : 0}_${sampleIndex}_${nonce}`,
      status: "QUEUED",
      meta: { simulated: true, sample: SAMPLES[sampleIndex] },
    };
  }

  async getGenerationStatus(job: {
    providerJobId: string;
  }): Promise<ProviderStatusResult> {
    const decoded = decode(job.providerJobId);
    if (!decoded) {
      return { status: "FAILED", progress: 0, error: "Unrecognised mock job id." };
    }

    const elapsed = Date.now() - decoded.startedAt;
    const ratio = Math.min(1, elapsed / decoded.latencyMs);

    if (ratio < 0.12) return { status: "QUEUED", progress: Math.round(ratio * 60) };

    if (ratio < 1) {
      return {
        status: "PROCESSING",
        // Ease-out so the bar moves quickly at first, then settles near the end.
        progress: Math.min(96, Math.round(8 + 88 * Math.pow(ratio, 0.7))),
      };
    }

    if (decoded.shouldFail) {
      return {
        status: "FAILED",
        progress: 100,
        error: "Simulated provider failure (development provider).",
      };
    }

    return {
      status: "COMPLETED",
      progress: 100,
      videoUrl: this.sampleUrl(decoded.sampleIndex),
    };
  }

  async getGeneratedVideo(job: {
    providerJobId: string;
  }): Promise<{ url: string; contentType: string } | null> {
    const decoded = decode(job.providerJobId);
    if (!decoded || decoded.shouldFail) return null;
    return {
      url: this.sampleUrl(decoded.sampleIndex),
      contentType: "video/mp4",
    };
  }

  async cancelGeneration(): Promise<void> {
    // Nothing to cancel — the caller marks the record CANCELLED and stops polling.
  }

  private sampleUrl(index: number): string {
    const base = appUrl();
    return `${base}${SAMPLES[index] ?? SAMPLES[0]}`;
  }
}
