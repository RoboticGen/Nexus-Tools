/// <reference types="vite/client" />

declare module '@micropython/micropython-webassembly-pyscript/micropython.mjs' {
  export type MicroPython = {
    runPython(code: string): unknown;
    FS: {mkdirTree(path: string): void; writeFile(path: string, data: string | Uint8Array): void};
  };
  export function loadMicroPython(options: {
    url?: string;
    heapsize?: number;
    stdout?: (line: string) => void;
    stderr?: (line: string) => void;
  }): Promise<MicroPython>;
}
