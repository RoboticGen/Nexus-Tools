/** Headless ESP32 support: connection, REPL, file, run and flashing hooks. No UI, no styles, no design-system dependency — consumers render these hooks through their own components. */

export { useESP32Uploader } from "./hooks/use-esp32-uploader";
export { useESP32REPL } from "./hooks/use-esp32-repl";
export { useESP32FileManager, type FileInfo } from "./hooks/use-esp32-file-manager";
export { useESP32Flasher } from "./hooks/use-esp32-flasher";
export { useESP32Runner, type ESP32RunOutcome } from "./hooks/use-esp32-runner";
export { serialStreamManager, sha256 } from "./utils/serial-stream-manager";
export type { SerialPort } from "./types/esp32";
