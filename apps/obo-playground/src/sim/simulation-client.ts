import { LINE_SITES, SENSOR_RANGE } from "./mujoco-world";
import { CONTROL_INTERVAL_MS } from "./playground-sim";

import type { Mode, Notice, Snapshot } from "./playground-sim";
import type { Track } from "./track";
import type { CoverageFrame, SimulationCommand, SimulationEvent, SimulationFrame } from "./worker-protocol";

// A jump farther than this between two frames is a reset or a train, not driving: don't slide across it.
const TELEPORT = 0.2;
// The scene is drawn this far (simulated ms) behind the newest frame, so there is nearly always a
// frame on each side of the moment drawn even when the worker's timer or a message runs late.
const RENDER_DELAY = 2.5 * CONTROL_INTERVAL_MS;
// Farther than this from where it should be (a stall, a hidden tab), the render clock jumps instead of easing.
const RESYNC = 250;
// How quickly the render clock eases back to RENDER_DELAY behind: about 1/e of the error is left after this.
const EASE_MS = 300;
const MAX_FRAMES = 32;

function previewFrame(track: Track): SimulationFrame {
  const { x, y, heading } = track.start;
  return {
    pose: { x, y, theta: heading, speed: 0, omega: 0 },
    sensors: { front: SENSOR_RANGE, left: SENSOR_RANGE, right: SENSOR_RANGE },
    wheelAngles: [0, 0],
    worldTime: 0,
    boomLifts: [],
  };
}

