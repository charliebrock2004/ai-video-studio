"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useSession } from "@/components/session/SessionProvider";
import { EmptyState } from "@/components/ui/Feedback";
import { IconFilm } from "@/components/ui/icons";
import { Button } from "@/components/ui/Button";
import { VideoCard } from "@/components/video/VideoCard";
import { VideoViewer } from "@/components/video/VideoViewer";
import { QueuePanel } from "@/components/workspace/QueuePanel";
import { useActiveGenerations } from "@/hooks/useActiveGenerations";
import { useGenerationActions } from "@/hooks/useGenerationActions";
import type { GenerationDto } from "@/lib/client/api";

/** Recent work plus the live queue, so the dashboard reflects running jobs. */
export function DashboardRecent({
  recent,
  running,
}: {
  recent: GenerationDto[];
  running: GenerationDto[];
}) {
  const { settings } = useSession();
  const [items, setItems] = useState(recent);
  const [viewing, setViewing] = useState<GenerationDto | null>(null);
  const queue = useActiveGenerations(running);

  const { justFinished, dropFinished } = queue;
  useEffect(() => {
    if (justFinished.length === 0) return;
    setItems((prev) =>
      prev.map(
        (item) => justFinished.find((f) => f.id === item.id) ?? item,
      ),
    );
    dropFinished();
  }, [justFinished, dropFinished]);

  const actions = useGenerationActions({
    onOpen: setViewing,
    onChanged: (generation) => {
      setItems((prev) =>
        prev.map((item) => (item.id === generation.id ? generation : item)),
      );
      setViewing((prev) => (prev?.id === generation.id ? generation : prev));
    },
    onRemoved: (id) => {
      setItems((prev) => prev.filter((item) => item.id !== id));
      queue.remove(id);
      setViewing((prev) => (prev?.id === id ? null : prev));
    },
  });

  return (
    <div className="flex flex-col gap-6">
      {queue.active.length > 0 ? (
        <QueuePanel generations={queue.active} onCancel={actions.onCancel!} />
      ) : null}

      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.09em] text-ink-faint">
            Recent generations
          </h2>
          <Link
            href="/videos"
            className="text-xs text-ink-dim transition-colors hover:text-ink"
          >
            View all →
          </Link>
        </div>

        {items.length === 0 ? (
          <EmptyState
            title="No generations yet"
            description="Your first video is one prompt away."
            icon={<IconFilm />}
            action={
              <Link href="/create">
                <Button variant="primary">Create a video</Button>
              </Link>
            }
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {items.map((generation) => (
              <VideoCard
                key={generation.id}
                generation={generation}
                actions={actions}
                autoplay={settings.autoplayPreviews}
              />
            ))}
          </div>
        )}
      </section>

      <VideoViewer
        generation={viewing}
        actions={actions}
        onClose={() => setViewing(null)}
      />
    </div>
  );
}
