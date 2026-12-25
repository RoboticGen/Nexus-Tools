"use client";

import * as Blockly from "blockly";
import "blockly/blocks";
import { useEffect, useRef, useState } from "react";

import { useTheme } from "@nexus-tools/design-system/hooks/use-theme";
import { DARK_CLASS } from "@nexus-tools/design-system/lib/theme";

interface UseBlocklyOptions {
  toolbox: Blockly.utils.toolbox.ToolboxDefinition;
  theme: Blockly.Theme;
  darkTheme: Blockly.Theme;
  /** Runs once, when the workspace has been drawn: load blocks, register callbacks. */
  onReady: (workspace: Blockly.WorkspaceSvg) => void;
  /** Runs when the program changed; not for selecting, dragging or loading. */
  onChange: (workspace: Blockly.WorkspaceSvg) => void;
}

/** A Blockly workspace that looks and behaves the same in every app. Put `ref` on the div it is drawn in, inside a `BlocklyPanel`. */
export function useBlockly({ toolbox, theme, darkTheme, onReady, onChange }: UseBlocklyOptions) {
  const ref = useRef<HTMLDivElement>(null);
  const [workspace, setWorkspace] = useState<Blockly.WorkspaceSvg | null>(null);
  const { resolvedTheme } = useTheme();

  // setTheme, not re-inject: re-injecting would drop the blocks.
  useEffect(() => {
    const next = resolvedTheme === "dark" ? darkTheme : theme;
    if (workspace && workspace.getTheme() !== next) workspace.setTheme(next);
  }, [workspace, resolvedTheme, theme, darkTheme]);

  const callbacks = useRef({ onReady, onChange });
  useEffect(() => {
    callbacks.current = { onReady, onChange };
  });

  useEffect(() => {
    const div = ref.current;
    if (!div) return;
    let injected: Blockly.WorkspaceSvg | null = null;

    // Inject only once the container has a real size: Next's dynamic import and flex
    // percentages can take several layout passes. Later sizes come from splitter drags,
    // which never fire window.resize, so Blockly has to be told.
    const observer = new ResizeObserver(([entry]) => {
      if (!entry || entry.contentRect.width <= 0 || entry.contentRect.height <= 0) return;
      if (injected) return Blockly.svgResize(injected);
      const created = Blockly.inject(div, {
        toolbox,
        // Read off <html> so the first paint is already right; the effect above handles later toggles.
        theme: document.documentElement.classList.contains(DARK_CLASS) ? darkTheme : theme,
        renderer: "zelos",
        // Served from each app's public/media (copied from the blockly package): cross-origin isolated
        // pages (obo-playground's next.config.js) block Blockly's default, static.blockly.com.
        media: "/media/",
        trashcan: true,
        grid: { spacing: 20, length: 1, colour: "#888", snap: false },
        zoom: { controls: true, wheel: true, pinch: true, startScale: window.innerWidth <= 768 ? 0.7 : 0.85, maxScale: 1.5, minScale: Number.EPSILON, scaleSpeed: 1.2 },
        // wheel off so a two-finger swipe zooms, as in the 3D view; dragging the background pans.
        move: { scrollbars: { horizontal: true, vertical: true }, drag: true, wheel: false },
      });
      injected = created;
      callbacks.current.onReady(created);
      created.addChangeListener((e: Blockly.Events.Abstract) => {
        if (e.isUiEvent || e.type === Blockly.Events.FINISHED_LOADING || created.isDragging()) return;
        callbacks.current.onChange(created);
      });
      setWorkspace(created);
    });
    observer.observe(div);

    return () => {
      observer.disconnect();
      injected?.dispose();
      setWorkspace(null);
    };
  }, [toolbox, theme, darkTheme]);

  return { ref, workspace };
}
