"use client";

import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
} from "@nexus-tools/design-system/components/ui/alert-dialog";
import { useMediaQuery } from "@nexus-tools/design-system/hooks/use-media-query";
import { Laptop, RotateCwSquare } from "lucide-react";

/*
  The room the playground needs to show the code, the simulation and the sensors side by side
  without scrolling: about the side panels' minimums (panel-layout.tsx) plus space for the simulation,
  1000 × 600 px. Written as media queries, so they stay current on every resize and rotation.
*/
// Touch screens only: a desktop window someone made narrow is theirs to resize.
const TOUCH = "(pointer: coarse)";
const FITS = "(min-width: 1000px) and (min-height: 600px)";
// Held upright, but would fit turned sideways (a tablet in portrait).
const FITS_SIDEWAYS = "(orientation: portrait) and (min-width: 600px) and (min-height: 1000px)";

const TEXT = {
  rotate: {
    Icon: RotateCwSquare,
    title: "Turn your tablet sideways",
    description: "Rotate to landscape to start building.",
  },
  "too-small": {
    Icon: Laptop,
    title: "Obo Playground needs a bigger screen",
    description: "Please open it on a computer or tablet.",
  },
} as const;

/**
 * Blocks the playground on touch screens that can't show it without scrolling: phones get "needs a
 * bigger screen", a tablet held upright gets "rotate to landscape". Turning the tablet closes it.
 * No buttons and no Escape: there is nothing to continue to.
 */
export function ScreenSizeNotice() {
  const touch = useMediaQuery(TOUCH);
  const fits = useMediaQuery(FITS);
  const fitsSideways = useMediaQuery(FITS_SIDEWAYS);
  const text = !touch || fits ? null : TEXT[fitsSideways ? "rotate" : "too-small"];

  return (
    <AlertDialog open={text !== null}>
      {text && (
        <AlertDialogContent onEscapeKeyDown={(event) => event.preventDefault()}>
          <AlertDialogHeader>
            <AlertDialogMedia>
              <text.Icon aria-hidden="true" className="text-brand-teal" />
            </AlertDialogMedia>
            <AlertDialogTitle>{text.title}</AlertDialogTitle>
            <AlertDialogDescription>{text.description}</AlertDialogDescription>
          </AlertDialogHeader>
        </AlertDialogContent>
      )}
    </AlertDialog>
  );
}
