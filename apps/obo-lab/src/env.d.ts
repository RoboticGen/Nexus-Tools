/// <reference types="vite/client" />

declare module '@micropython/micropython-webassembly-pyscript/micropython.mjs' {
  export type MicroPython = {
    runPython(code: string): unknown;
    FS: {mkdirTree(path: string): void; writeFile(path: string, data: string | Uint8Array): void};
  };
  export function loadMicroPython(options: {
    url?: string;
    heapsize?: number;
  } & (
    | {linebuffer?: true; stdout?: (line: string) => void; stderr?: (line: string) => void}
    | {linebuffer: false; stdout?: (bytes: Uint8Array) => void; stderr?: (bytes: Uint8Array) => void}
  )): Promise<MicroPython>;
}
