import type { Pose, Sensors } from "./mujoco-world";
import type { Notice, Snapshot } from "./playground-sim";
import type { Track } from "./track";

export interface SimulationFrame {
  pose: Pose;
  sensors: Sensors;
  wheelAngles: [number, number];
  worldTime: number;
  boomLifts: number[];
  physicsState: Float64Array | null;
}

export interface CoverageFrame {
  version: number;
  cleaned: Uint8Array;
}

export type SimulationActivity =
  | { mode: "program"; language: "blocks" | "python"; code: string }
  | { mode: "manual"; resume: SimulationFrame };

export type SimulationCommand =
  | { type: "start"; track: Track; best: number | null; activity: SimulationActivity }
  | { type: "keys"; keys: string[] };

export type SimulationEvent =
  | { type: "status"; snapshot: Snapshot }
  | { type: "frame"; frame: SimulationFrame }
  | { type: "coverage"; coverage: CoverageFrame }
  | { type: "notice"; notice: Notice }
  | { type: "output"; text: string }
  | { type: "finished"; snapshot: Snapshot };
