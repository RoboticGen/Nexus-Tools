// A real OBO PLAY on a USB cable, through the browser's Web Serial API (Chrome and Edge). The
// first time, the student picks the board in the browser's list; after that it reconnects by
// itself whenever it's plugged in. Uploading copies any library the program needs, saves the code
// as main.py and restarts the board so it runs, with its prints in the serial monitor.

import {actions, toast, useStore} from '../store';
import {librariesFor} from './libraries';
import {RawRepl, ReplError} from './repl';

// USB-serial chips found on ESP32 boards: Silicon Labs CP210x, WCH CH340/CH9102, Espressif's
// own USB, FTDI
const FILTERS = [{usbVendorId: 0x10c4}, {usbVendorId: 0x1a86}, {usbVendorId: 0x303a}, {usbVendorId: 0x0403}];
const CHIPS: Record<number, string> = {0x10c4: 'CP210x', 0x1a86: 'CH340', 0x303a: 'ESP32 USB', 0x0403: 'FTDI'};

export type KitState = {
  status: 'unsupported' | 'off' | 'connecting' | 'ready' | 'busy';
  /** what is connected, e.g. "ESP32 on CP210x" */
  label?: string;
  /** upload progress, 0 to 1 */
  progress?: number;
  step?: string;
};

export const kitSupported = typeof navigator !== 'undefined' && 'serial' in navigator;

let port: SerialPort | null = null;
let writer: WritableStreamDefaultWriter<Uint8Array> | null = null;
let reading: Promise<void> | null = null;
let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
/** the student pressed Disconnect: don't reconnect this board until it's plugged in again */
let leftAlone: SerialPort | null = null;
let repl: RawRepl | null = null;

const set = (k: Partial<KitState>) => useStore.setState((s) => ({kit: {...s.kit, ...k}}));

// the board's prints arrive in pieces: show whole lines in the serial monitor
let line = '';
function printDevice(text: string) {
  line += text.replace(/\r/g, '');
  const parts = line.split('\n');
  line = parts.pop() ?? '';
  for (const p of parts) actions.print('dev', p);
}

async function readLoop(p: SerialPort) {
  const dec = new TextDecoder();
  while (p.readable && port === p) {
    reader = p.readable.getReader();
    try {
      for (;;) {
        const {value, done} = await reader.read();
        if (done) break;
        if (value) repl?.feed(dec.decode(value, {stream: true}));
      }
    } catch {
      break; // unplugged
    } finally {
      reader?.releaseLock();
      reader = null;
    }
  }
}

async function open(p: SerialPort, quiet = false) {
  if (port === p) return;
  set({status: 'connecting'});
  try {
    await p.open({baudRate: 115200});
    // DTR/RTS low: on ESP32 boards these drive EN and BOOT, and high would hold it in reset
    await p.setSignals({dataTerminalReady: false, requestToSend: false}).catch(() => {});
  } catch (e) {
    set({status: 'off'});
    if (!quiet) toast(`Couldn't open the board: ${(e as Error).message}. Is another app (Thonny, Arduino) using it?`);
    return;
  }
  port = p;
  writer = p.writable!.getWriter();
  repl = new RawRepl({write: (d) => writer!.write(d)});
  repl.onText = printDevice;
  reading = readLoop(p);
  const info = p.getInfo();
  const label = `ESP32${info.usbVendorId && CHIPS[info.usbVendorId] ? ` on ${CHIPS[info.usbVendorId]}` : ''}`;
  set({status: 'ready', label, progress: undefined, step: undefined});
  toast('OBO PLAY connected over USB');
  actions.print('sys', `🔌 Connected to your OBO PLAY (${label})`);
}

/** ask the browser for the board (needs a click the first time) */
export async function connectKit() {
  if (!kitSupported) return;
  try {
    const p = await navigator.serial.requestPort({filters: FILTERS});
    await open(p);
  } catch {
    /* the student closed the picker */
  }
}

export async function disconnectKit() {
  const p = port;
  leftAlone = p;
  port = null;
  repl = null;
  // a port only closes once nothing holds its streams: stop the reader, let go of the writer
  try {
    await reader?.cancel();
  } catch {
    /* already closed */
  }
  await reading?.catch(() => {});
  try {
    writer?.releaseLock();
  } catch {
    /* already released */
  }
  writer = null;
  try {
    await p?.close();
  } catch {
    /* unplugged already */
  }
  set({status: kitSupported ? 'off' : 'unsupported', label: undefined, progress: undefined, step: undefined});
  if (p) actions.print('sys', '🔌 Disconnected. The board is free for other apps (Thonny, Arduino).');
}

/** copy missing libraries, save the program as main.py and restart the board to run it */
export async function uploadToKit() {
  if (!repl || useStore.getState().kit.status !== 'ready') return;
  const {code, projectName} = useStore.getState();
  set({status: 'busy', progress: 0, step: 'Stopping the old program…'});
  try {
    await repl.enter();
    for (const lib of librariesFor(code)) {
      set({step: `Checking for ${lib.module}…`});
      const has = await repl.exec(`try:\n import ${lib.module}\n print(1)\nexcept ImportError:\n print(0)\n`);
      if (has.trim() === '0') {
        set({step: `Installing ${lib.file} (${lib.what})…`});
        await repl.writeFile(lib.file, lib.source);
        actions.print('sys', `📦 Installed ${lib.file} on the board (${lib.what})`);
      }
    }
    set({step: 'Uploading your code…'});
    await repl.writeFile('main.py', code, (d) => set({progress: d}));
    await repl.leave();
    actions.print('sys', `⬆ Uploaded “${projectName}” as main.py. Restarting the board…`);
    await repl.reboot();
    set({status: 'ready', progress: undefined, step: undefined});
    toast('Uploaded! Your OBO PLAY is running the code');
  } catch (e) {
    await repl?.leave().catch(() => {});
    set({status: port ? 'ready' : 'off', progress: undefined, step: undefined});
    const msg = e instanceof ReplError ? e.message : `Upload failed: ${(e as Error).message}`;
    actions.print('err', msg);
    toast(msg.split('\n')[0]);
  }
}

/** Ctrl-C: stop the program running on the board */
export async function stopKit() {
  await repl?.interrupt().catch(() => {});
}

/** reconnect boards the student already allowed, now and whenever one is plugged in */
export function watchForKit() {
  if (!kitSupported) {
    set({status: 'unsupported'});
    return;
  }
  navigator.serial.getPorts().then((ports) => ports[0] && open(ports[0], true));
  // (a fresh page load is a new start, so it may reconnect an allowed board)
  navigator.serial.addEventListener('connect', (e) => {
    const p = e.target as SerialPort;
    if (leftAlone === p) leftAlone = null; // plugged in again: connecting is welcome again
    if (!port) open(p, true);
  });
  navigator.serial.addEventListener('disconnect', (e) => {
    if (e.target === port) {
      disconnectKit().then(() => (leftAlone = null));
      toast('OBO PLAY unplugged');
      actions.print('sys', '🔌 OBO PLAY unplugged');
    }
  });
}
