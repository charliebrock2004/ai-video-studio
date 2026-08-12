"use client";

import { useEffect, useRef, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Badge } from "@/components/ui/Status";
import { Button } from "@/components/ui/Button";
import {
  IconClose,
  IconDownload,
  IconHeart,
  IconRemix,
  IconTrash,
  IconVariation,
} from "@/components/ui/icons";
import { formatDate, type VideoCardActions } from "@/components/video/VideoCard";
import { aspectCss, labelForCamera, labelForModel, labelForResolution, labelForStyle } from "@/lib/domain/options";
import type { GenerationDto } from "@/lib/client/api";

/** Full-screen player with the same action set as the card. */
export function VideoViewer({
  generation,
  actions,
  onClose,
}: {
  generation: GenerationDto | null;
  actions: VideoCardActions;
  onClose: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [playbackFailed, setPlaybackFailed] = useState(false);

  // Listeners are attached imperatively for the same reason as VideoSurface:
  // a decode failure fires before React's onError prop is listening.
  useEffect(() => {
    setPlaybackFailed(false);
    const video = videoRef.current;
    if (!video) return;
    if (video.error) setPlaybackFailed(true);
    const onError = () => setPlaybackFailed(true);
    video.addEventListener("error", onError);
    return () => video.removeEventListener("error", onError);
  }, [generation?.id]);

  if (!generation) return null;

  return (
    <Modal open onClose={onClose} variant="viewer">
      <div className="flex items-center justify-between gap-3 pb-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge>{labelForModel(generation.model)}</Badge>
          <Badge>{generation.duration}s</Badge>
          <Badge>{generation.aspectRatio}</Badge>
          <Badge>{labelForResolution(generation.resolution)}</Badge>
          <Badge className="hidden sm:inline-flex">
            {formatDate(generation.createdAt)}
          </Badge>
        </div>
        <button
          onClick={onClose}
          aria-label="Close"
          className="ring-focus tap-safe grid size-10 shrink-0 place-items-center rounded-full border border-white/10 bg-surface/70 text-ink-dim backdrop-blur-md hover:text-ink"
        >
          <IconClose className="size-4.5" />
        </button>
      </div>

      <div className="flex min-h-0 flex-1 items-center justify-center">
        {generation.videoUrl ? (
          <video
            key={generation.id}
            ref={videoRef}
            src={generation.videoUrl}
            controls
            autoPlay
            loop
            playsInline
            className="max-h-[68dvh] w-auto max-w-full rounded-xl bg-black shadow-[0_40px_120px_-40px_rgba(0,0,0,1)]"
            style={{ aspectRatio: aspectCss(generation.aspectRatio) }}
          />
        ) : (
          <p className="text-sm text-ink-dim">This generation has no video.</p>
        )}
      </div>

      <div className="mt-4 space-y-3">
        {playbackFailed ? (
          <p className="rounded-lg border border-warn/30 bg-warn/8 px-3 py-2 text-xs text-warn">
            Your browser could not play this file. Downloading it will still give
            you the original video.
          </p>
        ) : null}
        <p className="text-sm leading-relaxed text-ink-dim">{generation.prompt}</p>
        {generation.negativePrompt ? (
          <p className="text-xs text-ink-faint">
            <span className="font-medium">Avoid:</span> {generation.negativePrompt}
          </p>
        ) : null}
        <p className="text-xs text-ink-faint">
          {labelForStyle(generation.style)} · {labelForCamera(generation.cameraMovement)}
          {generation.seed !== null ? ` · seed ${generation.seed}` : ""}
          {` · ${generation.creditCost} credits`}
        </p>

        <div className="flex flex-wrap gap-2">
          <Button
            variant="primary"
            icon={<IconDownload className="size-4" />}
            onClick={() => actions.onDownload(generation)}
            disabled={!generation.videoUrl}
          >
            Download
          </Button>
          <Button
            icon={<IconRemix className="size-4" />}
            onClick={() => actions.onRemix(generation)}
          >
            Remix
          </Button>
          <Button
            icon={<IconVariation className="size-4" />}
            onClick={() => actions.onVariation(generation)}
            disabled={!generation.videoUrl}
          >
            Variation
          </Button>
          <Button
            icon={<IconHeart filled={generation.favorite} className="size-4" />}
            onClick={() => actions.onFavorite(generation)}
          >
            {generation.favorite ? "Favourited" : "Favourite"}
          </Button>
          <Button
            variant="danger"
            icon={<IconTrash className="size-4" />}
            onClick={() => actions.onDelete(generation)}
            className="ml-auto"
          >
            Delete
          </Button>
        </div>
      </div>
    </Modal>
  );
}
