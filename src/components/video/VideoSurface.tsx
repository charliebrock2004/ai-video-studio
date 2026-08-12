"use client";

import { useEffect, useRef, useState } from "react";
import { aspectCss, type AspectRatio } from "@/lib/domain/options";
import { cn } from "@/lib/cn";

type SurfaceState = "loading" | "ready" | "error";

/**
 * Video preview surface.
 *
 * We have no separate poster image (no server-side frame extraction), so the
 * first frame is coaxed out of the file itself: `preload="metadata"` plus a
 * `#t=0.1` media fragment, which is what makes iOS Safari paint a frame rather
 * than an empty black box. Playback is muted + `playsInline` because iOS
 * refuses to autoplay anything else, and hover-to-play is gated on a pointer
 * query so phones do not trigger it while scrolling.
 *
 * Media events are wired imperatively rather than through JSX props: React
 * attaches media listeners after assigning `src`, so a file that fails to
 * decode fires `error` before any onError prop is listening and the surface
 * would shimmer forever. Reading `video.error`/`readyState` on mount also
 * catches events that fired before this effect ran.
 */
export function VideoSurface({
  src,
  aspectRatio,
  autoplay = false,
  controls = false,
  className,
  onClick,
}: {
  src: string;
  aspectRatio: AspectRatio;
  autoplay?: boolean;
  controls?: boolean;
  className?: string;
  onClick?: () => void;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<SurfaceState>("loading");

  useEffect(() => {
    const video = ref.current;
    if (!video) return;

    setState(currentState(video));

    const onReady = () => setState(currentState(video));
    const onError = () => setState("error");

    video.addEventListener("loadedmetadata", onReady);
    video.addEventListener("loadeddata", onReady);
    video.addEventListener("error", onError);
    return () => {
      video.removeEventListener("loadedmetadata", onReady);
      video.removeEventListener("loadeddata", onReady);
      video.removeEventListener("error", onError);
    };
  }, [src]);

  useEffect(() => {
    const video = ref.current;
    if (!video || !autoplay || state !== "ready") return;
    // play() rejects when the browser blocks autoplay; that is not an error we
    // should surface — the user can still tap to play.
    void video.play().catch(() => {});
  }, [autoplay, state]);

  const hoverPlay = (playing: boolean) => {
    const video = ref.current;
    if (!video || state !== "ready") return;
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    if (playing) {
      void video.play().catch(() => {});
    } else {
      video.pause();
      video.currentTime = 0.1;
    }
  };

  return (
    <div
      className={cn(
        "relative overflow-hidden bg-surface-2",
        onClick && "cursor-pointer",
        className,
      )}
      style={{ aspectRatio: aspectCss(aspectRatio) }}
      onMouseEnter={() => hoverPlay(true)}
      onMouseLeave={() => hoverPlay(false)}
      onClick={onClick}
    >
      {state === "loading" ? (
        <div className="shimmer absolute inset-0 bg-surface-3/40" />
      ) : null}

      {state === "error" ? (
        <div className="absolute inset-0 grid place-items-center px-4 text-center">
          <p className="text-[11px] leading-relaxed text-ink-faint">
            This video can&apos;t be played here.
            <br />
            Download it to view.
          </p>
        </div>
      ) : null}

      <video
        ref={ref}
        // The media fragment asks the browser for a frame at 0.1s instead of
        // leaving the element on a blank poster.
        src={`${src}#t=0.1`}
        muted
        loop
        playsInline
        controls={controls}
        preload="metadata"
        className={cn(
          "size-full object-cover transition-opacity duration-500",
          state === "ready" ? "opacity-100" : "opacity-0",
        )}
      />
    </div>
  );
}

function currentState(video: HTMLVideoElement): SurfaceState {
  if (video.error) return "error";
  return video.readyState >= 1 ? "ready" : "loading";
}
