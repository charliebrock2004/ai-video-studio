import { badRequest } from "@/lib/api/http";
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

/** The provider used when a request does not name one. */
export function defaultProviderId(): string {
  const configured = process.env.VIDEO_PROVIDER?.trim();
  if (configured && BY_ID.has(configured)) return configured;
  return "mock";
}

/**
 * Resolve the provider for a generation, rejecting unconfigured backends up
 * front so a user never spends credits on a request that cannot be sent.
 */
export function resolveProvider(requested?: string | null): VideoProvider {
  const id = requested?.trim() || defaultProviderId();
  const provider = getProvider(id);
  if (!provider.isConfigured()) {
    throw badRequest(
      `The "${provider.displayName}" provider is not configured on this server. Add its API key, or switch to the development provider.`,
    );
  }
  return provider;
}

export interface ProviderSummary {
  id: string;
  displayName: string;
  configured: boolean;
  isDefault: boolean;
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
    capabilities: provider.capabilities,
  }));
}
