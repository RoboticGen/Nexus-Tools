// All serial traffic must go through this singleton: it holds the only reader/writer pair, and a queue that serialises operations so they cannot produce "stream is locked".

import { REPL_CONTROL } from "../constants/esp32";

export type PortMode = "idle" | "repl" | "busy";

export interface RawREPLResult {
  output: string;
  error: string;
}

/** `onStdout` receives stdout as it arrives instead of in the result; pass `Infinity` as the timeout for programs that run until stopped. */
export type RawExec = (code: string, timeout?: number, onStdout?: (text: string) => void) => Promise<RawREPLResult>;

const RAW_REPL_BANNER = "raw REPL; CTRL-B to exit\r\n";
const WRITE_CHUNK = 128;
/** How often one chunk of a file is sent before the save gives up. */
const WRITE_TRIES = 3;
const TIMED_OUT = "Device response timeout";
const FORCE_STOP_AFTER = 3000;
export const BOARD_WAS_RESET = "KeyboardInterrupt: the program ignored Stop, so the board was reset";

type QueuedOperation = {
  execute: () => Promise<void>;
  label: string;
};

class SerialStreamManager {
  private port: any = null;
  private reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  private writer: WritableStreamDefaultWriter<Uint8Array> | null = null;
  private encoder = new TextEncoder();
  private decoder = new TextDecoder();

  private isReading = false;
  private listeners: Set<(data: string) => void> = new Set();

  private operationQueue: QueuedOperation[] = [];
  private isProcessing = false;

  private initPromise: Promise<void> | null = null;

  private _mode: PortMode = "idle";
  private running = false;
  private starting = false;
  private stopRequested = false;
  /** Stop (Ctrl-C) was sent to the running program. */
  private stopSent = false;
  private boardWasReset = false;
  private resetting = false;
  private forceStopTimer: ReturnType<typeof setTimeout> | null = null;

  get mode(): PortMode {
    return this._mode;
  }

  isReady(): boolean {
    return this.port !== null && this.reader !== null && this.writer !== null;
  }

  getPort(): any {
    return this.port;
  }

  /** Idempotent per port; a different port tears the old one down first. */
  async initialize(serialPort: any): Promise<void> {
    if (this.port === serialPort && this.isReady()) {
      return;
    }

    if (this.initPromise) {
      return this.initPromise;
    }

    this.initPromise = this._initialize(serialPort);
    try {
      await this.initPromise;
    } finally {
      this.initPromise = null;
    }
  }

  private async _initialize(serialPort: any): Promise<void> {
    if (this.port && this.port !== serialPort) {
      await this.cleanup();
    }

    if (!serialPort?.readable || !serialPort?.writable) {
      throw new Error("Serial port does not have readable/writable streams");
    }

    this.port = serialPort;

    try {
      this.reader = serialPort.readable.getReader();
      this.writer = serialPort.writable.getWriter();
    } catch (err) {
      this.releaseLocks();
      const msg = err instanceof Error ? err.message : String(err);
      throw new Error(`Failed to acquire stream locks: ${msg}`);
    }

    this._mode = "idle";
    this.startBackgroundReader();
  }

  /** The only place `reader.read()` is called during normal operation. */
  private async startBackgroundReader(): Promise<void> {
    if (this.isReading) return;
    this.isReading = true;

    try {
      while (this.isReading && this.reader) {
        const { value, done } = await this.reader.read();
        if (done) break;

        if (value) {
          const text = this.decoder.decode(value, { stream: true });
          for (const listener of this.listeners) {
            try {
              listener(text);
            } catch {
              // Never let a bad listener crash the read loop
            }
          }
        }
      }
    } catch {
      // Reader was cancelled or port disconnected — expected during cleanup
    } finally {
      this.isReading = false;
    }
  }

  /** Returns an unsubscribe function; always call it when done. */
  addListener(callback: (data: string) => void): () => void {
    this.listeners.add(callback);
    return () => {
      this.listeners.delete(callback);
    };
  }

  /** Only call from within a queued operation. */
  private async write(data: string): Promise<void> {
    if (!this.writer) throw new Error("Writer not available");
    await this.writer.write(this.encoder.encode(data));
  }

