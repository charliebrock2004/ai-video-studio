import { randomBytes } from "node:crypto";
import type { GenerationJob, VideoGeneration } from "@prisma/client";
import { badRequest, forbidden, notFound } from "@/lib/api/http";
import { appUrl, isPublicOrigin } from "@/lib/config";
import { captureCredits, refundCredits, reserveCredits } from "@/lib/credits";
import { db } from "@/lib/db";
import { creditCost } from "@/lib/domain/pricing";
import { TERMINAL_STATUSES, type GenerationStatus } from "@/lib/domain/options";
import { resolveProvider } from "@/lib/providers/registry";
import {
  ProviderError,
  type ProviderStatusResult,
  type VideoProvider,
} from "@/lib/providers/types";
import { deleteAsset, ingestRemoteVideo, storage } from "@/lib/storage";
import type { CreateGenerationInput } from "@/lib/validation/schemas";

/** Hard ceiling on a single generation before the reaper fails it. */
const JOB_TTL_MS = 20 * 60_000;
/** How many concurrent in-flight generations one account may hold. */
const MAX_CONCURRENT = Number(process.env.MAX_CONCURRENT_GENERATIONS ?? 3);

export interface GenerationWithJob extends VideoGeneration {
  job: GenerationJob | null;
  favorite?: { id: string } | null;
}

/**
 * Create a generation.
 *
 * Ordering matters: the record and the credit reservation are written in one
 * transaction *before* the provider is called, so a crash mid-dispatch leaves a
 * recoverable row rather than a silent charge. If dispatch then fails, the
 * reservation is refunded and the row is marked FAILED with the reason.
 */
export async function createGeneration(
  userId: string,
  input: CreateGenerationInput,
): Promise<GenerationWithJob> {
  const provider = resolveProvider(input.provider);

  const inFlight = await db.videoGeneration.count({
    where: { userId, status: { in: ["QUEUED", "PROCESSING"] } },
  });
  if (inFlight >= MAX_CONCURRENT) {
    throw badRequest(
      `You already have ${inFlight} generations running. Wait for one to finish before starting another.`,
    );
  }

  assertSupported(provider, input);

  // A reference image must belong to the caller — never trust a client-supplied key.
  if (input.inputImage) {
    const asset = await db.storedAsset.findUnique({
      where: { key: input.inputImage },
    });
    if (!asset || asset.userId !== userId || asset.kind !== "image") {
      throw badRequest("That reference image is not available.");
    }
  }

  if (input.parentId) {
    const parent = await db.videoGeneration.findUnique({
      where: { id: input.parentId },
      select: { userId: true },
    });
    if (!parent || parent.userId !== userId) {
      throw badRequest("The source generation could not be found.");
    }
  }

  const cost = creditCost({
    model: input.model,
    resolution: input.resolution,
    duration: input.duration,
  });

  const created = await db.$transaction(async (tx) => {
    await reserveCredits(tx, userId, cost);

    return tx.videoGeneration.create({
      data: {
        userId,
        prompt: input.prompt,
        negativePrompt: input.negativePrompt ?? null,
        provider: provider.id,
        model: input.model,
        status: "QUEUED",
        progress: 0,
        inputImage: input.inputImage ?? null,
        duration: input.duration,
        aspectRatio: input.aspectRatio,
        resolution: input.resolution,
        style: input.style,
        cameraMovement: input.cameraMovement,
        seed: input.seed ?? null,
        creditCost: cost,
        parentId: input.parentId ?? null,
        derivedAs: input.derivedAs ?? null,
        job: {
          create: {
            provider: provider.id,
            status: "QUEUED",
            webhookSecret: randomBytes(24).toString("base64url"),
            expiresAt: new Date(Date.now() + JOB_TTL_MS),
          },
        },
      },
      include: { job: true },
    });
  });

  return dispatch(provider, created as GenerationWithJob);
}

