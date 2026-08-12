import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { s3Config } from "@/lib/config";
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
    return s3Config().bucket;
  }

  /**
   * Credentials are validated through `s3Config()`, so an incomplete setup
   * raises a ConfigurationError listing the missing variables instead of
   * failing later as an opaque SDK signature error.
   */
  private s3(): S3Client {
    if (this.client) return this.client;
    const config = s3Config();
    this.client = new S3Client({
      region: config.region,
      endpoint: config.endpoint,
      // R2 and most S3-compatibles require path-style addressing.
      forcePathStyle: config.forcePathStyle,
      credentials: {
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey,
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

  async signedUrl(
    key: string,
    expiresInSeconds: number,
    options?: { downloadFilename?: string },
  ): Promise<string | null> {
    return getSignedUrl(
      this.s3(),
      new GetObjectCommand({
        Bucket: this.bucket(),
        Key: key,
        // Ask the object store to send the attachment header, so downloads
        // still save with a filename even though we redirect away from here.
        ResponseContentDisposition: options?.downloadFilename
          ? `attachment; filename="${options.downloadFilename}"`
          : undefined,
      }),
      { expiresIn: expiresInSeconds },
    );
  }
}