  /** Operations run sequentially; overlapping them is what produces "stream is locked". */
  enqueue<T>(label: string, operation: () => Promise<T>): Promise<T> {
    // A running program holds the queue until it ends, so any other device action stops it first.
    if (this.running) void this.writeInterrupt();
    return new Promise<T>((resolve, reject) => {
      this.operationQueue.push({
        label,
        execute: async () => {
          try {
            const result = await operation();
            resolve(result);
          } catch (err) {
            reject(err);
          }
        },
      });
      this.processQueue();
    });
  }

  private async processQueue(): Promise<void> {
    if (this.isProcessing) return;
    this.isProcessing = true;

    while (this.operationQueue.length > 0) {
      const op = this.operationQueue.shift()!;
      try {
        await op.execute();
      } catch (err) {
        console.error(`[SerialStreamManager] Operation "${op.label}" failed:`, err);
      }
    }

    this.isProcessing = false;
  }

  /** Raw REPL: Ctrl-A enter, code, Ctrl-D execute, Ctrl-B exit. Unlike the normal REPL this returns no echo or prompts in the output. */
  async executeRawREPL(code: string, timeout = 8000): Promise<RawREPLResult> {
    return this.withRawREPL(`rawREPL: ${code.substring(0, 40)}`, (exec) => exec(code, timeout));
  }

  /** One raw-REPL session for several commands; globals set by one exec are visible to the next. */
  async withRawREPL<T>(
    label: string,
    fn: (exec: RawExec, reenter: () => Promise<void>) => Promise<T>,
    options?: { softReset?: boolean; onBootOutput?: (text: string) => void },
  ): Promise<T> {
    if (!this.isReady()) {
      throw new Error("Serial stream manager not initialized");
    }

    return this.enqueue<T>(label, async () => {
      const prevMode = this._mode;
      this._mode = "busy";

      let buffer = "";
      const unsub = this.addListener((data) => {
        buffer += data;
      });

      try {
        // Any ">" also matches the friendly ">>> " prompt, so wait for the banner itself. A busy
        // board can miss the first Ctrl-A; 6s covers the boot output of a freshly flashed one.
        // Also handed to `fn`: after a command that got no reply, it drops whatever the board was
        // still waiting on or running and starts from a fresh raw prompt. Globals are kept.
        const enter = async () => {
          const deadline = Date.now() + 6000;
          for (;;) {
            buffer = "";
            await this.write("\r" + REPL_CONTROL.CTRL_C);
            await delay(50);
            await this.write("\r" + REPL_CONTROL.CTRL_A);
            try {
              await waitFor(() => buffer.includes(RAW_REPL_BANNER), 2000);
              break;
            } catch (err) {
              if (Date.now() >= deadline) throw err;
            }
          }
          buffer = buffer.slice(buffer.indexOf(RAW_REPL_BANNER) + RAW_REPL_BANNER.length);
        };
        await enter();

        if (options?.softReset) {
          // Ctrl-D on an empty raw-REPL line soft-reboots: boot.py runs, main.py does not, and the board comes back in raw mode.
          buffer = "";
          await this.write(REPL_CONTROL.CTRL_D);
          // boot.py may wait on Wi-Fi.
          await waitFor(() => {
            if (this.stopRequested) throw new Error("KeyboardInterrupt");
            return buffer.includes(RAW_REPL_BANNER);
          }, 30000);
          const bannerAt = buffer.indexOf(RAW_REPL_BANNER);
          const boot = buffer.slice(0, bannerAt).replace(/^[\s\S]*?soft reboot\r?\n/, "");
          if (boot.trim()) options.onBootOutput?.(boot);
          buffer = buffer.slice(bannerAt + RAW_REPL_BANNER.length);
        }

        const exec: RawExec = async (code, timeout = 8000, onStdout) => {
          await waitFor(() => buffer.includes(">"), timeout);
          buffer = "";
          // The end of what was already handed to onStdout, to spot a stopped program below.
          let streamed = "";
          await this.write(code);
          await this.write(REPL_CONTROL.CTRL_D);
          // Response is "OK" <stdout> \x04 <stderr> \x04, then ">" when ready for the next command.
          await waitFor(() => {
            if (!this.reader || !this.isReading) throw new Error("Device disconnected");
            if (this.boardWasReset) throw new Error(BOARD_WAS_RESET);
            const ok = buffer.indexOf("OK");
            // The reboot's boot log isn't the program's output.
            if (onStdout && ok !== -1 && !this.resetting) {
              const eot = buffer.indexOf("\x04", ok + 2);
              // Hold back a trailing ">": it may be the raw prompt after a stop whose \x04 markers were lost.
              const upto = eot === -1 ? buffer.length - (buffer.endsWith(">") ? 1 : 0) : eot;
              if (upto > ok + 2) {
                streamed = (streamed + buffer.slice(ok + 2, upto)).slice(-400);
                onStdout(buffer.slice(ok + 2, upto));
                // Drop what was handed over, so a program printing for hours doesn't grow the buffer.
                buffer = "OK" + buffer.slice(upto);
              }
            }
            if (rawResponseEnd(buffer) !== -1) return true;
            return ok !== -1 && this.stoppedAtPrompt(streamed + buffer.slice(buffer.indexOf("OK") + 2));
          }, timeout);
          if (rawResponseEnd(buffer) === -1) {
            // Stopped, but the \x04 markers were lost in serial noise: the traceback already went out as
            // output. Without this the run never ended and the board was reset 3 s later.
            buffer = "";
            return { output: "", error: "KeyboardInterrupt" };
          }
          const end = rawResponseEnd(buffer);
          const result = parseRawREPLResponse(buffer.slice(0, end));
          buffer = buffer.slice(end);
          return result;
        };

        return await fn(exec, enter);
      } finally {
        unsub();
        try {
          await this.write(REPL_CONTROL.CTRL_B);
          await delay(50);
        } catch {
          // Port gone; nothing to leave
        }
        this._mode = prevMode;
      }
    });
  }

