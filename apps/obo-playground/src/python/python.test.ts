import { PythonSession, pythonFault } from "@nexus-tools/pyodide-executor/session";
import { loadPyodide } from "pyodide";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { PYTHON_STOP_TIMEOUT_MS, PythonBridge, type PythonEvents } from "./python-bridge";
import { READS_PER_TICK, robotModules, SharedRobot, SharedSimClock, type PythonReply, type PythonRequest, type RobotIO } from "./robot-api";

import type { RobotApi } from "../sim/playground-sim";

describe("SharedSimClock", () => {
  it("publishes time and counts ticks", () => {
    const clock = new SharedSimClock();
    clock.publish(16);
    clock.publish(32);
    expect(clock.tick()).toBe(2);
    expect(clock.now()).toBe(32);
  });

  it("returns from a wait at once when the tick has moved on, or the time has come", () => {
    const clock = new SharedSimClock();
    clock.publish(100);
    expect(clock.waitForTick(0)).toBe(true);
    expect(clock.sleepUntil(100)).toBe(true);
  });

  it("ends waits, and signals Pyodide, on Stop; begin() clears both", () => {
    const clock = new SharedSimClock();
    clock.requestStop();
    expect(clock.waitForTick(clock.tick())).toBe(false);
    expect(clock.sleepUntil(1e9)).toBe(false);
    expect(clock.interruptBuffer[0]).toBe(2); // SIGINT
    clock.begin();
    expect(clock.stopRequested()).toBe(false);
    expect(clock.interruptBuffer[0]).toBe(0);
  });

  it("shares its memory: a second view sees the first one's writes", () => {
    const host = new SharedSimClock();
    const guest = new SharedSimClock(host.buffer);
    host.publish(48);
    expect([guest.tick(), guest.now()]).toEqual([1, 48]);
  });
});

describe("PythonSession", () => {
  let session: PythonSession;
  beforeAll(async () => {
    session = await PythonSession.create(() => loadPyodide());
  }, 60_000);

  it("names the line in the student's file, not in the library that raised", () => {
    session.addModule("lib", "def check(x):\n    raise ValueError('bad ' + str(x))\n");
    const run = session.run("import lib\n\nlib.check(3)\n");
    expect(run).toMatchObject({ status: "error", fault: { type: "ValueError", line: 3, text: "ValueError: bad 3 on line 3" } });
  });

  it("imports the given libraries, a fresh copy each run, until others take their place", () => {
    const code = "import counter\ncounter.n += 1\nassert counter.n == 1\n";
    const libraries = { "counter.py": "n = 0\n" };
    for (let i = 0; i < 2; i++) {
      session.setLibraries(libraries);
      expect(session.run(code)).toEqual({ status: "finished" });
    }
    session.setLibraries();
    expect(session.run(code)).toMatchObject({ status: "error", fault: { type: "ModuleNotFoundError" } });
  });

  it("finds syntax errors without running anything", () => {
    let printed = "";
    session.setOutput((text) => (printed += text));
    expect(session.compile("print('ran')\nif True\n    pass\n")?.text).toBe("SyntaxError: expected ':' on line 2");
    expect(session.compile("x = 1\n")).toBeNull();
    expect(printed).toBe("");
  });

  it("caps output and says so once", () => {
    let printed = "";
    session.setOutput((text) => (printed += text), 100);
    session.run("for i in range(100):\n    print('0123456789')\n");
    expect(printed.split("Output limit reached")).toHaveLength(2);
    expect(printed.startsWith("0123456789\n".repeat(9))).toBe(true);
  });

  it("stops a tight loop through the interrupt buffer", () => {
    // Stop pressed while Python is busy: here from the output callback; in the app, from another thread.
    session.setOutput((text) => {
      if (text === "500\n") Atomics.store(session.interrupt, 0, 2);
    });
    expect(session.run("for i in range(10**9):\n    print(i)\n")).toEqual({ status: "stopped" });
  });

  it("clears a Stop left from an earlier run, unless told not to", () => {
    Atomics.store(session.interrupt, 0, 2);
    expect(session.run("x = sum(range(10**5))\n")).toEqual({ status: "finished" });
    Atomics.store(session.interrupt, 0, 2);
    expect(session.run("x = sum(range(10**5))\n", { resetInterrupt: false })).toEqual({ status: "stopped" });
  });

  it("reads Pyodide's traceback when given only text", () => {
    const fault = pythonFault({ message: 'Traceback (most recent call last):\n  File "main.py", line 7, in <module>\nNameError: name \'x\' is not defined' });
    expect(fault.text).toBe("NameError: name 'x' is not defined on line 7");
  });
});

describe("robot modules", () => {
  function fakeIO(): RobotIO & { waits: number } {
    let tick = 0;
    const io = {
      waits: 0,
      tick: () => tick,
      waitForTick: () => {
        io.waits++;
        tick++;
        return true;
      },
      sleepUntil: vi.fn(() => true),
      now: () => tick * 16,
      distance: () => 42,
      line: (i: number) => i === 0,
      setMotors: vi.fn(),
    };
    return io;
  }
  const never = (): never => {
    throw new Error("stopped");
  };

  it("waits for the next tick only after READS_PER_TICK reads", () => {
    const io = fakeIO();
    const { modules } = robotModules(() => io, never);
    const robot = modules._robot as { distance(dir: string): number; ir_values(): number[] };
    for (let i = 0; i < READS_PER_TICK; i++) robot.distance("front");
    expect(io.waits).toBe(0);
    robot.ir_values();
    expect(io.waits).toBe(1);
  });

  it("reports IR as the real panel's 0-4095 readings", () => {
    const { modules } = robotModules(fakeIO, never);
    expect((modules._robot as { ir_values(): number[] }).ir_values()).toEqual([400, 3600, 3600, 3600, 3600, 3600]);
  });

  it("rounds sleeps to the nearest tick and skips ones shorter than half a tick", () => {
    const io = fakeIO();
    const { modules } = robotModules(() => io, never);
    const time = modules._simtime as { sleep_ms(ms: number): void };
    time.sleep_ms(5);
    expect(io.sleepUntil).not.toHaveBeenCalled();
    time.sleep_ms(1000);
    expect(io.sleepUntil).toHaveBeenCalledWith(992);
  });

  it("interrupts the program when a wait reports a Stop", () => {
    const io = { ...fakeIO(), sleepUntil: () => false };
    const { modules } = robotModules(() => io, never);
    expect(() => (modules._simtime as { sleep_ms(ms: number): void }).sleep_ms(100)).toThrow("stopped");
  });

  it("rejects a speed that isn't a number", () => {
    const { modules } = robotModules(fakeIO, never);
    expect(() => (modules._robot as { motors(l: unknown, r: unknown): void }).motors("fast", 1)).toThrow("speed must be a number");
  });
});

