import { badRequest } from "@/lib/api/http";
import { ConfigurationError } from "@/lib/config";
import { CustomVideoProvider } from "@/lib/providers/custom";
import { FalVideoProvider } from "@/lib/providers/fal";
import { LumaVideoProvider } from "@/lib/providers/luma";
import { MockVideoProvider } from "@/lib/providers/mock";
import { ReplicateVideoProvider } from "@/lib/providers/replicate";
import { RunwayVideoProvider } from "@/lib/providers/runway";
import type { VideoProvider } from "@/lib/providers/types";

/**
 * Provider registry.
 *
 * Adding a backend means writing an adapter and adding one line here — no API
 * route, service or component changes. Selection order for a generation is:
 * explicit request override -> VIDEO_PROVIDER env -> mock.
 */
const PROVIDERS: VideoProvider[] = [
  new MockVideoProvider(),
  new FalVideoProvider(),
  new ReplicateVideoProvider(),
  new RunwayVideoProvider(),
  new LumaVideoProvider(),
  new CustomVideoProvider(),
];

const BY_ID = new Map(PROVIDERS.map((provider) => [provider.id, provider]));

export function listProviders(): VideoProvider[] {
  return PROVIDERS;
}

export function getProvider(id: string): VideoProvider {
  const provider = BY_ID.get(id);
  if (!provider) throw badRequest(`Unknown video provider "${id}".`);
  return provider;
}

/** Environment variable that supplies each provider's credentials. */
const CREDENTIAL_ENV: Record<string, string[]> = {
  mock: ["VIDEO_PROVIDER=mock"],
  fal: ["FAL_API_KEY"],
  replicate: ["REPLICATE_API_TOKEN"],
  runway: ["RUNWAY_API_KEY"],
  luma: ["LUMA_API_KEY"],
  custom: ["CUSTOM_VIDEO_API_URL"],
};

/**
 * The provider used when a request does not name one, or null when none is
 * configured.
 *
 * There is deliberately no fallback to the development provider. It returns a
 * bundled sample clip rather than generating anything, so defaulting to it on a
 * real deployment would present sample footage as the user's generated video.
 * It must be selected explicitly with VIDEO_PROVIDER=mock.
 */
export function defaultProviderId(): string | null {
  const configured = process.env.VIDEO_PROVIDER?.trim();
  if (configured && BY_ID.has(configured)) return configured;

  // Nothing named: if exactly one real provider has credentials, use it.
  const ready = PROVIDERS.filter(
    (provider) => provider.id !== "mock" && provider.isConfigured(),
  );
  return ready.length === 1 ? (ready[0]?.id ?? null) : null;
}

/**
 * Resolve the provider for a generation, rejecting unconfigured backends up
 * front so a user never spends credits on a request that cannot be sent.
 */
export function resolveProvider(requested?: string | null): VideoProvider {
  const id = requested?.trim() || defaultProviderId();

  if (!id) {
    throw new ConfigurationError(
      "No AI video provider is configured, so generation is unavailable. Set VIDEO_PROVIDER and the matching API key for one of: fal, replicate, runway, luma, custom. To try the app without a paid API, set VIDEO_PROVIDER=mock — that returns a bundled sample clip and does not generate anything with AI.",
      ["VIDEO_PROVIDER", "FAL_API_KEY"],
    );
  }

  const provider = getProvider(id);

  if (!provider.isConfigured()) {
    throw new ConfigurationError(
      `The "${provider.displayName}" provider is selected but has no credentials, so generation cannot run.`,
      CREDENTIAL_ENV[provider.id] ?? [],
    );
  }

  return provider;
}

export interface ProviderSummary {
  id: string;
  displayName: string;
  configured: boolean;
  isDefault: boolean;
  /** True for backends that do not perform real AI generation. */
  simulated: boolean;
  /** Environment variables an operator must set to enable this provider. */
  requiredEnv: string[];
  capabilities: VideoProvider["capabilities"];
}

/** Safe, client-facing view of the registry. Never includes credentials. */
export function providerSummaries(): ProviderSummary[] {
  const fallback = defaultProviderId();
  return PROVIDERS.map((provider) => ({
    id: provider.id,
    displayName: provider.displayName,
    configured: provider.isConfigured(),
    isDefault: provider.id === fallback,
    simulated: provider.id === "mock",
    requiredEnv: CREDENTIAL_ENV[provider.id] ?? [],
    capabilities: provider.capabilities,
  }));
}

/** True when at least one provider can actually run a generation. */
export function hasUsableProvider(): boolean {
  return defaultProviderId() !== null;
}