  /** Writes in small chunks to a temp file, then renames it over `path`, so a failed save leaves the old file intact. */
  async writeFile(path: string, content: string | Uint8Array): Promise<void> {
    const bytes = typeof content === "string" ? this.encoder.encode(content) : content;
    const target = JSON.stringify(path);
    const tmp = JSON.stringify(`${path.slice(0, path.lastIndexOf("/") + 1)}.obo_upload.tmp`);

    await this.withRawREPL(`writeFile: ${path}`, async (exec, reenter) => {
      const run = async (code: string, timeout = 5000) => {
        const { error } = await exec(code, timeout);
        if (error) throw new Error(error);
      };
      // False once the board answers nothing at all: then there is no retrying or tidying up either.
      let alive = true;
      const resync = () =>
        reenter().catch((err) => {
          alive = false;
          throw err;
        });

      await run(`import os,binascii\nf=open(${tmp},'wb')\nw=lambda d:f.write(binascii.unhexlify(d))\no=f.write`);
      let written = false;
      try {
        // Each chunk waits for the board's OK, which is the only flow control a raw REPL has.
        for (let i = 0; i < bytes.length; i += WRITE_CHUNK) {
          const command = chunkCommand(bytes.subarray(i, i + WRITE_CHUNK));
          for (let attempt = 1; ; attempt++) {
            try {
              // A retry seeks first: the board may have written the chunk and only its reply got lost.
              await run(attempt === 1 ? command : `f.seek(${i})\n${command}`, attempt === 1 ? 5000 : 15000);
              break;
            } catch (err) {
              const message = err instanceof Error ? err.message : String(err);
              // A big file is hundreds of chunks, and one lost byte must not fail the whole save: send the chunk again.
              if (attempt === WRITE_TRIES || !message.startsWith(TIMED_OUT)) {
                throw new Error(`${message} (stopped ${i} of ${bytes.length} bytes in)`);
              }
              await resync();
            }
          }
        }
        written = true;
        // Some filesystems refuse to rename over an existing file; only then remove the old one first.
        await run(`f.close()\ntry: os.rename(${tmp},${target})\nexcept OSError:\n os.remove(${target})\n os.rename(${tmp},${target})`);
      } catch (err) {
        // An unfinished temp file is removed. A finished one is kept if the target is already gone: it is then the only copy left.
        const keepIf = written ? `os.stat(${target})\n ` : "";
        if (alive && (await resync().then(() => true, () => false))) {
          await exec(`try: f.close()\nexcept: pass\ntry:\n ${keepIf}os.remove(${tmp})\nexcept: pass`, 5000).catch(() => {});
        }
        throw err;
      }
    });
  }

