import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SimulationClient, STOP_TIMEOUT_MS } from "./simulation-client";
import { trackFromPreset } from "./track";

import type { SimulationCommand, SimulationEvent, SimulationFrame } from "./worker-protocol";
import type { PythonInit } from "../python/robot-api";

class FakeWorker {
  static instances: FakeWorker[] = [];
  onmessage: ((event: { data: SimulationEvent }) => void) | null = null;
  onerror: (() => void) | null = null;
  postMessage = vi.fn<(command: SimulationCommand | PythonInit, transfer?: Transferable[]) => void>();
  terminate = vi.fn();

  constructor(
    readonly url: URL,
    readonly options: WorkerOptions,
  ) {
    FakeWorker.instances.push(this);
  }

  send(data: SimulationEvent) {
    this.onmessage?.({ data });
  }

  sent() {
    return this.postMessage.mock.calls.map(([command]) => command.type);
  }
}

const previewFrame: SimulationFrame = {
  pose: { x: 0, y: 0, theta: 0, speed: 0, omega: 0 },
  sensors: { front: 4, left: 4, right: 4 },
  wheelAngles: [0, 0],
  worldTime: 0,
  boomLifts: [],
};

function makeClient() {
  return new SimulationClient(trackFromPreset("oval"), vi.fn(), vi.fn());
}

function frameWith(x: number, wheel = 0): SimulationFrame {
  const frame = previewFrame;
  return { ...frame, pose: { ...frame.pose, x }, wheelAngles: [wheel, wheel] };
}

beforeEach(() => {
  FakeWorker.instances = [];
  vi.stubGlobal("Worker", FakeWorker);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("simulation worker lifecycle", () => {
  it("starts one worker on connect and sends it the track and mode", () => {
    const client = makeClient();
    expect(FakeWorker.instances).toHaveLength(0);
    client.connect();
    client.connect();
    expect(FakeWorker.instances).toHaveLength(1);
    expect(FakeWorker.instances[0].sent()).toEqual(["track", "mode", "keys"]);
    expect(client.getSnapshot().engine).toBe("loading");
    client.dispose();
  });

  it("reuses the same worker for every run, stop and reset", () => {
    const client = makeClient();
    client.connect();
    const [worker] = FakeWorker.instances;
    client.run("blocks", "robot.drive(0.5, 0);");
    expect(client.getSnapshot().running).toBe(true);
    client.stop();
    expect(client.getSnapshot().running).toBe(false);
    client.run("blocks", "robot.drive(1, 0);");
    client.resetCar();

    expect(FakeWorker.instances).toHaveLength(1);
    expect(worker.terminate).not.toHaveBeenCalled();
    expect(worker.sent()).toEqual(["track", "mode", "keys", "run", "stop", "run", "reset"]);
    client.dispose();
  });

  it("doesn't run empty programs", () => {
    const notify = vi.fn();
    const client = new SimulationClient(trackFromPreset("oval"), notify, vi.fn());
    client.connect();
    client.run("python", "  \n");
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ tone: "info" }));
    expect(FakeWorker.instances[0].sent()).not.toContain("run");
    client.dispose();
  });

  it("drops frames and status from the previous track", () => {
    const client = makeClient();
    client.connect();
    const [worker] = FakeWorker.instances;
    const stale = frameWith(5);
    const staleStatus = { ...client.getSnapshot(), trackName: "old" };
    client.setTrack(trackFromPreset("maze"));
    const preview = client.getFrame();

    worker.send({ type: "frame", trackId: 1, time: 16, frame: stale });
    worker.send({ type: "status", trackId: 1, snapshot: staleStatus });
    expect(client.getFrame()).toBe(preview);
    expect(client.getSnapshot().trackName).toBe(client.track.name);

    const fresh = frameWith(1);
    worker.send({ type: "frame", trackId: 2, time: 32, frame: fresh });
    expect(client.getFrame()).toBe(fresh);
    expect(worker.postMessage).toHaveBeenLastCalledWith(expect.objectContaining({ type: "track", id: 2 }));
    client.dispose();
  });

  it("starts a fresh worker after a crash, set up for the current track and mode", () => {
    const client = makeClient();
    client.connect();
    client.setMode("manual");
    const [first] = FakeWorker.instances;
    first.send({ type: "crashed" });
    expect(first.terminate).toHaveBeenCalledOnce();
    expect(client.getSnapshot()).toMatchObject({ engine: "error", running: false });

    first.send({ type: "status", trackId: 1, snapshot: { ...client.getSnapshot(), engine: "ready" } });
    expect(client.getSnapshot().engine).toBe("error"); // the dead worker is ignored

    client.setKey("ArrowUp", true);
    const second = FakeWorker.instances[1];
    expect(second.postMessage.mock.calls.map(([c]) => c)).toEqual([
      expect.objectContaining({ type: "track", id: 1 }),
      { type: "mode", mode: "manual" },
      { type: "keys", keys: ["ArrowUp"] },
    ]);
    client.dispose();
  });

  it("keeps sending keys to the running worker in Manual mode", () => {
    const client = makeClient();
    client.connect();
    client.setMode("manual");
    const [worker] = FakeWorker.instances;
    client.setKey("ArrowUp", true);
    client.setKey("ArrowUp", true); // key repeat
    client.setKey("ArrowUp", false);
    expect(FakeWorker.instances).toHaveLength(1);
    expect(worker.postMessage.mock.calls.filter(([c]) => c.type === "keys").map(([c]) => c)).toEqual([
      { type: "keys", keys: [] },
      { type: "keys", keys: ["ArrowUp"] },
      { type: "keys", keys: [] },
    ]);
    client.dispose();
  });

  it("draws on the simulation's clock, blending the frames around it", () => {
    const client = makeClient();
    client.connect();
    const [worker] = FakeWorker.instances;
    // 16 ms frames that arrive in a burst, as when the worker's timer runs late
    for (let t = 0; t <= 80; t += 16) worker.send({ type: "frame", trackId: 1, time: t, frame: frameWith(t / 1000, t) });

    const first = client.frameAt(5000); // 40 ms behind the newest frame, between the 32 and 48 ms frames
    expect(first.pose.x).toBeCloseTo(0.04);
    expect(first.wheelAngles[0]).toBeCloseTo(40);
    const later = client.frameAt(5008); // the clock moves on with the wall clock, not by arrivals
    expect(later.pose.x).toBeGreaterThan(first.pose.x);
    expect(later.pose.x).toBeLessThan(0.05);
    client.dispose();
  });

  it("gives every caller the same frame within one animation frame", () => {
    const now = vi.spyOn(performance, "now").mockReturnValue(1000); // the frame's timestamp under test
    const client = makeClient();
    client.connect();
    const [worker] = FakeWorker.instances;
    for (let t = 0; t <= 80; t += 16) worker.send({ type: "frame", trackId: 1, time: t, frame: frameWith(t / 1000) });
    const car = client.getFrame();
    expect(client.getFrame()).toBe(car); // the camera, later in the same frame
    now.mockReturnValue(1008);
    const next = client.getFrame();
    expect(next.pose.x).toBeGreaterThan(car.pose.x); // the next frame moves on by its timestamp
    expect(next.pose.x - car.pose.x).toBeCloseTo(0.008, 3);
    client.dispose();
  });

  it("jumps instead of sliding across a reset", () => {
    const client = makeClient();
    client.connect();
    const [worker] = FakeWorker.instances;
    worker.send({ type: "frame", trackId: 1, time: 0, frame: frameWith(3) });
    const start = frameWith(0);
    worker.send({ type: "frame", trackId: 1, time: 16, frame: start });
    worker.send({ type: "frame", trackId: 1, time: 48, frame: frameWith(0) });
    expect(client.frameAt(1000)).toBe(start); // drawing t = 8, between the reset frames: no slide from 3 m away
    client.dispose();
  });
});

