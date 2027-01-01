import type { Pose, Sensors } from "./mujoco-world";
import type { Mode, Notice, Snapshot } from "./playground-sim";
import type { Track } from "./track";
import type { PythonConnect } from "../python/robot-api";

export interface SimulationFrame {
  pose: Pose;
  sensors: Sensors;
  wheelAngles: [number, number];
  worldTime: number;
  boomLifts: number[];
}

export interface CoverageFrame {
  version: number;
  cleaned: Uint8Array;
}

// One worker lives for the whole page. `id` numbers each track so the page can drop the replies
// that were already on their way when the track changed.
export type SimulationCommand =
  | { type: "track"; id: number; track: Track }
  | { type: "mode"; mode: Mode }
  | { type: "run"; language: "blocks" | "python"; code: string; libraries?: Record<string, string> }
  | { type: "stop" }
  | { type: "reset" }
  | { type: "keys"; keys: string[] }
  | PythonConnect;

export type SimulationEvent =
  | { type: "status"; trackId: number; snapshot: Snapshot }
  // `time`: simulated milliseconds when the frame was taken. The page draws on this clock, not on
  // when messages happen to arrive.
  | { type: "frame"; trackId: number; time: number; frame: SimulationFrame }
  | { type: "coverage"; trackId: number; coverage: CoverageFrame }
  | { type: "notice"; notice: Notice }
  | { type: "output"; text: string }
  | { type: "crashed" }
  | { type: "pythonStuck" }; // replace the Python worker