function previewStatus(track: Track, mode: Mode, frame: SimulationFrame): Snapshot {
  return {
    engine: "idle",
    mode,
    running: false,
    countdown: null,
    trackName: track.name,
    isMaze: !!track.goal,
    lap: 0,
    totalLaps: track.goal || track.clean ? 1 : 3,
    elapsed: 0,
    best: null,
    finished: false,
    clean: track.clean ? { fraction: 0, target: track.clean.target, seconds: track.clean.seconds } : null,
    speed: 0,
    omega: 0,
    sensors: frame.sensors,
    lineSensors: LINE_SITES.map(() => 0),
    motorL: 0,
    motorR: 0,
  };
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const lerpAngle = (a: number, b: number, t: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;

// The current animation frame's start time: the same for every callback in the frame, and evenly
// spaced from frame to frame. performance.now() where there is no document (tests, workers).
function frameTime(): number {
  const time = typeof document === "undefined" ? null : document.timeline?.currentTime;
  return typeof time === "number" ? time : performance.now();
}

interface TimedFrame {
  frame: SimulationFrame;
  time: number; // simulated ms
}

function blend(a: SimulationFrame, b: SimulationFrame, k: number): SimulationFrame {
  if (Math.hypot(b.pose.x - a.pose.x, b.pose.y - a.pose.y) > TELEPORT) return b;
  return {
    ...b,
    pose: { ...b.pose, x: lerp(a.pose.x, b.pose.x, k), y: lerp(a.pose.y, b.pose.y, k), theta: lerpAngle(a.pose.theta, b.pose.theta, k) },
    wheelAngles: [lerp(a.wheelAngles[0], b.wheelAngles[0], k), lerp(a.wheelAngles[1], b.wheelAngles[1], k)],
  };
}

/**
 * The page's handle on the simulation worker. One worker runs for the page's lifetime; it is
 * started by connect() (or the first action that needs it) and restarted only after a crash.
 */
export class SimulationClient {
  private worker: Worker | null = null;
  private trackId = 1;
  private keys = new Set<string>();
  private listeners = new Set<() => void>();
  private snapshot: Snapshot;
  private preview: SimulationFrame;
  private frames: TimedFrame[] = []; // oldest first
  private clock: { time: number; wall: number } | null = null; // simulated ms being drawn, at wall time
  private sampled: SimulationFrame | null = null; // this animation frame's answer
  private sampledAt = NaN;
  private coverage: CoverageFrame | null = null;

  constructor(public track: Track, private notify: (notice: Notice) => void, private print: (text: string) => void) {
    this.preview = previewFrame(track);
    this.snapshot = previewStatus(track, "program", this.preview);
  }

  getSnapshot = () => this.snapshot;
  getCoverage = () => this.coverage;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  // The car, its wheels and the camera each ask for the frame. They must all get the same answer in
  // one animation frame, or the camera and the car drift apart and the car looks doubled. And the
  // answer must be for the moment the frame is shown, not for when the code happens to run: other
  // work (a React update) can run first and push the call 10 ms or more into the frame. So sample on
  // the animation frame's own timestamp, once per frame.
  getFrame = (): SimulationFrame => {
    const now = frameTime();
    if (!this.sampled || this.sampledAt !== now) {
      this.sampled = this.frameAt(now);
      this.sampledAt = now;
    }
    return this.sampled;
  };

  /**
   * The frame to draw at wall time `now`: physics frames come every 16 ms but not evenly, and not
   * in step with the display, so draw a steady clock RENDER_DELAY behind the newest frame and blend
   * the two frames around it.
   */
  frameAt(now: number): SimulationFrame {
    const { frames } = this;
    if (!frames.length) return this.preview;
    const target = frames[frames.length - 1].time - RENDER_DELAY;
    let time = target;
    if (this.clock) {
      const dt = now - this.clock.wall;
      time = this.clock.time + dt;
      const error = target - time;
      if (Math.abs(error) > RESYNC) time = target;
      else time = Math.max(this.clock.time, time + error * Math.min(1, dt / EASE_MS));
    }
    this.clock = { time, wall: now };

    let i = frames.length - 1;
    while (i > 0 && frames[i].time > time) i--;
    frames.splice(0, Math.max(0, i - 1)); // keep one older frame for the next sample
    i = Math.min(i, 1);
    const a = frames[i];
    const b = frames[i + 1];
    if (!b || time <= a.time) return a.frame;
    return blend(a.frame, b.frame, (time - a.time) / (b.time - a.time));
  }

  /** Starts the worker so physics is loaded before the first Run. Call from an effect: workers don't exist during SSR. */
  connect() {
    if (!this.worker) this.spawn();
  }

  setTrack(track: Track) {
    this.track = track;
    this.trackId++;
    this.clearFrames();
    this.preview = previewFrame(track);
    this.coverage = null;
    this.publish({ ...previewStatus(track, this.snapshot.mode, this.preview), engine: this.snapshot.engine });
    this.command({ type: "track", id: this.trackId, track });
  }

  resetCar() {
    this.command({ type: "reset" });
  }

  setMode(mode: Mode) {
    if (mode === this.snapshot.mode) return;
    this.publish({ ...this.snapshot, mode, running: false, countdown: null });
    this.command({ type: "mode", mode });
  }

  run(language: "blocks" | "python", code: string) {
    if (!code.trim()) {
      this.notify({ tone: "info", message: language === "python" ? "Write some code first!" : "Add some blocks first!" });
      return;
    }
    // Shows Stop straight away; the worker's next status confirms it.
    this.publish({ ...this.snapshot, running: true });
    this.command({ type: "run", language, code });
  }

  stop() {
    this.publish({ ...this.snapshot, running: false, countdown: null, motorL: 0, motorR: 0 });
    if (this.worker) this.worker.postMessage({ type: "stop" } satisfies SimulationCommand);
  }

  setKey(key: string, pressed: boolean) {
    if (this.keys.has(key) === pressed) return;
    if (pressed) this.keys.add(key);
    else this.keys.delete(key);
    this.sendKeys();
  }

  clearKeys() {
    if (!this.keys.size) return;
    this.keys.clear();
    this.sendKeys();
  }

  dispose() {
    this.keys.clear();
    this.terminate();
  }

  private sendKeys() {
    if (this.worker) this.worker.postMessage({ type: "keys", keys: [...this.keys] } satisfies SimulationCommand);
    else if (this.snapshot.mode === "manual") this.spawn(); // spawn() sends the keys
  }

  // Sends a command, starting the worker first if it isn't running. A new worker is sent the
  // track, mode and keys by spawn(), so those commands needn't follow it.
  private command(command: SimulationCommand) {
    if (this.worker) {
      this.worker.postMessage(command);
    } else if (this.spawn() && command.type !== "track" && command.type !== "mode") {
      this.worker!.postMessage(command);
    }
  }

  private spawn(): boolean {
    if (typeof Worker === "undefined") return false;
    let worker: Worker;
    try {
      worker = new Worker(new URL("./simulation.worker.ts", import.meta.url), { name: "obo-playground-simulation" });
    } catch (error) {
      console.error("Couldn't start the simulation:", error);
      this.fail();
      return false;
    }
    this.worker = worker;
    worker.onmessage = ({ data }: MessageEvent<SimulationEvent>) => {
      if (this.worker === worker) this.receive(data);
    };
    worker.onerror = () => {
      if (this.worker === worker) this.fail();
    };
    worker.onmessageerror = () => {
      if (this.worker === worker) this.fail();
    };
    this.publish({ ...this.snapshot, engine: "loading" });
    const setup: SimulationCommand[] = [
      { type: "track", id: this.trackId, track: this.track },
      { type: "mode", mode: this.snapshot.mode },
      { type: "keys", keys: [...this.keys] },
    ];
    setup.forEach((command) => worker.postMessage(command));
    return true;
  }

  private receive(event: SimulationEvent) {
    switch (event.type) {
      case "frame": {
        if (event.trackId !== this.trackId) return;
        const last = this.frames[this.frames.length - 1];
        if (last && event.time <= last.time) return;
        this.frames.push({ frame: event.frame, time: event.time });
        if (this.frames.length > MAX_FRAMES) this.frames.shift();
        this.sampled = null;
        break;
      }
      case "coverage":
        if (event.trackId === this.trackId) this.coverage = event.coverage;
        break;
      case "status":
        if (event.trackId === this.trackId) this.publish(event.snapshot);
        break;
      case "notice":
        this.notify(event.notice);
        break;
      case "output":
        this.print(event.text);
        break;
      case "crashed":
        this.fail();
    }
  }

  private publish(snapshot: Snapshot) {
    this.snapshot = snapshot;
    this.listeners.forEach((listener) => listener());
  }

  // The next Run, Reset or key press in Manual mode starts a fresh worker.
  private fail() {
    this.terminate();
    // A new worker's clock starts again from zero: keep the car where it was and start a fresh buffer.
    this.preview = this.getFrame();
    this.clearFrames();
    this.publish({ ...this.snapshot, engine: "error", running: false, countdown: null, speed: 0, omega: 0, motorL: 0, motorR: 0 });
  }

  private clearFrames() {
    this.frames = [];
    this.clock = null;
    this.sampled = null;
  }

  private terminate() {
    this.worker?.terminate();
    this.worker = null;
  }
}