/** Send the queued job to the provider and record the provider job id. */
async function dispatch(
  provider: VideoProvider,
  generation: GenerationWithJob,
): Promise<GenerationWithJob> {
  const job = generation.job;
  if (!job) throw new Error("Generation created without a job record.");

  try {
    const imageUrl = generation.inputImage
      ? await resolveImageUrl(provider, generation.inputImage)
      : null;

    const handle = await provider.generateVideo({
      referenceId: generation.id,
      prompt: generation.prompt,
      negativePrompt: generation.negativePrompt,
      model: generation.model as CreateGenerationInput["model"],
      duration: generation.duration as CreateGenerationInput["duration"],
      aspectRatio: generation.aspectRatio as CreateGenerationInput["aspectRatio"],
      resolution: generation.resolution as CreateGenerationInput["resolution"],
      style: generation.style as CreateGenerationInput["style"],
      cameraMovement:
        generation.cameraMovement as CreateGenerationInput["cameraMovement"],
      seed: generation.seed,
      imageUrl,
      webhookUrl: webhookUrlFor(provider, job.webhookSecret),
    });

    const updated = await db.videoGeneration.update({
      where: { id: generation.id },
      data: {
        status: handle.status,
        startedAt: new Date(),
        job: {
          update: {
            providerJobId: handle.providerJobId,
            providerMeta: handle.meta ? JSON.stringify(handle.meta) : null,
            status: handle.status,
          },
        },
      },
      include: { job: true },
    });

    return updated as GenerationWithJob;
  } catch (error) {
    const message =
      error instanceof ProviderError
        ? error.message
        : "The video provider could not start this generation.";
    if (!(error instanceof ProviderError)) {
      console.error("[generation] dispatch failed", error);
    }
    return settleFailure(generation, message);
  }
}

/**
 * Providers fetch reference images over the public internet, so a signed URL is
 * required. The local disk driver cannot mint one — we say so explicitly rather
 * than sending a URL the provider will fail to fetch.
 */
async function resolveImageUrl(
  provider: VideoProvider,
  key: string,
): Promise<string> {
  const signed = await storage().signedUrl(key, 3600);
  if (signed) return signed;

  if (provider.id === "mock") {
    // The mock provider never fetches the image; a placeholder is fine.
    return `local://${key}`;
  }

  throw new ProviderError(
    "Image-to-video needs object storage the provider can reach. Set STORAGE_DRIVER=s3 (S3, R2 or Supabase) to use reference images with a remote provider.",
  );
}

function webhookUrlFor(
  provider: VideoProvider,
  secret: string | null,
): string | null {
  if (!provider.capabilities.webhooks || !secret) return null;
  // A provider cannot call back into localhost, so we skip webhooks and rely on
  // polling in local development. On Netlify the origin comes from the
  // platform-provided URL even when APP_URL is not set explicitly.
  if (!isPublicOrigin()) return null;
  return `${appUrl()}/api/webhooks/${provider.id}?token=${secret}`;
}

function assertSupported(
  provider: VideoProvider,
  input: CreateGenerationInput,
): void {
  const caps = provider.capabilities;
  if (input.inputImage && !caps.imageToVideo) {
    throw badRequest(
      `${provider.displayName} does not support image-to-video generation.`,
    );
  }
  if (!input.inputImage && !caps.textToVideo) {
    throw badRequest(
      `${provider.displayName} requires a reference image.`,
    );
  }
  if (!caps.aspectRatios.includes(input.aspectRatio)) {
    throw badRequest(
      `${provider.displayName} does not support the ${input.aspectRatio} aspect ratio.`,
    );
  }
}

/**
 * Bring a generation up to date with its provider.
 *
 * Safe to call concurrently and repeatedly: terminal records short-circuit, and
 * credit settlement is guarded by a conditional update.
 */
