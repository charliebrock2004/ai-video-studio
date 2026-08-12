"use client";

import { StatusPill } from "@/components/ui/Status";
import { ProgressBar } from "@/components/ui/Feedback";
import {
  IconDownload,
  IconExpand,
  IconHeart,
  IconRemix,
  IconTrash,
  IconVariation,
} from "@/components/ui/icons";
import { VideoSurface } from "@/components/video/VideoSurface";
import { aspectCss } from "@/lib/domain/options";
import { labelForModel } from "@/lib/domain/options";
import type { GenerationDto } from "@/lib/client/api";
import { cn } from "@/lib/cn";

export interface VideoCardActions {
  onOpen: (generation: GenerationDto) => void;
  onDownload: (generation: GenerationDto) => void;
  onFavorite: (generation: GenerationDto) => void;
  onRemix: (generation: GenerationDto) => void;
  onVariation: (generation: GenerationDto) => void;
  onDelete: (generation: GenerationDto) => void;
  onCancel?: (generation: GenerationDto) => void;
}

export function VideoCard({
  generation,
  actions,
  autoplay,
}: {
  generation: GenerationDto;
  actions: VideoCardActions;
  autoplay?: boolean;
}) {
  const done = generation.status === "COMPLETED" && generation.videoUrl;
  const running =
    generation.status === "QUEUED" || generation.status === "PROCESSING";

  return (
    <article className="group panel-flat animate-rise flex flex-col overflow-hidden transition-colors duration-300 hover:border-white/18">
      <div className="relative">
        {done ? (
          <VideoSurface
            src={generation.videoUrl!}
            aspectRatio={generation.aspectRatio}
            autoplay={autoplay}
            onClick={() => actions.onOpen(generation)}
          />
        ) : (
          <PlaceholderSurface generation={generation} />
        )}

        <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between p-2.5">
          <StatusPill status={generation.status} />
          <button
            onClick={() => actions.onFavorite(generation)}
            aria-label={generation.favorite ? "Remove favourite" : "Add favourite"}
            aria-pressed={generation.favorite}
            className={cn(
              "ring-focus tap-safe pointer-events-auto grid size-9 place-items-center rounded-full border backdrop-blur-md transition-colors",
              generation.favorite
                ? "border-ember/40 bg-ember/20 text-ember"
                : "border-white/12 bg-void/50 text-ink-dim hover:text-ink",
            )}
          >
            <IconHeart filled={generation.favorite} className="size-4" />
          </button>
        </div>

        {done ? (
          <button
            onClick={() => actions.onOpen(generation)}
            aria-label="Open full screen"
            className="ring-focus tap-safe absolute bottom-2.5 right-2.5 grid size-9 place-items-center rounded-full border border-white/12 bg-void/60 text-ink-dim backdrop-blur-md transition-colors hover:text-ink"
          >
            <IconExpand className="size-4" />
          </button>
        ) : null}
      </div>

      <div className="flex flex-1 flex-col gap-3 p-3.5">
        <p className="line-clamp-2 text-[13px] leading-relaxed text-ink-dim">
          {generation.prompt}
        </p>

        {running ? (
          <ProgressBar value={generation.progress} indeterminate={generation.progress < 12} />
        ) : null}

        {generation.status === "FAILED" && generation.error ? (
          <p className="rounded-lg border border-danger/25 bg-danger/8 px-2.5 py-2 text-[11px] leading-relaxed text-danger">
            {generation.error}
          </p>
        ) : null}

        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-ink-faint">
          <span className="font-medium text-ink-dim">
            {labelForModel(generation.model)}
          </span>
          <Dot />
          <span>{generation.duration}s</span>
          <Dot />
          <span>{generation.aspectRatio}</span>
          <Dot />
          <span>{formatDate(generation.createdAt)}</span>
        </div>

        <div className="mt-auto flex items-center gap-1.5 border-t border-white/6 pt-3">
          {running && actions.onCancel ? (
            <button
              onClick={() => actions.onCancel?.(generation)}
              className="ring-focus tap-safe h-9 flex-1 rounded-lg border border-white/10 text-xs text-ink-dim transition-colors hover:text-ink"
            >
              Cancel
            </button>
          ) : (
            <>
              <CardAction
                label="Download"
                disabled={!done}
                onClick={() => actions.onDownload(generation)}
              >
                <IconDownload className="size-4" />
              </CardAction>
              <CardAction
                label="Remix"
                onClick={() => actions.onRemix(generation)}
              >
                <IconRemix className="size-4" />
              </CardAction>
              <CardAction
                label="Create variation"
                disabled={!done}
                onClick={() => actions.onVariation(generation)}
              >
                <IconVariation className="size-4" />
              </CardAction>
              <CardAction
                label="Delete"
                tone="danger"
                className="ml-auto"
                onClick={() => actions.onDelete(generation)}
              >
                <IconTrash className="size-4" />
              </CardAction>
            </>
          )}
        </div>
      </div>
    </article>
  );
}

function PlaceholderSurface({ generation }: { generation: GenerationDto }) {
  const running =
    generation.status === "QUEUED" || generation.status === "PROCESSING";
  return (
    <div
      className="relative grid place-items-center bg-linear-to-br from-surface-2 to-surface-3"
      style={{ aspectRatio: aspectCss(generation.aspectRatio) }}
    >
      {generation.inputImageUrl ? (
        <img
          src={generation.inputImageUrl}
          alt=""
          className="absolute inset-0 size-full object-cover opacity-25 blur-[2px]"
        />
      ) : null}
      {running ? (
        <div className="relative flex flex-col items-center gap-3">
          <span className="animate-pulse-ring size-10 rounded-full border border-iris/40 bg-iris/10" />
          <span className="text-[11px] font-medium tabular-nums text-ink-dim">
            {generation.progress}%
          </span>
        </div>
      ) : (
        <span className="text-[11px] uppercase tracking-[0.12em] text-ink-faint">
          {generation.status === "FAILED" ? "No video" : "Cancelled"}
        </span>
      )}
    </div>
  );
}

function CardAction({
  label,
  children,
  onClick,
  disabled,
  tone = "default",
  className,
}: {
  label: string;
  children: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
  tone?: "default" | "danger";
  className?: string;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={label}
      aria-label={label}
      className={cn(
        "ring-focus tap-safe grid size-9 place-items-center rounded-lg transition-colors disabled:opacity-30",
        tone === "danger"
          ? "text-ink-faint hover:bg-danger/12 hover:text-danger"
          : "text-ink-faint hover:bg-white/6 hover:text-ink",
        className,
      )}
    >
      {children}
    </button>
  );
}

const Dot = () => <span className="opacity-40">·</span>;

export function formatDate(iso: string): string {
  const date = new Date(iso);
  const diffMs = Date.now() - date.getTime();
  const minutes = Math.round(diffMs / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days}d ago`;
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
