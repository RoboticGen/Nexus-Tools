import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SimulationClient } from "./simulation-client";
import { trackFromPreset } from "./track";

import type { SimulationCommand, SimulationEvent } from "./worker-protocol";

class FakeWorker {
  static instances: FakeWorker[] = [];
  onmessage: ((event: { data: SimulationEvent }) => void) | null = null;
  postMessage = vi.fn<(command: SimulationCommand) => void>();
  terminate = vi.fn();

  constructor() {
    FakeWorker.instances.push(this);
  }

  send(data: SimulationEvent) {
    this.onmessage?.({ data });
  }
}

function makeClient() {
  return new SimulationClient(trackFromPreset("oval"), vi.fn(), vi.fn());
}

beforeEach(() => {
  FakeWorker.instances = [];
  vi.stubGlobal("Worker", FakeWorker);
});

afterEach(() => vi.unstubAllGlobals());

describe("simulation worker lifecycle", () => {
  it("starts on demand and keeps the last frame after completion", () => {
    const client = makeClient();
    expect(FakeWorker.instances).toHaveLength(0);
    client.run("python", "print(1)");
    const [worker] = FakeWorker.instances;
    const frame = { ...client.getFrame(), worldTime: 1 };
    worker.send({ type: "frame", frame });
    const snapshot = { ...client.getSnapshot(), engine: "ready" as const, running: false };
    worker.send({ type: "finished", snapshot });

    expect(worker.terminate).toHaveBeenCalledOnce();
    expect(client.getFrame()).toBe(frame);
    expect(client.getSnapshot()).toMatchObject({ running: false, engine: "idle" });
  });

  it("stops during startup and ignores replies from the old worker", () => {
    const client = makeClient();
    client.run("python", "print(1)");
    const [previous] = FakeWorker.instances;
    client.stop();
    expect(previous.terminate).toHaveBeenCalledOnce();

    client.setTrack(trackFromPreset("maze"));
    client.run("blocks", "robot.drive(1, 0)");
    const frame = client.getFrame();
    previous.send({ type: "frame", frame: { ...frame, worldTime: 5 } });
    previous.send({ type: "finished", snapshot: { ...client.getSnapshot(), running: false } });

    expect(client.getFrame()).toBe(frame);
    expect(client.getSnapshot()).toMatchObject({ trackName: client.track.name, running: true });
    expect(FakeWorker.instances[1].terminate).not.toHaveBeenCalled();
    client.dispose();
  });

  it("passes the last physics state to Manual mode", () => {
    const client = makeClient();
    client.run("blocks", "robot.drive(1, 0)");
    const frame = { ...client.getFrame(), physicsState: new Float64Array([1, 2, 3]) };
    FakeWorker.instances[0].send({ type: "frame", frame });
    client.setMode("manual");

    expect(FakeWorker.instances[0].terminate).toHaveBeenCalledOnce();
    expect(FakeWorker.instances[1].postMessage).toHaveBeenCalledWith(expect.objectContaining({
      type: "start",
      activity: { mode: "manual", resume: frame },
    }));
    client.dispose();
  });
});
