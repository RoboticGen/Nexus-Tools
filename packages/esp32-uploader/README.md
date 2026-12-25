# @nexus-tools/esp32-uploader

Headless ESP32 support: hooks, serial transport, firmware catalog and types for talking to ESP32 devices over the Web Serial API. It ships no components and no styles — consumers render these hooks through their own design system.

## Features

- **ESP32 Device Support**: Multiple ESP32 variants (ESP32, ESP32-S2, ESP32-S3, ESP32-C3, ESP32-C6)  
- **Web Serial API Integration**: Browser-based USB connection to ESP32 devices
- **MicroPython Upload**: Direct file upload to ESP32 internal filesystem
- **Persistent Connections**: Reuse connections between uploads for faster workflow
- **Headless**: React hooks only, so consumers own the UI

## Usage

### Hooks

```tsx
import { useESP32Uploader } from "@nexus-tools/esp32-uploader";

const { connectToDevice, saveFileToDevice, isConnected } = useESP32Uploader({
  onStatusUpdate: (status) => setStatus(status),
  onError: (error) => setError(error),
});
```

`@nexus-tools/design-system` provides the matching UI: `DeviceFileManager` and
`ESP32OutputPanel` are the adapters that join these hooks to its components.

## Requirements

- Chrome 89+ or Edge 89+ (for Web Serial API support)
- HTTPS connection or localhost development environment
- ESP32 device with MicroPython firmware

## Supported ESP32 Devices

ESP32 Dev Module, ESP32-S2, ESP32-S3, ESP32-C3 and ESP32-C6, all at 115200 baud.
