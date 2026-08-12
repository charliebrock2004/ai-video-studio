/**
 * Canonical generation options.
 *
 * This module is the single source of truth shared by the UI, the API
 * validators and the provider adapters. Adding a new camera move or style is a
 * one-line change here — no component or adapter needs editing.
 */

export const MODEL_TIERS = ["fast", "quality", "cinematic"] as const;
export type ModelTier = (typeof MODEL_TIERS)[number];

export const ASPECT_RATIOS = ["16:9", "9:16", "1:1", "4:5"] as const;
export type AspectRatio = (typeof ASPECT_RATIOS)[number];

export const DURATIONS = [5, 10, 15] as const;
export type Duration = (typeof DURATIONS)[number];

export const RESOLUTIONS = ["standard", "hd", "max"] as const;
export type Resolution = (typeof RESOLUTIONS)[number];

export const CAMERA_MOVES = [
  "static",
  "push-in",
  "pull-out",
  "pan-left",
  "pan-right",
  "orbit",
  "tracking",
  "handheld",
  "crane",
  "cinematic",
] as const;
export type CameraMove = (typeof CAMERA_MOVES)[number];

export const STYLES = [
  "cinematic",
  "photorealistic",
  "commercial",
  "anime",
  "3d",
  "fashion",
  "documentary",
  "music-video",
  "fantasy",
  "horror",
  "custom",
] as const;
export type Style = (typeof STYLES)[number];

export const GENERATION_STATUSES = [
  "QUEUED",
  "PROCESSING",
  "COMPLETED",
  "FAILED",
  "CANCELLED",
] as const;
export type GenerationStatus = (typeof GENERATION_STATUSES)[number];

export const TERMINAL_STATUSES: readonly GenerationStatus[] = [
  "COMPLETED",
  "FAILED",
  "CANCELLED",
];

export const DERIVED_KINDS = ["REMIX", "VARIATION"] as const;
export type DerivedKind = (typeof DERIVED_KINDS)[number];

/** Display metadata, kept next to the values so labels never drift. */
export interface OptionMeta<T extends string | number> {
  value: T;
  label: string;
  hint?: string;
}

export const MODEL_TIER_META: OptionMeta<ModelTier>[] = [
  { value: "fast", label: "Fast", hint: "Quick drafts and iteration" },
  { value: "quality", label: "Quality", hint: "Balanced fidelity and speed" },
  { value: "cinematic", label: "Cinematic", hint: "Maximum detail and motion" },
];

export const ASPECT_RATIO_META: OptionMeta<AspectRatio>[] = [
  { value: "16:9", label: "16:9", hint: "Landscape" },
  { value: "9:16", label: "9:16", hint: "Vertical" },
  { value: "1:1", label: "1:1", hint: "Square" },
  { value: "4:5", label: "4:5", hint: "Portrait" },
];

export const DURATION_META: OptionMeta<Duration>[] = [
  { value: 5, label: "5s" },
  { value: 10, label: "10s" },
  { value: 15, label: "15s" },
];

export const RESOLUTION_META: OptionMeta<Resolution>[] = [
  { value: "standard", label: "Standard", hint: "720p class" },
  { value: "hd", label: "HD", hint: "1080p class" },
  { value: "max", label: "Highest", hint: "Best the model offers" },
];

export const CAMERA_MOVE_META: OptionMeta<CameraMove>[] = [
  { value: "static", label: "Static" },
  { value: "push-in", label: "Slow push in" },
  { value: "pull-out", label: "Pull out" },
  { value: "pan-left", label: "Pan left" },
  { value: "pan-right", label: "Pan right" },
  { value: "orbit", label: "Orbit" },
  { value: "tracking", label: "Tracking shot" },
  { value: "handheld", label: "Handheld" },
  { value: "crane", label: "Crane" },
  { value: "cinematic", label: "Cinematic" },
];

export const STYLE_META: OptionMeta<Style>[] = [
  { value: "cinematic", label: "Cinematic" },
  { value: "photorealistic", label: "Photorealistic" },
  { value: "commercial", label: "Commercial" },
  { value: "anime", label: "Anime" },
  { value: "3d", label: "3D" },
  { value: "fashion", label: "Fashion" },
  { value: "documentary", label: "Documentary" },
  { value: "music-video", label: "Music video" },
  { value: "fantasy", label: "Fantasy" },
  { value: "horror", label: "Horror" },
  { value: "custom", label: "Custom" },
];

const label = <T extends string | number>(metas: OptionMeta<T>[], value: T) =>
  metas.find((m) => m.value === value)?.label ?? String(value);

export const labelForModel = (v: ModelTier) => label(MODEL_TIER_META, v);
export const labelForCamera = (v: CameraMove) => label(CAMERA_MOVE_META, v);
export const labelForStyle = (v: Style) => label(STYLE_META, v);
export const labelForResolution = (v: Resolution) => label(RESOLUTION_META, v);

/** Numeric pixel targets per aspect ratio and resolution tier. */
const RES_SHORT_EDGE: Record<Resolution, number> = {
  standard: 720,
  hd: 1080,
  max: 1440,
};

const RATIO_VALUE: Record<AspectRatio, number> = {
  "16:9": 16 / 9,
  "9:16": 9 / 16,
  "1:1": 1,
  "4:5": 4 / 5,
};

export function dimensionsFor(
  aspect: AspectRatio,
  resolution: Resolution,
): { width: number; height: number } {
  const short = RES_SHORT_EDGE[resolution];
  const ratio = RATIO_VALUE[aspect];
  // Round to an even number — most encoders reject odd dimensions.
  const even = (n: number) => Math.round(n / 2) * 2;
  return ratio >= 1
    ? { width: even(short * ratio), height: even(short) }
    : { width: even(short), height: even(short / ratio) };
}

export function aspectCss(aspect: AspectRatio): string {
  return aspect.replace(":", " / ");
}
