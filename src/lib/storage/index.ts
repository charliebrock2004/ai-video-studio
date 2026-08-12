import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { storedAssets } from "@/db/schema";
import { badRequest } from "@/lib/api/http";
import { storageDriverId } from "@/lib/config";
import { LocalStorageDriver } from "@/lib/storage/local";
import { S3StorageDriver } from "@/lib/storage/s3";
import type { StorageDriver } from "@/lib/storage/types";

let cached: StorageDriver | null = null;

/**
 * Resolve the storage driver.
 *
 * `storageDriverId()` refuses the local-disk driver on a serverless host, where
 * writes are discarded — so a misconfigured deploy fails loudly at the first
 * upload with a message naming the variables to set, rather than accepting
 * files that quietly vanish.
 */
export function storage(): StorageDriver {
  if (cached) return cached;
  cached =
    storageDriverId() === "s3"
      ? new S3StorageDriver()
      : new LocalStorageDriver();
  return cached;
}

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_VIDEO_BYTES = 300 * 1024 * 1024; // 300 MB

const ALLOWED_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

/**
 * Content-type sniffing by magic bytes. The browser-supplied MIME type is a
 * client value and is not trusted on its own.
 */
export function sniffImageType(buffer: Buffer): string | null {
  if (buffer.length < 12) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return "image/png";
  }
  if (
    buffer.subarray(0, 4).toString("latin1") === "RIFF" &&
    buffer.subarray(8, 12).toString("latin1") === "WEBP"
  ) {
    return "image/webp";
  }
  return null;
}

export function assertAllowedImage(buffer: Buffer, declaredType: string): string {
  if (buffer.byteLength > MAX_IMAGE_BYTES) {
    throw badRequest("Reference images must be 10 MB or smaller.");
  }
  const sniffed = sniffImageType(buffer);
  if (!sniffed) {
    throw badRequest("That file is not a JPEG, PNG or WebP image.");
  }
  if (declaredType && !ALLOWED_IMAGE_TYPES.has(declaredType)) {
    throw badRequest("Unsupported image type.");
  }
  return sniffed;
}

const EXTENSION: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
};

/** Keys are namespaced by user so ownership is obvious in the bucket listing. */
export function buildKey(
  userId: string,
  kind: "image" | "video" | "thumbnail",
  contentType: string,
): string {
  const ext = EXTENSION[contentType] ?? "bin";
  return `users/${userId}/${kind}s/${randomUUID()}.${ext}`;
}

/** Persist a buffer and register it as an owned asset in one step. */
export async function storeAsset(input: {
  userId: string;
  kind: "image" | "video" | "thumbnail";
  body: Buffer;
  contentType: string;
}): Promise<string> {
  const driver = storage();
  const key = buildKey(input.userId, input.kind, input.contentType);
  await driver.put({ key, body: input.body, contentType: input.contentType });
  await db.insert(storedAssets).values({
    userId: input.userId,
    key,
    driver: driver.id,
    contentType: input.contentType,
    byteSize: input.body.byteLength,
    kind: input.kind,
  });
  return key;
}

/**
 * Download a provider-hosted asset and persist it locally.
 *
 * Provider URLs expire — often within hours — so a generation is not considered
 * complete until its bytes are in our own storage.
 */
export async function ingestRemoteVideo(input: {
  userId: string;
  url: string;
  contentType: string;
}): Promise<{ key: string; byteSize: number }> {
  const response = await fetch(input.url, {
    signal: AbortSignal.timeout(120_000),
  });
  if (!response.ok) {
    throw new Error(`Failed to download generated video (${response.status}).`);
  }

  const declaredLength = Number(response.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_VIDEO_BYTES) {
    throw new Error("The generated video exceeds the maximum stored size.");
  }

  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.byteLength > MAX_VIDEO_BYTES) {
    throw new Error("The generated video exceeds the maximum stored size.");
  }

  const contentType =
    response.headers.get("content-type")?.split(";")[0]?.trim() ||
    input.contentType;

  const key = await storeAsset({
    userId: input.userId,
    kind: "video",
    body: buffer,
    contentType: contentType.startsWith("video/") ? contentType : "video/mp4",
  });

  return { key, byteSize: buffer.byteLength };
}

/** Remove an object and its ownership record. */
export async function deleteAsset(key: string | null | undefined): Promise<void> {
  if (!key) return;
  await storage().delete(key).catch(() => {});
  await db.delete(storedAssets).where(eq(storedAssets.key, key)).catch(() => {});
}

/** Public URL for a stored key, used by the client to play or download. */
export function assetUrl(key: string): string {
  // Encode each segment so the path structure survives but user content cannot
  // inject extra segments.
  return `/api/files/${key.split("/").map(encodeURIComponent).join("/")}`;
}
