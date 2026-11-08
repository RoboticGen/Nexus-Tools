# neopixel module for the simulator: MicroPython's API, sending each write() to the virtual strip.
import binascii
import js
from machine import Pin

_hw = js.obo


class NeoPixel:
    # the strip expects green, red, blue (and white) in that order
    ORDER = (1, 0, 2, 3)

    def __init__(self, pin, n, bpp=3, timing=1):
        self.pin = pin if isinstance(pin, Pin) else Pin(pin)
        self.n = n
        self.bpp = bpp
        self.buf = bytearray(n * bpp)
        self.pin.init(Pin.OUT)

    def __len__(self):
        return self.n

    def __setitem__(self, i, v):
        offset = i * self.bpp
        for c in range(self.bpp):
            self.buf[offset + self.ORDER[c]] = v[c]

    def __getitem__(self, i):
        offset = i * self.bpp
        return tuple(self.buf[offset + self.ORDER[c]] for c in range(self.bpp))

    def fill(self, v):
        b = self.buf
        n = len(b)
        for c in range(self.bpp):
            j = self.ORDER[c]
            while j < n:
                b[j] = v[c]
                j += self.bpp

    def write(self):
        _hw.neopixel(self.pin._id, binascii.hexlify(self.buf).decode(), self.bpp)
