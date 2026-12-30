# Started by the worker: patches time so sleeping yields to the simulator (and fires pin
# IRQs and machine.Timer callbacks), traces the student's lines for the editor, then runs main.py.
import sys, time, js
# /lib first, so our asyncio replaces the browser build's (which has no asyncio.run)
if "/lib" in sys.path:
    sys.path.remove("/lib")
sys.path.insert(0, "/lib")
import machine

_hw = js.obo


def _sleep_ms(ms):
    ms = int(ms)
    end = time.ticks_add(time.ticks_ms(), ms)
    while True:
        left = time.ticks_diff(end, time.ticks_ms())
        if left <= 0:
            break
        if _hw.sleep(machine._ms_to_next_timer(left)):
            machine._check_irqs()
        machine._run_timers()
    machine._check_irqs()
    machine._run_timers()


def _sleep(s):
    _sleep_ms(s * 1000)


def _input(prompt=""):
    if prompt:
        print(prompt, end="")
    while True:
        line = _hw.readline()
        if line is not None:
            return line
        _sleep_ms(20)  # like the real board, timers and IRQs still run while input() waits


import builtins

builtins.input = _input


def _sleep_us(us):
    if us >= 1000:
        _sleep_ms(us // 1000)


# `time` is a frozen .py module here and can be patched; the built-in `utime` under it is
# read-only, so a student who imports utime directly gets its blocking sleep.
for _m in ("time", "utime"):
    try:
        _mod = __import__(_m)
        _mod.sleep = _sleep
        _mod.sleep_ms = _sleep_ms
        _mod.sleep_us = _sleep_us
    except (ImportError, AttributeError):
        pass


_G = {"__name__": "__main__"}
_booted = {}  # what boot.py left in it


def _vars():
    # MicroPython frames only expose globals, so the debugger shows main.py's top-level names
    out = []
    for k in sorted(_G):
        v = _G[k]
        if k.startswith("_") or _booted.get(k) is v:
            continue
        t = type(v).__name__
        if t in ("module", "function", "type", "bound_method", "closure", "generator"):
            continue
        try:
            r = repr(v)
        except Exception:
            r = "?"
        if len(r) > 60:
            r = r[:57] + "..."
        out.append(k + "\t" + r.replace("\n", " ").replace("\t", " "))
    return "\n".join(out[:40])


def _trace(frame, event, arg):
    if frame.f_code.co_filename == "main.py":
        # the debugger stops only on an explicit 1 (a stand-in board's line() may return nothing)
        if event == "line" and _hw.line(frame.f_lineno) == 1:
            _hw.paused(frame.f_lineno, _vars())
        if machine._timers:  # so timers also fire inside busy loops that never sleep
            machine._run_timers()
        return _trace
    return None


def _idle():
    _sleep_ms(1)


def _idle_passes(src):
    # `pass` compiles to nothing, so `while True: pass` never reaches the tracer and timers and
    # IRQs would never fire; a 1 ms yield in its place keeps line numbers and lets them run
    out = []
    for line in src.split("\n"):
        code = line.split("#")[0].rstrip()
        if code.strip() == "pass" or code.endswith(": pass") or code.endswith(":pass"):
            i = line.rfind("pass", 0, len(code))
            line = line[:i] + "_idle()" + line[i + 4 :]
        out.append(line)
    return "\n".join(out)


def _boot():
    # as on the kit, boot.py runs first and main.py finds what it made, like OLED
    with open("/boot.py") as f:
        exec(compile(f.read(), "boot.py", "exec"), _G)
    _booted.update(_G)


def _run():
    src = _idle_passes(open("/main.py").read())
    code = compile(src, "main.py", "exec")
    _G["_idle"] = _idle
    if _hw.tracing():
        sys.settrace(_trace)
    try:
        exec(code, _G)
        # as on the real board, timers and pin interrupts keep running after main.py ends
        while machine._timers or machine._irqs:
            _sleep_ms(1000)
    finally:
        sys.settrace(None)
