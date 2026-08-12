import { CreateWorkspace } from "@/components/workspace/CreateWorkspace";
import { getSessionUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { toGenerationDto } from "@/lib/generation/serialize";
import type { WorkspaceSeed } from "@/hooks/useWorkspaceState";
import type {
  AspectRatio,
  CameraMove,
  Duration,
  ModelTier,
  Resolution,
  Style,
} from "@/lib/domain/options";

export const metadata = { title: "Create" };
export const dynamic = "force-dynamic";

/**
 * Remix and variation are expressed as links into this page
 * (`/create?remix=<id>`), so a seeded workspace is shareable and survives a
 * refresh. The source generation is loaded server-side and ownership-checked.
 */
export default async function CreatePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await getSessionUser();
  if (!user) return null;

  const params = await searchParams;
  const remixId = single(params.remix);
  const variationId = single(params.variation);
  const sourceId = remixId ?? variationId;

  const [source, recent, running] = await Promise.all([
    sourceId
      ? db.videoGeneration.findFirst({
          where: { id: sourceId, userId: user.id },
        })
      : null,
    db.videoGeneration.findMany({
      where: { userId: user.id, status: { notIn: ["QUEUED", "PROCESSING"] } },
      orderBy: { createdAt: "desc" },
      take: 6,
      include: { favorite: { select: { id: true } } },
    }),
    db.videoGeneration.findMany({
      where: { userId: user.id, status: { in: ["QUEUED", "PROCESSING"] } },
      orderBy: { createdAt: "desc" },
      take: 6,
      include: { favorite: { select: { id: true } } },
    }),
  ]);

  const seed: WorkspaceSeed | undefined = source
    ? {
        prompt: source.prompt,
        negativePrompt: source.negativePrompt ?? "",
        model: source.model as ModelTier,
        aspectRatio: source.aspectRatio as AspectRatio,
        duration: source.duration as Duration,
        resolution: source.resolution as Resolution,
        style: source.style as Style,
        cameraMovement: source.cameraMovement as CameraMove,
        // A variation keeps the look but re-rolls the seed; a remix keeps
        // everything so the user can edit deliberately.
        seed: variationId ? null : source.seed,
        provider: source.provider,
        inputImageKey: source.inputImage,
        inputImageUrl: source.inputImage
          ? `/api/files/${source.inputImage
              .split("/")
              .map(encodeURIComponent)
              .join("/")}`
          : null,
        parentId: source.id,
        derivedAs: variationId ? "VARIATION" : "REMIX",
      }
    : undefined;

  return (
    <CreateWorkspace
      seed={seed}
      recent={recent.map(toGenerationDto)}
      running={running.map(toGenerationDto)}
    />
  );
}

function single(value: string | string[] | undefined): string | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}
