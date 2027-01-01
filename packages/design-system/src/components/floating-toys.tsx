"use client";

import { useEffect, useRef } from "react";

import { Loop } from "@nexus-tools/design-system/components/loop";
import { cn } from "@nexus-tools/design-system/lib/utils";

/** The toys in the app's public/brand/toys. `still` is the moment of the loop that the still picture shows. */
const TOYS = [
  { name: "gears", still: 0.8, size: "w-28 lg:w-44", blur: "blur-[3px]" },
  { name: "servo", still: 0.55, size: "w-24 lg:w-36", blur: "blur-[5px]" },
  { name: "led", still: 1, size: "w-16 lg:w-28", blur: "blur-[4px]" },
  { name: "ultrasonic", still: 0.6, size: "w-28 lg:w-44", blur: "blur-[3px]" },
  { name: "fan", still: 0, size: "w-24 lg:w-36", blur: "blur-[5px]" },
  { name: "robot-arm", still: 0.6, size: "w-20 lg:w-36", blur: "blur-[4px]" },
];

/**
 * Where they float: `count` of them, `apart` px down from one to the next, `inset` % from the left and the right side in turns, with every
 * toy on both sides. The ones below the end are cut off.
 */
const spread = (count: number, apart: number, inset: number[]) =>
  Array.from({ length: count }, (_, i) => ({
    ...TOYS[(Math.floor(i / 2) + (i % 2) * 3) % TOYS.length],
    x: i % 2 ? 100 - inset[i % inset.length] : inset[i % inset.length],
    y: (i + 0.7) * apart,
  }));

const PLACES = {
  /** Enough for a long page. The ones far in show between the blocks. */
  page: spread(34, 220, [4, 9, 2.5, 28, 7, 4.5, 10, 22, 3, 6.5]),
  /** A narrow panel, up to a tall screen's height. */
  panel: spread(12, 110, [22, 20, 30, 16, 18, 28]),
};

const PULL = 0.5; // back to its place
const DRAG = 0.7; // how soon it comes to rest
const DRIFT = 16; // px/s², always there, in a slowly turning direction
const REACH = { page: 240, panel: 110 }; // px from the pointer that it feels it
const PUSH = 420; // px/s² right at the pointer

/** The toys, weightless behind the whole page, or panel, and out of focus. They drift around their places and give way to the pointer. */
export function FloatingToys({ behind = "page" }: { behind?: keyof typeof PLACES }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const page = ref.current;
    if (!page || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const toys = [...page.children].map((element, i) => ({ element: element as HTMLElement, ...PLACES[behind][i], dx: 0, dy: 0, vx: 0, vy: 0 }));
    const reach = REACH[behind];
    const pointer = { x: -reach, y: -reach };
    const onPointer = (event: PointerEvent) => {
      if (event.pointerType === "mouse") Object.assign(pointer, { x: event.clientX, y: event.clientY });
    };
    window.addEventListener("pointermove", onPointer, { passive: true });

    let last = performance.now();
    let frame = requestAnimationFrame(function move(now) {
      const dt = Math.min(0.05, (now - last) / 1000); // capped, so a tab coming back doesn't make them jump
      last = now;
      const { top, left, width } = page.getBoundingClientRect();
      toys.forEach((toy, i) => {
        const x = left + (toy.x / 100) * width + toy.dx;
        const y = top + toy.y + toy.dy;
        if (y < -200 || y > window.innerHeight + 200) return; // out of sight
        const turn = now / 4000 + i * 2.1;
        const far = Math.hypot(x - pointer.x, y - pointer.y) || 1;
        const push = far < reach ? (PUSH * (1 - far / reach)) / far : 0;
        toy.vx += (Math.cos(turn) * DRIFT + (x - pointer.x) * push - toy.dx * PULL - toy.vx * DRAG) * dt;
        toy.vy += (Math.sin(turn * 1.3) * DRIFT + (y - pointer.y) * push - toy.dy * PULL - toy.vy * DRAG) * dt;
        toy.dx += toy.vx * dt;
        toy.dy += toy.vy * dt;
        toy.element.style.transform = `translate3d(${toy.dx.toFixed(1)}px, ${toy.dy.toFixed(1)}px, 0) rotate(${(Math.sin(turn * 0.7) * 8 + toy.vx * 0.1).toFixed(2)}deg)`;
      });
      frame = requestAnimationFrame(move);
    });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onPointer);
    };
  }, [behind]);

  return (
    <div ref={ref} aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 overflow-hidden opacity-75">
      {PLACES[behind].map(({ name, still, x, y, size, blur }, i) => (
        <div key={i} style={{ left: `${x}%`, top: y }} className="absolute">
          {/* Out of focus one by one, which looks the same as a frosted sheet over them all and is much lighter to draw. */}
          <Loop src={`/brand/toys/${name}`} still={still} className={cn("aspect-square -translate-1/2", size, blur, behind === "panel" && "w-24 blur-[2px] lg:w-24")} />
        </div>
      ))}
    </div>
  );
}
