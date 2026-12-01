import { LINE_SITES, SENSOR_RANGE } from "./mujoco-world";

import type { Mode, Notice, Snapshot } from "./playground-sim";
import type { Track } from "./track";
import type { CoverageFrame, SimulationActivity, SimulationCommand, SimulationEvent, SimulationFrame } from "./worker-protocol";

function previewFrame(track: Track): SimulationFrame {
  const { x, y, heading } = track.start;
  return {
    pose: { x, y, theta: heading, speed: 0, omega: 0 },
    sensors: { front: SENSOR_RANGE, left: SENSOR_RANGE, right: SENSOR_RANGE },
    wheelAngles: [0, 0],
    worldTime: 0,
    boomLifts: [],
    physicsState: null,
  };
}

function previewStatus(track: Track, mode: Mode, best: number | null, frame: SimulationFrame): Snapshot {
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
    best,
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

export class SimulationClient {
  private worker: Worker | null = null;
  private keys = new Set<string>();
  private listeners = new Set<() => void>();
  private snapshot: Snapshot;
  private frame: SimulationFrame;
  private coverage: CoverageFrame | null = null;

  constructor(public track: Track, private notify: (notice: Notice) => void, private print: (text: string) => void) {
    this.frame = previewFrame(track);
    this.snapshot = previewStatus(track, "program", null, this.frame);
  }

  getSnapshot = () => this.snapshot;
  getFrame = () => this.frame;
  getCoverage = () => this.coverage;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  setTrack(track: Track) {
    this.track = track;
    this.resetCar(null);
  }

  resetCar(best = this.snapshot.best) {
    this.terminate();
    this.frame = previewFrame(this.track);
    this.coverage = null;
    this.publish(previewStatus(this.track, this.snapshot.mode, best, this.frame));
    if (this.snapshot.mode === "manual") this.start({ mode: "manual", resume: this.frame });
  }

  setMode(mode: Mode) {
    if (mode === this.snapshot.mode) return;
    this.stop();
    this.publish({ ...this.snapshot, mode });
    if (mode === "manual") this.start({ mode, resume: this.frame });
  }

  run(language: "blocks" | "python", code: string) {
    if (!code.trim()) {
      this.notify({ tone: "info", message: language === "python" ? "Write some code first!" : "Add some blocks first!" });
      return;
    }
    this.start({ mode: "program", language, code });
  }

  stop() {
    this.terminate();
    this.publish({ ...this.snapshot, engine: "idle", running: false, countdown: null, speed: 0, omega: 0, motorL: 0, motorR: 0 });
  }

  setKey(key: string, pressed: boolean) {
    if (this.keys.has(key) === pressed) return;
    if (pressed) this.keys.add(key);
    else this.keys.delete(key);
    if (this.snapshot.mode === "manual" && !this.worker && pressed) {
      this.start({ mode: "manual", resume: this.frame });
    } else {
      this.sendKeys();
    }
  }

  clearKeys() {
    this.keys.clear();
    this.sendKeys();
  }

  dispose() {
    this.terminate();
    this.clearKeys();
  }

  private start(activity: SimulationActivity) {
    this.terminate();
    this.publish({ ...this.snapshot, engine: "loading", running: activity.mode === "program" });
    try {
      const worker = new Worker(new URL("./simulation.worker.ts", import.meta.url), { name: "obo-playground-simulation" });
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
      const command: SimulationCommand = { type: "start", track: this.track, best: this.snapshot.best, activity };
      worker.postMessage(command);
      this.sendKeys();
    } catch {
      this.fail();
    }
  }

  private receive(event: SimulationEvent) {
    switch (event.type) {
      case "frame":
        this.frame = event.frame;
        break;
      case "coverage":
        this.coverage = event.coverage;
        break;
      case "status":
        this.publish({ ...event.snapshot, running: this.snapshot.running });
        break;
      case "finished":
        this.terminate();
        this.publish({ ...event.snapshot, engine: event.snapshot.engine === "error" ? "error" : "idle" });
        break;
      case "notice":
        this.notify(event.notice);
        break;
      case "output":
        this.print(event.text);
    }
  }

  private publish(snapshot: Snapshot) {
    this.snapshot = snapshot;
    this.listeners.forEach((listener) => listener());
  }

  private sendKeys() {
    if (this.snapshot.mode !== "manual") return;
    const command: SimulationCommand = { type: "keys", keys: [...this.keys] };
    this.worker?.postMessage(command);
  }

  private fail() {
    this.terminate();
    this.publish({ ...this.snapshot, engine: "error", running: false, countdown: null, motorL: 0, motorR: 0 });
  }

  private terminate() {
    this.worker?.terminate();
    this.worker = null;
  }
}
