"use client";

import { Button } from "@nexus-tools/design-system/components/ui/button";
import { useMediaQuery } from "@nexus-tools/design-system/hooks/use-media-query";
import { DARK_CLASS } from "@nexus-tools/design-system/lib/theme";
import { Snowflake } from "lucide-react";
import { useEffect, useRef, useSyncExternalStore } from "react";

const STORAGE_KEY = "obo-playground.snow";
const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";
/** One flake per this many px² of window, at most MAX_FLAKES: light snow, not a blizzard. */
const AREA_PER_FLAKE = 14000;
const MAX_FLAKES = 140;
/** Share of flakes drawn as six-armed crystals; the rest are soft, fuzzy flakes. */
const CRYSTAL_SHARE = 0.16;

type Rgb = [number, number, number];
const rgba = ([r, g, b]: Rgb, alpha: number) => `rgba(${r}, ${g}, ${b}, ${alpha})`;
function hexToRgb(hex: string, fallback: Rgb): Rgb {
  const h = hex.replace("#", "");
  const full = h.length === 3 ? [...h].map((c) => c + c).join("") : h;
  const n = Number.parseInt(full, 16);
  return full.length === 6 && !Number.isNaN(n) ? [(n >> 16) & 255, (n >> 8) & 255, n & 255] : fallback;
}

/**
 * The flake colour for the current theme, so flakes stand out against its background: on dark,
 * white (the dark theme's foreground); on light, the brand sky blue, since white would vanish.
 */
function readColor(): Rgb {
  const root = document.documentElement;
  const dark = root.classList.contains(DARK_CLASS);
  const value = getComputedStyle(root).getPropertyValue(dark ? "--foreground" : "--brand-sky").trim();
  return hexToRgb(value, dark ? [255, 255, 255] : [84, 175, 231]);
}

/** A soft flake, drawn once and stamped for every flake: solid in the middle, fading out to fuzzy edges. */
function softSprite(color: Rgb): HTMLCanvasElement {
  const sprite = document.createElement("canvas");
  sprite.width = sprite.height = 64;
  const context = sprite.getContext("2d");
  if (context) {
    const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, rgba(color, 1));
    gradient.addColorStop(0.3, rgba(color, 0.9));
    gradient.addColorStop(0.6, rgba(color, 0.35));
    gradient.addColorStop(1, rgba(color, 0));
    context.fillStyle = gradient;
    context.fillRect(0, 0, 64, 64);
  }
  return sprite;
}

type Flake = {
  x: number;
  y: number;
  /** 0 far away … 1 close: closer flakes are bigger, faster, stronger and sway more. */
  depth: number;
  size: number; // px: a soft flake's solid core, or a crystal's arm length
  speed: number; // px/s down
  drift: number; // px of side-to-side sway
  phase: number;
  alpha: number;
  crystal: boolean;
  angle: number;
  spin: number; // rad/s
};

function makeFlake(width: number, height: number, anywhere: boolean): Flake {
  const depth = Math.random();
  const crystal = Math.random() < CRYSTAL_SHARE;
  const size = crystal ? 3.5 + depth * 4.5 : 1.2 + depth * 2.8;
  return {
    x: Math.random() * width,
    y: anywhere ? Math.random() * height : -size * 3,
    depth,
    size,
    speed: 14 + depth * 40 + Math.random() * 8,
    drift: 6 + depth * 16,
    phase: Math.random() * Math.PI * 2,
    alpha: 0.45 + depth * 0.5,
    crystal,
    angle: Math.random() * Math.PI * 2,
    spin: (Math.random() - 0.5) * 0.8,
  };
}

/** Six arms, each with a pair of short branches, like a small snow crystal. */
function drawCrystal(context: CanvasRenderingContext2D, size: number) {
  context.beginPath();
  for (let arm = 0; arm < 6; arm++) {
    const a = (arm * Math.PI) / 3;
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    context.moveTo(0, 0);
    context.lineTo(cos * size, sin * size);
    const bx = cos * size * 0.55;
    const by = sin * size * 0.55;
    for (const side of [-1, 1]) {
      const b = a + side * (Math.PI / 4);
      context.moveTo(bx, by);
      context.lineTo(bx + Math.cos(b) * size * 0.32, by + Math.sin(b) * size * 0.32);
    }
  }
  context.stroke();
}

