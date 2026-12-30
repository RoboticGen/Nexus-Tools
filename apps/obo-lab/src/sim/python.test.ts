import {loadMicroPython} from '@micropython/micropython-webassembly-pyscript/micropython.mjs';
import {describe, expect, it} from 'vitest';

import runnerPy from './python/_runner.py?raw';
import asyncioPy from './python/asyncio.py?raw';
import bootPy from './python/boot.py?raw';
import dhtPy from './python/dht.py?raw';
import machinePy from './python/machine.py?raw';
import neopixelPy from './python/neopixel.py?raw';

// tests run from the project root, where Node's loader resolves this path
const wasm = 'node_modules/@micropython/micropython-webassembly-pyscript/micropython-settrace.wasm';
const LIB: Record<string, string> = {
  'machine.py': machinePy,
  '_runner.py': runnerPy,
  'asyncio.py': asyncioPy,
  'uasyncio.py': 'from asyncio import *\n',
  'neopixel.py': neopixelPy,
  'dht.py': dhtPy,
};

type Board = {typed?: string[]; dht?: Record<number, string>; boot?: boolean};

/** run main.py through the real runner, with a stand-in board whose sleep really blocks */
async function run(code: string, board: Board = {}) {
  let out = '';
  const writes: [number, number][] = [];
  const pixels: {pin: number; hex: string; bpp: number}[] = [];
  const vars: string[] = [];
  let screen = '';
  const typed = [...(board.typed ?? [])];
  let asks = 0;
  const nap = new Int32Array(new SharedArrayBuffer(4));
  (globalThis as unknown as {obo: object}).obo = {
    pinMode() {},
    write: (pin: number, v: number) => writes.push([pin, v]),
    read: () => 0,
    sleep: (ms: number) => (Atomics.wait(nap, 0, 0, Math.max(0, ms)), 0),
    line: (n: number) => (board.boot && n === 3 ? 1 : 0),
    paused: (_n: number, v: string) => vars.push(v),
    i2c: (_addr: number, hex: string) => (hex.length > 1000 && (screen = hex), 1),
    tracing: () => true,
    watch() {},
    // the first ask finds nothing typed yet, like a student who hasn't answered
    readline: () => (asks++ % 2 === 0 ? null : (typed.shift() ?? null)),
    neopixel: (pin: number, hex: string, bpp: number) => pixels.push({pin, hex, bpp}),
    dht: (pin: number) => board.dht?.[pin] ?? '',
  };
  const mp = await loadMicroPython({url: wasm, stdout: (s: string) => (out += s + '\n'), stderr: (s: string) => (out += s + '\n')});
  mp.FS.mkdirTree('/lib');
  for (const [f, src] of Object.entries(LIB)) mp.FS.writeFile(`/lib/${f}`, src);
  mp.FS.writeFile('/boot.py', bootPy);
  mp.FS.writeFile('/main.py', code);
  let error = '';
  try {
    mp.runPython(`import sys\nsys.path.insert(0, "/lib")\nimport _runner\n${board.boot ? '_runner._boot()\n' : ''}_runner._run()`);
  } catch (e) {
    error = String((e as Error).message).trim().split('\n').pop() ?? '';
  }
  return {out: out.trim(), writes, pixels, error, vars, screen};
}

const num = (out: string, key: string) => Number(new RegExp(`${key} (-?\\d+)`).exec(out)?.[1]);

describe('boot.py', () => {
  it('leaves the OLED ready for main.py, and out of the debugger', async () => {
    const {out, error, vars, screen} = await run('led = 5\nOLED.fill(0)\nOLED.text("hi", 0, 0)\nOLED.show()\nprint(oled["scl"])\n', {boot: true});
    expect({out, error, vars}).toEqual({out: '22', error: '', vars: ['led\t5']});
    // the register byte, then "hi" in the first of eight rows and nothing below it
    expect(screen.slice(2, 258)).toMatch(/[1-9a-f]/);
    expect(screen.slice(258)).toMatch(/^0+$/);
  });
});

describe('machine.Timer', () => {
  it('fires a periodic callback on schedule while main sleeps', async () => {
    const {out} = await run(`
from machine import Timer
import time
n = [0]
def tick(t):
    n[0] += 1
t = Timer(0)
t.init(period=50, mode=Timer.PERIODIC, callback=tick)
time.sleep_ms(275)
t.deinit()
print("count", n[0])
`);
    expect(num(out, 'count')).toBeGreaterThanOrEqual(4);
    expect(num(out, 'count')).toBeLessThanOrEqual(6);
  });

  it('fires a one-shot timer exactly once', async () => {
    const {out} = await run(`
from machine import Timer
import time
n = [0]
def tick(t):
    n[0] += 1
Timer(1, mode=Timer.ONE_SHOT, period=30, callback=tick)
time.sleep_ms(150)
print("count", n[0])
`);
    expect(num(out, 'count')).toBe(1);
  });

  it('fires inside a busy loop that never sleeps', async () => {
    const {out} = await run(`
from machine import Timer
import time
n = [0]
def tick(t):
    n[0] += 1
t = Timer(0, period=20, callback=tick)
t0 = time.ticks_ms()
while True:
    now = time.ticks_ms()
    if time.ticks_diff(now, t0) >= 110:
        break
t.deinit()
print("count", n[0])
`);
    expect(num(out, 'count')).toBeGreaterThanOrEqual(3);
  });

  it('fires while a one-line loop waits with pass', async () => {
    const {out} = await run(`
from machine import Timer
import time
done = [False]
def finish(t):
    done[0] = True
Timer(0, mode=Timer.ONE_SHOT, period=40, callback=finish)
t0 = time.ticks_ms()
while not done[0]: pass  # pass stays a no-op for the student
print("waited", time.ticks_diff(time.ticks_ms(), t0))
`);
    expect(num(out, 'waited')).toBeGreaterThanOrEqual(38);
    expect(num(out, 'waited')).toBeLessThan(120);
  });

  it('keeps running after main.py ends, like the real board', async () => {
    const {out} = await run(`
from machine import Timer
n = [0]
def tick(t):
    n[0] += 1
    print("tick", n[0])
    if n[0] == 3:
        t.deinit()
Timer(0, period=20, callback=tick)
print("main done")
`);
    expect(out.split('\n')).toEqual(['main done', 'tick 1', 'tick 2', 'tick 3']);
  });

  it('accepts freq instead of period and rejects a zero period', async () => {
    const {out, error} = await run(`
from machine import Timer
t = Timer(0, freq=100, callback=None)
print("period", t._period)
t.deinit()
Timer(1, period=0)
`);
    expect(num(out, 'period')).toBe(10);
    expect(error).toMatch(/ValueError/);
  });
});

