// Everything the student's Python needs to drive the simulated car, shared by the Python worker,
// the physics worker's PythonBridge, the page and the tests:
//   1. the obocar and time modules, in Python;
//   2. their JavaScript side (_robot, _simtime), on top of a RobotIO;
//   3. the shared memory the two workers trade the clock, sensors and motors through;
//   4. the messages between the page, the physics worker and the Python worker.

import type { PythonSession } from "@nexus-tools/pyodide-executor/session";

// ----- 1. Python modules -----

// Mirrors obocar.py's OBOCar from the real car's SDK (github.com/RoboticGen/obo-car-sdk): same names,
// defaults and 0-512 speed clamp. Only the hardware calls differ.
const OBOCAR_PY = `
import _robot
import time

class OBOCar:
    MAX_SPEED = 512

    def __init__(self, pins=None):
        self._left = 0
        self._right = 0
        self.ir_threshold = {ch: 2048 for ch in range(1, 7)}
        self.stop()

    def _clamp(self, speed):
        if speed is None:
            return self.MAX_SPEED
        if not isinstance(speed, int):
            raise TypeError("can't convert float to int")  # what PWM.duty() raises on the car
        return max(0, min(self.MAX_SPEED, speed))

    def _pair(self, speed, speed_left, speed_right):
        if speed is not None:
            return self._clamp(speed), self._clamp(speed)
        return self._clamp(speed_left), self._clamp(speed_right)

    def _set(self, left, right):
        self._left = left
        self._right = right
        _robot.motors(left / self.MAX_SPEED, right / self.MAX_SPEED)

    def stop(self):
        self._set(0, 0)

    def move_forward(self, speed=None, speed_left=None, speed_right=None):
        left, right = self._pair(speed, speed_left, speed_right)
        self._set(left, right)

    def move_backward(self, speed=None, speed_left=None, speed_right=None):
        left, right = self._pair(speed, speed_left, speed_right)
        self._set(-left, -right)

    def turn_left(self, speed=None, speed_left=None, speed_right=None):
        left, right = self._pair(speed, speed_left, speed_right)
        self._set(-left, right)

    def turn_right(self, speed=None, speed_left=None, speed_right=None):
        left, right = self._pair(speed, speed_left, speed_right)
        self._set(left, -right)

    def left_motor_forward(self, speed=None):
        self._set(self._clamp(speed), self._right)

    def left_motor_backward(self, speed=None):
        self._set(-self._clamp(speed), self._right)

    def right_motor_forward(self, speed=None):
        self._set(self._left, self._clamp(speed))

    def right_motor_backward(self, speed=None):
        self._set(self._left, -self._clamp(speed))

    def get_front_distance(self):
        return _robot.distance("front")

    def get_left_distance(self):
        return _robot.distance("left")

    def get_right_distance(self):
        return _robot.distance("right")

    def ir_values(self):
        return list(_robot.ir_values())

    def ir_line(self):
        return [v < self.ir_threshold[i + 1] for i, v in enumerate(self.ir_values())]

    def calibrate_ir(self, seconds=5):
        time.sleep(seconds)
        return self.ir_threshold

    def beep(self, freq=1000, duration=0.1):
        time.sleep(duration)

    def play_sequence(self, tones):
        for tone in tones:
            time.sleep(tone[1])

    def start_tone(self):
        pass

    def display(self, message, x=0, y=0):
        print(message)

    def is_buttonL_pressed(self):
        return False

    def is_buttonR_pressed(self):
        return False
`;

// MicroPython's time module, on the simulation's clock instead of the wall clock. It replaces
// `time` (and `utime`) for the student's program; anything it doesn't define comes from the real one.
const SIM_TIME_PY = `
import time as _real_time
import _simtime


def _number(value, name):
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise TypeError(name + " must be a number")
    return value


def sleep(seconds):
    _simtime.sleep_ms(_number(seconds, "seconds") * 1000)


def sleep_ms(ms):
    _simtime.sleep_ms(_number(ms, "ms"))


def sleep_us(us):
    _simtime.sleep_ms(_number(us, "us") / 1000)


def ticks_ms():
    return int(_simtime.now_ms())


def ticks_us():
    return int(_simtime.now_ms() * 1000)


def ticks_diff(a, b):
    return _number(a, "ticks") - _number(b, "ticks")


def ticks_add(a, b):
    return _number(a, "ticks") + _number(b, "ticks")


def time():
    return _simtime.now_ms() / 1000


def __getattr__(name):
    return getattr(_real_time, name)
`;

// Run once after the modules above are installed: from then on `import time` gets the sim's clock.
const INSTALL_SIM_TIME_PY = `
import sys
import simtime
sys.modules["time"] = simtime
sys.modules["utime"] = simtime
`;

// ----- 2. The JavaScript side of _robot and _simtime -----

export type Direction = "front" | "left" | "right";

