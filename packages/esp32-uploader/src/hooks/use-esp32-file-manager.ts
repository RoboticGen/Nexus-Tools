/** ESP32 File Manager Hook Handles fetching, downloading, viewing, and deleting files on ESP32. All operations use Raw REPL mode via the shared SerialStreamManager for reliable, structured output without prompt/echo contamination. */

import { useState, useCallback } from "react";

import { serialStreamManager } from "../utils/serial-stream-manager";

export interface FileInfo {
  name: string;
  size?: number;
  isDirectory: boolean;
}

interface UseESP32FileManagerOptions {
  serialPort: any;
}

const MAX_TRIES = 3;
const messageOf = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** Runs `work` again (after 0.5 s, then 1 s) when the board does not answer in time. Any other failure is thrown at once. */
async function retryTimeouts<T>(action: string, work: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await work();
    } catch (err) {
      if (!messageOf(err).toLowerCase().includes("timeout")) throw new Error(`Failed to ${action}: ${messageOf(err)}`);
      if (attempt === MAX_TRIES) throw new Error(`Failed to ${action} (tried ${MAX_TRIES} times). Device timeout. Try reconnecting, resetting the ESP32, or checking the USB connection.`);
      await new Promise((resolve) => setTimeout(resolve, 500 * 2 ** (attempt - 1)));
    }
  }
}

/** Escape a path for safe use inside a Python string literal. */
const escapePath = (path: string) => path.replace(/\\/g, "\\\\").replace(/'/g, "\\'");

/** MicroPython that prints one `name|size|1 for a folder` line per entry. */
const listScript = (path: string) =>
  [
    `import os`,
    `p='${escapePath(path)}'`,
    `for f in sorted(os.listdir(p)):`,
    `  fp=p+('/'+f if p!='/' else '/'+f)`,
    `  s=os.stat(fp)`,
    `  d=1 if s[0]&0x4000 else 0`,
    `  print(f+'|'+str(s[6])+'|'+str(d))`,
  ].join("\n");

/** Reads what listScript printed: folders first, then by name. */
const parseList = (output: string): FileInfo[] =>
  output
    .split("\n")
    .map((line) => line.trim().split("|"))
    .filter((parts) => parts.length >= 3)
    .map(([name, size, folder]) => ({ name, size: folder === "1" ? undefined : parseInt(size, 10) || 0, isDirectory: folder === "1" }))
    .sort((a, b) => Number(b.isDirectory) - Number(a.isDirectory) || a.name.localeCompare(b.name));

export function useESP32FileManager({ serialPort }: UseESP32FileManagerOptions) {
  const [files, setFiles] = useState<FileInfo[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** Ensure the stream manager is ready, initialising if needed. */
  const ensureReady = useCallback(async () => {
    if (!serialPort) {
      throw new Error("Serial port not available. Please connect to ESP32.");
    }
    if (!serialStreamManager.isReady()) {
      await serialStreamManager.initialize(serialPort);
    }
  }, [serialPort]);

  /** Lists a folder into `files`, and returns it; null (with `error` set) if it could not be read. */
  const fetchFiles = useCallback(
    async (path: string = "/"): Promise<FileInfo[] | null> => {
      setIsLoading(true);
      setError(null);
      try {
        const list = await retryTimeouts("fetch files", async () => {
          await ensureReady();
          // 15 s: large folders and slow USB connections take a while.
          const { output, error } = await serialStreamManager.executeRawREPL(listScript(path), 15000);
          if (error) throw new Error(error);
          return parseList(output);
        });
        setFiles(list);
        return list;
      } catch (err) {
        setError(messageOf(err));
        setFiles([]);
        return null;
      } finally {
        setIsLoading(false);
      }
    },
    [ensureReady],
  );

  const readFile = useCallback(
    (action: string, filename: string) =>
      retryTimeouts(action, async () => {
        await ensureReady();
        return serialStreamManager.readFile(filename);
      }),
    [ensureReady],
  );

  const downloadFile = useCallback(
    async (filename: string): Promise<void> => {
      try {
        const bytes = await readFile("download file", filename);
        const suggestedName = filename.split("/").pop() || filename;
        setError(null);

        // Try File System Access API first (modern browsers)
        try {
          if ("showSaveFilePicker" in window) {
            const handle = await (window as any).showSaveFilePicker({
              suggestedName,
              types: [{ description: "All Files", accept: { "*/*": [] } }],
            });
            const writable = await handle.createWritable();
            await writable.write(bytes);
            await writable.close();
            return;
          }
        } catch {
          // User cancelled or API unavailable — fall through
        }

        // Fallback: standard download via link
        const url = URL.createObjectURL(new Blob([bytes], { type: "application/octet-stream" }));
        const a = document.createElement("a");
        a.href = url;
        a.download = suggestedName;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
      } catch (err) {
        setError(messageOf(err));
      }
    },
    [readFile],
  );

  const viewFile = useCallback(
    async (filename: string): Promise<string> => new TextDecoder().decode(await readFile("view file", filename)),
    [readFile],
  );

  const deleteFile = useCallback(
    async (filename: string): Promise<void> => {
      await retryTimeouts("delete file", async () => {
        await ensureReady();
        const { error } = await serialStreamManager.executeRawREPL(`import os\nos.remove('${escapePath(filename)}')\nprint('OK')`, 8000);
        if (error) throw new Error(error);
      });
      await fetchFiles("/");
    },
    [ensureReady, fetchFiles],
  );

  const refreshFiles = useCallback(() => {
    fetchFiles("/");
  }, [fetchFiles]);

  return {
    files,
    isLoading,
    error,
    fetchFiles,
    refreshFiles,
    downloadFile,
    viewFile,
    deleteFile,
  };
}
