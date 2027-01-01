# dht module for the simulator: MicroPython's API, answered by the sensor part wired to the pin.
import js
from machine import Pin

_hw = js.obo


class DHTBase:
    def __init__(self, pin):
        self.pin = pin if isinstance(pin, Pin) else Pin(pin)
        self._t = 0
        self._h = 0

    def measure(self):
        reading = _hw.dht(self.pin._id)
        if not reading:
            raise OSError(110)  # ETIMEDOUT: no sensor answered on this pin, as on the real board
        t, h = reading.split(",")
        self._t = float(t)
        self._h = float(h)


class DHT11(DHTBase):
    def humidity(self):
        return int(self._h)

    def temperature(self):
        return int(self._t)


class DHT22(DHTBase):
    def humidity(self):
        return round(self._h, 1)

    def temperature(self):
        return round(self._t, 1)
