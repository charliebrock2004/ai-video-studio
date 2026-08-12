import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { getSessionUser, type SessionUser } from "@/lib/auth/session";
import { ConfigurationError } from "@/lib/config";

/** Errors thrown anywhere in a route handler are converted to a JSON body. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code?: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export const badRequest = (m: string, details?: unknown) =>
  new ApiError(400, m, "bad_request", details);
export const unauthorized = (m = "You must be signed in.") =>
  new ApiError(401, m, "unauthorized");
export const forbidden = (m = "You do not have access to this resource.") =>
  new ApiError(403, m, "forbidden");
export const notFound = (m = "Not found.") => new ApiError(404, m, "not_found");
export const conflict = (m: string) => new ApiError(409, m, "conflict");
export const tooManyRequests = (m: string, retryAfter?: number) =>
  new ApiError(429, m, "rate_limited", { retryAfter });
export const paymentRequired = (m: string) =>
  new ApiError(402, m, "insufficient_credits");

export function json<T>(data: T, init?: ResponseInit): NextResponse {
  return NextResponse.json(data, init);
}

export function errorResponse(error: unknown): NextResponse {
  // A deployment/setup problem is not the user's fault and not a generic 500.
  // Return the specific variables the operator must set, so the cause is
  // visible in the UI instead of hidden in a function log.
  if (error instanceof ConfigurationError) {
    console.error("[config]", error.message);
    return NextResponse.json(
      {
        error: error.message,
        code: "configuration_required",
        requiredEnv: error.requiredEnv,
      },
      { status: 503 },
    );
  }

  if (error instanceof ApiError) {
    return NextResponse.json(
      { error: error.message, code: error.code, details: error.details },
      { status: error.status },
    );
  }
  if (error instanceof ZodError) {
    const first = error.issues[0];
    return NextResponse.json(
      {
        error: first ? `${first.path.join(".")}: ${first.message}` : "Invalid request.",
        code: "validation_error",
        details: error.issues,
      },
      { status: 400 },
    );
  }
  // Never leak internals to the client; the detail goes to the server log only.
  console.error("[api] unhandled error", error);
  return NextResponse.json(
    { error: "Something went wrong. Please try again.", code: "internal_error" },
    { status: 500 },
  );
}

/**
 * Wraps a route handler with uniform error handling. Handlers may return any
 * Response — the file-streaming route returns a raw one rather than JSON.
 */
export function route<Args extends unknown[]>(
  handler: (...args: Args) => Promise<Response>,
) {
  return async (...args: Args): Promise<Response> => {
    try {
      return await handler(...args);
    } catch (error) {
      return errorResponse(error);
    }
  };
}

export async function requireUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) throw unauthorized();
  return user;
}

/** Best-effort client IP for rate limiting behind a proxy. */
export function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim() ?? "unknown";
  return request.headers.get("x-real-ip") ?? "unknown";
}
