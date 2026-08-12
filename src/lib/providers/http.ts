import { ProviderError } from "@/lib/providers/types";

const DEFAULT_TIMEOUT_MS = 30_000;

/**
 * Thin fetch wrapper shared by every remote adapter: enforces a timeout, turns
 * non-2xx responses into ProviderError with the provider's own message where
 * possible, and never lets a hung upstream block a request indefinitely.
 */
export async function providerFetch<T>(
  url: string,
  init: RequestInit & { timeoutMs?: number } = {},
): Promise<T> {
  const { timeoutMs = DEFAULT_TIMEOUT_MS, ...rest } = init;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    response = await fetch(url, { ...rest, signal: controller.signal });
  } catch (error) {
    const aborted = error instanceof Error && error.name === "AbortError";
    throw new ProviderError(
      aborted
        ? "The video provider did not respond in time."
        : "Could not reach the video provider.",
      true,
      error,
    );
  } finally {
    clearTimeout(timer);
  }

  const text = await response.text();

  if (!response.ok) {
    throw new ProviderError(
      `${describeStatus(response.status)}${extractMessage(text)}`,
      response.status === 429 || response.status >= 500,
    );
  }

  if (!text) return {} as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new ProviderError("The video provider returned an unreadable response.");
  }
}

function describeStatus(status: number): string {
  if (status === 401 || status === 403) return "The provider rejected our API key.";
  if (status === 402) return "The provider account is out of credit.";
  if (status === 404) return "The requested model was not found at the provider.";
  if (status === 422 || status === 400) return "The provider rejected these settings.";
  if (status === 429) return "The provider is rate limiting us. Try again shortly.";
  if (status >= 500) return "The provider is having trouble right now.";
  return `The provider returned an error (${status}).`;
}

/** Pull a human-usable message out of the various shapes providers return. */
function extractMessage(body: string): string {
  if (!body) return "";
  try {
    const parsed = JSON.parse(body) as Record<string, unknown>;
    const candidate =
      parsed.detail ?? parsed.error ?? parsed.message ?? parsed.title;
    if (typeof candidate === "string" && candidate.length < 300) {
      return ` ${candidate}`;
    }
  } catch {
    if (body.length < 200) return ` ${body}`;
  }
  return "";
}
