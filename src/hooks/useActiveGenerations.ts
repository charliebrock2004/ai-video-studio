"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useSession } from "@/components/session/SessionProvider";
import { api, type GenerationDto } from "@/lib/client/api";

const POLL_MS = 2500;

/**
 * Tracks in-flight generations.
 *
 * Polling only runs while something is actually running, and pauses when the
 * tab is hidden — a phone in a pocket should not keep waking the radio.
 */
export function useActiveGenerations(initial: GenerationDto[] = []) {
  const { setCredits } = useSession();
  const [active, setActive] = useState<GenerationDto[]>(initial);
  const [justFinished, setJustFinished] = useState<GenerationDto[]>([]);
  const knownRef = useRef<Map<string, string>>(new Map());

  const poll = useCallback(async () => {
    try {
      const result = await api.activeGenerations();
      setCredits(result.credits);

      const finished: GenerationDto[] = [];
      const stillRunning: GenerationDto[] = [];

      for (const generation of result.generations) {
        if (generation.status === "QUEUED" || generation.status === "PROCESSING") {
          stillRunning.push(generation);
        } else {
          finished.push(generation);
        }
      }

      // Anything we were tracking that vanished from the active list has
      // reached a terminal state; fetch it once so the UI can show the result.
      const returnedIds = new Set(result.generations.map((g) => g.id));
      const disappeared = [...knownRef.current.keys()].filter(
        (id) => !returnedIds.has(id),
      );

      for (const id of disappeared) {
        const detail = await api.getGeneration(id).catch(() => null);
        if (detail) finished.push(detail.generation);
        knownRef.current.delete(id);
      }

      knownRef.current = new Map(stillRunning.map((g) => [g.id, g.status]));
      setActive(stillRunning);
      if (finished.length) setJustFinished(finished);
    } catch {
      // Transient network failures are ignored; the next tick retries.
    }
  }, [setCredits]);

  useEffect(() => {
    if (active.length === 0) return;

    let timer: ReturnType<typeof setInterval> | null = null;

    const start = () => {
      if (timer) return;
      timer = setInterval(poll, POLL_MS);
    };
    const stop = () => {
      if (!timer) return;
      clearInterval(timer);
      timer = null;
    };

    const onVisibility = () => {
      if (document.hidden) stop();
      else {
        void poll();
        start();
      }
    };

    start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [active.length, poll]);

  const track = useCallback((generation: GenerationDto) => {
    knownRef.current.set(generation.id, generation.status);
    setActive((prev) => [generation, ...prev.filter((g) => g.id !== generation.id)]);
  }, []);

  const dropFinished = useCallback(() => setJustFinished([]), []);

  const remove = useCallback((id: string) => {
    knownRef.current.delete(id);
    setActive((prev) => prev.filter((g) => g.id !== id));
  }, []);

  return { active, justFinished, track, dropFinished, remove, poll };
}
