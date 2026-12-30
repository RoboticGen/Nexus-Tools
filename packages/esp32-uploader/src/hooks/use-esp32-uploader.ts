/** The connection to an ESP32, and saving files to it. */

import { useState, useCallback, useEffect, useRef, useSyncExternalStore } from "react";

import { useESP32Serial } from "./use-esp32-serial";
import { translateErrorMessage } from "../utils/error-messages";

/** Web Serial support and mount state never change after load, so there is nothing to subscribe to. */
const subscribeNever = () => () => {};

interface UseESP32UploaderOptions {
  onStatusUpdate?: (status: string) => void;
  onError?: (error: string) => void;
}

export function useESP32Uploader({ onStatusUpdate, onError }: UseESP32UploaderOptions) {
  const [isConnected, setIsConnected] = useState(false);
  const [serialPort, setSerialPort] = useState<any>(null);
  const connectedPortRef = useRef<any>(null);

  const {
    checkSerialSupport,
    connectToESP32,
    writeFileToESP32,
    closePort,
  } = useESP32Serial();

  // Both read state the server cannot see, so they use a server snapshot rather than a setState-on-mount effect, which renders once with the wrong value.
  const isMounted = useSyncExternalStore(subscribeNever, () => true, () => false);
  const espSupported = useSyncExternalStore(
    subscribeNever,
    checkSerialSupport,
    () => null as boolean | null
  );

  /** Connect to ESP32 (without uploading) */
  const connectToDevice = useCallback(async () => {
    console.log("[ESP32Uploader.connectToDevice] Starting connection...");
    
    if (!espSupported) {
      console.error("[ESP32Uploader.connectToDevice] Web Serial API not supported!");
      return;
    }

    try {
      onStatusUpdate?.("Connecting to ESP32...");
      console.log("[ESP32Uploader.connectToDevice] Calling connectToESP32...");
      
      // Connect and keep the port open for future uploads
      const port = await connectToESP32();
      console.log("[ESP32Uploader.connectToDevice] Port opened successfully:", port);
      connectedPortRef.current = port;
      setSerialPort(port);
      setIsConnected(true);
      onStatusUpdate?.("Connected to ESP32 - ready for upload!");
    } catch (error: any) {
      if (!error?.message?.includes("Connection cancelled")) {
        console.error("[ESP32Uploader.connectToDevice] Connection error:", error);
      }
      setIsConnected(false);
      connectedPortRef.current = null;
      setSerialPort(null);
      
      // Handle user cancellation gracefully
      if (error.message && error.message.includes('Connection cancelled')) {
        onStatusUpdate?.("Connection cancelled by user");
        return;
      }
      
      onError?.(translateErrorMessage(error));
    }
  }, [espSupported, connectToESP32, onStatusUpdate, onError]);

  /** Back to "not connected" (the port itself is closed by the caller). */
  const clearConnectionState = useCallback(() => {
    setIsConnected(false);
    setSerialPort(null);
  }, []);

  /** Reset connection state */
  const resetConnection = useCallback(async () => {
    // Close existing connection if any
    if (connectedPortRef.current) {
      await closePort(connectedPortRef.current);
      connectedPortRef.current = null;
    }

    clearConnectionState();
    onStatusUpdate?.("Connection cleared");
  }, [onStatusUpdate, closePort, clearConnectionState]);

  /** Save a file directly to ESP32 */
  const saveFileToDevice = useCallback(async (filename: string, content: string) => {
    // The caller reports the outcome, so failures throw rather than notify.
    if (!isConnected || !connectedPortRef.current) {
      throw new Error('Device not connected. Please connect first.');
    }
    if (!content.trim()) {
      throw new Error('No content to save');
    }

    onStatusUpdate?.(`Saving ${filename} to device...`);
    await writeFileToESP32(filename, content);
  }, [isConnected, writeFileToESP32, onStatusUpdate]);

  // Unplugging the car: the browser fires `disconnect` on navigator.serial for that port. Without this
  // the app kept showing "connected" and every later action failed with "An unknown system error".
  useEffect(() => {
    // Web Serial's events, typed here: the DOM lib this package builds with has no navigator.serial.
    type SerialEvents = {
      addEventListener(type: "disconnect", listener: (event: Event) => void): void;
      removeEventListener(type: "disconnect", listener: (event: Event) => void): void;
    };
    const serial = typeof navigator !== "undefined" ? (navigator as Navigator & { serial?: SerialEvents }).serial : undefined;
    if (!serial?.addEventListener) return;

    const onDisconnect = (event: Event) => {
      const port = (event as Event & { port?: unknown }).port ?? event.target;
      if (!connectedPortRef.current || port !== connectedPortRef.current) return;
      const gone = connectedPortRef.current;
      connectedPortRef.current = null;
      // The port is already gone: closing it fails, but this releases the stream manager's locks.
      closePort(gone).catch(() => {});
      clearConnectionState();
      onStatusUpdate?.("ESP32 unplugged. Plug it back in and connect again.");
    };

    serial.addEventListener("disconnect", onDisconnect);
    return () => serial.removeEventListener("disconnect", onDisconnect);
  }, [closePort, onStatusUpdate, clearConnectionState]);

  useEffect(() => {
    return () => {
      if (connectedPortRef.current) {
        closePort(connectedPortRef.current).catch(console.warn);
      }
    };
  }, [closePort]);

  return { isMounted, isConnected, serialPort, espSupported, connectToDevice, resetConnection, saveFileToDevice };
}