/** What a Python program can see and do. Distances in cm, motors -1..1, times in ms of program time. */
export interface RobotIO {
  /** Counts control ticks: sensors and the clock change only when this does. */
  tick(): number;
  /** Blocks until the tick after `seen`. False: the program was stopped. */
  waitForTick(seen: number): boolean;
  /** Blocks until program time reaches `ms`. False: the program was stopped. */
  sleepUntil(ms: number): boolean;
  now(): number;
  distance(dir: Direction): number;
  line(index: number): boolean;
  setMotors(left: number, right: number): void;
}

// The IR panel reads 0-4095: high over white floor, low over the black line.
const IR_WHITE = 3600;
const IR_BLACK = 400;
const HALF_TICK_MS = 8; // sleeps round to the nearest 16 ms control tick
const DIRECTIONS: readonly string[] = ["front", "left", "right"];
// Sensor and clock reads allowed in one control tick before the next read waits for the next tick.
// Programs read a handful per loop pass (the block examples up to 8), so they never notice; a loop
// that only polls gets 64 passes a tick instead of spinning a CPU core.
export const READS_PER_TICK = 64;

export interface RobotModules {
  modules: { _robot: object; _simtime: object };
  /** Call before each run: forgets the last program's reads. */
  reset(): void;
}

/**
 * `io()` is read on every call, so the modules can be registered with Pyodide once and still talk
 * to a new RobotIO later. `interrupt` must throw KeyboardInterrupt into Python (PythonSession.checkInterrupt
 * after the Stop signal is set).
 */
export function robotModules(io: () => RobotIO, interrupt: () => never): RobotModules {
  // Sensors and the clock refresh only once per control tick, so a loop reading them faster sees
  // nothing new. Past READS_PER_TICK reads, wait for the next tick instead of spinning.
  let tickSeen = -1;
  let reads = 0;
  const read = () => {
    const robot = io();
    if (robot.tick() !== tickSeen) {
      tickSeen = robot.tick();
      reads = 0;
    }
    if (++reads > READS_PER_TICK) {
      if (!robot.waitForTick(tickSeen)) interrupt();
      tickSeen = robot.tick();
      reads = 1;
    }
    return robot;
  };
  const number = (value: unknown, name: string) => {
    if (typeof value !== "number" || !Number.isFinite(value)) throw new TypeError(`${name} must be a number`);
    return value;
  };

  return {
    reset: () => {
      tickSeen = -1;
      reads = 0;
    },
    modules: {
      _robot: {
        motors: (left: unknown, right: unknown) => io().setMotors(number(left, "speed"), number(right, "speed")),
        distance: (dir: unknown) => {
          if (typeof dir !== "string" || !DIRECTIONS.includes(dir)) throw new TypeError(`no distance sensor called ${String(dir)}`);
          return read().distance(dir as Direction);
        },
        ir_values: () => {
          const robot = read();
          return [0, 1, 2, 3, 4, 5].map((i) => (robot.line(i) ? IR_BLACK : IR_WHITE));
        },
      },
      _simtime: {
        now_ms: () => read().now(),
        sleep_ms: (ms: unknown) => {
          const wait = number(ms, "ms");
          if (wait < HALF_TICK_MS) return;
          const robot = io();
          if (!robot.sleepUntil(robot.now() + wait - HALF_TICK_MS)) interrupt();
        },
      },
    },
  };
}

const SIGINT = 2; // the signal Pyodide turns into KeyboardInterrupt

/** Gives a Pyodide session the car's `obocar` module and the sim's `time`. Once per session. */
export function installRobotPython(session: PythonSession, io: () => RobotIO): RobotModules {
  const robot = robotModules(io, () => {
    // Waits only return false after a Stop, which has already set the signal; setting it again
    // covers a Stop that landed between the program starting and Pyodide clearing old signals.
    Atomics.store(session.interrupt, 0, SIGINT);
    session.checkInterrupt();
    throw new Error("Program stopped");
  });
  session.registerJsModule("_robot", robot.modules._robot);
  session.registerJsModule("_simtime", robot.modules._simtime);
  session.addModule("simtime", SIM_TIME_PY);
  session.addModule("obocar", OBOCAR_PY);
  session.pyodide.runPython(INSTALL_SIM_TIME_PY);
  return robot;
}

// ----- 3. Shared memory -----

/** The simulation clock in shared memory, for Python running in its own worker beside the physics. The simulation (the host) publishes its time once per control tick; the Python side (the guest) reads it, and blocks on it for sleep() without spinning. Stop sets a flag and Pyodide's interrupt signal together, so a program stops whether it is sleeping, waiting on a sensor, or busy computing. Needs SharedArrayBuffer: in a browser, a cross-origin isolated page. */

const TICK = 0;
const STOP = 1;
const INTERRUPT = 2;
// Waits wake at least this often to look for a Stop even if a notify was missed.
const WAIT_SLICE_MS = 100;

export class SharedSimClock {
  static readonly BYTES = 24;
  private readonly ints: Int32Array;
  private readonly time: Float64Array;

  constructor(readonly buffer: SharedArrayBuffer = new SharedArrayBuffer(SharedSimClock.BYTES)) {
    this.ints = new Int32Array(buffer, 0, 4);
    this.time = new Float64Array(buffer, 16, 1);
  }

