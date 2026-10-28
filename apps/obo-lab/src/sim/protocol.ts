// Shared memory + messages between the page and the MicroPython worker.
//
// The worker runs student code that blocks (`while True: ... time.sleep(1)`), so it cannot
// receive messages mid-program. Instead it reads inputs from a SharedArrayBuffer the page keeps
// up to date, and sleeps with Atomics.wait so the page can wake it when a button is pressed.

export const CTRL = {
  /** bumped by the page whenever inputs change; the worker waits on it while sleeping */
  WAKE: 0,
  /** highest pin-update sequence the page has solved */
  ACK: 1,
  /** line of main.py running now */
  LINE: 2,
  /** 1 = report lines for the editor */
  TRACE: 3,
  /** debugger: 0 run, 1 step (pause at the next line), 2 pause as soon as possible */
  MODE: 4,
  /** bumped by the page to let a paused program continue */
  RESUME: 5,
  SIZE: 8,
} as const;

export const MAX_LINES = 4096;

export type Shared = {
  ctrl: Int32Array;
  /** volts on each GPIO as solved by the page */
  volts: Float64Array;
  /** echo pulse (µs) an HC-SR04 would return on each GPIO */
  echo: Float64Array;
  /** 1 where main.py has a breakpoint */
  breaks: Uint8Array;
};

export function makeShared(): {buffers: SharedArrayBuffer[]; view: Shared} {
  const a = new SharedArrayBuffer(CTRL.SIZE * 4);
  const b = new SharedArrayBuffer(40 * 8);
  const c = new SharedArrayBuffer(40 * 8);
  const d = new SharedArrayBuffer(MAX_LINES);
  return {buffers: [a, b, c, d], view: viewShared([a, b, c, d])};
}

export const viewShared = ([a, b, c, d]: SharedArrayBuffer[]): Shared => ({
  ctrl: new Int32Array(a),
  volts: new Float64Array(b),
  echo: new Float64Array(c),
  breaks: new Uint8Array(d),
});

export type PinUpdate = {
  pin: number;
  mode?: 'in' | 'out' | 'od';
  pull?: 'up' | 'down' | null;
  level?: 0 | 1;
  pwm?: {freq: number; duty: number} | null;
};

export type ToWorker = {t: 'run'; code: string; trace: boolean; buffers: SharedArrayBuffer[]};

export type FromWorker =
  | {t: 'ready'}
  | {t: 'started'}
  | {t: 'stdout'; text: string}
  | {t: 'pins'; seq: number; updates: PinUpdate[]}
  | {t: 'oled'; fb: Uint8Array; on: boolean; invert: boolean; contrast: number}
  | {t: 'paused'; line: number; vars: [string, string][]}
  | {t: 'resumed'}
  | {t: 'done'}
  | {t: 'error'; text: string; line: number | null; kind: string};
