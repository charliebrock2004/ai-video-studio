"use client";

import { useState } from "react";
import { OptionGroup } from "@/components/ui/OptionGroup";
import { Select, TextArea, TextInput } from "@/components/ui/Field";
import { IconChevron } from "@/components/ui/icons";
import {
  ASPECT_RATIO_META,
  CAMERA_MOVE_META,
  DURATION_META,
  MODEL_TIER_META,
  RESOLUTION_META,
  STYLE_META,
} from "@/lib/domain/options";
import type { ProviderSummary } from "@/lib/client/api";
import type { WorkspaceState } from "@/hooks/useWorkspaceState";
import { cn } from "@/lib/cn";

interface Props {
  state: WorkspaceState;
  update: <K extends keyof WorkspaceState>(
    key: K,
    value: WorkspaceState[K],
  ) => void;
  providers: ProviderSummary[];
  activeProvider: ProviderSummary | undefined;
  disabled?: boolean;
}

export function SettingsPanel({
  state,
  update,
  providers,
  activeProvider,
  disabled,
}: Props) {
  const capabilities = activeProvider?.capabilities;

  // Durations the selected backend can genuinely produce are marked; the rest
  // are still offered but labelled, since adapters clamp rather than fail.
  const durationOptions = DURATION_META.map((option) => ({
    ...option,
    hint:
      capabilities && !capabilities.durations.includes(option.value)
        ? "clamped"
        : undefined,
  }));

  return (
    <div className="flex flex-col gap-5">
      <OptionGroup
        label="Model"
        options={MODEL_TIER_META}
        value={state.model}
        onChange={(value) => update("model", value)}
        layout="grid"
        columns={3}
      />

      <div className="grid grid-cols-2 gap-4">
        <OptionGroup
          label="Aspect ratio"
          options={ASPECT_RATIO_META}
          value={state.aspectRatio}
          onChange={(value) => update("aspectRatio", value)}
          layout="grid"
          columns={2}
        />
        <div className="flex flex-col gap-5">
          <OptionGroup
            label="Duration"
            options={durationOptions}
            value={state.duration}
            onChange={(value) => update("duration", value)}
            layout="grid"
            columns={3}
          />
          <OptionGroup
            label="Quality"
            options={RESOLUTION_META}
            value={state.resolution}
            onChange={(value) => update("resolution", value)}
            layout="grid"
            columns={3}
          />
        </div>
      </div>

      <OptionGroup
        label="Camera"
        options={CAMERA_MOVE_META}
        value={state.cameraMovement}
        onChange={(value) => update("cameraMovement", value)}
        layout="chips"
      />

      <OptionGroup
        label="Style"
        options={STYLE_META}
        value={state.style}
        onChange={(value) => update("style", value)}
        layout="chips"
      />

      <Advanced>
        <TextArea
          label="Negative prompt"
          rows={2}
          value={state.negativePrompt}
          onChange={(e) => update("negativePrompt", e.target.value)}
          placeholder="What to avoid — blurry, distorted hands, text overlays…"
          disabled={disabled}
          hint={
            capabilities && !capabilities.negativePrompt
              ? "The selected provider ignores negative prompts."
              : undefined
          }
        />

        <div className="grid gap-4 sm:grid-cols-2">
          <TextInput
            label="Seed"
            type="number"
            inputMode="numeric"
            min={0}
            max={2147483647}
            value={state.seed ?? ""}
            onChange={(e) =>
              update("seed", e.target.value === "" ? null : Number(e.target.value))
            }
            placeholder="Random"
            disabled={disabled}
            hint={
              capabilities && !capabilities.seed
                ? "Not supported by this provider."
                : "Reuse a seed to keep results consistent."
            }
          />

          <Select
            label="Provider"
            value={state.provider ?? ""}
            onChange={(e) => update("provider", e.target.value || null)}
            disabled={disabled}
            hint="Server default is used when left on Automatic."
          >
            <option value="">Automatic</option>
            {providers.map((provider) => (
              <option
                key={provider.id}
                value={provider.id}
                disabled={!provider.configured}
              >
                {provider.displayName}
                {provider.configured ? "" : " — not configured"}
              </option>
            ))}
          </Select>
        </div>
      </Advanced>
    </div>
  );
}

function Advanced({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-xl border border-white/8">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        className="ring-focus tap-safe flex h-11 w-full items-center justify-between px-3.5 text-[11px] font-semibold uppercase tracking-[0.09em] text-ink-faint transition-colors hover:text-ink-dim"
      >
        Advanced settings
        <IconChevron
          className={cn(
            "size-4 transition-transform duration-300",
            open && "rotate-90",
          )}
        />
      </button>
      {open ? (
        <div className="animate-rise flex flex-col gap-4 border-t border-white/8 p-3.5">
          {children}
        </div>
      ) : null}
    </div>
  );
}
