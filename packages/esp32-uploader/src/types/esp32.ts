/** ESP32 Types and Interfaces */

export interface SerialPort {
  readable?: ReadableStream<Uint8Array>;
  writable?: WritableStream<Uint8Array>;
  addEventListener: (event: string, listener: EventListener) => void;
  removeEventListener: (event: string, listener: EventListener) => void;
  open: (options: SerialPortOptions) => Promise<void>;
  close: () => Promise<void>;
  getInfo?: () => { usbVendorId?: number; usbProductId?: number };
  // Add other properties as needed
  [key: string]: any;
}

export interface SerialPortOptions {
  baudRate: number;
  dataBits: number;
  parity: "none" | "even" | "odd";
  stopBits: number;
  flowControl: "none" | "hardware";
}

export interface USBFilter {
  usbVendorId: number;
  usbProductId?: number;
}

export interface ChipInfo {
  chipId: string;
  chipFamily: string;
  chipModel: string;
  revision: number;
  features: string[];
}

export interface FirmwareImage {
  name: string;
  version: string;
  url: string;
  checksumSha256?: string;
  releaseDate: string;
  description: string;
  chipFamily: string;
}

export type FlasherPhase = "idle" | "detecting" | "erasing" | "flashing" | "verifying" | "rollback" | "completed" | "error";

export interface FlasherState {
  phase: FlasherPhase;
  isFlashing: boolean;
  isRecoveryMode: boolean;
  progress: number;
  estimatedTimeRemaining: number; // in seconds
  currentOperation: string;
  error: string | null;
  chipInfo: ChipInfo | null;
  selectedFirmware: FirmwareImage | null;
  customFirmwareBinary: ArrayBuffer | null;
  customFirmwareName: string | null;
  operationLog: string[];
}