/*
  On or off, remembered per browser (on by default). Read through useSyncExternalStore, so the server
  render and the first paint agree, and other tabs follow a change (the storage event). Storage can
  throw (blocked site data): then snow is simply on and the choice isn't remembered.
*/
const listeners = new Set<() => void>();
function readSnow(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== "off";
  } catch {
    return true;
  }
}
function writeSnow(on: boolean) {
  try {
    localStorage.setItem(STORAGE_KEY, on ? "on" : "off");
  } catch {
    // not remembered this time
  }
  listeners.forEach((notify) => notify());
}
function subscribeSnow(notify: () => void) {
  listeners.add(notify);
  window.addEventListener("storage", notify);
  return () => {
    listeners.delete(notify);
    window.removeEventListener("storage", notify);
  };
}

/**
 * Snow falling over the whole page, behind menus, dialogs and toasts (z-sticky). Clicks pass
 * through it. Soft flakes and a few small crystals at different depths, drifting on a gentle,
 * changing breeze. Colours follow the theme (see readColor).
 */
function SnowCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    // Read from the page itself, and again whenever the theme provider switches its dark class: it does
    // that in its own effect, after ours, so reading on a theme change would still see the old colours.
    let color = readColor();
    let sprite = softSprite(color);
    const themeWatch = new MutationObserver(() => {
      color = readColor();
      sprite = softSprite(color);
    });
    themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });

    let width = 0;
    let height = 0;
    let flakes: Flake[] = [];
    const resize = () => {
      const ratio = window.devicePixelRatio || 1;
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      const count = Math.min(MAX_FLAKES, Math.round((width * height) / AREA_PER_FLAKE));
      flakes = flakes.slice(0, count);
      while (flakes.length < count) flakes.push(makeFlake(width, height, true));
    };
    resize();
    window.addEventListener("resize", resize);

    let frame = 0;
    let last = performance.now();
    const draw = (now: number) => {
      // Capped, so a tab coming back from the background doesn't make every flake jump.
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      // A gentle breeze that slowly changes strength and direction (px/s).
      const wind = Math.sin(now / 7000) * 10 + Math.sin(now / 2300) * 4;
      context.clearRect(0, 0, width, height);
      context.strokeStyle = rgba(color, 1);
      context.lineCap = "round";
      for (let i = 0; i < flakes.length; i++) {
        const flake = flakes[i];
        flake.y += flake.speed * dt;
        flake.x += wind * (0.4 + flake.depth) * dt;
        flake.phase += dt * 0.8;
        flake.angle += flake.spin * dt;
        if (flake.y - flake.size * 3 > height) {
          flakes[i] = makeFlake(width, height, false);
          continue;
        }
        if (flake.x < -20) flake.x += width + 40; // blown off one side: back in from the other
        else if (flake.x > width + 20) flake.x -= width + 40;
        const x = flake.x + Math.sin(flake.phase) * flake.drift;
        context.globalAlpha = flake.alpha;
        if (flake.crystal) {
          context.save();
          context.translate(x, flake.y);
          context.rotate(flake.angle);
          context.lineWidth = Math.max(0.8, flake.size * 0.14);
          drawCrystal(context, flake.size);
          context.restore();
        } else {
          const halo = flake.size * 2.2; // the sprite's fuzzy edge reaches past the solid core
          context.drawImage(sprite, x - halo, flake.y - halo, halo * 2, halo * 2);
        }
      }
      context.globalAlpha = 1;
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
      themeWatch.disconnect();
    };
  }, []);

  return <canvas ref={canvasRef} aria-hidden="true" className="z-sticky pointer-events-none fixed inset-0 h-full w-full" />;
}

/** The snowfall, plus its on/off button for the app header. */
export function useSnowfall() {
  const on = useSyncExternalStore(subscribeSnow, readSnow, () => true);
  const toggle = () => writeSnow(!on);
  const reducedMotion = useMediaQuery(REDUCED_MOTION);
  const label = on ? "Turn off snow" : "Turn on snow";

  const button = reducedMotion ? null : (
    <Button variant="ghost" size="icon" aria-label={label} aria-pressed={on} title={label} onClick={toggle}>
      <Snowflake aria-hidden="true" className={on ? "text-brand-sky" : "text-muted-foreground"} />
    </Button>
  );
  const snow = on && !reducedMotion ? <SnowCanvas /> : null;
  return { button, snow };
}
