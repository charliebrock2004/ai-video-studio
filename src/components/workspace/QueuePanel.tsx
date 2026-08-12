"use client";

import { ProgressBar } from "@/components/ui/Feedback";
import { StatusPill } from "@/components/ui/Status";
import { IconClose } from "@/components/ui/icons";
import type { GenerationDto } from "@/lib/client/api";
import { labelForModel } from "@/lib/domain/options";

const STAGE_COPY = [
  { until: 15, text: "Reserving capacity" },
  { until: 45, text: "Interpreting the prompt" },
  { until: 75, text: "Rendering motion" },
  { until: 95, text: "Refining frames" },
  { until: 101, text: "Finishing up" },
];

/** Live queue for in-flight generations. */
export function QueuePanel({
  generations,
  onCancel,
}: {
  generations: GenerationDto[];
  onCancel: (generation: GenerationDto) => void;
}) {
  if (generations.length === 0) return null;

  return (
    <section className="flex flex-col gap-2.5">
      <h2 className="text-[11px] font-semibold uppercase tracking-[0.09em] text-ink-faint">
        In progress
      </h2>
      {generations.map((generation) => (
        <div
          key={generation.id}
          className="animate-rise panel-flat flex flex-col gap-2.5 p-3.5"
        >
          <div className="flex items-start justify-between gap-3">
            <p className="line-clamp-1 flex-1 text-[13px] text-ink-dim">
              {generation.prompt}
            </p>
            <button
              onClick={() => onCancel(generation)}
              aria-label="Cancel generation"
              className="ring-focus tap-safe -mr-1 -mt-1 grid size-8 shrink-0 place-items-center rounded-lg text-ink-faint transition-colors hover:bg-white/6 hover:text-ink"
            >
              <IconClose className="size-4" />
            </button>
          </div>

          <ProgressBar
            value={generation.progress}
            indeterminate={generation.progress < 12}
          />

          <div className="flex items-center justify-between gap-2 text-[11px] text-ink-faint">
            <span className="flex items-center gap-2">
              <StatusPill status={generation.status} />
              {stageFor(generation.progress)}
            </span>
            <span className="tabular-nums">
              {labelForModel(generation.model)} · {generation.progress}%
            </span>
          </div>
        </div>
      ))}
    </section>
  );
}

function stageFor(progress: number): string {
  return STAGE_COPY.find((stage) => progress < stage.until)?.text ?? "Working";
}
