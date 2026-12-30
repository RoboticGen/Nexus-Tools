// Two ways to import a file; see next.config.js
declare module '*?raw' {
  const text: string;
  export default text;
}
declare module '*?url' {
  const url: string;
  export default url;
}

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

// Web Serial (Chrome, Edge): only the parts device/kit.ts uses
interface SerialPortInfo {
  usbVendorId?: number;
  usbProductId?: number;
}
interface SerialPort extends EventTarget {
  readonly readable: ReadableStream<Uint8Array> | null;
  readonly writable: WritableStream<Uint8Array> | null;
  open(options: {baudRate: number}): Promise<void>;
  close(): Promise<void>;
  setSignals(signals: {dataTerminalReady?: boolean; requestToSend?: boolean}): Promise<void>;
  getInfo(): SerialPortInfo;
}
interface Serial extends EventTarget {
  requestPort(options?: {filters?: SerialPortInfo[]}): Promise<SerialPort>;
  getPorts(): Promise<SerialPort[]>;
}
interface Navigator {
  readonly serial: Serial;
}
