// The whole simulation (MuJoCo, the race and the student's program) runs here, off the main thread.
// One worker serves the page for its lifetime, so MuJoCo loads once, not on every Run. Python runs in
// a worker of its own (see python/python.worker.ts); this one drives it through a PythonBridge.

import { CONTROL_INTERVAL_MS, PlaygroundSim } from "./playground-sim";
import { PythonBridge } from "../python/python-bridge";

import type { Race } from "./race";
import type { Track } from "./track";
import type { SimulationCommand, SimulationEvent } from "./worker-protocol";
import type { PythonConnect } from "../python/robot-api";

const scope = globalThis as unknown as Pick<Worker, "onmessage" | "postMessage">;
const send = (event: SimulationEvent) => scope.postMessage(event);

let sim: PlaygroundSim | null = null;
let trackId = 0;
let trackLoad: Promise<void> = Promise.resolve();
let runToken = 0; // bumped by every command that cancels a run still waiting to start
let starting = false; // a Run is waiting for MuJoCo or Python to load: keep showing Stop meanwhile
let output = "";
let python: PythonBridge | null = null;
let publishedCoverage: { race: Race; version: number } | null = null;
let crashed = false;

function crash(error: unknown) {
  if (crashed) return;
  crashed = true;
  console.error("Simulation failed:", error);
  send({ type: "crashed" });
}

function status(current: PlaygroundSim) {
  const snapshot = current.getSnapshot();
  send({ type: "status", trackId, snapshot: starting ? { ...snapshot, running: true } : snapshot });
}

// Every command that changes what the car is doing cancels a Run still waiting to start.
function cancelPendingRun() {
  runToken++;
  starting = false;
}

function setTrack(id: number, track: Track) {
  trackId = id;
  cancelPendingRun();
  if (!sim) {
    const created = new PlaygroundSim(track, (notice) => send({ type: "notice", notice }));
    created.subscribe(() => status(created));
    sim = created;
  }
  trackLoad = sim.setTrack(track).catch(crash);
}

async function run({ language, code, libraries }: Extract<SimulationCommand, { type: "run" }>) {
  cancelPendingRun();
  const token = runToken;
  starting = true;
  try {
    await startRun(language, code, libraries, token);
  } finally {
    if (token === runToken) {
      starting = false;
      if (sim) status(sim);
    }
  }
}

async function startRun(language: "blocks" | "python", code: string, libraries: Record<string, string> | undefined, token: number) {
  await trackLoad; // a Run pressed while MuJoCo loads starts once it's ready
  if (token !== runToken || !sim) return;
  output = "";
  if (language === "blocks") {
    sim.run(code);
    return;
  }
  const bridge = python;
  if (!bridge) {
    send({ type: "notice", notice: { tone: "error", message: "Python isn't ready. Reload the page and try again." } });
    return;
  }
  if (!bridge.loaded) send({ type: "notice", notice: { tone: "info", message: "Starting Python… the first run takes a few seconds." } });
  let error: string | null;
  try {
    error = await bridge.compile(code);
  } catch (loadError) {
    console.error("Pyodide failed to load:", loadError);
    send({ type: "notice", notice: { tone: "error", message: "Python couldn't load. Reload the page and try again." } });
    return;
  }
  if (token !== runToken || !sim) return;
  if (error) {
    send({ type: "notice", notice: { tone: "error", message: `Could not read your code: ${error}` } });
    return;
  }
  sim.run(() => bridge.program(code, libraries));
}

function connectPython(connection: Omit<PythonConnect, "type">) {
  python?.dispose();
  python = new PythonBridge(connection, {
    output: (text) => {
      output += text;
    },
    ended: (error) => {
      sim?.stop();
      if (error) send({ type: "notice", notice: { tone: "error", message: `Program error: ${error}` } });
    },
    stuck: () => send({ type: "pythonStuck" }),
  });
}

function publish(current: PlaygroundSim) {
  if (output) {
    send({ type: "output", text: output });
    output = "";
  }
  const world = current.world;
  if (!world) return;
  send({
    type: "frame",
    trackId,
    time: current.simTime,
    frame: {
      pose: current.pose(),
      sensors: current.sensors,
      wheelAngles: world.getWheelAngles(),
      worldTime: world.time,
      boomLifts: world.lifts,
    },
  });
  const { race } = current;
  const coverage = race.coverage;
  if (coverage && (publishedCoverage?.race !== race || publishedCoverage.version !== coverage.version)) {
    publishedCoverage = { race, version: coverage.version };
    send({ type: "coverage", trackId, coverage: { version: coverage.version, cleaned: coverage.cleaned } });
  }
}

let lastTime = performance.now();
setInterval(() => {
  const now = performance.now();
  const dt = (now - lastTime) / 1000;
  lastTime = now;
  if (!sim || crashed) return;
  try {
    sim.advance(dt);
    publish(sim);
  } catch (error) {
    crash(error);
  }
}, CONTROL_INTERVAL_MS);

scope.onmessage = ({ data }: MessageEvent<SimulationCommand>) => {
  if (crashed) return;
  try {
    if (data.type === "track") {
      setTrack(data.id, data.track);
      return;
    }
    if (data.type === "python") {
      connectPython(data);
      return;
    }
    if (!sim) return; // the page always sends the track first
    switch (data.type) {
      case "keys":
        sim.keys = new Set(data.keys);
        break;
      case "mode":
        cancelPendingRun();
        sim.setMode(data.mode);
        break;
      case "run":
        void run(data).catch(crash);
        break;
      case "stop":
        cancelPendingRun();
        sim.stop();
        break;
      case "reset":
        cancelPendingRun();
        sim.resetCar();
        break;
    }
  } catch (error) {
    crash(error);
  }
};