  /** The SHA-256 of each file, as `sha256` gives it for a text, or null for those the board doesn't have. */
  async hashFiles(paths: string[]): Promise<(string | null)[]> {
    const { output, error } = await this.executeRawREPL(
      `import hashlib,binascii\nfor p in ${JSON.stringify(paths)}:\n try:\n  h=hashlib.sha256()\n  with open(p,'rb') as f:\n   while 1:\n    b=f.read(512)\n    if not b: break\n    h.update(b)\n  print(binascii.hexlify(h.digest()).decode())\n except OSError: print('none')`,
      30000,
    );
    if (error) throw new Error(error);
    const hashes = output.trim().split(/\s+/);
    return paths.map((_, i) => (hashes[i] === "none" ? null : hashes[i]));
  }

  /** Exact bytes of a file, read in small pieces so the board never holds the whole file in RAM. */
  async readFile(path: string): Promise<Uint8Array<ArrayBuffer>> {
    const { output, error } = await this.executeRawREPL(
      `import binascii\nwith open(${JSON.stringify(path)},'rb') as f:\n while 1:\n  b=f.read(256)\n  if not b: break\n  print(binascii.hexlify(b).decode(),end='')`,
      120000,
    );
    if (error) throw new Error(error);
    if (!/^([0-9a-f]{2})*$/i.test(output)) throw new Error(`Unexpected reply while reading ${path}`);
    return new Uint8Array((output.match(/../g) ?? []).map((h) => parseInt(h, 16)));
  }

  /** Runs `code` on a freshly soft-reset board until it ends or `interrupt()` stops it; stdout streams to `onOutput`. */
  async runCode(code: string, onOutput: (text: string) => void): Promise<RawREPLResult> {
    this.starting = true;
    this.stopRequested = false;
    this.stopSent = false;
    try {
      const result = await this.withRawREPL(
        "runCode",
        async (exec) => {
          this.starting = false;
          if (this.stopRequested) return { output: "", error: "KeyboardInterrupt" };
          this.running = true;
          try {
            return await exec(code.replace(/\r\n/g, "\n"), Infinity, onOutput);
          } catch (err) {
            if (this.boardWasReset) return { output: "", error: BOARD_WAS_RESET };
            throw err;
          } finally {
            this.running = false;
          }
        },
        { softReset: true, onBootOutput: onOutput },
      );
      // Stopped mid-run (not before it started, and not already reset by forceStop): start from a clean board.
      if (this.stopSent && !this.boardWasReset && result.error?.includes("KeyboardInterrupt")) {
        await this.resetAfterStop();
      }
      return result;
    } catch (err) {
      if (this.stopRequested) return { output: "", error: "KeyboardInterrupt" };
      throw err;
    } finally {
      this.starting = false;
      this.stopSent = false;
      this.boardWasReset = false;
      this.resetting = false;
      this.clearForceStop();
    }
  }

  /** A stopped program leaves its pins as they were, so a PWM-driven motor keeps spinning. MicroPython's soft
   *  reset deinitialises every PWM channel (pins driven low) and timer, and clears the program's variables, so
   *  the board is back in its initial state. boot.py runs again; main.py does not. */
  private async resetAfterStop(): Promise<void> {
    this.clearForceStop();
    this.stopRequested = false;
    try {
      await this.withRawREPL("resetAfterStop", async () => undefined, { softReset: true });
    } catch (err) {
      console.warn("[SerialStreamManager] Soft reset after Stop failed:", err);
    }
  }

