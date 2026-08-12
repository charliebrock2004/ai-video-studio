export interface PutObjectInput {
  key: string;
  body: Buffer;
  contentType: string;
}

export interface StoredObject {
  key: string;
  size: number;
  contentType: string;
}

export interface ByteRange {
  start: number;
  /** Inclusive end offset. Omit for "to the end of the object". */
  end?: number;
}

export interface ObjectStream {
  body: ReadableStream<Uint8Array> | Buffer;
  contentType: string;
  /** Bytes in this response. */
  size: number;
  /** Total object size, which differs from `size` for a partial response. */
  totalSize: number;
  /** Present when the driver honoured a range request. */
  range?: Required<ByteRange>;
}

/**
 * Storage abstraction.
 *
 * Everything the app persists — reference images, finished videos, posters —
 * goes through this interface, addressed by an opaque key. Swapping the local
 * driver for S3/R2 is an env change; no caller knows the difference.
 */
export interface StorageDriver {
  readonly id: string;
  put(input: PutObjectInput): Promise<StoredObject>;
  /** `range` enables seeking; drivers that cannot honour it return the whole object. */
  get(key: string, range?: ByteRange): Promise<ObjectStream | null>;
  delete(key: string): Promise<void>;
  /**
   * A time-limited URL the client can fetch directly, when the driver supports
   * one. Returning null means "stream it through the app's authorized route".
   *
   * On serverless hosts this is what keeps video delivery working at all: a
   * function response is capped at a few megabytes, so large files must be
   * served by the object store rather than proxied.
   */
  signedUrl(
    key: string,
    expiresInSeconds: number,
    options?: { downloadFilename?: string },
  ): Promise<string | null>;
}
