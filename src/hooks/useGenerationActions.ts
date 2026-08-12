"use client";

import { useRouter } from "next/navigation";
import { useCallback } from "react";
import type { VideoCardActions } from "@/components/video/VideoCard";
import { useToast } from "@/components/ui/Toast";
import { api, type GenerationDto } from "@/lib/client/api";

/**
 * The action set shared by the library, the dashboard and the workspace queue.
 * Callers supply how their own list should update; everything else is common.
 */
export function useGenerationActions(options: {
  onOpen: (generation: GenerationDto) => void;
  onChanged: (generation: GenerationDto) => void;
  onRemoved: (id: string) => void;
}): VideoCardActions {
  const router = useRouter();
  const toast = useToast();

  const download = useCallback((generation: GenerationDto) => {
    if (!generation.videoUrl) return;
    const anchor = document.createElement("a");
    anchor.href = `${generation.videoUrl}?download=1`;
    anchor.download = "";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  }, []);

  const favorite = useCallback(
    async (generation: GenerationDto) => {
      // Optimistic: the heart should respond instantly on a phone.
      options.onChanged({ ...generation, favorite: !generation.favorite });
      try {
        const result = await api.toggleFavorite(generation.id);
        options.onChanged({ ...generation, favorite: result.favorite });
      } catch (error) {
        options.onChanged(generation);
        toast.push(
          error instanceof Error ? error.message : "Could not update favourite.",
          "error",
        );
      }
    },
    [options, toast],
  );

  const remove = useCallback(
    async (generation: GenerationDto) => {
      if (!window.confirm("Delete this generation? This cannot be undone.")) {
        return;
      }
      try {
        await api.deleteGeneration(generation.id);
        options.onRemoved(generation.id);
        toast.push("Generation deleted.");
      } catch (error) {
        toast.push(
          error instanceof Error ? error.message : "Could not delete.",
          "error",
        );
      }
    },
    [options, toast],
  );

  const cancel = useCallback(
    async (generation: GenerationDto) => {
      try {
        const result = await api.cancelGeneration(generation.id);
        options.onChanged(result.generation);
        toast.push("Generation cancelled and credits returned.");
      } catch (error) {
        toast.push(
          error instanceof Error ? error.message : "Could not cancel.",
          "error",
        );
      }
    },
    [options, toast],
  );

  return {
    onOpen: options.onOpen,
    onDownload: download,
    onFavorite: favorite,
    onDelete: remove,
    onCancel: cancel,
    onRemix: (generation) => router.push(`/create?remix=${generation.id}`),
    onVariation: (generation) => router.push(`/create?variation=${generation.id}`),
  };
}
