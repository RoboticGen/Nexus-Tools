/** ESP32 Constants */

import type { USBFilter, SerialPortOptions } from "../types/esp32";

/** The makers of the USB chips on ESP32 boards. Without product IDs, so that each maker's newer chips are listed too. */
export const ESP32_USB_FILTERS: USBFilter[] = [
  { usbVendorId: 0x10c4 }, // Silicon Labs: CP2102, CP2105
  { usbVendorId: 0x1a86 }, // WCH: CH340, CH9102
  { usbVendorId: 0x0403 }, // FTDI
  { usbVendorId: 0x239a }, // Adafruit
  { usbVendorId: 0x303a }, // Espressif
];

/** Default serial port options for ESP32 communication */
export const DEFAULT_SERIAL_OPTIONS: Omit<SerialPortOptions, 'baudRate'> = {
  dataBits: 8,
  parity: "none",
  stopBits: 1,
  flowControl: "none",
};

/** Control characters for MicroPython REPL */
export const REPL_CONTROL = {
  CTRL_A: '\x01',  // Raw REPL mode
  CTRL_B: '\x02',  // Normal REPL mode
  CTRL_C: '\x03',  // Interrupt/Stop
  CTRL_D: '\x04',  // Soft reset / Execute raw REPL
} as const;
