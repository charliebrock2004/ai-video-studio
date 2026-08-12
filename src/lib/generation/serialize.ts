import type { VideoGeneration } from "@prisma/client";
import type {
  AspectRatio,
  CameraMove,
  GenerationStatus,
  ModelTier,
  Resolution,
  Style,
} from "@/lib/domain/options";
import { assetUrl } from "@/lib/storage";

/** The shape the client consumes. Storage keys become authorized URLs here. */
export interface GenerationDto {
  id: string;
  prompt: string;
  negativePrompt: string | null;
  provider: string;
  model: ModelTier;
  status: GenerationStatus;
  progress: number;
  inputImageUrl: string | null;
  videoUrl: string | null;
  thumbnailUrl: string | null;
  duration: number;
  aspectRatio: AspectRatio;
  resolution: Resolution;
  style: Style;
  cameraMovement: CameraMove;
  seed: number | null;
  creditCost: number;
  error: string | null;
  parentId: string | null;
  derivedAs: string | null;
  favorite: boolean;
  createdAt: string;
  completedAt: string | null;
}

export function toGenerationDto(
  generation: VideoGeneration & { favorite?: { id: string } | null },
): GenerationDto {
  return {
    id: generation.id,
    prompt: generation.prompt,
    negativePrompt: generation.negativePrompt,
    provider: generation.provider,
    model: generation.model as ModelTier,
    status: generation.status as GenerationStatus,
    progress: generation.progress,
    inputImageUrl: generation.inputImage ? assetUrl(generation.inputImage) : null,
    videoUrl: generation.outputVideo ? assetUrl(generation.outputVideo) : null,
    thumbnailUrl: generation.thumbnail ? assetUrl(generation.thumbnail) : null,
    duration: generation.duration,
    aspectRatio: generation.aspectRatio as AspectRatio,
    resolution: generation.resolution as Resolution,
    style: generation.style as Style,
    cameraMovement: generation.cameraMovement as CameraMove,
    seed: generation.seed,
    creditCost: generation.creditCost,
    error: generation.error,
    parentId: generation.parentId,
    derivedAs: generation.derivedAs,
    favorite: Boolean(generation.favorite),
    createdAt: generation.createdAt.toISOString(),
    completedAt: generation.completedAt?.toISOString() ?? null,
  };
}
