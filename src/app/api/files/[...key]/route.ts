import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { storedAssets } from "@/db/schema";
import { forbidden, notFound, requireUser, route } from "@/lib/api/http";
import { storage } from "@/lib/storage";

export const dynamic = "force-dynamic";

/** Long enough to watch a clip through, short enough that a leaked URL rots. */
const SIGNED_URL_TTL_SECONDS = 3600;

function downloadName(key: string): string {
  const filename = key.split("/").pop() ?? "lumen-video";
  return filename.replace(/[^\w.-]/g, "_");
}

/**
 * Serves stored objects.
 *
 * Authorization is enforced against the StoredAsset ownership record, not
 * against the shape of the key — so guessing another user's path gets a 403,
 * and a signed-out request gets a 401.
 *
 * Range requests are honoured because iOS Safari will not play a video from a
 * source that cannot serve partial content.
 */
export const GET = route(
  async (
    request: Request,
    context: { params: Promise<{ key: string[] }> },
  ) => {
    const user = await requireUser();
    const { key: segments } = await context.params;
    const key = segments.map(decodeURIComponent).join("/");

    const asset = await db.query.storedAssets.findFirst({
      where: eq(storedAssets.key, key),
    });
    if (!asset) throw notFound("That file no longer exists.");
    if (asset.userId !== user.id) throw forbidden();

    const wantsDownload =
      new URL(request.url).searchParams.get("download") === "1";

    // Ownership has now been checked, so it is safe to hand out a short-lived
    // direct URL. This is required on serverless hosts, where a function
    // response is capped at a few megabytes — a video proxied through here
    // would fail outright. Drivers without signed URLs (local disk) fall
    // through to streaming below.
    const direct = await storage().signedUrl(key, SIGNED_URL_TTL_SECONDS, {
      downloadFilename: wantsDownload ? downloadName(key) : undefined,
    });

    if (direct) {
      return NextResponse.redirect(direct, {
        status: 302,
        headers: { "Cache-Control": "private, no-store" },
      });
    }

    const range = parseRange(request.headers.get("range"), asset.byteSize);
    const object = await storage().get(key, range ?? undefined);
    if (!object) throw notFound("That file no longer exists.");

    const headers = new Headers({
      "Content-Type": object.contentType,
      "Content-Length": String(object.size),
      "Accept-Ranges": "bytes",
      // Private: these are per-user assets and must never land in a shared cache.
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
    });

    // `?download=1` forces a save dialog. It is a query param rather than a
    // header so a plain anchor can trigger it.
    if (wantsDownload) {
      headers.set(
        "Content-Disposition",
        `attachment; filename="${downloadName(key)}"`,
      );
    }

    if (object.range) {
      headers.set(
        "Content-Range",
        `bytes ${object.range.start}-${object.range.end}/${object.totalSize}`,
      );
      return new Response(object.body as BodyInit, { status: 206, headers });
    }

    return new Response(object.body as BodyInit, { status: 200, headers });
  },
);

/** Parse a single-range `bytes=start-end` header; ignore anything exotic. */
function parseRange(
  header: string | null,
  size: number,
): { start: number; end: number } | null {
  if (!header) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match) return null;

  const [, rawStart, rawEnd] = match;
  if (!rawStart && !rawEnd) return null;

  if (!rawStart) {
    // Suffix form: last N bytes.
    const suffix = Number(rawEnd);
    if (!Number.isFinite(suffix) || suffix <= 0) return null;
    return { start: Math.max(0, size - suffix), end: size - 1 };
  }

  const start = Number(rawStart);
  const end = rawEnd ? Number(rawEnd) : size - 1;
  if (!Number.isFinite(start) || start >= size) return null;
  return { start, end: Math.min(end, size - 1) };
}
