import { createReadStream } from "node:fs";
import { mkdir, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join, normalize, resolve, sep } from "node:path";
import { Readable } from "node:stream";
import type {
  ByteRange,
  ObjectStream,
  PutObjectInput,
  StorageDriver,
  StoredObject,
} from "@/lib/storage/types";

/**
 * Filesystem driver — the zero-configuration default so the app runs with no
 * cloud account. Files live outside `public/`, and are served only through the
 * authorized /api/files route, so one user's uploads are never guessable URLs
 * on the public origin.
 */
export class LocalStorageDriver implements StorageDriver {
  readonly id = "local";

  private root(): string {
    return resolve(process.env.LOCAL_STORAGE_DIR ?? "./.storage");
  }

  /** Reject traversal: a key must resolve inside the storage root. */
  private pathFor(key: string): string {
    const root = this.root();
    const target = resolve(join(root, normalize(key)));
    if (target !== root && !target.startsWith(root + sep)) {
      throw new Error("Refusing to access a path outside the storage root.");
    }
    return target;
  }

  async put(input: PutObjectInput): Promise<StoredObject> {
    const path = this.pathFor(input.key);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, input.body);
    return {
      key: input.key,
      size: input.body.byteLength,
      contentType: input.contentType,
    };
  }

  async get(key: string, range?: ByteRange): Promise<ObjectStream | null> {
    const path = this.pathFor(key);
    try {
      const info = await stat(path);
      const contentType = guessContentType(key);

      if (!range) {
        return {
          body: Readable.toWeb(
            createReadStream(path),
          ) as ReadableStream<Uint8Array>,
          contentType,
          size: info.size,
          totalSize: info.size,
        };
      }

      const start = Math.min(Math.max(0, range.start), Math.max(0, info.size - 1));
      const end = Math.min(range.end ?? info.size - 1, info.size - 1);
      return {
        body: Readable.toWeb(
          createReadStream(path, { start, end }),
        ) as ReadableStream<Uint8Array>,
        contentType,
        size: end - start + 1,
        totalSize: info.size,
        range: { start, end },
      };
    } catch {
      return null;
    }
  }

  async delete(key: string): Promise<void> {
    await rm(this.pathFor(key), { force: true });
  }

  async signedUrl(): Promise<string | null> {
    // No direct URLs: local objects are always streamed through the app.
    return null;
  }
}

function guessContentType(key: string): string {
  if (key.endsWith(".mp4")) return "video/mp4";
  if (key.endsWith(".webm")) return "video/webm";
  if (key.endsWith(".mov")) return "video/quicktime";
  if (key.endsWith(".png")) return "image/png";
  if (key.endsWith(".webp")) return "image/webp";
  if (key.endsWith(".jpg") || key.endsWith(".jpeg")) return "image/jpeg";
  return "application/octet-stream";
}