describe("PythonBridge", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  // The physics worker's side, with a fake Python worker on the other end of a real MessageChannel.
  function connect() {
    const channel = new MessageChannel();
    const clock = new SharedSimClock();
    const robot = new SharedRobot();
    const events = { output: vi.fn(), ended: vi.fn(), stuck: vi.fn() } satisfies PythonEvents;
    const bridge = new PythonBridge({ port: channel.port1, clock: clock.buffer, robot: robot.buffer }, events);
    const requests: PythonRequest[] = [];
    channel.port2.onmessage = ({ data }) => requests.push(data);
    const reply = (message: PythonReply) => channel.port2.postMessage(message);
    const api = {
      sensor: (dir: string) => ({ front: 30, left: 40, right: 50 })[dir] ?? 0,
      line: (i: unknown) => (i === 2 ? 1 : 0),
      time: () => 0.25,
      setMotors: vi.fn(),
    } as unknown as RobotApi & { setMotors: ReturnType<typeof vi.fn> };
    const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
    return { bridge, clock, robot, events, requests, reply, api, flush, close: () => (channel.port2.close(), bridge.dispose()) };
  }

  it("waits for Pyodide, then compiles", async () => {
    const { bridge, requests, reply, flush, close } = connect();
    const result = bridge.compile("x = 1");
    await flush();
    expect(requests).toEqual([]);
    reply({ type: "ready" });
    // Two hops: "ready" reaches the bridge, then its compile request reaches Python.
    await vi.waitFor(() => expect(requests).toEqual([{ type: "compile", id: 1, code: "x = 1" }]));
    reply({ type: "compiled", id: 1, error: "SyntaxError: nope on line 1" });
    await expect(result).resolves.toBe("SyntaxError: nope on line 1");
    close();
  });

  it("reports Pyodide failing to load", async () => {
    const { bridge, reply, close } = connect();
    reply({ type: "failed", message: "no wasm" });
    await expect(bridge.compile("x = 1")).rejects.toThrow("no wasm");
    close();
  });

  it("starts the program on its first tick and trades sensors for motors every tick", async () => {
    const { bridge, clock, robot, requests, api, close } = connect();
    const program = bridge.program("drive()");
    program(api);
    await vi.waitFor(() => expect(requests).toEqual([{ type: "start", id: 1, code: "drive()" }]));
    expect(clock.now()).toBe(250);
    const io = robot.io(clock);
    expect([io.distance("front"), io.distance("right"), io.line(2), io.line(3)]).toEqual([30, 50, true, false]);
    io.setMotors(0.5, -0.25);
    program(api);
    expect(api.setMotors).toHaveBeenLastCalledWith(0.5, -0.25);
    expect(requests).toHaveLength(1); // started once
    close();
  });

  it("passes on output and how the program ended", async () => {
    const { bridge, events, reply, api, close } = connect();
    bridge.program("print(1)")(api);
    reply({ type: "output", id: 1, text: "1\n" });
    reply({ type: "output", id: 99, text: "from an old run\n" });
    reply({ type: "done", id: 1, status: "error", error: "NameError: x on line 2" });
    await vi.waitFor(() => expect(events.ended).toHaveBeenCalledWith("NameError: x on line 2"));
    expect(events.output.mock.calls).toEqual([["1\n"]]);
    close();
  });

  it("stops Python through shared memory, and stays quiet once Python confirms", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const { bridge, clock, events, reply, api, close } = connect();
    const program = bridge.program("while True: pass");
    program(api);
    program.stop!();
    expect(clock.stopRequested()).toBe(true);
    expect(clock.interruptBuffer[0]).toBe(2);
    reply({ type: "done", id: 1, status: "stopped" });
    await new Promise((resolve) => setImmediate(resolve)); // deliver the reply (setTimeout is faked here)
    vi.advanceTimersByTime(PYTHON_STOP_TIMEOUT_MS * 2);
    expect(events.stuck).not.toHaveBeenCalled();
    expect(events.ended).not.toHaveBeenCalled(); // a Stop isn't an ending to report
    close();
  });

  it("asks for a new Python worker when Python doesn't stop in time", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const { bridge, events, api, close } = connect();
    const program = bridge.program("x = 2 ** 10**10");
    program(api);
    program.stop!();
    vi.advanceTimersByTime(PYTHON_STOP_TIMEOUT_MS - 1);
    expect(events.stuck).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(events.stuck).toHaveBeenCalledOnce();
    close();
  });

  it("doesn't stop a program that never started", () => {
    const { bridge, clock, close } = connect();
    bridge.program("x = 1").stop!(); // stopped during the countdown
    expect(clock.stopRequested()).toBe(false);
    close();
  });
});