describe('asyncio', () => {
  it('runs tasks concurrently with asyncio.run and gather', async () => {
    const {out} = await run(`
import asyncio, time
log = []
async def worker(name, ms, times):
    for i in range(times):
        log.append(name)
        await asyncio.sleep_ms(ms)
    return name
async def main():
    t0 = time.ticks_ms()
    r = await asyncio.gather(worker("a", 40, 3), worker("b", 60, 2))
    print("result", r, "took", time.ticks_diff(time.ticks_ms(), t0))
    print("log", "".join(log))
asyncio.run(main())
`);
    expect(out).toContain("result ['a', 'b']");
    expect(num(out, 'took')).toBeGreaterThanOrEqual(110);
    expect(num(out, 'took')).toBeLessThan(250);
    expect(out).toContain('log abab');
  });

  it('wakes a task from an Event set by a machine.Timer callback', async () => {
    const {out} = await run(`
import uasyncio as asyncio
from machine import Timer
ev = asyncio.Event()
async def main():
    Timer(0, mode=Timer.ONE_SHOT, period=40, callback=lambda t: ev.set())
    await ev.wait()
    print("woken")
    return 7
print("value", asyncio.run(main()))
`);
    expect(out).toBe('woken\nvalue 7');
  });

  it('shows the error from a background task nobody awaits', async () => {
    const {error} = await run(`
import asyncio
async def bad():
    await asyncio.sleep_ms(10)
    raise ValueError("oops")
async def main():
    asyncio.create_task(bad())
    await asyncio.sleep_ms(100)
asyncio.run(main())
`);
    expect(error).toBe('ValueError: oops');
  });

  it('times out with wait_for and cancels the slow task', async () => {
    const {out} = await run(`
import asyncio
async def slow():
    try:
        await asyncio.sleep(5)
    except asyncio.CancelledError:
        print("cancelled")
        raise
async def main():
    try:
        await asyncio.wait_for(slow(), 0.05)
    except asyncio.TimeoutError:
        print("timeout")
asyncio.run(main())
`);
    expect(out).toBe('cancelled\ntimeout');
  });
});

describe('machine extras', () => {
  it('inverts with Signal and prints UART0 writes to the serial monitor', async () => {
    const {out, writes} = await run(`
from machine import Pin, Signal, UART
led = Signal(Pin(2, Pin.OUT), invert=True)
led.on()
led.off()
UART(0, 115200).write(b"hello uart\\n")
UART(2, baudrate=9600, tx=17, rx=16).write("nobody listens")
`);
    expect(writes.filter(([p]) => p === 2).map(([, v]) => v)).toEqual([0, 1]);
    expect(out).toBe('hello uart');
  });

  it('reads and sets the RTC', async () => {
    const {out} = await run(`
from machine import RTC
rtc = RTC()
rtc.datetime((2026, 1, 2, 4, 3, 4, 5, 0))
d = rtc.datetime()
print("date", d[0], d[1], d[2], d[4], d[5])
`);
    expect(out).toBe('date 2026 1 2 3 4');
  });
});

describe('serial input, neopixel and dht', () => {
  it('reads typed lines with input(), showing the prompt first', async () => {
    const {out} = await run(
      `
name = input("Name? ")
age = int(input("Age? "))
print("Hi", name, "you will be", age + 1)
`,
      {typed: ['Ada', '11']},
    );
    expect(out).toBe('Name? Age? Hi Ada you will be 12');
  });

  it('sends pixels in the strip\'s GRB order and reads them back as RGB', async () => {
    const {out, pixels} = await run(`
import neopixel
from machine import Pin
np = neopixel.NeoPixel(Pin(4), 3)
np.fill((0, 0, 9))
np[0] = (255, 16, 1)
np.write()
print(np[0], len(np))
`);
    expect(pixels).toEqual([{pin: 4, hex: '10ff01' + '000009'.repeat(2), bpp: 3}]);
    expect(out).toBe('(255, 16, 1) 3');
  });

  it('measures a DHT11 and DHT22, and times out with no sensor', async () => {
    const {out, error} = await run(
      `
import dht
from machine import Pin
a = dht.DHT11(Pin(4))
a.measure()
b = dht.DHT22(Pin(4))
b.measure()
print(a.temperature(), a.humidity(), b.temperature(), b.humidity())
dht.DHT11(Pin(5)).measure()
`,
      {dht: {4: '23.6,45.4'}},
    );
    expect(out).toBe('23 45 23.6 45.4');
    expect(error).toMatch(/OSError: .*110/);
  });
});

