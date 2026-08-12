"use client";

import { useCallback, useState } from "react";
import type {
  AspectRatio,
  CameraMove,
  Duration,
  ModelTier,
  Resolution,
  Style,
} from "@/lib/domain/options";
import type { SettingsDto } from "@/lib/client/api";

export interface WorkspaceState {
  prompt: string;
  negativePrompt: string;
  model: ModelTier;
  aspectRatio: AspectRatio;
  duration: Duration;
  resolution: Resolution;
  style: Style;
  cameraMovement: CameraMove;
  seed: number | null;
  provider: string | null;
  inputImageKey: string | null;
  inputImageUrl: string | null;
  /** Set when the form was seeded from an existing generation. */
  parentId: string | null;
  derivedAs: "REMIX" | "VARIATION" | null;
}

/** Seed values passed from a remix/variation link. */
export type WorkspaceSeed = Partial<WorkspaceState>;

export function initialWorkspaceState(
  settings: SettingsDto,
  seed?: WorkspaceSeed,
): WorkspaceState {
  return {
    prompt: "",
    negativePrompt: "",
    model: settings.defaultModel as ModelTier,
    aspectRatio: settings.defaultAspectRatio as AspectRatio,
    duration: settings.defaultDuration as Duration,
    resolution: settings.defaultResolution as Resolution,
    style: settings.defaultStyle as Style,
    cameraMovement: settings.defaultCamera as CameraMove,
    seed: null,
    provider: settings.defaultProvider,
    inputImageKey: null,
    inputImageUrl: null,
    parentId: null,
    derivedAs: null,
    ...seed,
  };
}

export function useWorkspaceState(
  settings: SettingsDto,
  seed?: WorkspaceSeed,
) {
  const [state, setState] = useState<WorkspaceState>(() =>
    initialWorkspaceState(settings, seed),
  );

  const update = useCallback(
    <K extends keyof WorkspaceState>(key: K, value: WorkspaceState[K]) => {
      setState((prev) => ({ ...prev, [key]: value }));
    },
    [],
  );

  const reset = useCallback(
    () => setState(initialWorkspaceState(settings)),
    [settings],
  );

  /**
   * After a successful submit we keep the creative settings but drop the
   * lineage, so the next generation is not silently attributed to a parent.
   */
  const clearLineage = useCallback(
    () => setState((prev) => ({ ...prev, parentId: null, derivedAs: null })),
    [],
  );

  return { state, update, setState, reset, clearLineage };
}
