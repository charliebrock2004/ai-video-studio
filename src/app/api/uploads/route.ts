import {
  assetUrl,
  assertAllowedImage,
  MAX_IMAGE_BYTES,
  storeAsset,
} from "@/lib/storage";
import { badRequest, json, requireUser, route } from "@/lib/api/http";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/api/rateLimit";

export const runtime = "nodejs";

/** Accepts a reference image and returns its storage key. */
export const POST = route(async (request: Request) => {
  const user = await requireUser();
  await enforceRateLimit(RATE_LIMITS.upload, user.id);

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) throw badRequest("No file was uploaded.");

  if (file.size > MAX_IMAGE_BYTES) {
    throw badRequest("Reference images must be 10 MB or smaller.");
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  // The declared MIME type is advisory; the magic bytes decide.
  const contentType = assertAllowedImage(buffer, file.type);

  const key = await storeAsset({
    userId: user.id,
    kind: "image",
    body: buffer,
    contentType,
  });

  return json({ key, url: assetUrl(key), contentType, size: buffer.byteLength });
});
