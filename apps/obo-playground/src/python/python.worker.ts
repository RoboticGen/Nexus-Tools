// Runs the student's Python with Pyodide, in its own worker so a busy program never holds up the
// physics. It talks to the physics worker over a MessagePort, and reads the sensors and the clock
// from shared memory: time.sleep() and sensor reads block here while the simulation moves on.

import { loadPyodideFrom, PythonSession } from "@nexus-tools/pyodide-executor/session";

import { installRobotPython, SharedRobot, SharedSimClock, type PythonInit, type PythonReply, type PythonRequest } from "./robot-api";

const scope = globalThis as unknown as Pick<Worker, "onmessage">;

async function start({ indexURL, clock: clockBuffer, robot: robotBuffer, port }: PythonInit) {
  const send = (reply: PythonReply) => port.postMessage(reply);
  const clock = new SharedSimClock(clockBuffer);
  const robot = new SharedRobot(robotBuffer);
  // Requests queue here while Pyodide loads, and while a program runs: running is synchronous.
  const queue: PythonRequest[] = [];
  let session: PythonSession | null = null;
  let modules: ReturnType<typeof installRobotPython> | null = null;
  let current = 0;

  const handle = (request: PythonRequest) => {
    if (!session || !modules) return;
    if (request.type === "compile") {
      send({ type: "compiled", id: request.id, error: session.compile(request.code)?.text ?? null });
      return;
    }
    current = request.id;
    modules.reset();
    session.setLibraries(request.libraries);
    const result = session.run(request.code, { resetInterrupt: false }); // the physics worker cleared it
    robot.clearMotors();
    send(
      result.status === "error"
        ? { type: "done", id: request.id, status: "error", error: result.fault.text }
        : { type: "done", id: request.id, status: result.status },
    );
  };

  port.onmessage = ({ data }: MessageEvent<PythonRequest>) => {
    if (session) handle(data);
    else queue.push(data);
  };

  try {
    const loaded = await PythonSession.create(loadPyodideFrom(indexURL), { interrupt: clock.interruptBuffer });
    loaded.setOutput((text) => send({ type: "output", id: current, text }));
    const io = robot.io(clock);
    modules = installRobotPython(loaded, () => io);
    session = loaded; // only now may requests run

  } catch (error) {
    console.error("Pyodide failed to load:", error);
    send({ type: "failed", message: error instanceof Error ? error.message : String(error) });
    return;
  }
  send({ type: "ready" });
  queue.splice(0).forEach(handle);
}

scope.onmessage = ({ data }: MessageEvent<PythonInit>) => {
  if (data.type === "init") void start(data);
};
