// The whole simulation (MuJoCo, the race and the student's program) runs here, off the main thread.
// One worker serves the page for its lifetime, so MuJoCo and Skulpt load once, not on every Run.

import { CONTROL_INTERVAL_MS, PlaygroundSim } from "./playground-sim";
import { pythonProgram, type Skulpt } from "./python-program";

import type { Race } from "./race";
import type { Track } from "./track";
import type { SimulationCommand, SimulationEvent } from "./worker-protocol";

const scope = globalThis as unknown as Pick<Worker, "onmessage" | "postMessage">;
const send = (event: SimulationEvent) => scope.postMessage(event);

let sim: PlaygroundSim | null = null;
let trackId = 0;
let trackLoad: Promise<void> = Promise.resolve();
let runToken = 0; // bumped by every command that cancels a run still waiting to start
let starting = false; // a Run is waiting for MuJoCo or Skulpt: keep showing Stop meanwhile
let output = "";
let skulpt: Promise<Skulpt> | null = null;
let publishedCoverage: { race: Race; version: number } | null = null;
let crashed = false;

function crash(error: unknown) {
  if (crashed) return;
  crashed = true;
  console.error("Simulation failed:", error);
  send({ type: "crashed" });
}

function loadSkulpt(): Promise<Skulpt> {
  skulpt ??= import("skulpt").then(
    (m) => m.default,
    (error: unknown) => {
      skulpt = null; // a failed download may work next time
      throw error;
    },
  );
  return skulpt;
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

async function run(language: "blocks" | "python", code: string) {
  cancelPendingRun();
  const token = runToken;
  starting = true;
  try {
    await startRun(language, code, token);
  } finally {
    if (token === runToken) {
      starting = false;
      if (sim) status(sim);
    }
  }
}

async function startRun(language: "blocks" | "python", code: string, token: number) {
  await trackLoad; // a Run pressed while MuJoCo loads starts once it's ready
  if (token !== runToken || !sim) return;
  output = "";
  if (language === "blocks") {
    sim.run(code);
    return;
  }
  let runtime: Skulpt;
  try {
    runtime = await loadSkulpt();
  } catch (error) {
    console.error("Skulpt failed to load:", error);
    send({ type: "notice", notice: { tone: "error", message: "Python couldn't load. Try running it again." } });
    return;
  }
  if (token !== runToken || !sim) return;
  const current = sim;
  current.run(() => pythonProgram(runtime, code, (text) => { output += text; }, () => current.stop()));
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
        void run(data.language, data.code).catch(crash);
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
