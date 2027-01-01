/** One Pyodide interpreter that runs one program at a time: a fresh namespace per run, capped output, errors that name the line in the student's file, and Stop through Pyodide's interrupt buffer. It works wherever Pyodide does: in a Web Worker, or in Node for tests. */

import type { PyodideAPI } from "pyodide";

/** A Python exception, ready to show: `text` is like "TypeError: can't convert float to int on line 3". */
export interface PythonFault {
  type: string;
  message: string;
  line: number | null;
  text: string;
}

export type RunResult = { status: "finished" } | { status: "stopped" } | { status: "error"; fault: PythonFault };

const DEFAULT_OUTPUT_LIMIT = 20_000;
const HOME = "/home/pyodide";

/** Loads Pyodide from a folder the app serves itself (see `scripts/copy-pyodide.mjs`). Use inside a Web Worker. */
export function loadPyodideFrom(indexURL: string): () => Promise<PyodideAPI> {
  const base = indexURL.endsWith("/") ? indexURL : `${indexURL}/`;
  return async () => {
    // Pyodide refuses to start in a classic worker, which it detects by trying importScripts().
    // Bundlers such as webpack only build classic workers, and the dynamic import() Pyodide really
    // needs works in those too, so hide importScripts while it loads.
    const scope = globalThis as { importScripts?: unknown };
    const hide = typeof scope.importScripts === "function";
    if (hide) scope.importScripts = undefined;
    try {
      // Not bundled: Pyodide finds its .wasm and standard library next to this file.
      const { loadPyodide } = (await import(/* webpackIgnore: true */ /* @vite-ignore */ `${base}pyodide.mjs`)) as typeof import("pyodide");
      return await loadPyodide({ indexURL: base });
    } finally {
      if (hide) delete scope.importScripts; // back to the worker's own, which the bundler needs
    }
  };
}

interface PyErrorLike {
  type?: string;
  message?: string;
}

/** Turns Pyodide's error into the line a student needs: the exception, and where in *their* file it happened. */
export function pythonFault(error: unknown, filename = "main.py"): PythonFault {
  const err = (error ?? {}) as PyErrorLike;
  const traceback = String(err.message ?? error);
  const lines = traceback.trimEnd().split("\n");
  const last = lines[lines.length - 1]?.trim() ?? "";
  const type = err.type ?? last.split(":")[0] ?? "Error";
  const message = last.startsWith(`${type}:`) ? last.slice(type.length + 1).trim() : last;
  // The innermost frame in the student's file: a TypeError raised inside a library still points at their call.
  const here = [...traceback.matchAll(new RegExp(`File "${filename.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}", line (\\d+)`, "g"))];
  const line = here.length ? Number(here[here.length - 1][1]) : null;
  const head = message ? `${type}: ${message}` : type;
  return { type, message, line, text: line ? `${head} on line ${line}` : head };
}

export class PythonSession {
  /** Write 2 (SIGINT) into this from any thread to stop the running program with a KeyboardInterrupt. */
  readonly interrupt: Int32Array;
  private write: (text: string) => void = () => {};
  private limit = DEFAULT_OUTPUT_LIMIT;
  private printed = 0;
  private libraries: string[] = [];
  private compileCheck: ((source: string) => unknown) | null = null;

  private constructor(
    readonly pyodide: PyodideAPI,
    interrupt: Int32Array | undefined,
    readonly filename: string,
  ) {
    this.interrupt = interrupt ?? new Int32Array(new SharedArrayBuffer(4));
    pyodide.setInterruptBuffer(this.interrupt);
    const out = (text: string) => this.emit(`${text}\n`);
    pyodide.setStdout({ batched: out });
    pyodide.setStderr({ batched: out });
  }

  /** `interrupt`: pass a view on memory you share with whoever presses Stop; by default the session makes its own. */
  static async create(load: () => Promise<PyodideAPI>, options: { interrupt?: Int32Array; filename?: string } = {}) {
    return new PythonSession(await load(), options.interrupt, options.filename ?? "main.py");
  }

  /** Where print() goes. After `limit` characters a run's output stops, with one line saying so. */
  setOutput(write: (text: string) => void, limit = DEFAULT_OUTPUT_LIMIT) {
    this.write = write;
    this.limit = limit;
  }

  /** Makes `import <name>` load `source`. Replaces any earlier version of the module. */
  addModule(name: string, source: string) {
    this.pyodide.FS.writeFile(`${HOME}/${name}.py`, source);
    this.forget(name);
  }

  private forget(name: string) {
    this.pyodide.runPython(`import sys\nsys.modules.pop(${JSON.stringify(name)}, None)`);
  }

  /** Makes these files importable, by path, in place of the ones given before. */
  setLibraries(files: Record<string, string> = {}) {
    for (const name of this.libraries) {
      this.pyodide.FS.unlink(`${HOME}/${name}.py`);
      this.forget(name);
    }
    this.libraries = Object.keys(files).map((path) => path.replace(/\.py$/, ""));
    for (const name of this.libraries) this.addModule(name, files[`${name}.py`]);
  }

  /** Makes `import <name>` return a module backed by JavaScript functions. */
  registerJsModule(name: string, module: object) {
    this.pyodide.registerJsModule(name, module);
  }

  /** Call from JavaScript that Python is waiting on, so a Stop pressed meanwhile still ends the program. Throws KeyboardInterrupt into Python. */
  checkInterrupt() {
    this.pyodide.checkInterrupt();
  }

  /** A syntax error in `code`, or null: lets an app refuse a program before it starts. */
  compile(code: string): PythonFault | null {
    this.compileCheck ??= this.pyodide.runPython(`lambda src: compile(src, ${JSON.stringify(this.filename)}, "exec")`);
    try {
      this.compileCheck!(code);
      return null;
    } catch (error) {
      return pythonFault(error, this.filename);
    }
  }

  /**
   * Runs `code` to the end, a Stop, or an error. Each run starts with empty globals. A Stop left over
   * from an earlier run is cleared first, unless `resetInterrupt` is false: pass that when whoever
   * presses Stop clears it themselves before starting the run, so a Stop pressed just as the run
   * begins isn't lost.
   */
  run(code: string, { resetInterrupt = true }: { resetInterrupt?: boolean } = {}): RunResult {
    this.printed = 0;
    if (resetInterrupt) Atomics.store(this.interrupt, 0, 0);
    const globals = this.pyodide.globals.get("dict")();
    globals.set("__name__", "__main__");
    try {
      this.pyodide.runPython(code, { globals, filename: this.filename });
      return { status: "finished" };
    } catch (error) {
      const fault = pythonFault(error, this.filename);
      if (fault.type === "KeyboardInterrupt") return { status: "stopped" };
      return { status: "error", fault };
    } finally {
      globals.destroy();
    }
  }

  private emit(text: string) {
    if (this.printed >= this.limit) return;
    const chunk = text.slice(0, this.limit - this.printed);
    this.printed += chunk.length;
    if (chunk) this.write(chunk);
    if (this.printed >= this.limit) this.write("\n[Output limit reached: later print() calls aren't shown.]\n");
  }
}
