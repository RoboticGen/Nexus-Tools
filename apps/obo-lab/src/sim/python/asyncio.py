# asyncio for the simulator, with the parts of the ESP32 API that lessons use. The browser
# build's own asyncio has no run(); here every wait goes through time.sleep_ms, which the
# runner patches so pins, IRQs and machine.Timer keep working while tasks wait.
import time

_queue = []  # [wake_ms, seq, task, value, token]
_seq = 0
_current = None
_main = None


class CancelledError(BaseException):
    pass


class TimeoutError(Exception):
    pass


def _push(task, at, value=None):
    global _seq
    _seq += 1
    _queue.append([at, _seq, task, value, task._token])


class Task:
    def __init__(self, coro):
        self.coro = coro
        self._done = False
        self._result = None
        self._exc = None
        self._waiters = []
        self._token = 0
        self._cancelling = False
        self._awaited = False

    def done(self):
        return self._done

    def cancel(self):
        if self._done:
            return False
        self._cancelling = True
        self._token += 1  # drops any sleep it is in
        _push(self, time.ticks_ms())
        return True

    def __iter__(self):
        self._awaited = True
        if not self._done:
            yield ("wait", self)
        if self._exc:
            raise self._exc
        return self._result

    __await__ = __iter__


def create_task(coro):
    t = Task(coro)
    _push(t, time.ticks_ms())
    return t


def current_task():
    return _current


def sleep_ms(ms):
    yield ("sleep", int(ms))


def sleep(seconds):
    yield ("sleep", int(seconds * 1000))


def gather(*aws, return_exceptions=False):
    tasks = [a if isinstance(a, Task) else create_task(a) for a in aws]
    for t in tasks:
        t._awaited = True  # a later task may fail while gather still waits on an earlier one
    results = []
    for t in tasks:
        try:
            results.append((yield from t))
        except Exception as e:
            if not return_exceptions:
                raise
            results.append(e)
    return results


def wait_for_ms(aw, timeout_ms):
    t = aw if isinstance(aw, Task) else create_task(aw)
    t._awaited = True
    end = time.ticks_add(time.ticks_ms(), int(timeout_ms))
    while not t._done:
        if time.ticks_diff(end, time.ticks_ms()) <= 0:
            t.cancel()
            try:
                yield from t  # let it handle the cancel before we report the timeout
            except CancelledError:
                pass
            raise TimeoutError
        yield ("sleep", 5)
    return (yield from t)


def wait_for(aw, timeout):
    return (yield from wait_for_ms(aw, timeout * 1000))


class Event:
    def __init__(self):
        self._set = False
        self._waiting = []

    def is_set(self):
        return self._set

    def set(self):
        # also safe from a Pin IRQ or machine.Timer callback, which run outside any task
        self._set = True
        for t in self._waiting:
            _push(t, time.ticks_ms())
        self._waiting = []

    def clear(self):
        self._set = False

    def wait(self):
        if not self._set:
            yield ("event", self)
        return True


class Lock:
    def __init__(self):
        self._locked = False

    def locked(self):
        return self._locked

    def acquire(self):
        while self._locked:
            yield ("sleep", 1)
        self._locked = True
        return True

    def release(self):
        self._locked = False

    async def __aenter__(self):
        await self.acquire()

    async def __aexit__(self, *args):
        self.release()


def _finish(t, result, exc):
    t._done = True
    t._result = result
    t._exc = exc
    for w in t._waiters:
        _push(w, time.ticks_ms())
    t._waiters = []
    # nobody will ever await this task, so show its error instead of losing it
    if exc and not isinstance(exc, CancelledError) and t is not _main and not t._awaited:
        raise exc


def _step(t, value):
    global _current
    if t._done:
        return
    _current = t
    try:
        if t._cancelling:
            t._cancelling = False
            r = t.coro.throw(CancelledError())
        else:
            r = t.coro.send(value)
    except StopIteration as e:
        _finish(t, e.value, None)
        return
    except CancelledError as e:
        _finish(t, None, e)
        return
    except Exception as e:
        _finish(t, None, e)
        return
    finally:
        _current = None
    kind = r[0] if isinstance(r, tuple) else None
    if kind == "sleep":
        t._token += 1
        _push(t, time.ticks_add(time.ticks_ms(), r[1]))
    elif kind == "wait":
        r[1]._waiters.append(t)
    elif kind == "event":
        r[1]._waiting.append(t)
    else:
        _push(t, time.ticks_ms())



_stopped = False


def _loop(until=None):
    global _stopped
    _stopped = False
    while not _stopped and not (until and until._done):
        if not _queue:
            # tasks may be waiting on an Event that a pin IRQ or timer will set
            time.sleep_ms(10)
            continue
        _queue.sort()
        at = _queue[0][0]
        wait = time.ticks_diff(at, time.ticks_ms())
        if wait > 0:
            # short naps, so an Event set by an IRQ or timer wakes its task promptly
            time.sleep_ms(min(wait, 10))
            continue
        _, _, t, value, token = _queue.pop(0)
        if token == t._token:
            _step(t, value)


def run(main):
    global _main
    _queue.clear()
    _main = create_task(main)
    _loop(_main)
    if _main._exc:
        raise _main._exc
    return _main._result


class _Loop:
    def create_task(self, coro):
        return create_task(coro)

    def run_until_complete(self, aw):
        t = aw if isinstance(aw, Task) else create_task(aw)
        _loop(t)
        if t._exc:
            raise t._exc
        return t._result

    def run_forever(self):
        _loop()

    def stop(self):
        global _stopped
        _stopped = True

    def close(self):
        pass


_the_loop = _Loop()


def get_event_loop():
    return _the_loop


new_event_loop = get_event_loop
