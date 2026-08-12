import {
  labelForCamera,
  labelForStyle,
  type CameraMove,
  type Style,
} from "@/lib/domain/options";

/**
 * Style and camera selections are UI concepts; models only read text. Adapters
 * that have no structured field for them fold them into the prompt here, so the
 * phrasing stays consistent across providers.
 */

const STYLE_PHRASE: Record<Style, string> = {
  cinematic: "cinematic film look, anamorphic lensing, rich contrast",
  photorealistic: "photorealistic, natural lighting, true-to-life detail",
  commercial: "polished commercial advertising look, crisp product lighting",
  anime: "hand-drawn anime aesthetic, expressive linework, cel shading",
  "3d": "stylised 3D render, physically based materials, soft global illumination",
  fashion: "high-fashion editorial, sculpted lighting, refined styling",
  documentary: "observational documentary look, available light, natural grade",
  "music-video": "music video energy, bold colour grade, rhythmic motion",
  fantasy: "epic fantasy atmosphere, volumetric light, painterly grandeur",
  horror: "unsettling horror mood, deep shadows, cold desaturated palette",
  custom: "",
};

const CAMERA_PHRASE: Record<CameraMove, string> = {
  static: "locked-off static camera",
  "push-in": "slow dolly push in",
  "pull-out": "steady pull out revealing the scene",
  "pan-left": "smooth pan to the left",
  "pan-right": "smooth pan to the right",
  orbit: "orbiting camera circling the subject",
  tracking: "tracking shot following the subject",
  handheld: "handheld camera with natural micro-movement",
  crane: "sweeping crane move",
  cinematic: "expressive cinematic camera choreography",
};

export function composePrompt(input: {
  prompt: string;
  style: Style;
  cameraMovement: CameraMove;
}): string {
  const parts = [input.prompt.trim()];
  const style = STYLE_PHRASE[input.style];
  if (style) parts.push(style);
  parts.push(CAMERA_PHRASE[input.cameraMovement]);
  return parts.filter(Boolean).join(". ");
}

/** Human-readable summary used in cards and tooltips. */
export function describeSettings(input: {
  style: Style;
  cameraMovement: CameraMove;
}): string {
  return `${labelForStyle(input.style)} · ${labelForCamera(input.cameraMovement)}`;
}
