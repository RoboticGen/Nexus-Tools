"use client";

import { useEffect } from "react";

/** Makes links to a section of the page bring it to the middle of the screen, or to its top if it is taller than that. */
export function CenterSections() {
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const link = event.target instanceof Element && event.target.closest<HTMLAnchorElement>('a[href^="#"]');
      const section = link && document.getElementById(link.hash.slice(1));
      if (!section || event.ctrlKey || event.metaKey || event.shiftKey) return;
      event.preventDefault();
      // The room the header takes is the section's own scroll margin.
      const room = window.innerHeight - parseFloat(getComputedStyle(section).scrollMarginTop);
      section.scrollIntoView({ block: section.offsetHeight > room ? "start" : "center" });
      window.history.pushState(null, "", link.hash);
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);
  return null;
}
