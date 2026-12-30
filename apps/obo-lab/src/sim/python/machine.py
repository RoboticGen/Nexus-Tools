# machine module for the OBO PLAY simulator: the same API as MicroPython on the ESP32,
# backed by the virtual board (js.obo, provided by the worker).
import js
import time

_hw = js.obo
_VALID = (0, 1, 2, 3, 4, 5, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 23, 25, 26, 27, 32, 33, 34, 35, 36, 39)
_INPUT_ONLY = (34, 35, 36, 39)
_irqs = {}
_timers = []
_in_timer = False


def _pin_id(p):
    if isinstance(p, Pin):
        return p._id
    if isinstance(p, int):
        return p
    raise TypeError("expected a Pin or a pin number")


class Pin:
    IN = 1
    OUT = 3
    OPEN_DRAIN = 7
    PULL_UP = 2
    PULL_DOWN = 1
    IRQ_RISING = 1
    IRQ_FALLING = 2

    def __init__(self, id, mode=-1, pull=-1, value=None):
        if id not in _VALID:
            raise ValueError("invalid pin")
        self._id = id
        self._mode = None
        self.init(mode, pull, value)

    def init(self, mode=-1, pull=-1, value=None):
        if mode in (Pin.OUT, Pin.OPEN_DRAIN) and self._id in _INPUT_ONLY:
            raise ValueError("pin can only be input")
        if mode != -1:
            self._mode = mode
        if pull != -1:
            self._pull = pull
        elif not hasattr(self, "_pull"):
            self._pull = None
        if value is not None:
            _hw.write(self._id, 1 if value else 0)
        if self._mode is not None:
            m = "out" if self._mode == Pin.OUT else ("od" if self._mode == Pin.OPEN_DRAIN else "in")
            p = "up" if self._pull == Pin.PULL_UP else ("down" if self._pull == Pin.PULL_DOWN else "")
            _hw.pinMode(self._id, m, p)

    def value(self, v=None):
        if v is None:
            return _hw.read(self._id)
        _hw.write(self._id, 1 if v else 0)

    def __call__(self, v=None):
        return self.value(v)

    def on(self):
        _hw.write(self._id, 1)

    def off(self):
        _hw.write(self._id, 0)

    def toggle(self):
        _hw.write(self._id, 0 if _hw.read(self._id) else 1)

    def irq(self, handler=None, trigger=3):
        if handler is None:
            _irqs.pop(self._id, None)
        else:
            _irqs[self._id] = [handler, trigger, _hw.read(self._id), self]
            _hw.watch(self._id)

    def __repr__(self):
        return "Pin(%d)" % self._id


def _check_irqs():
    for pid in list(_irqs):
        entry = _irqs.get(pid)
        if entry is None:
            continue
        handler, trigger, last, pin = entry
        now = _hw.read(pid)
        if now != last:
            entry[2] = now
            if (now and trigger & Pin.IRQ_RISING) or (not now and trigger & Pin.IRQ_FALLING):
                handler(pin)


class PWM:
    def __init__(self, dest, freq=None, duty=None, duty_u16=None, duty_ns=None):
        self._id = _pin_id(dest)
        if self._id in _INPUT_ONLY:
            raise ValueError("pin can only be input")
        self._freq = 5000
        self._duty = 512 / 1024
        self.init(freq, duty, duty_u16, duty_ns)

    def init(self, freq=None, duty=None, duty_u16=None, duty_ns=None):
        if freq is not None:
            self._freq = freq
        if duty is not None:
            self._duty = max(0, min(1023, duty)) / 1023
        if duty_u16 is not None:
            self._duty = max(0, min(65535, duty_u16)) / 65535
        if duty_ns is not None:
            self._duty = max(0.0, min(1.0, duty_ns * self._freq / 1e9))
        _hw.pwm(self._id, self._freq, self._duty)

    def freq(self, f=None):
        if f is None:
            return self._freq
        if not 1 <= f <= 40000000:
            raise ValueError("frequency must be from 1Hz to 40MHz")
        self.init(freq=f)

    def duty(self, d=None):
        if d is None:
            return round(self._duty * 1023)
        self.init(duty=d)

    def duty_u16(self, d=None):
        if d is None:
            return round(self._duty * 65535)
        self.init(duty_u16=d)

    def duty_ns(self, d=None):
        if d is None:
            return round(self._duty * 1e9 / self._freq)
        self.init(duty_ns=d)

    def deinit(self):
        _hw.pwmOff(self._id)


class ADC:
    ATTN_0DB = 0
    ATTN_2_5DB = 1
    ATTN_6DB = 2
    ATTN_11DB = 3
    WIDTH_9BIT = 0
    WIDTH_10BIT = 1
    WIDTH_11BIT = 2
    WIDTH_12BIT = 3

    def __init__(self, pin, atten=0):
        self._id = _pin_id(pin)
        if self._id not in (32, 33, 34, 35, 36, 39, 0, 2, 4, 12, 13, 14, 15, 25, 26, 27):
            raise ValueError("invalid Pin for ADC")
        self._atten = atten
        self._bits = 12
        _hw.pinMode(self._id, "in", "")

    def atten(self, a):
        self._atten = a

    def width(self, w):
        self._bits = 9 + w

    def read(self):
        return _hw.adc(self._id, self._atten) >> (12 - self._bits)

    def read_u16(self):
        return _hw.adc(self._id, self._atten) * 16

    def read_uv(self):
        return int(_hw.volts(self._id) * 1e6)


