import { useEffect, useState } from "react";

/** The element's size, kept current with a ResizeObserver. */
export function useBoxSize<T extends HTMLElement>() {
  const [element, setElement] = useState<T | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setSize((s) => (s.width === width && s.height === height ? s : { width, height }));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);
  return [setElement, size, element] as const;
}

/** A smallest size in px as the % that the resizable panels take. `all` is what every panel needs together: with less than that, each gets its share. */
export const minPercent = (px: number, total: number, all: number) => Math.floor((px / Math.max(total, all)) * 1000) / 10;
