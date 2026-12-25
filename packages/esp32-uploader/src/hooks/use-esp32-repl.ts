/** ESP32 REPL Hook Handles interactive MicroPython REPL communication. Uses the shared SerialStreamManager for all I/O so it coexists safely with file operations and code uploads. */

import { useState, useCallback } from "react";

import { serialStreamManager } from "../utils/serial-stream-manager";

interface REPLResult {
  output: string;
  error: string;
}

/** Sends a control character, if there is a board to send it to. */
const sendControl = async (character: string) => {
  if (!serialStreamManager.isReady()) return;
  // The port may already be closed.
  await serialStreamManager.sendData(character).catch(() => {});
};

export function useESP32REPL(serialPort: any) {
  const [isConnected, setIsConnected] = useState(false);
  const [isAwaitingContinuation, setIsAwaitingContinuation] = useState(false);

  const connectToREPL = useCallback(async () => {
    if (!serialPort) {
      throw new Error("Serial port not available");
    }

    await serialStreamManager.initialize(serialPort);

    // Get to a clean normal-mode prompt: Ctrl-C × 2, then Ctrl-B
    await serialStreamManager.sendData("\x03\x03");
    await delay(100);
    await serialStreamManager.sendData("\x02");
    await delay(300);

    setIsConnected(true);
    setIsAwaitingContinuation(false);
  }, [serialPort]);

  const executeCommand = useCallback(
    async (command: string): Promise<REPLResult> => {
      if (!isConnected || !serialStreamManager.isReady()) {
        throw new Error("REPL not connected");
      }

      // In continuation mode users may accidentally type the visible prompt prefix ("... ").
      const preparedCommand =
        isAwaitingContinuation && /^\s*\.\.\.\s?/.test(command)
          ? command.replace(/^\s*\.\.\.\s?/, "")
          : command;

      const raw = await serialStreamManager.executeREPLCommand(preparedCommand, 8000, {
        interruptBeforeCommand: !isAwaitingContinuation,
      });

      const normalized = raw
        .replace(/\r/g, "")
        // Stripping control characters is the point here, so the rule does not apply.
        // eslint-disable-next-line no-control-regex
        .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "");
      
      // Split once and reuse for both continuation detection and parsing
      const lines = normalized.split('\n');
      
      // Detect continuation mode by checking the LAST actual prompt in the output
      let lastPrompt = ">>>";  // default
      for (let i = lines.length - 1; i >= 0; i--) {
        const line = lines[i].trim();
        if (line.startsWith(">>>") || line.startsWith("...")) {
          lastPrompt = line.startsWith(">>>") ? ">>>" : "...";
          break;
        }
      }
      setIsAwaitingContinuation(lastPrompt === "...");

      // Parse output and errors
      const outputLines: string[] = [];
      const errorLines: string[] = [];
      let inError = false;

      for (const line of lines) {
        // Skip prompt lines
        if (line.trim().startsWith(">>>") || line.trim().startsWith("...")) {
          inError = false;
          continue;
        }
        
        // Detect error start
        if (line.includes("Traceback")) {
          inError = true;
          errorLines.push(line);
        } else if (inError) {
          // Continue capturing error lines until we hit a blank line or prompt
          if (line.trim()) {
            errorLines.push(line);
          } else {
            inError = false;
          }
        } else if (line.trim()) {
          // Regular output (skip exact command echo)
          if (line !== preparedCommand) {
            outputLines.push(line);
          }
        }
      }

      return {
        output: outputLines.join("\n").trim(),
        error: errorLines.join("\n").trim(),
      };
    },
    [isConnected, isAwaitingContinuation],
  );

  const sendCtrlC = useCallback(() => sendControl("\x03"), []);
  const sendCtrlD = useCallback(() => sendControl("\x04"), []);

  const disconnect = useCallback(async () => {
    await sendControl("\x04"); // for a clean exit
    setIsConnected(false);
    setIsAwaitingContinuation(false);
  }, []);

  return {
    isConnected,
    isAwaitingContinuation,
    connectToREPL,
    executeCommand,
    sendCtrlC,
    sendCtrlD,
    disconnect,
  };
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