export async function syncGeneration(
  generationId: string,
): Promise<GenerationWithJob | null> {
  const generation = (await db.videoGeneration.findUnique({
    where: { id: generationId },
    include: { job: true, favorite: { select: { id: true } } },
  })) as GenerationWithJob | null;

  if (!generation) return null;
  if (isTerminal(generation.status)) return generation;

  const job = generation.job;
  if (!job?.providerJobId) {
    // Dispatch never completed. Let the TTL decide rather than failing a job
    // that may still be mid-flight in another request.
    if (job && job.expiresAt.getTime() < Date.now()) {
      return settleFailure(generation, "The provider never accepted this job.");
    }
    return generation;
  }

  if (job.expiresAt.getTime() < Date.now()) {
    return settleFailure(
      generation,
      "This generation timed out before the provider returned a video.",
    );
  }

  let status: ProviderStatusResult;
  try {
    const provider = resolveProvider(generation.provider);
    status = await provider.getGenerationStatus({
      providerJobId: job.providerJobId,
      meta: parseMeta(job.providerMeta),
    });
  } catch (error) {
    const retryable = error instanceof ProviderError ? error.retryable : false;
    const attempts = job.attempts + 1;
    await db.generationJob.update({
      where: { id: job.id },
      data: {
        attempts,
        lastPolledAt: new Date(),
        lastError:
          error instanceof Error ? error.message.slice(0, 500) : "Unknown error",
      },
    });

    // Transient upstream errors should not burn the user's credits; give the
    // job several attempts before declaring it dead.
    if (retryable && attempts < 8) return generation;

    return settleFailure(
      generation,
      error instanceof ProviderError
        ? error.message
        : "Lost contact with the video provider.",
    );
  }

  return applyStatus(generation, status);
}

/** Apply a provider status to a generation. Shared by polling and webhooks. */
export async function applyStatus(
  generation: GenerationWithJob,
  status: ProviderStatusResult,
): Promise<GenerationWithJob> {
  if (isTerminal(generation.status)) return generation;

  if (generation.job) {
    await db.generationJob.update({
      where: { id: generation.job.id },
      data: {
        status: status.status,
        lastPolledAt: new Date(),
        attempts: { increment: 1 },
      },
    });
  }

  if (status.status === "FAILED") {
    return settleFailure(
      generation,
      status.error ?? "The provider could not complete this generation.",
    );
  }

  if (status.status === "CANCELLED") {
    return settleCancelled(generation);
  }

  if (status.status !== "COMPLETED") {
    const updated = await db.videoGeneration.update({
      where: { id: generation.id },
      data: {
        status: status.status,
        progress: Math.max(generation.progress, status.progress),
      },
      include: { job: true, favorite: { select: { id: true } } },
    });
    return updated as GenerationWithJob;
  }

  // Some providers report COMPLETED without an inline asset and require a
  // second call to mint a download link.
  let videoUrl = status.videoUrl ?? null;
  let contentType = "video/mp4";

  if (!videoUrl && generation.job?.providerJobId) {
    try {
      const provider = resolveProvider(generation.provider);
      const asset = await provider.getGeneratedVideo({
        providerJobId: generation.job.providerJobId,
        meta: parseMeta(generation.job.providerMeta),
      });
      if (asset) {
        videoUrl = asset.url;
        contentType = asset.contentType;
      }
    } catch (error) {
      console.error("[generation] failed to resolve video URL", error);
    }
  }

  if (!videoUrl) {
    return settleFailure(generation, "The provider returned no video.");
  }

  // Persist the bytes before declaring success — provider URLs expire.
  try {
    const stored = await ingestRemoteVideo({
      userId: generation.userId,
      url: videoUrl,
      contentType,
    });

    const updated = await db.$transaction(async (tx) => {
      const claimed = await tx.videoGeneration.updateMany({
        where: { id: generation.id, creditsSettled: false },
        data: {
          status: "COMPLETED",
          progress: 100,
          outputVideo: stored.key,
          sourceUrl: videoUrl,
          completedAt: new Date(),
          creditsSettled: true,
          error: null,
        },
      });

      // A concurrent poll already settled this one; do not charge twice.
      if (claimed.count === 1) {
        await captureCredits(
          tx,
          generation.userId,
          generation.creditCost,
          generation.id,
        );
      } else {
        await deleteAsset(stored.key);
      }

      return tx.videoGeneration.findUnique({
        where: { id: generation.id },
        include: { job: true, favorite: { select: { id: true } } },
      });
    });

    await db.generationJob
      .updateMany({
        where: { generationId: generation.id },
        data: { status: "COMPLETED" },
      })
      .catch(() => {});

    return updated as GenerationWithJob;
  } catch (error) {
    console.error("[generation] failed to store video", error);
    return settleFailure(
      generation,
      "The video was generated but could not be saved. Your credits were returned.",
    );
  }
}