  /** After Stop: the program's KeyboardInterrupt traceback, then the raw REPL's ">" prompt, means it has ended. */
  private stoppedAtPrompt(text: string): boolean {
    if (!this.stopSent) return false;
    const at = text.lastIndexOf("KeyboardInterrupt");
    if (at === -1) return false;
    // The traceback's last line, then the prompt (with or without the \x04 that should precede it).
    const tail = text.slice(at).trimEnd();
    return tail.endsWith("\n>") || tail.endsWith("\n\x04>");
  }

  /** Stops a running program, or one still waiting for the board. */
  async interrupt(): Promise<void> {
    // Before the program starts, a queued Ctrl-C would wait behind the run itself.
    if (this.starting) this.stopRequested = true;
    if (this.running) await this.writeInterrupt();
    else if (!this.starting && this.isReady()) await this.sendData("\r" + REPL_CONTROL.CTRL_C + REPL_CONTROL.CTRL_C);
  }

  /** Written straight to the port, since a running program holds the queue. */
  private async writeInterrupt(): Promise<void> {
    // A program that catches KeyboardInterrupt would hold the queue forever, so reset the board if it is still running.
    this.stopSent = true;
    this.forceStopTimer ??= setTimeout(() => void this.forceStop(), FORCE_STOP_AFTER);
    await this.writer?.write(this.encoder.encode("\r" + REPL_CONTROL.CTRL_C + REPL_CONTROL.CTRL_C));
  }

  /** Cancels the pending board reset that writeInterrupt() schedules for a program that ignores Stop. */
  private clearForceStop(): void {
    if (this.forceStopTimer) clearTimeout(this.forceStopTimer);
    this.forceStopTimer = null;
  }

  private async forceStop(): Promise<void> {
    this.forceStopTimer = null;
    if (!this.running) return;
    this.resetting = true;
    try {
      // ESP32 dev boards wire EN to RTS: RTS on with DTR off holds the reset button, and DTR off keeps it out of the bootloader.
      await this.port?.setSignals?.({ dataTerminalReady: false, requestToSend: true });
      await delay(100);
      await this.port?.setSignals?.({ dataTerminalReady: false, requestToSend: false });
      // A fresh boot runs main.py (on a robot, maybe its motors); interrupt it until the board is idle at ">>> ".
      let seen = "";
      const unsub = this.addListener((data) => (seen += data));
      try {
        for (const until = Date.now() + 4000; Date.now() < until && !seen.endsWith(">>> "); ) {
          await this.writer?.write(this.encoder.encode(REPL_CONTROL.CTRL_C));
          await delay(100);
        }
      } finally {
        unsub();
      }
    } catch (err) {
      console.warn("[SerialStreamManager] Board reset failed:", err);
    }
    // Only now end the run, so the next queued action doesn't start on a board still held in reset.
    if (this.running) this.boardWasReset = true;
    else this.resetting = false;
  }

  /** Fire-and-forget write, for interactive REPL keystrokes. Queued, so it stops a running program first. */
  async sendData(data: string): Promise<void> {
    if (!this.isReady()) {
      throw new Error("Serial stream manager not initialized");
    }

    return this.enqueue("sendData", async () => {
      await this.write(data);
    });
  }

  /** One queued operation for the whole lifecycle, so file-manager raw-REPL work cannot interleave mid-command. */
  async executeREPLCommand(
    command: string,
    timeout = 4000,
    options?: { interruptBeforeCommand?: boolean },
  ): Promise<string> {
    if (!this.isReady()) {
      throw new Error("Serial stream manager not initialized");
    }

    return this.enqueue<string>(`repl: ${command.substring(0, 40)}`, async () => {
      const prevMode = this._mode;
      this._mode = "repl";

      let buffer = "";
      const onData = (data: string) => {
        buffer += data;
      };
      const unsub = this.addListener(onData);

      try {
        // Skipped in continuation mode ("... " prompt), where an interrupt would abandon the partial statement.
        if (options?.interruptBeforeCommand !== false) {
          await this.write(REPL_CONTROL.CTRL_C);
          await delay(50);
        }

        buffer = "";
        await this.write(command + "\r\n");

        await waitFor(() => hasReplPrompt(buffer), timeout);
        return buffer;
      } finally {
        unsub();
        this._mode = prevMode;
      }
    });
  }

