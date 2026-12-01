import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SimulationClient } from "./simulation-client";
import { trackFromPreset } from "./track";

import type { SimulationCommand, SimulationEvent, SimulationFrame } from "./worker-protocol";

class FakeWorker {
  static instances: FakeWorker[] = [];
  onmessage: ((event: { data: SimulationEvent }) => void) | null = null;
  onerror: (() => void) | null = null;
  postMessage = vi.fn<(command: SimulationCommand) => void>();
  terminate = vi.fn();

  constructor() {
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
    client.run("python", "print(1)");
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