/** Mark failed and refund the reservation exactly once. */
export async function settleFailure(
  generation: GenerationWithJob,
  message: string,
): Promise<GenerationWithJob> {
  const updated = await db.$transaction(async (tx) => {
    const claimed = await tx.videoGeneration.updateMany({
      where: { id: generation.id, creditsSettled: false },
      data: {
        status: "FAILED",
        progress: 100,
        error: message.slice(0, 500),
        completedAt: new Date(),
        creditsSettled: true,
      },
    });

    if (claimed.count === 1 && generation.creditCost > 0) {
      await refundCredits(
        tx,
        generation.userId,
        generation.creditCost,
        generation.id,
        "Generation failed",
      );
    }

    return tx.videoGeneration.findUnique({
      where: { id: generation.id },
      include: { job: true, favorite: { select: { id: true } } },
    });
  });

  await db.generationJob
    .updateMany({
      where: { generationId: generation.id },
      data: { status: "FAILED", lastError: message.slice(0, 500) },
    })
    .catch(() => {});

  return updated as GenerationWithJob;
}

async function settleCancelled(
  generation: GenerationWithJob,
): Promise<GenerationWithJob> {
  const updated = await db.$transaction(async (tx) => {
    const claimed = await tx.videoGeneration.updateMany({
      where: { id: generation.id, creditsSettled: false },
      data: {
        status: "CANCELLED",
        progress: 100,
        completedAt: new Date(),
        creditsSettled: true,
      },
    });

    if (claimed.count === 1 && generation.creditCost > 0) {
      await refundCredits(
        tx,
        generation.userId,
        generation.creditCost,
        generation.id,
        "Generation cancelled",
      );
    }

    return tx.videoGeneration.findUnique({
      where: { id: generation.id },
      include: { job: true, favorite: { select: { id: true } } },
    });
  });

  await db.generationJob
    .updateMany({
      where: { generationId: generation.id },
      data: { status: "CANCELLED" },
    })
    .catch(() => {});

  return updated as GenerationWithJob;
}

export async function cancelGeneration(
  userId: string,
  generationId: string,
): Promise<GenerationWithJob> {
  const generation = (await db.videoGeneration.findUnique({
    where: { id: generationId },
    include: { job: true, favorite: { select: { id: true } } },
  })) as GenerationWithJob | null;

  if (!generation) throw notFound("That generation no longer exists.");
  if (generation.userId !== userId) throw forbidden();
  if (isTerminal(generation.status)) {
    throw badRequest("That generation has already finished.");
  }

  if (generation.job?.providerJobId) {
    try {
      const provider = resolveProvider(generation.provider);
      await provider.cancelGeneration({
        providerJobId: generation.job.providerJobId,
        meta: parseMeta(generation.job.providerMeta),
      });
    } catch (error) {
      // The local record is cancelled regardless; the provider may bill it.
      console.warn("[generation] provider cancel failed", error);
    }
  }

  return settleCancelled(generation);
}

/**
 * Fail anything past its deadline. Called opportunistically from the list and
 * status endpoints so no generation can sit QUEUED forever, even if the process
 * that started it died.
 */
export async function reapStaleGenerations(userId?: string): Promise<number> {
  const stale = (await db.videoGeneration.findMany({
    where: {
      status: { in: ["QUEUED", "PROCESSING"] },
      ...(userId ? { userId } : {}),
      job: { expiresAt: { lt: new Date() } },
    },
    include: { job: true },
    take: 25,
  })) as GenerationWithJob[];

  for (const generation of stale) {
    await settleFailure(
      generation,
      "This generation timed out. Your credits have been returned.",
    );
  }

  return stale.length;
}

export function isTerminal(status: string): boolean {
  return TERMINAL_STATUSES.includes(status as GenerationStatus);
}

export function parseMeta(
  raw: string | null,
): Record<string, unknown> | undefined {
  if (!raw) return undefined;
  try {
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return undefined;
  }
}
