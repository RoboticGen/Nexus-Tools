# Started by the worker: patches time so sleeping yields to the simulator (and fires pin
# IRQs), traces the student's lines for the editor, then runs main.py.
import sys, time, js
sys.path.append("/lib")
import machine

_hw = js.obo


def _sleep_ms(ms):
    ms = int(ms)
    end = time.ticks_add(time.ticks_ms(), ms)
    while True:
        left = time.ticks_diff(end, time.ticks_ms())
        if left <= 0:
            break
        if _hw.sleep(left):
            machine._check_irqs()
    machine._check_irqs()


def _sleep(s):
    _sleep_ms(s * 1000)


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


_G = {}


def _vars():
    # MicroPython frames only expose globals, so the debugger shows main.py's top-level names
    out = []
    for k in sorted(_G):
        if k.startswith("_"):
            continue
        v = _G[k]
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
        if event == "line" and _hw.line(frame.f_lineno):
            _hw.paused(frame.f_lineno, _vars())
        return _trace
    return None


def _run():
    src = open("/main.py").read()
    code = compile(src, "main.py", "exec")
    g = {"__name__": "__main__"}
    global _G
    _G = g
    if _hw.tracing():
        sys.settrace(_trace)
    try:
        exec(code, g)
    finally:
        sys.settrace(None)
