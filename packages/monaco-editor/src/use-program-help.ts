import { useCallback, useEffect, useRef, useState } from "react";

import "./program-help.css";

import type { ProgramHelp } from "./types";
import type { Monaco, OnMount } from "@monaco-editor/react";

type CodeEditor = Parameters<OnMount>[0];
type Decorations = Parameters<CodeEditor["createDecorationsCollection"]>[0];
type Model = NonNullable<ReturnType<CodeEditor["getModel"]>>;
type Position = NonNullable<ReturnType<CodeEditor["getPosition"]>>;

/** Breakpoints, the lines a program picks out, and suggestions, in a mounted editor. Give the result to its `onMount`. */
export function useProgramHelp({ lines, breakpoints, onToggleBreakpoint, suggestions }: ProgramHelp): OnMount {
  const [mounted, setMounted] = useState<{ editor: CodeEditor; monaco: Monaco } | null>(null);
  const { running, paused, error } = lines ?? {};

  useEffect(() => {
    if (!mounted) return;
    const { editor, monaco } = mounted;
    const wholeLine = (line: number | null | undefined, className: string): NonNullable<Decorations> =>
      line ? [{ range: new monaco.Range(line, 1, line, 1), options: { isWholeLine: true, className } }] : [];
    const marks = editor.createDecorationsCollection([
      ...wholeLine(running === error || running === paused ? null : running, "line-running"),
      ...wholeLine(paused, "line-paused"),
      ...wholeLine(error, "line-error"),
      ...(breakpoints ?? []).map((line) => ({ range: new monaco.Range(line, 1, line, 1), options: { glyphMarginClassName: "breakpoint" } })),
    ]);
    return () => marks.clear();
  }, [mounted, running, paused, error, breakpoints]);

  const stopped = error ?? paused;
  useEffect(() => {
    if (stopped) mounted?.editor.revealLineInCenterIfOutsideViewport(stopped);
  }, [mounted, stopped]);

  const toggle = useRef(onToggleBreakpoint);
  useEffect(() => {
    toggle.current = onToggleBreakpoint;
  });
  useEffect(() => {
    if (!mounted) return;
    const { GUTTER_GLYPH_MARGIN, GUTTER_LINE_NUMBERS } = mounted.monaco.editor.MouseTargetType;
    const listener = mounted.editor.onMouseDown(({ target }) => {
      if (target.position && (target.type === GUTTER_GLYPH_MARGIN || target.type === GUTTER_LINE_NUMBERS)) toggle.current?.(target.position.lineNumber);
    });
    return () => listener.dispose();
  }, [mounted]);

  useEffect(() => {
    if (!mounted || !suggestions) return;
    const { editor, monaco } = mounted;
    const kinds = monaco.languages.CompletionItemKind;
    const kindOf = { module: kinds.Module, class: kinds.Class, function: kinds.Function, method: kinds.Method, constant: kinds.Constant };
    const provider = monaco.languages.registerCompletionItemProvider("python", {
      triggerCharacters: ["."],
      provideCompletionItems: (model: Model, position: Position) => {
        if (model !== editor.getModel()) return { suggestions: [] }; // providers are for every editor on the page
        const before = model.getLineContent(position.lineNumber).slice(0, position.column - 1);
        const [typed, owner] = /(?:(\w+)\.)?\w*$/.exec(before) ?? [""];
        const fits = suggestions.filter(({ label, kind }) => (owner ? kind === "method" || kind === "function" || label.startsWith(`${owner}.`) : kind !== "method"));
        return {
          suggestions: fits.map(({ label, kind, info }) => {
            const replaces = owner && !label.startsWith(`${owner}.`) ? typed.length - owner.length - 1 : typed.length;
            const range = new monaco.Range(position.lineNumber, position.column - replaces, position.lineNumber, position.column);
            return { label, kind: kindOf[kind], insertText: label, documentation: info, range };
          }),
        };
      },
    });
    return () => provider.dispose();
  }, [mounted, suggestions]);

  return useCallback((editor, monaco) => setMounted({ editor, monaco }), []);
}
