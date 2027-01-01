"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";

import { cn } from "@nexus-tools/design-system/lib/utils";

interface Props {
  /** The files' path, without an extension: a still `.webp`, a see-through `.webm`, and `-animated.webp` for Safari. */
  src: string;
  /** The moment of the loop, in seconds, that its still picture shows. It starts there, so nothing jumps. */
  still: number;
  /** Shows the still picture while false. */
  playing?: boolean;
  /** Told, a few times a second, how many seconds in it is. */
  onTime?: (seconds: number) => void;
  /** How long it is, in seconds. Needed with `onTime`. */
  length?: number;
  className?: string;
}

/**
 * A picture that moves in a loop.
 * A light still picture shows first. The loop is fetched when it comes into view, and is gone while it is out of it:
 * a browser has only so many video players for a page.
 */
export function Loop({ src, still, playing = true, onTime, length = 1, className }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState<"video" | "picture" | null>(null);
  const [moving, setMoving] = useState(false); // the video has a picture to show
  const tell = useEffectEvent((seconds: number) => onTime?.(seconds % length));

  useEffect(() => {
    if (!ref.current || !playing || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    // Safari shows no see-through WebM, so there an animated picture takes the video's place.
    const safari = /AppleWebKit/.test(navigator.userAgent) && !/Chrome|Chromium/.test(navigator.userAgent);
    const view = new IntersectionObserver(([{ isIntersecting }]) => {
      setMoving(false);
      setShown(isIntersecting ? (safari ? "picture" : "video") : null);
    });
    view.observe(ref.current);
    return () => {
      view.disconnect();
      setMoving(false);
      setShown(null);
    };
  }, [playing]);

  // An animated picture doesn't say how far it is.
  useEffect(() => {
    if (shown !== "picture") return;
    const start = performance.now();
    const clock = setInterval(() => tell((performance.now() - start) / 1000), 250);
    return () => clearInterval(clock);
  }, [shown]);

  return (
    <div ref={ref} aria-hidden="true" className={cn("relative", className)}>
      <img src={shown === "picture" ? `${src}-animated.webp` : `${src}.webp`} alt="" className={cn("size-full object-contain", moving && "invisible")} />
      {shown === "video" && (
        <video
          src={`${src}.webm`}
          loop
          muted
          playsInline
          disablePictureInPicture
          disableRemotePlayback
          onLoadedMetadata={({ currentTarget: video }) => {
            video.currentTime = still;
            video.play().catch(() => {}); // If the browser doesn't let it, the still picture stays.
          }}
          onPlaying={() => setMoving(true)}
          onTimeUpdate={({ currentTarget: video }) => moving && onTime?.(video.currentTime)}
          className={cn("absolute inset-0 size-full", !moving && "invisible")}
        />
      )}
    </div>
  );
}
