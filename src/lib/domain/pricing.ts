/**
 * Credit pricing.
 *
 * Costs are computed from one configuration object so pricing can be retuned
 * without touching the API, UI or providers. Every value is overridable by an
 * environment variable — the seam a future plan/Stripe system plugs into.
 *
 * The calculation is a pure function of that config, and the server hands the
 * config to the client at bootstrap. That way the cost preview in the workspace
 * is always the same arithmetic the server will actually charge.
 */
import type { Duration, ModelTier, Resolution } from "@/lib/domain/options";

export interface PricingConfig {
  signupGrant: number;
  base: number;
  modelMultiplier: Record<ModelTier, number>;
  resolutionMultiplier: Record<Resolution, number>;
  durationBaseline: number;
}

const num = (raw: string | undefined, fallback: number): number => {
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
};

/** Server-side pricing, resolved from the environment. */
export const PRICING: PricingConfig = {
  signupGrant: num(process.env.CREDITS_SIGNUP_GRANT, 120),
  base: num(process.env.CREDITS_BASE_COST, 4),
  modelMultiplier: {
    fast: num(process.env.CREDITS_MULT_FAST, 1),
    quality: num(process.env.CREDITS_MULT_QUALITY, 2),
    cinematic: num(process.env.CREDITS_MULT_CINEMATIC, 3.5),
  },
  resolutionMultiplier: {
    standard: num(process.env.CREDITS_MULT_RES_STANDARD, 1),
    hd: num(process.env.CREDITS_MULT_RES_HD, 1.5),
    max: num(process.env.CREDITS_MULT_RES_MAX, 2.25),
  },
  durationBaseline: 5,
};

export interface CostInput {
  model: ModelTier;
  resolution: Resolution;
  duration: Duration;
}

export function computeCost(config: PricingConfig, input: CostInput): number {
  const cost =
    config.base *
    config.modelMultiplier[input.model] *
    config.resolutionMultiplier[input.resolution] *
    (input.duration / config.durationBaseline);

  return Math.max(1, Math.ceil(cost));
}

/** Server-side convenience wrapper. */
export const creditCost = (input: CostInput) => computeCost(PRICING, input);