  /** Give this to `PythonSession.create({ interrupt })` (or `pyodide.setInterruptBuffer`). */
  get interruptBuffer(): Int32Array {
    return new Int32Array(this.buffer, INTERRUPT * 4, 1);
  }

  // ----- host: the simulation -----

  /** Called once per control tick, after the sensors the guest reads are up to date. */
  publish(timeMs: number) {
    this.time[0] = timeMs;
    Atomics.add(this.ints, TICK, 1);
    Atomics.notify(this.ints, TICK);
  }

  /** Ends the running program: interrupts Python and wakes any wait. */
  requestStop() {
    Atomics.store(this.ints, STOP, 1);
    Atomics.store(this.ints, INTERRUPT, SIGINT);
    Atomics.add(this.ints, TICK, 1);
    Atomics.notify(this.ints, TICK);
  }

  // ----- guest: the Python worker -----

  /** Clears an earlier Stop before the next program starts. */
  begin() {
    Atomics.store(this.ints, STOP, 0);
    Atomics.store(this.ints, INTERRUPT, 0);
  }

  tick(): number {
    return Atomics.load(this.ints, TICK);
  }

  /** The simulation's program time in ms. */
  now(): number {
    return this.time[0];
  }

  stopRequested(): boolean {
    return Atomics.load(this.ints, STOP) === 1;
  }

  /** Blocks until a tick after `seen` (true), or a Stop (false). Only in a worker: browsers don't let the main thread wait. */
  waitForTick(seen: number): boolean {
    while (!this.stopRequested()) {
      if (this.tick() !== seen) return true;
      Atomics.wait(this.ints, TICK, seen, WAIT_SLICE_MS);
    }
    return false;
  }

  /** Blocks until the simulation's time reaches `timeMs` (true), or a Stop (false). */
  sleepUntil(timeMs: number): boolean {
    while (!this.stopRequested()) {
      const seen = this.tick(); // read first, so a tick between the check and the wait still wakes us
      if (this.now() >= timeMs) return true;
      Atomics.wait(this.ints, TICK, seen, WAIT_SLICE_MS);
    }
    return false;
  }
}



const MOTOR_L = 0;
const MOTOR_R = 1;
const DISTANCE: Record<Direction, number> = { front: 2, left: 3, right: 4 };
const LINE = 5; // six IR channels, 1 over the line
const SLOTS = LINE + 6;

/** The sensors as the sim's RobotApi reports them: distances in cm, line channels 0/1. */
export interface SensorSource {
  sensor(dir: string): number;
  line(index: unknown): number;
}

export class SharedRobot {
  static readonly BYTES = SLOTS * 8;
  private readonly values: Float64Array;

  constructor(readonly buffer: SharedArrayBuffer = new SharedArrayBuffer(SharedRobot.BYTES)) {
    this.values = new Float64Array(buffer);
  }

  // ----- the physics worker -----

  writeSensors(robot: SensorSource) {
    for (const dir of Object.keys(DISTANCE) as Direction[]) this.values[DISTANCE[dir]] = robot.sensor(dir);
    for (let i = 0; i < 6; i++) this.values[LINE + i] = robot.line(i);
  }

  motors(): [number, number] {
    return [this.values[MOTOR_L], this.values[MOTOR_R]];
  }

  clearMotors() {
    this.values[MOTOR_L] = 0;
    this.values[MOTOR_R] = 0;
  }

  // ----- the Python worker -----

  io(clock: SharedSimClock): RobotIO {
    return {
      tick: () => clock.tick(),
      waitForTick: (seen) => clock.waitForTick(seen),
      sleepUntil: (ms) => clock.sleepUntil(ms),
      now: () => clock.now(),
      distance: (dir) => this.values[DISTANCE[dir]],
      line: (index) => this.values[LINE + index] > 0,
      setMotors: (left, right) => {
        this.values[MOTOR_L] = left;
        this.values[MOTOR_R] = right;
      },
    };
  }
}

// ----- 4. Messages -----

/** Page → Python worker, once. */
export interface PythonInit {
  type: "init";
  indexURL: string; // where the app serves Pyodide
  clock: SharedArrayBuffer; // SharedSimClock
  robot: SharedArrayBuffer; // SharedRobot
  port: MessagePort; // to the physics worker
}

/** Page → physics worker, whenever a new Python worker starts. */
export interface PythonConnect {
  type: "python";
  clock: SharedArrayBuffer;
  robot: SharedArrayBuffer;
  port: MessagePort; // to the Python worker
}

/** Physics worker → Python worker. `id` numbers each program. */
export type PythonRequest = { type: "compile"; id: number; code: string } | { type: "start"; id: number; code: string; libraries?: Record<string, string> };

/** Python worker → physics worker. */
export type PythonReply =
  | { type: "ready" }
  | { type: "failed"; message: string } // Pyodide couldn't load
  | { type: "compiled"; id: number; error: string | null }
  | { type: "output"; id: number; text: string }
  | { type: "done"; id: number; status: "finished" | "stopped" | "error"; error?: string };