class SoftI2C:
    def __init__(self, scl, sda, freq=400000, timeout=50000):
        self._scl = _pin_id(scl)
        self._sda = _pin_id(sda)

    def _ok(self):
        return self._scl == 22 and self._sda == 21

    def scan(self):
        return [0x3C] if self._ok() else []

    def writeto(self, addr, buf, stop=True):
        import binascii
        if not self._ok() or addr != 0x3C:
            raise OSError(19)  # ENODEV, as on the real board
        _hw.i2c(addr, binascii.hexlify(buf).decode())
        return len(buf)

    def writevto(self, addr, vector, stop=True):
        # one transaction: the control byte and the data must arrive together
        return self.writeto(addr, b"".join(vector))

    def readfrom(self, addr, n, stop=True):
        if not self._ok() or addr != 0x3C:
            raise OSError(19)
        return bytes(n)


class I2C(SoftI2C):
    def __init__(self, id=0, scl=None, sda=None, freq=400000, timeout=50000):
        super().__init__(scl if scl is not None else 22, sda if sda is not None else 21, freq)


class Signal:
    def __init__(self, pin, *args, invert=False, **kw):
        self._pin = pin if isinstance(pin, Pin) else Pin(pin, *args, **kw)
        self._invert = 1 if invert else 0

    def value(self, v=None):
        if v is None:
            return self._pin.value() ^ self._invert
        self._pin.value((1 if v else 0) ^ self._invert)

    def __call__(self, v=None):
        return self.value(v)

    def on(self):
        self.value(1)

    def off(self):
        self.value(0)


class Timer:
    ONE_SHOT = 0
    PERIODIC = 1

    def __init__(self, id=-1, **kw):
        self._id = id
        if kw:
            self.init(**kw)

    def init(self, mode=PERIODIC, period=-1, callback=None, freq=-1):
        if freq > 0:
            period = 1000 / freq
        if period <= 0:
            raise ValueError("period must be more than 0 ms")
        # a hardware timer id can only run one job at a time, as on the real ESP32
        for t in _timers:
            if t is not self and self._id >= 0 and t._id == self._id:
                t.deinit()
        self._mode = mode
        self._period = max(1, round(period))
        self._callback = callback
        self._next = time.ticks_add(time.ticks_ms(), self._period)
        if self not in _timers:
            _timers.append(self)

    def deinit(self):
        if self in _timers:
            _timers.remove(self)

    def __repr__(self):
        return "Timer(%d)" % self._id


def _run_timers():
    global _in_timer
    if _in_timer or not _timers:
        return
    _in_timer = True
    try:
        now = time.ticks_ms()
        for t in list(_timers):
            if time.ticks_diff(now, t._next) < 0:
                continue
            if t._mode == Timer.ONE_SHOT:
                t.deinit()
            else:
                t._next = time.ticks_add(t._next, t._period)
                if time.ticks_diff(now, t._next) >= 0:  # fell behind: skip missed ticks instead of bursting
                    t._next = time.ticks_add(now, t._period)
            if t._callback:
                t._callback(t)
    finally:
        _in_timer = False


def _ms_to_next_timer(cap):
    if _in_timer or not _timers:
        return cap
    now = time.ticks_ms()
    return max(0, min(cap, min(time.ticks_diff(t._next, now) for t in _timers)))


class UART:
    def __init__(self, id, baudrate=115200, **kw):
        self._id = id
        self.init(baudrate, **kw)

    def init(self, baudrate=115200, bits=8, parity=None, stop=1, **kw):
        self._baudrate = baudrate

    def write(self, buf):
        # UART0 is the USB serial port, so it shows in the serial monitor; nothing is wired to UART1 and 2
        if self._id == 0:
            print(bytes(buf).decode() if not isinstance(buf, str) else buf, end="")
        return len(buf)

    def read(self, nbytes=-1):
        return None

    def readline(self):
        return None

    def readinto(self, buf, nbytes=-1):
        return None

    def any(self):
        return 0

    def flush(self):
        pass

    def txdone(self):
        return True

    def deinit(self):
        pass


class RTC:
    _offset = 0

    def __init__(self, id=0):
        pass

    def datetime(self, dt=None):
        if dt is None:
            y, mo, d, h, mi, s, wd, _ = time.localtime(time.time() + RTC._offset)
            return (y, mo, d, wd, h, mi, s, 0)
        y, mo, d, wd, h, mi, s = dt[:7]
        RTC._offset = time.mktime((y, mo, d, h, mi, s, 0, 0)) - time.time()

    def init(self, dt):
        self.datetime(dt)


def time_pulse_us(pin, pulse_level, timeout_us=1000000):
    return _hw.pulse(_pin_id(pin), pulse_level, timeout_us)


def freq(f=None):
    return 240000000 if f is None else None


def unique_id():
    return b"\x0b\x0b\x01\x0a\x7e\x41"


def reset():
    raise SystemExit("machine.reset()")


def soft_reset():
    raise SystemExit("machine.soft_reset()")


def idle():
    _hw.sleep(1)


def disable_irq():
    return 0


def enable_irq(state=0):
    pass


def lightsleep(ms=0):
    time.sleep_ms(ms)


deepsleep = lightsleep