  private releaseLocks(): void {
    if (this.reader) {
      try { this.reader.releaseLock(); } catch { /* already released */ }
      this.reader = null;
    }
    if (this.writer) {
      try { this.writer.releaseLock(); } catch { /* already released */ }
      this.writer = null;
    }
  }

  /** Call when disconnecting from the device. */
  async cleanup(): Promise<void> {
    this.isReading = false;
    this._mode = "idle";
    this.running = false;
    this.starting = false;
    this.resetting = false;
    this.clearForceStop();
    this.operationQueue = [];
    this.isProcessing = false;
    this.listeners.clear();

    if (this.reader) {
      try { await this.reader.cancel(); } catch { /* ignore */ }
    }
    this.releaseLocks();
    this.port = null;
  }

  /** Chip id, family and revision, via Raw REPL. */
  async detectChip(): Promise<{ chipId: string; chipFamily: string; revision: number }> {
    if (!this.isReady()) {
      throw new Error("Serial stream manager not initialized");
    }

    const code = `
import binascii
import os
import machine

# Get system info and unique ID
uinfo = os.uname()
uid = binascii.hexlify(machine.unique_id()).decode()

print(f"SYSNAME={uinfo.sysname}")
print(f"MACHINE={uinfo.machine}")
print(f"UID={uid}")
`.trim();

    const result = await this.executeRawREPL(code, 3000);
    
    if (result.error) {
      throw new Error(`Failed to detect chip: ${result.error}`);
    }

    const output = result.output || "";
    const sysnameMatch = output.match(/SYSNAME=(\S+)/);
    const machineMatch = output.match(/MACHINE=(\S+)/);
    const uidMatch = output.match(/UID=([a-f0-9]+)/);

    if (!sysnameMatch) {
      throw new Error("Could not detect ESP32 platform information");
    }

    const sysname = sysnameMatch[1];
    const machine = machineMatch ? machineMatch[1] : "Unknown";
    const uid = uidMatch ? uidMatch[1] : "unknown";

    // Parse chip family from machine string (e.g., "ESP32 module with ESP32" or "esp32 with FeatherS3")
    let chipFamily = "ESP32";
    if (machine.includes("S3") || sysname.includes("S3")) {
      chipFamily = "ESP32-S3";
    } else if (machine.includes("S2") || sysname.includes("S2")) {
      chipFamily = "ESP32-S2";
    } else if (machine.includes("C3") || sysname.includes("C3")) {
      chipFamily = "ESP32-C3";
    } else if (machine.includes("C6") || sysname.includes("C6")) {
      chipFamily = "ESP32-C6";
    }

    return {
      chipId: uid,
      chipFamily,
      revision: 0, // Revision not easily detectable without esp-idf
    };
  }

  /** MicroPython firmware version currently on the device. */
  async getFirmwareVersion(): Promise<string> {
    if (!this.isReady()) {
      throw new Error("Serial stream manager not initialized");
    }

    const code = `import sys; print(sys.version)`.trim();
    const result = await this.executeRawREPL(code, 6000);

    if (result.error) {
      return "Unknown";
    }

    const versionMatch = result.output.match(/MicroPython v(\d+\.\d+\.\d+)/);
    return versionMatch ? versionMatch[1] : "Unknown";
  }

  /** Erases all files including boot scripts. */
  async eraseFlash(): Promise<void> {
    if (!this.isReady()) {
      throw new Error("Serial stream manager not initialized");
    }

    // Extended timeout: a recursive walk can take 10+ seconds. Exceptions must NOT be swallowed — a partial erase we then flash over is the failure mode this guards.
    const code = `
import os

def _rmtree(path):
    for entry in os.listdir(path):
        full = path.rstrip('/') + '/' + entry
        if os.stat(full)[0] & 0x4000:
            _rmtree(full)
            os.rmdir(full)
        else:
            os.remove(full)

print("Erasing flash...")
for entry in os.listdir('/'):
    if entry == 'sys':
        continue
    full = '/' + entry
    if os.stat(full)[0] & 0x4000:
        _rmtree(full)
        os.rmdir(full)
    else:
        os.remove(full)
print("Erase complete")
`.trim();

    const result = await this.executeRawREPL(code, 15000);

    if (result.error) {
      throw new Error(`Flash erase failed: ${result.error}`);
    }
    if (!result.output.includes("Erase complete")) {
      throw new Error("Flash erase did not complete — filesystem may be partially erased");
    }
  }

