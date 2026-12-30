export interface Suggestion {
  /** What it writes. A name with a dot, like `Pin.OUT`, is offered after its first part. */
  label: string;
  /** A `method` is offered only after a dot, and a `function` there too. */
  kind: "module" | "class" | "function" | "method" | "constant";
  info: string;
}

/** Help with a program that the app can run line by line. Omit any of it for a plain editor. */
export interface ProgramHelp {
  /** The lines to pick out, counted from 1. */
  lines?: { running?: number | null; paused?: number | null; error?: number | null };
  breakpoints?: number[];
  /** Called with a line when the space left of its number is clicked. Without it there is no space for breakpoints. */
  onToggleBreakpoint?: (line: number) => void;
  /** Offered while typing. Must stay the same list between renders. */
  suggestions?: Suggestion[];
}

export interface MonacoCodeEditorProps extends ProgramHelp {
  code: string;
  onChange: (code: string) => void;
  readOnly?: boolean;
  language?: "python" | "javascript" | "typescript" | "json";
  theme?: "vs-light" | "vs-dark";
  height?: string;
  showMinimap?: boolean;
}
