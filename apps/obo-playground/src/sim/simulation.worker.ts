import { CONTROL_INTERVAL_MS, PlaygroundSim } from "./playground-sim";
import { pythonProgram } from "./python-program";

import type { SimulationCommand, SimulationEvent } from "./worker-protocol";

const scope = globalThis as unknown as Pick<Worker, "onmessage" | "postMessage">;
const send = (event: SimulationEvent) => scope.postMessage(event);
let started = false;
let keys: string[] = [];
let simulation: PlaygroundSim | null = null;

async function start({ track, best, activity }: Extract<SimulationCommand, { type: "start" }>) {
  const sim = new PlaygroundSim(track, (notice) => send({ type: "notice", notice }));
  simulation = sim;
  await sim.setTrack(track);
  const world = sim.world;
  if (!world) {
    sim.race.best = best;
    sim.stop();
    send({ type: "finished", snapshot: sim.getSnapshot() });
    sim.dispose();
    return;
  }

  sim.race.best = best;
  let output = "";
  if (activity.mode === "manual") {
    const { physicsState, boomLifts } = activity.resume;
    if (physicsState) sim.restoreWorld(physicsState, boomLifts);
    sim.setMode("manual");
    sim.keys = new Set(keys);
  } else if (activity.language === "python") {
    try {
      const { default: runtime } = await import("skulpt");
      sim.run(() => pythonProgram(runtime, activity.code, (text) => { output += text; }, () => sim.stop()));
    } catch (error) {
      console.error("Skulpt failed to load:", error);
      send({ type: "notice", notice: { tone: "error", message: "Python couldn't load. Try running it again." } });
    }
  } else {
    sim.run(activity.code);
  }

  let publishedCoverage = -1;
  const publishFrame = () => {
    if (output) {
      send({ type: "output", text: output });
      output = "";
    }
    send({
      type: "frame",
      frame: {
        pose: sim.pose(),
        sensors: sim.sensors,
        wheelAngles: world.getWheelAngles(),
        worldTime: world.time,
        boomLifts: world.lifts,
        physicsState: world.captureState(),
      },
    });
    const coverage = sim.race.coverage;
    if (coverage && coverage.version !== publishedCoverage) {
      publishedCoverage = coverage.version;
      send({ type: "coverage", coverage: { version: coverage.version, cleaned: coverage.cleaned } });
    }
  };

  let lastTime = performance.now();
  const status = () => send({ type: "status", snapshot: sim.getSnapshot() });
  const unsubscribe = sim.subscribe(status);

  function finish() {
    unsubscribe();
    sim.stop();
    publishFrame();
    send({ type: "finished", snapshot: sim.getSnapshot() });
    sim.dispose();
  }

  if (activity.mode === "program" && !sim.running) {
    finish();
    return;
  }

  status();
  publishFrame();
  const timer = setInterval(() => {
    const now = performance.now();
    const worldTime = world.time;
    sim.advance((now - lastTime) / 1000);
    lastTime = now;
    if (activity.mode === "manual" && world.time < worldTime) sim.setMode("manual");
    const finished = activity.mode === "manual" ? sim.race.finished : !sim.running;
    if (finished) {
      clearInterval(timer);
      finish();
    } else {
      publishFrame();
    }
  }, CONTROL_INTERVAL_MS);
}

scope.onmessage = ({ data }: MessageEvent<SimulationCommand>) => {
  if (data.type === "keys") {
    keys = data.keys;
    if (simulation) simulation.keys = new Set(keys);
  } else if (!started) {
    started = true;
    void start(data).catch((error: unknown) => {
      if (!simulation) throw error;
      console.error("Simulation failed:", error);
      const snapshot = { ...simulation.getSnapshot(), engine: "error" as const, running: false, countdown: null };
      simulation.dispose();
      send({ type: "finished", snapshot });
    });
  }
};