  /** Resets the MicroPython interpreter without power cycling. */
  async softReset(): Promise<void> {
    if (!this.isReady()) {
      throw new Error("Serial stream manager not initialized");
    }

    return this.enqueue("softReset", async () => {
      await this.write(REPL_CONTROL.CTRL_D);
      await delay(1000);
    });
  }

  /** Uses DTR/RTS if the platform exposes them, else falls back to soft reset. */
  async hardReset(): Promise<void> {
    if (!this.isReady()) {
      throw new Error("Serial stream manager not initialized");
    }

    try {
      if (this.port?.setSignals) {
        await this.port.setSignals({ dataTerminalReady: false });
        await delay(100);
        await this.port.setSignals({ dataTerminalReady: true });
        await delay(500);
      } else {
        // Fallback: soft reset
        await this.softReset();
      }
    } catch (err) {
      console.warn("Hard reset failed, falling back to soft reset:", err);
      await this.softReset();
    }
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Polls `condition()` every 20 ms; throws on timeout. */
function waitFor(condition: () => boolean, timeout: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const check = () => {
      try {
        if (condition()) return resolve();
      } catch (err) {
        return reject(err);
      }
      const elapsed = Date.now() - start;
      if (elapsed > timeout) {
        const seconds = (timeout / 1000).toFixed(1);
        return reject(new Error(
          `${TIMED_OUT} after ${seconds}s. Device may be unresponsive, disconnected, or have poor USB connection.`
        ));
      }
      setTimeout(check, 20);
    };
    check();
  });
}

/** Raw REPL response after "OK" is `<stdout>\x04<stderr>\x04`. */
function parseRawREPLResponse(buffer: string): RawREPLResult {
  const okIdx = buffer.indexOf("OK");
  if (okIdx === -1) {
    return { output: "", error: "No OK marker in raw REPL response" };
  }

  const afterOK = buffer.substring(okIdx + 2);
  const first04 = afterOK.indexOf("\x04");
  const second04 = afterOK.indexOf("\x04", first04 + 1);

  const output = first04 >= 0 ? afterOK.substring(0, first04).trim() : "";
  const error =
    first04 >= 0 && second04 >= 0
      ? afterOK.substring(first04 + 1, second04).trim()
      : "";

  return { output, error };
}

/** Index just past the second \x04 after "OK", or -1 while the response is incomplete. */
function rawResponseEnd(buffer: string): number {
  const okIdx = buffer.indexOf("OK");
  if (okIdx === -1) return -1;
  const first04 = buffer.indexOf("\x04", okIdx + 2);
  if (first04 === -1) return -1;
  const second04 = buffer.indexOf("\x04", first04 + 1);
  return second04 === -1 ? -1 : second04 + 1;
}

/** The shorter of a hex chunk and a bytes literal; text is mostly printable ASCII, so usually the literal. */
export function chunkCommand(chunk: Uint8Array): string {
  const hex = Array.from(chunk, (b) => b.toString(16).padStart(2, "0")).join("");
  let repr = "";
  for (const b of chunk) {
    if (b === 0x5c || b === 0x27) repr += "\\" + String.fromCharCode(b);
    else if (b >= 0x20 && b <= 0x7e) repr += String.fromCharCode(b);
    else repr += "\\x" + b.toString(16).padStart(2, "0");
  }
  return hex.length < repr.length ? `w(b'${hex}')` : `o(b'${repr}')`;
}

function hasReplPrompt(buffer: string): boolean {
  const normalized = buffer.replace(/\r/g, "");
  // Accepts primary and continuation prompts; the trailing space varies between firmware builds.
  return /(^|\n)(>>>|\.\.\.)(\s|$)/.test(normalized);
}

export const serialStreamManager = new SerialStreamManager();

export async function sha256(text: string) {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
