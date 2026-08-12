import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type {
  ByteRange,
  ObjectStream,
  PutObjectInput,
  StorageDriver,
  StoredObject,
} from "@/lib/storage/types";

/**
 * S3-compatible driver. Works unchanged against AWS S3, Cloudflare R2 and
 * Supabase Storage's S3 endpoint — only S3_ENDPOINT and the credentials change.
 */
export class S3StorageDriver implements StorageDriver {
  readonly id = "s3";
  private client: S3Client | null = null;

  private bucket(): string {
    const bucket = process.env.S3_BUCKET;
    if (!bucket) throw new Error("S3_BUCKET is not configured.");
    return bucket;
  }

  private s3(): S3Client {
    if (this.client) return this.client;
    this.client = new S3Client({
      region: process.env.S3_REGION ?? "auto",
      endpoint: process.env.S3_ENDPOINT,
      // R2 and most S3-compatibles require path-style addressing.
      forcePathStyle: process.env.S3_FORCE_PATH_STYLE !== "false",
      credentials: {
        accessKeyId: process.env.S3_ACCESS_KEY_ID ?? "",
        secretAccessKey: process.env.S3_SECRET_ACCESS_KEY ?? "",
      },
    });
    return this.client;
  }

  async put(input: PutObjectInput): Promise<StoredObject> {
    await this.s3().send(
      new PutObjectCommand({
        Bucket: this.bucket(),
        Key: input.key,
        Body: input.body,
        ContentType: input.contentType,
      }),
    );
    return {
      key: input.key,
      size: input.body.byteLength,
      contentType: input.contentType,
    };
  }

  async get(key: string, range?: ByteRange): Promise<ObjectStream | null> {
    try {
      const result = await this.s3().send(
        new GetObjectCommand({
          Bucket: this.bucket(),
          Key: key,
          Range: range
            ? `bytes=${range.start}-${range.end ?? ""}`
            : undefined,
        }),
      );
      if (!result.Body) return null;

      const size = result.ContentLength ?? 0;
      // ContentRange looks like "bytes 0-1023/4096".
      const total = Number(result.ContentRange?.split("/")[1]);
      const totalSize = Number.isFinite(total) ? total : size;

      return {
        body: result.Body.transformToWebStream(),
        contentType: result.ContentType ?? "application/octet-stream",
        size,
        totalSize,
        range: range
          ? { start: range.start, end: range.start + Math.max(0, size - 1) }
          : undefined,
      };
    } catch {
      return null;
    }
  }

  async delete(key: string): Promise<void> {
    await this.s3()
      .send(new DeleteObjectCommand({ Bucket: this.bucket(), Key: key }))
      .catch(() => {});
  }

  async signedUrl(key: string, expiresInSeconds: number): Promise<string | null> {
    return getSignedUrl(
      this.s3(),
      new GetObjectCommand({ Bucket: this.bucket(), Key: key }),
      { expiresIn: expiresInSeconds },
    );
  }
}
