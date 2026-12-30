"use client";

import { Editor, type BeforeMount } from "@monaco-editor/react";
import { useCallback, useEffect } from "react";

import { type MonacoCodeEditorProps } from "./types";
import { useProgramHelp } from "./use-program-help";

/*
  Monaco's own themes, with a thin, soft scroll slider (like the Blockly toolbox's scrollbar)
  instead of the default wide grey block, on the design system's `--paper`. The slider's rounded ends come from the design
  system's theme.css, since Monaco has no option for them.
*/
const SLIDER = {
  light: { paper: "#fdfaf4", rest: "#0000001f", hover: "#00000038", active: "#00000052" },
  dark: { paper: "#1b2329", rest: "#ffffff24", hover: "#ffffff3d", active: "#ffffff57" },
};
const THEMES: Record<string, { name: string; base: "vs" | "vs-dark"; slider: typeof SLIDER.light }> = {
  "vs-light": { name: "nexus-light", base: "vs", slider: SLIDER.light },
  vs: { name: "nexus-light", base: "vs", slider: SLIDER.light },
  "vs-dark": { name: "nexus-dark", base: "vs-dark", slider: SLIDER.dark },
};

const defineThemes: BeforeMount = (monaco) => {
  for (const { name, base, slider } of Object.values(THEMES)) {
    monaco.editor.defineTheme(name, {
      base,
      inherit: true,
      rules: [],
      colors: {
        "editor.background": slider.paper,
        "scrollbar.shadow": "#00000000",
        "scrollbarSlider.background": slider.rest,
        "scrollbarSlider.hoverBackground": slider.hover,
        "scrollbarSlider.activeBackground": slider.active,
      },
    });
  }
};

export function MonacoCodeEditor({
  code,
  onChange,
  readOnly = false,
  language = "python",
  theme = "vs-light",
  height = "100%",
  showMinimap = true,
  ...help
}: MonacoCodeEditorProps) {
  const onMount = useProgramHelp(help);
  const handleChange = useCallback(
    (value: string | undefined) => {
      if (value !== undefined) {
        onChange(value);
      }
    },
    [onChange]
  );

  // Suppress only Monaco's internal cancellation errors (scoped, not global). Monaco cancels its own
  // background work (hovers, suggestions, worker requests) when the editor changes or unmounts, and
  // reports it as a CancellationError: name and message "Canceled", sometimes logged as
  // "ERR Canceled: Canceled" or wrapped with other arguments. Harmless, but Next.js shows every
  // console.error as an error overlay in development.
  useEffect(() => {
    const originalError = console.error;
    const isCancellation = (arg: unknown): boolean => {
      if (arg instanceof Error) return arg.name === "Canceled" || arg.message === "Canceled";
      if (typeof arg === "string") return /\bERR Canceled\b|^\s*\[?\s*Canceled\b/.test(arg);
      // @monaco-editor/loader cancels its own loading with { type: "cancelation" }.
      if (arg && typeof arg === "object") {
        const { name, message, type } = arg as { name?: unknown; message?: unknown; type?: unknown };
        return name === "Canceled" || message === "Canceled" || type === "cancelation";
      }
      return false;
    };
    const filteredError = (...args: unknown[]) => {
      if (args.some(isCancellation)) return;
      originalError.apply(console, args as any);
    };

    console.error = filteredError;

    return () => {
      console.error = originalError;
    };
  }, []);

  return (
    <Editor
      value={code}
      language={language}
      height={height}
      onChange={handleChange}
      beforeMount={defineThemes}
      onMount={onMount}
      className={help.onToggleBreakpoint && "has-breakpoints"}
      theme={THEMES[theme]?.name ?? theme}
      options={{
        minimap: { enabled: showMinimap },
        fontSize: 14,
        fontFamily: "Fira Code, Courier New",
        lineNumbers: "on",
        glyphMargin: !!help.onToggleBreakpoint,
        lineNumbersMinChars: help.onToggleBreakpoint ? 2 : 5, // the space for breakpoints is room enough before the numbers
        renderLineHighlight: "none",
        overviewRulerBorder: false,
        hideCursorInOverviewRuler: true,
        scrollBeyondLastLine: false,
        wordWrap: "on",
        automaticLayout: true,
        // A 6 px slider centred in a 12 px track (Monaco's default is a 14 px block), no shadow.
        scrollbar: {
          verticalScrollbarSize: 12,
          horizontalScrollbarSize: 12,
          verticalSliderSize: 6,
          horizontalSliderSize: 6,
          useShadows: false,
        },
        readOnly: readOnly,
        // Keeps the "Cannot edit in read-only editor" message inside the editor: on the first lines it goes below the cursor.
        allowOverflow: !readOnly,
        tabSize: 2,
        insertSpaces: true,
        formatOnPaste: true,
        formatOnType: true,
        snippetSuggestions: "inline",
      }}
      loading={<div className="editor-loading">Loading editor...</div>}
    />
  );
}
