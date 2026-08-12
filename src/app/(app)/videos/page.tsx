import { LibraryView } from "@/components/library/LibraryView";
import { getSessionUser } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { toGenerationDto } from "@/lib/generation/serialize";
import { reapStaleGenerations } from "@/lib/generation/service";

export const metadata = { title: "My Videos" };
export const dynamic = "force-dynamic";

const PAGE_SIZE = 24;

export default async function VideosPage() {
  const user = await getSessionUser();
  if (!user) return null;

  await reapStaleGenerations(user.id);

  const rows = await db.videoGeneration.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    take: PAGE_SIZE + 1,
    include: { favorite: { select: { id: true } } },
  });

  const hasMore = rows.length > PAGE_SIZE;
  const page = hasMore ? rows.slice(0, PAGE_SIZE) : rows;

  return (
    <LibraryView
      title="My Videos"
      description="Everything you've generated, newest first."
      initial={page.map(toGenerationDto)}
      initialCursor={hasMore ? (page[page.length - 1]?.id ?? null) : null}
    />
  );
}
