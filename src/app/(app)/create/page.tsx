import { CreateWorkspace } from "@/components/workspace/CreateWorkspace";
import { getSessionUser } from "@/lib/auth/session";
import { and, desc, eq, inArray, notInArray } from "drizzle-orm";
import { db } from "@/lib/db";
import { videoGenerations } from "@/db/schema";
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
      ? db.query.videoGenerations.findFirst({
          where: and(
            eq(videoGenerations.id, sourceId),
            eq(videoGenerations.userId, user.id),
          ),
        })
      : null,
    db.query.videoGenerations.findMany({
      where: and(
        eq(videoGenerations.userId, user.id),
        notInArray(videoGenerations.status, ["QUEUED", "PROCESSING"]),
      ),
      orderBy: [desc(videoGenerations.createdAt)],
      limit: 6,
      with: { favorite: { columns: { id: true } } },
    }),
    db.query.videoGenerations.findMany({
      where: and(
        eq(videoGenerations.userId, user.id),
        inArray(videoGenerations.status, ["QUEUED", "PROCESSING"]),
      ),
      orderBy: [desc(videoGenerations.createdAt)],
      limit: 6,
      with: { favorite: { columns: { id: true } } },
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
      recent={recent.map((row) => toGenerationDto({ ...row, favorite: row.favorite ?? null }))}
      running={running.map((row) => toGenerationDto({ ...row, favorite: row.favorite ?? null }))}
    />
  );
}

function single(value: string | string[] | undefined): string | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}
