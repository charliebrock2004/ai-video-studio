import type { PricingConfig } from "@/lib/domain/pricing";
import type { GenerationDto } from "@/lib/generation/serialize";
import type { ProviderSummary } from "@/lib/providers/registry";

/** Thrown for any non-2xx API response, carrying the server's message. */
export class ApiClientError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code?: string,
  ) {
    super(message);
    this.name = "ApiClientError";
  }
}

async function request<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: {
      ...(init.body instanceof FormData
        ? {}
        : { "Content-Type": "application/json" }),
      ...init.headers,
    },
  });

  const text = await response.text();
  const payload = text ? safeParse(text) : {};

  if (!response.ok) {
    const message =
      typeof payload === "object" && payload && "error" in payload
        ? String((payload as { error: unknown }).error)
        : "Something went wrong.";
    const code =
      typeof payload === "object" && payload && "code" in payload
        ? String((payload as { code: unknown }).code)
        : undefined;
    throw new ApiClientError(response.status, message, code);
  }

  return payload as T;
}

function safeParse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return {};
  }
}

export interface CreditsDto {
  available: number;
  reserved: number;
  lifetimeOut?: number;
}

export interface SettingsDto {
  defaultProvider: string | null;
  defaultModel: string;
  defaultAspectRatio: string;
  defaultDuration: number;
  defaultResolution: string;
  defaultStyle: string;
  defaultCamera: string;
  autoplayPreviews: boolean;
  reduceMotion: boolean;
}

export interface MeResponse {
  user: { id: string; email: string; name: string | null };
  credits: CreditsDto;
  settings: SettingsDto;
  providers: ProviderSummary[];
  /** Server pricing config, so the client previews the exact charged cost. */
  pricing: PricingConfig;
  counts: Record<string, number>;
}

export interface GenerationListQuery {
  q?: string;
  status?: string;
  model?: string;
  aspectRatio?: string;
  favorites?: boolean;
  since?: string;
  sort?: string;
  cursor?: string;
  limit?: number;
}

export const api = {
  me: () => request<MeResponse>("/api/me"),

  signIn: (body: { email: string; password: string }) =>
    request<{ user: MeResponse["user"] }>("/api/auth/signin", {
      method: "POST",
      body: JSON.stringify(body),
    }),

  signUp: (body: { email: string; password: string; name?: string }) =>
    request<{ user: MeResponse["user"] }>("/api/auth/signup", {
      method: "POST",
      body: JSON.stringify(body),
    }),

  signOut: () => request<{ ok: true }>("/api/auth/signout", { method: "POST" }),

  requestReset: (body: { email: string }) =>
    request<{ message: string }>("/api/auth/request-reset", {
      method: "POST",
      body: JSON.stringify(body),
    }),

  resetPassword: (body: { token: string; password: string }) =>
    request<{ ok: true }>("/api/auth/reset", {
      method: "POST",
      body: JSON.stringify(body),
    }),

  updateAccount: (body: {
    name?: string | null;
    currentPassword?: string;
    newPassword?: string;
  }) =>
    request<{ user: MeResponse["user"] }>("/api/account", {
      method: "PATCH",
      body: JSON.stringify(body),
    }),

  updateSettings: (body: Partial<SettingsDto>) =>
    request<{ settings: SettingsDto }>("/api/settings", {
      method: "PATCH",
      body: JSON.stringify(body),
    }),

  uploadImage: (file: File) => {
    const form = new FormData();
    form.append("file", file);
    return request<{ key: string; url: string }>("/api/uploads", {
      method: "POST",
      body: form,
    });
  },

  createGeneration: (body: Record<string, unknown>) =>
    request<{ generation: GenerationDto; credits: CreditsDto }>(
      "/api/generations",
      { method: "POST", body: JSON.stringify(body) },
    ),

  listGenerations: (query: GenerationListQuery = {}) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== null && value !== "") {
        params.set(key, String(value));
      }
    }
    const suffix = params.toString();
    return request<{ generations: GenerationDto[]; nextCursor: string | null }>(
      `/api/generations${suffix ? `?${suffix}` : ""}`,
    );
  },

  activeGenerations: () =>
    request<{ generations: GenerationDto[]; credits: CreditsDto }>(
      "/api/generations/active",
    ),

  getGeneration: (id: string) =>
    request<{ generation: GenerationDto }>(`/api/generations/${id}`),

  cancelGeneration: (id: string) =>
    request<{ generation: GenerationDto; credits: CreditsDto }>(
      `/api/generations/${id}/cancel`,
      { method: "POST" },
    ),

  deleteGeneration: (id: string) =>
    request<{ ok: true }>(`/api/generations/${id}`, { method: "DELETE" }),

  toggleFavorite: (id: string) =>
    request<{ favorite: boolean }>(`/api/generations/${id}/favorite`, {
      method: "POST",
    }),
};

export type { GenerationDto, ProviderSummary };
