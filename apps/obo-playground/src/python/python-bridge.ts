// The physics worker's end of the Python worker. Each control tick it hands Python the latest
// sensors and the time, and drives the car with whatever motors Python last set. Python itself runs
// in its own worker: here we only start it, stop it, and hear how it ended.

import { SharedRobot, SharedSimClock, type PythonConnect, type PythonReply, type PythonRequest } from "./robot-api";

import type { Program, RobotApi } from "../sim/playground-sim";

// A program gets this long to end after Stop. Pyodide's interrupt reaches nearly anything, but not
// a single long call into C (a huge `2 ** 10**9`); then the Python worker has to be replaced.
export const PYTHON_STOP_TIMEOUT_MS = 1000;

export interface PythonEvents {
  output(text: string): void;
  /** The program ran to its end, or failed: not called after a Stop. */
  ended(error: string | null): void;
  /** The Python worker didn't stop in time and should be replaced. */
  stuck(): void;
}

export class PythonBridge {
  private readonly port: MessagePort;
  private readonly clock: SharedSimClock;
  private readonly robot: SharedRobot;
  private readonly ready: Promise<void>;
  private nextId = 1;
  private active: number | null = null; // the program Python is running
  private stopping: number | null = null; // the program told to stop, until Python says it has
  private stopTimer: ReturnType<typeof setTimeout> | null = null;
  private compiles = new Map<number, (error: string | null) => void>();
  /** Pyodide has loaded: the first Run won't have to wait. */
  loaded = false;

  constructor(
    { port, clock, robot }: Omit<PythonConnect, "type">,
    private readonly events: PythonEvents,
  ) {
    this.clock = new SharedSimClock(clock);
    this.robot = new SharedRobot(robot);
    this.port = port;
    this.ready = new Promise((resolve, reject) => {
      port.onmessage = ({ data }: MessageEvent<PythonReply>) => {
        if (data.type === "ready") {
          this.loaded = true;
          resolve();
        } else if (data.type === "failed") reject(new Error(data.message));
        else this.receive(data);
      };
    });
    this.ready.catch(() => {}); // reported by compile()
  }

  /** Waits for Pyodide, then checks `code` for syntax errors: the error to show, or null. */
  async compile(code: string): Promise<string | null> {
    await this.ready;
    const id = this.nextId++;
    return new Promise((resolve) => {
      this.compiles.set(id, resolve);
      this.send({ type: "compile", id, code });
    });
  }

  /** A per-tick program for PlaygroundSim.run that runs `code`, which can import `libraries`, in the Python worker. */
  program(code: string, libraries?: Record<string, string>): Program {
    const id = this.nextId++;
    let started = false;
    const program: Program = (api: RobotApi) => {
      this.robot.writeSensors(api);
      this.clock.publish(api.time() * 1000);
      if (!started) {
        // Started on the first tick after GO, so Python's clock begins at zero like the car's.
        started = true;
        this.active = id;
        this.robot.clearMotors();
        this.clock.begin(); // clears an earlier Stop before Python can see this program
        this.send({ type: "start", id, code, libraries });
      }
      const [left, right] = this.robot.motors();
      api.setMotors(left, right);
    };
    program.stop = () => {
      if (this.active !== id) return; // never started, or already ended
      this.active = null;
      this.clock.requestStop();
      this.watchStop(id);
    };
    return program;
  }

  dispose() {
    if (this.stopTimer) clearTimeout(this.stopTimer);
    this.port.close();
  }

  private watchStop(id: number) {
    if (this.stopTimer) clearTimeout(this.stopTimer);
    this.stopTimer = setTimeout(() => {
      this.stopTimer = null;
      if (this.stopping === id) this.events.stuck();
    }, PYTHON_STOP_TIMEOUT_MS);
    this.stopping = id;
  }

  private receive(reply: PythonReply) {
    switch (reply.type) {
      case "compiled":
        this.compiles.get(reply.id)?.(reply.error);
        this.compiles.delete(reply.id);
        break;
      case "output":
        if (reply.id === this.active) this.events.output(reply.text);
        break;
      case "done":
        if (reply.id === this.stopping) {
          this.stopping = null;
          if (this.stopTimer) clearTimeout(this.stopTimer);
          this.stopTimer = null;
        }
        if (reply.id !== this.active) return; // stopped: the sim already knows
        this.active = null;
        this.events.ended(reply.status === "error" ? (reply.error ?? "Python error") : null);
        break;
    }
  }

  private send(request: PythonRequest) {
    this.port.postMessage(request);
  }
}