describe("stopping a stuck program", () => {
  // A worker whose program is running: physics loaded, the program started.
  // Blocks: Python runs in a worker of its own, which the physics worker stops (see "Python worker").
  function running() {
    const notify = vi.fn();
    const client = new SimulationClient(trackFromPreset("oval"), notify, vi.fn());
    client.connect();
    const [worker] = FakeWorker.instances;
    client.run("blocks", "while (true) {}");
    worker.send({ type: "status", trackId: 1, snapshot: { ...client.getSnapshot(), engine: "ready", running: true } });
    return { client, worker, notify };
  }

  it("replaces a worker that doesn't answer Stop", () => {
    vi.useFakeTimers();
    const { client, worker, notify } = running();
    client.stop();
    expect(worker.sent()).toContain("stop");

    vi.advanceTimersByTime(STOP_TIMEOUT_MS - 1);
    expect(worker.terminate).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);

    expect(worker.terminate).toHaveBeenCalledOnce();
    expect(notify).toHaveBeenCalledWith({ tone: "info", message: "Your program got stuck, so it was stopped." });
    expect(FakeWorker.instances).toHaveLength(2);
    expect(FakeWorker.instances[1].sent()).toEqual(["track", "mode", "keys"]);
    expect(client.getSnapshot()).toMatchObject({ running: false, engine: "loading" });

    worker.send({ type: "status", trackId: 1, snapshot: { ...client.getSnapshot(), running: true } });
    expect(client.getSnapshot().running).toBe(false); // the old worker is ignored
    client.dispose();
  });

  it("keeps a worker that answers Stop", () => {
    vi.useFakeTimers();
    const { client, worker, notify } = running();
    client.stop();
    worker.send({ type: "status", trackId: 1, snapshot: { ...client.getSnapshot(), engine: "ready", running: false } });
    vi.advanceTimersByTime(STOP_TIMEOUT_MS * 2);
    expect(worker.terminate).not.toHaveBeenCalled();
    expect(FakeWorker.instances).toHaveLength(1);
    expect(notify).not.toHaveBeenCalled();
    client.dispose();
  });

  it("doesn't count a worker that is still loading physics as stuck", () => {
    vi.useFakeTimers();
    const client = makeClient();
    client.connect(); // engine "loading" until the worker reports in
    client.run("blocks", "robot.drive(1, 0);");
    client.stop();
    vi.advanceTimersByTime(STOP_TIMEOUT_MS * 2);
    expect(FakeWorker.instances[0].terminate).not.toHaveBeenCalled();
    client.dispose();
  });

  it("forgets the watchdog when the page closes", () => {
    vi.useFakeTimers();
    const { client } = running();
    client.stop();
    client.dispose();
    vi.advanceTimersByTime(STOP_TIMEOUT_MS * 2);
    expect(FakeWorker.instances).toHaveLength(1);
  });
});

