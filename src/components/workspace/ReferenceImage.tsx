"use client";

import { useRef, useState } from "react";
import { useToast } from "@/components/ui/Toast";
import { IconClose, IconImage } from "@/components/ui/icons";
import { api } from "@/lib/client/api";
import { cn } from "@/lib/cn";

const MAX_BYTES = 10 * 1024 * 1024;
const ACCEPTED = ["image/jpeg", "image/png", "image/webp"];

/**
 * Reference image picker for image-to-video. Validation is duplicated on the
 * client purely for fast feedback — the server re-checks size and sniffs the
 * real content type, and its verdict is the one that counts.
 */
export function ReferenceImage({
  imageUrl,
  onUploaded,
  onCleared,
  disabled,
}: {
  imageUrl: string | null;
  onUploaded: (key: string, url: string) => void;
  onCleared: () => void;
  disabled?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const toast = useToast();
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    if (!ACCEPTED.includes(file.type)) {
      toast.push("Use a JPEG, PNG or WebP image.", "error");
      return;
    }
    if (file.size > MAX_BYTES) {
      toast.push("Reference images must be 10 MB or smaller.", "error");
      return;
    }

    setUploading(true);
    try {
      const result = await api.uploadImage(file);
      onUploaded(result.key, result.url);
    } catch (error) {
      toast.push(
        error instanceof Error ? error.message : "Upload failed.",
        "error",
      );
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  if (imageUrl) {
    return (
      <div className="relative overflow-hidden rounded-xl border border-white/10">
        <img
          src={imageUrl}
          alt="Reference"
          className="h-28 w-full object-cover sm:h-32"
        />
        <button
          type="button"
          onClick={onCleared}
          aria-label="Remove reference image"
          className="ring-focus tap-safe absolute right-2 top-2 grid size-8 place-items-center rounded-full border border-white/12 bg-void/70 text-ink-dim backdrop-blur-md hover:text-ink"
        >
          <IconClose className="size-4" />
        </button>
        <span className="absolute bottom-2 left-2 rounded-md bg-void/70 px-2 py-0.5 text-[10px] uppercase tracking-wider text-ink-dim backdrop-blur-md">
          Reference
        </span>
      </div>
    );
  }

  return (
    <>
      <button
        type="button"
        disabled={disabled || uploading}
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          void handleFile(e.dataTransfer.files[0]);
        }}
        className={cn(
          "ring-focus tap-safe flex h-24 w-full flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed transition-colors sm:h-28",
          dragging
            ? "border-iris/60 bg-iris/8 text-ink"
            : "border-white/12 text-ink-faint hover:border-white/25 hover:text-ink-dim",
          (disabled || uploading) && "opacity-50",
        )}
      >
        <IconImage className="size-5" />
        <span className="text-xs">
          {uploading ? "Uploading…" : "Add reference image"}
        </span>
        <span className="text-[10px] text-ink-faint">JPEG, PNG or WebP · 10 MB</span>
      </button>
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPTED.join(",")}
        className="hidden"
        onChange={(e) => void handleFile(e.target.files?.[0])}
      />
    </>
  );
}