describe("Python worker", () => {
  const physicsOf = () => FakeWorker.instances.filter((w) => w.options.name === "obo-playground-simulation");
  const pythonOf = () => FakeWorker.instances.filter((w) => w.options.name === "obo-playground-python");

  it("starts on the first Python run, wired to the physics worker by a channel and shared memory", () => {
    const client = makeClient();
    client.connect();
    client.run("python", "print(1)");
    const [physics] = physicsOf();
    const [python] = pythonOf();
    expect(physics.sent()).toEqual(["track", "mode", "keys", "python", "run"]);

    const [init, initTransfer] = python.postMessage.mock.calls[0] as [PythonInit, Transferable[]];
    const [connect, connectTransfer] = physics.postMessage.mock.calls[3] as [SimulationCommand & { type: "python" }, Transferable[]];
    expect(init).toMatchObject({ type: "init", indexURL: "/pyodide/" });
    expect(init.clock).toBe(connect.clock); // the same memory on both sides
    expect(init.robot).toBe(connect.robot);
    expect(init.clock).toBeInstanceOf(SharedArrayBuffer);
    expect(initTransfer).toEqual([init.port]);
    expect(connectTransfer).toEqual([connect.port]);
    client.dispose();
  });

  it("is started once, and can start before the first run", () => {
    const client = makeClient();
    client.preloadPython();
    expect(physicsOf()).toHaveLength(1);
    expect(pythonOf()).toHaveLength(1);
    expect(physicsOf()[0].sent()).not.toContain("run");
    client.run("python", "print(1)");
    client.run("python", "print(2)");
    expect(pythonOf()).toHaveLength(1);
    client.dispose();
    expect(pythonOf()[0].terminate).toHaveBeenCalled();
  });

  it("is replaced when it doesn't stop in time", () => {
    const notify = vi.fn();
    const client = new SimulationClient(trackFromPreset("oval"), notify, vi.fn());
    client.run("python", "x = 2 ** 10**10");
    const [physics] = physicsOf();
    physics.send({ type: "pythonStuck" });
    expect(pythonOf()[0].terminate).toHaveBeenCalledOnce();
    expect(notify).toHaveBeenCalledWith({ tone: "info", message: "Your program got stuck, so it was stopped." });

    client.run("python", "print(1)");
    expect(pythonOf()).toHaveLength(2);
    expect(physics.sent().filter((type) => type === "python")).toHaveLength(2);
    expect(physicsOf()).toHaveLength(1); // the physics worker was fine all along
    client.dispose();
  });

  it("goes with its physics worker when that one crashes", () => {
    const client = makeClient();
    client.run("python", "print(1)");
    physicsOf()[0].send({ type: "crashed" });
    expect(pythonOf()[0].terminate).toHaveBeenCalled();
    client.run("python", "print(1)");
    expect(physicsOf()).toHaveLength(2);
    expect(pythonOf()).toHaveLength(2);
    client.dispose();
  });

  it("explains, instead of running, when the page can't share memory", () => {
    vi.stubGlobal("crossOriginIsolated", false);
    const notify = vi.fn();
    const client = new SimulationClient(trackFromPreset("oval"), notify, vi.fn());
    vi.spyOn(console, "error").mockImplementation(() => {});
    client.run("python", "print(1)");
    expect(pythonOf()).toHaveLength(0);
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ tone: "error" }));
    expect(client.getSnapshot().running).toBe(false);
    client.preloadPython(); // quietly does nothing
    expect(notify).toHaveBeenCalledOnce();
    client.dispose();
  });
});
