// Ready-wired lessons: the OBO PLAY SDK examples (RoboticGen/obo-play-sdk) plus projects from the
// Academy curriculum. Each one is a circuit and a program that already work, so students can
// press Run first and take things apart second.

import {RAIL_COUNT, holeX, railX} from './board/layout';
import {SOCKET_BY_ID} from './circuit/sockets';

import type {Part, PartProps, PartType} from './circuit/parts';
import type {Wire} from './circuit/solve';

export type Example = {
  id: string;
  title: string;
  group: 'Basics' | 'Projects';
  summary: string;
  parts: Part[];
  wires: Wire[];
  code: string;
};

const RED = '#ff3b30';
const BLACK = '#1c1c1e';
const COLORS = ['#ffcc00', '#34c759', '#0a84ff', '#ff9f0a', '#bf5af2'];

/** tiny builder so lesson circuits read like wiring instructions */
function circuit(build: (c: Builder) => void) {
  const c = new Builder();
  build(c);
  return {parts: c.parts, wires: c.wires};
}

class Builder {
  parts: Part[] = [];
  wires: Wire[] = [];
  private used = new Set<string>();
  private n = 0;

  private sock(ref: string) {
    const id = ref.includes(':') ? ref : `bb:${ref}`;
    if (!SOCKET_BY_ID.has(id)) throw new Error(`no socket ${id}`);
    return id;
  }
  part(type: PartType, hole: string, props: PartProps = {}, rot = 0) {
    const s = SOCKET_BY_ID.get(this.sock(hole))!;
    const id = `${type}${this.parts.length + 1}`;
    this.parts.push({id, type, x: s.x, z: s.z, rot, props});
    return id;
  }
  wire(a: string, b: string, color = COLORS[this.n++ % COLORS.length]) {
    const [sa, sb] = [this.sock(a), this.sock(b)];
    this.used.add(sa).add(sb);
    this.wires.push({id: `w${this.wires.length + 1}`, a: sa, b: sb, color});
  }
  /** a free hole on a rail close to a column */
  rail(rail: 'T+' | 'T-' | 'B+' | 'B-', col: number) {
    let best = '';
    let bestD = Infinity;
    for (let n = 0; n < RAIL_COUNT; n++) {
      const id = `bb:${rail}${n}`;
      const d = Math.abs(railX(n) - holeX(col));
      if (!this.used.has(id) && d < bestD) [best, bestD] = [id, d];
    }
    return best;
  }
  /** GND (and optionally 3V3) on the top rails */
  power(with33 = false) {
    this.wire('h1:GND', this.rail('T-', 1), BLACK);
    if (with33) this.wire('h1:3V3', this.rail('T+', 1), RED);
  }
  /** pin -> LED -> 220 Ω -> GND rail, using columns col..col+5 */
  led(pin: string, col: number, color: PartProps['color'] = 'red') {
    this.wire(pin, `a${col}`);
    this.part('led', `e${col}`, {color});
    this.part('resistor', `d${col + 1}`, {ohms: 220});
    this.wire(`a${col + 5}`, this.rail('T-', col + 5), BLACK);
  }
}

const OLED_SETUP = `from machine import Pin, SoftI2C
import ssd1306

i2c = SoftI2C(scl=Pin(22), sda=Pin(21))
oled = ssd1306.SSD1306_I2C(128, 64, i2c)`;

export const EXAMPLES: Example[] = [
  {
    id: 'blink',
    title: 'Blink an LED',
    group: 'Basics',
    summary: 'GPIO2 drives the DevKit’s blue LED and an LED on the breadboard.',
    ...circuit((c) => {
      c.power();
      c.led('h1:D2', 3, 'red');
    }),
    code: `"""
Blink an LED on the OBO PLAY.
GPIO2 is wired to the DevKit's blue LED and to the red LED on the breadboard.
"""
import machine
import time

led = machine.Pin(2, machine.Pin.OUT)

while True:
    led.value(1)   # LED on
    time.sleep(1)
    led.value(0)   # LED off
    time.sleep(1)
`,
  },
  {
    id: 'fade',
    title: 'LED fade (PWM)',
    group: 'Basics',
    summary: 'PWM on GPIO15 makes an LED breathe.',
    ...circuit((c) => {
      c.power();
      c.led('h1:D15', 6, 'blue');
    }),
    code: `"""
Fade an LED with PWM on GPIO15.
"""
import machine
import time

pwm = machine.PWM(machine.Pin(15), freq=5000)

while True:
    for duty in range(0, 1024, 16):       # fade up
        pwm.duty(duty)
        time.sleep(0.01)
    for duty in range(1023, -1, -16):     # fade down
        pwm.duty(duty)
        time.sleep(0.01)
`,
  },
  {
    id: 'timer',
    title: 'Timer blink',
    group: 'Basics',
    summary: 'Two hardware timers blink two LEDs at different speeds, with no sleep in sight.',
    ...circuit((c) => {
      c.power();
      c.led('h1:D2', 3, 'red');
      c.led('h1:D15', 10, 'green');
    }),
    code: `"""
Blink two LEDs with machine.Timer.
Each timer calls its function on its own schedule, so main.py is free to finish.
"""
from machine import Pin, Timer

red = Pin(2, Pin.OUT)
green = Pin(15, Pin.OUT)

def blink_red(timer):
    red.toggle()

def blink_green(timer):
    green.toggle()

Timer(0).init(period=500, mode=Timer.PERIODIC, callback=blink_red)
Timer(1).init(freq=5, mode=Timer.PERIODIC, callback=blink_green)   # 5 times a second

print("Timers running. main.py is done, but the LEDs keep blinking.")
`,
  },
  {
    id: 'guess',
    title: 'Guess the number',
    group: 'Basics',
    summary: 'input() reads your guesses from the serial monitor. Win to light the LED.',
    ...circuit((c) => {
      c.power();
      c.led('h1:D2', 3, 'green');
    }),
    code: `"""
Guess the number.
Type your guesses in the serial monitor and press Enter.
The green LED lights up when you get it right.
"""
import random
from machine import Pin

led = Pin(2, Pin.OUT)
secret = random.randint(1, 20)
tries = 0
print("I'm thinking of a number from 1 to 20.")

while True:
    text = input("Your guess: ")
    if not text.isdigit():
        print("Please type a whole number.")
        continue
    guess = int(text)
    tries += 1
    if guess < secret:
        print("Too low!")
    elif guess > secret:
        print("Too high!")
    else:
        print("Yes! It was", secret, "and you took", tries, "tries.")
        led.on()
        break
`,
  },
  {
    id: 'button',
    title: 'Push button',
    group: 'Basics',
    summary: 'Read a button on GPIO4 with the internal pull-up. Hold it down in 3D.',
    ...circuit((c) => {
      c.power();
      c.part('button', 'e10');
      c.wire('h1:D4', 'a10');
      c.wire('a12', c.rail('T-', 12), BLACK);
    }),
    code: `"""
Read a push button on GPIO4 with an internal pull-up.
Pressed = 0, released = 1. Click and hold the button on the breadboard.
"""
import machine
import time

button = machine.Pin(4, machine.Pin.IN, machine.Pin.PULL_UP)
led = machine.Pin(2, machine.Pin.OUT)

while True:
    if button.value() == 0:
        print("Button Pressed!")
        led.on()
    else:
        led.off()
    time.sleep(0.1)
`,
  },
  {
    id: 'irq',
    title: 'Button interrupt',
    group: 'Basics',
    summary: 'Pin.irq() runs a function the moment the button is pressed, to toggle an LED.',
    ...circuit((c) => {
      c.power();
      c.part('button', 'e10');
      c.wire('h1:D4', 'a10');
      c.wire('a12', c.rail('T-', 12), BLACK);
      c.led('h1:D2', 16, 'green');
    }),
    code: `"""
Toggle an LED with a button interrupt.
Instead of checking the button in a loop, Pin.irq() calls a function
the moment the button is pressed. Click the button on the breadboard.
"""
from machine import Pin
import time

led = Pin(2, Pin.OUT)
button = Pin(4, Pin.IN, Pin.PULL_UP)
presses = 0
last = 0

def pressed(pin):
    global presses, last
    now = time.ticks_ms()
    if time.ticks_diff(now, last) < 200:   # ignore the bounce of a single press
        return
    last = now
    presses += 1
    led.value(not led.value())
    print("Press", presses)

button.irq(trigger=Pin.IRQ_FALLING, handler=pressed)
print("Press the button. The main loop is free to do other work.")

while True:
    time.sleep(1)
`,
  },
  {
    id: 'pot',
    title: 'Potentiometer',
    group: 'Basics',
    summary: 'Turn the knob: GPIO34 reads 0–4095 and the OLED draws a bar.',
    ...circuit((c) => {
      // the module's board covers the top half; its pins are in row f, wired from below
      c.part('pot', 'f20', {pos: 0.4});
      c.wire('h1:GND', 'j20', BLACK);
      c.wire('h2:D34', 'j21');
      c.wire('h1:3V3', 'j22', RED);
    }),
    code: `"""
Read a potentiometer on GPIO34 (an ADC pin) and show it on the OLED.
Drag the knob on the breadboard to turn it.
"""
import machine
import time
${OLED_SETUP}

pot = machine.ADC(machine.Pin(34))
pot.atten(machine.ADC.ATTN_11DB)   # read the full 0-3.3 V range

while True:
    value = pot.read()             # 0 - 4095
    volts = value / 4095 * 3.3
    oled.fill(0)
    oled.text("Potentiometer", 0, 0)
    oled.text("raw  %d" % value, 0, 20)
    oled.text("volt %.2f V" % volts, 0, 32)
    oled.rect(0, 50, 128, 10, 1)
    oled.fill_rect(0, 50, int(value / 4095 * 128), 10, 1)
    oled.show()
    time.sleep(0.05)
`,
  },
  {
    id: 'servo',
    title: 'Servo sweep',
    group: 'Basics',
    summary: 'PWM at 50 Hz turns a servo from 0 to 180 degrees and back.',
    ...circuit((c) => {
      c.part('servo', 'j23');
      c.wire('h2:GND', 'f23', BLACK);
      c.wire('h2:VIN', 'f24', RED);
      c.wire('h2:D13', 'f25', '#ff9f0a');
    }),
    code: `"""
Sweep a servo from 0 to 180 degrees and back.
A servo reads the pulse width of a 50 Hz signal:
0.5 ms points it to 0 degrees and 2.5 ms to 180 degrees.
"""
from machine import Pin, PWM
import time

servo = PWM(Pin(13), freq=50)

def angle(deg):
    # out of 1023 at 50 Hz, duty 26 is a 0.5 ms pulse and duty 128 is 2.5 ms
    servo.duty(int(26 + deg / 180 * 102))

while True:
    for deg in range(0, 181, 10):
        angle(deg)
        time.sleep_ms(80)
    for deg in range(180, -1, -10):
        angle(deg)
        time.sleep_ms(80)
`,
  },
  {
    id: 'oled',
    title: 'Hello OLED',
    group: 'Basics',
    summary: 'Draw text and a bouncing ball on the built-in 0.96" OLED.',
    parts: [],
    wires: [],
    code: `"""
The OLED is already wired to the I2C pins: SDA = GPIO21, SCL = GPIO22.
"""
import time
${OLED_SETUP}

x, y, dx, dy = 10, 30, 3, 2
while True:
    oled.fill(0)
    oled.text("Hello, OBO!", 20, 4)
    oled.hline(0, 16, 128, 1)
    oled.fill_rect(x, y, 6, 6, 1)
    oled.show()
    x += dx
    y += dy
    if x <= 0 or x >= 122:
        dx = -dx
    if y <= 18 or y >= 58:
        dy = -dy
    time.sleep(0.03)
`,
  },
  {
    id: 'traffic',
    title: 'Traffic light',
    group: 'Projects',
    summary: 'Red, yellow and green LEDs on GPIO 25, 26 and 27.',
    ...circuit((c) => {
      c.power();
      c.led('h2:D25', 4, 'red');
      c.led('h2:D26', 12, 'yellow');
      c.led('h2:D27', 20, 'green');
    }),
    code: `"""
Traffic light: red -> green -> yellow -> red.
"""
from machine import Pin
import time

red = Pin(25, Pin.OUT)
yellow = Pin(26, Pin.OUT)
green = Pin(27, Pin.OUT)

def light(r, y, g, seconds):
    red.value(r)
    yellow.value(y)
    green.value(g)
    time.sleep(seconds)

while True:
    light(1, 0, 0, 3)   # stop
    light(1, 1, 0, 1)   # get ready
    light(0, 0, 1, 3)   # go
    light(0, 1, 0, 1)   # slow down
`,
  },
  {
    id: 'knight',
    title: 'Knight Rider',
    group: 'Projects',
    summary: 'Four LEDs chase back and forth on GPIO 12, 13, 14 and 15.',
    ...circuit((c) => {
      c.power();
      c.led('h2:D12', 1, 'red');
      c.led('h2:D13', 7, 'red');
      c.led('h2:D14', 13, 'red');
      c.led('h1:D15', 19, 'red');
    }),
    code: `"""
Knight Rider: an LED chase, forward and back.
"""
import machine
import time

leds = [machine.Pin(n, machine.Pin.OUT) for n in (12, 13, 14, 15)]
delay = 0.15

while True:
    for led in leds:
        led.on()
        time.sleep(delay)
        led.off()
    for led in reversed(leds):
        led.on()
        time.sleep(delay)
        led.off()
`,
  },
  {
    id: 'asyncio',
    title: 'Two tasks (asyncio)',
    group: 'Projects',
    summary: 'Two LEDs run their own rhythms side by side with asyncio tasks.',
    ...circuit((c) => {
      c.power();
      c.led('h1:D2', 3, 'red');
      c.led('h1:D15', 10, 'blue');
    }),
    code: `"""
Two jobs at once with asyncio.
Each task waits with await asyncio.sleep(), which lets the other one run.
"""
import asyncio
from machine import Pin

async def blink(pin, on_ms, off_ms):
    led = Pin(pin, Pin.OUT)
    while True:
        led.on()
        await asyncio.sleep_ms(on_ms)
        led.off()
        await asyncio.sleep_ms(off_ms)

async def count():
    n = 0
    while True:
        print("tick", n)
        n += 1
        await asyncio.sleep(1)

async def main():
    asyncio.create_task(blink(2, 200, 200))     # fast red
    asyncio.create_task(blink(15, 900, 300))    # slow blue
    await count()

asyncio.run(main())
`,
  },
  {
    id: 'rainbow',
    title: 'NeoPixel rainbow',
    group: 'Projects',
    summary: 'Eight RGB LEDs on one data pin (GPIO4) scroll through the rainbow.',
    ...circuit((c) => {
      c.power();
      c.part('neopixel', 'j18');
      c.wire('h2:VIN', 'f18', RED);
      c.wire('h1:D4', 'f19');
      c.wire('h2:GND', 'f20', BLACK);
    }),
    code: `"""
NeoPixel rainbow: 8 RGB LEDs that all listen on one data pin, GPIO4.
Set np[i] = (red, green, blue), then np.write() to send the colours.
"""
from machine import Pin
import neopixel
import time

np = neopixel.NeoPixel(Pin(4), 8)

def wheel(pos):
    # 0-255 around the colour wheel: red, then green, then blue, then back to red
    if pos < 85:
        return (255 - pos * 3, pos * 3, 0)
    if pos < 170:
        pos -= 85
        return (0, 255 - pos * 3, pos * 3)
    pos -= 170
    return (pos * 3, 0, 255 - pos * 3)

offset = 0
while True:
    for i in range(8):
        np[i] = wheel((i * 32 + offset) % 256)
    np.write()
    offset = (offset + 4) % 256
    time.sleep_ms(30)
`,
  },
  {
    id: 'weather',
    title: 'Weather station',
    group: 'Projects',
    summary: 'A DHT11 on GPIO4 measures temperature and humidity for the OLED.',
    ...circuit((c) => {
      c.power();
      c.part('dht', 'j18');
      c.wire('h1:3V3', 'f18', RED);
      c.wire('h1:D4', 'f19');
      c.wire('h2:GND', 'f20', BLACK);
    }),
    code: `"""
Weather station: read the DHT11 every 2 seconds and show it on the OLED.
Move the sliders above the sensor to change the weather.
"""
${OLED_SETUP}
import dht
import time

sensor = dht.DHT11(Pin(4))

while True:
    sensor.measure()
    t = sensor.temperature()
    h = sensor.humidity()
    print("Temperature:", t, "C   Humidity:", h, "%")
    oled.fill(0)
    oled.text("Weather", 36, 0)
    oled.text("Temp: %d C" % t, 0, 24)
    oled.text("Humidity: %d%%" % h, 0, 40)
    oled.show()
    time.sleep(2)
`,
  },
  {
    id: 'mood',
    title: 'Mood lamp',
    group: 'Projects',
    summary: 'Mix colours on an RGB LED with three PWM pins.',
    ...circuit((c) => {
      c.power();
      c.part('rgbled', 'e10');
      c.part('resistor', 'c10', {ohms: 220}, 2);
      c.part('resistor', 'b12', {ohms: 220});
      c.part('resistor', 'd13', {ohms: 220});
      c.wire('h2:D25', 'a6', RED);
      c.wire('h2:D26', 'a16', '#34c759');
      c.wire('h2:D27', 'a17', '#0a84ff');
      c.wire('a11', c.rail('T-', 11), BLACK);
    }),
    code: `"""
Mood lamp: an RGB LED slowly cycles through colours.
"""
from machine import Pin, PWM
import math
import time

red = PWM(Pin(25), freq=1000)
green = PWM(Pin(26), freq=1000)
blue = PWM(Pin(27), freq=1000)

t = 0
while True:
    red.duty(int((math.sin(t) + 1) * 511))
    green.duty(int((math.sin(t + 2.1) + 1) * 511))
    blue.duty(int((math.sin(t + 4.2) + 1) * 511))
    t += 0.05
    time.sleep(0.03)
`,
  },
  {
    id: 'melody',
    title: 'Buzzer melody',
    group: 'Projects',
    summary: 'Play notes with PWM on GPIO25 (turn your sound on).',
    ...circuit((c) => {
      c.power();
      c.part('buzzer', 'e15');
      c.wire('h2:D25', 'a15');
      c.wire('a18', c.rail('T-', 18), BLACK);
    }),
    code: `"""
Play a tune on the buzzer. The PWM frequency is the note.
"""
from machine import Pin, PWM
import time

buzzer = PWM(Pin(25), freq=440, duty=0)
C, D, E, F, G, A = 262, 294, 330, 349, 392, 440
song = [C, C, G, G, A, A, G, 0, F, F, E, E, D, D, C]

for note in song:
    if note:
        buzzer.freq(note)
        buzzer.duty(512)
    time.sleep(0.3)
    buzzer.duty(0)
    time.sleep(0.05)

print("Done!")
`,
  },
  {
    id: 'night',
    title: 'Night light',
    group: 'Projects',
    summary: 'An LDR on GPIO35 switches an LED on when it gets dark.',
    ...circuit((c) => {
      c.power(true);
      c.part('ldr', 'c3', {light: 0.8});
      c.part('resistor', 'd4', {ohms: 10000});
      c.wire(c.rail('T+', 3), 'a3', RED);
      c.wire('a4', 'h2:D35');
      c.wire('a8', c.rail('T-', 8), BLACK);
      c.led('h1:D2', 14, 'yellow');
    }),
    code: `"""
Night light: the light sensor and a 10 kΩ resistor make a voltage on GPIO35.
Dark = low reading. Use the light slider to make it night.
"""
import machine
import time

sensor = machine.ADC(machine.Pin(35))
sensor.atten(machine.ADC.ATTN_11DB)
lamp = machine.Pin(2, machine.Pin.OUT)

while True:
    light = sensor.read()
    print("light level:", light)
    lamp.value(1 if light < 1500 else 0)
    time.sleep(0.3)
`,
  },
  {
    id: 'solar-light',
    title: 'Solar light',
    group: 'Projects',
    summary: 'A solar cell lights an LED on its own, with no battery or board: hold the button.',
    ...circuit((c) => {
      c.part('solar', 'j20', {light: 0.8});
      c.part('button', 'e5');
      c.part('resistor', 'h7', {ohms: 220});
      c.part('led', 'i11', {color: 'yellow'});
      c.wire('f20', 'j5', RED);
      c.wire('j12', 'f21', BLACK);
    }),
    code: `"""
Solar light (Lighting Up a Community): the solar cell powers the LED by itself,
with no battery and no code. Hold the button to light it, then move the sun
slider on the panel and watch the LED dim as the light fades.
"""
print("This circuit runs on sunlight. Hold the button!")
`,
  },
  {
    id: 'solar-meter',
    title: 'Solar meter',
    group: 'Projects',
    summary: 'Two resistors halve the solar cell\'s voltage so GPIO35 can measure it.',
    ...circuit((c) => {
      c.part('solar', 'j20', {light: 0.8});
      c.part('resistor', 'd3', {ohms: 10000});
      c.part('resistor', 'c7', {ohms: 10000});
      c.wire('f20', 'a3', RED);
      c.wire('a7', 'h2:D35');
      c.wire('a11', 'h1:GND', BLACK);
      c.wire('f21', 'h2:GND', BLACK);
    }),
    code: `"""
Solar meter: the panel gives up to 6 V but an ESP32 pin only reads up to 3.3 V,
so two 10 kΩ resistors halve it first. Move the sun slider and watch the volts.
"""
import machine
import time

adc = machine.ADC(machine.Pin(35))
adc.atten(machine.ADC.ATTN_11DB)

while True:
    volts = adc.read() / 4095 * 3.3 * 2
    print("panel: %.2f V" % volts)
    time.sleep(0.5)
`,
  },
  {
    id: 'distance',
    title: 'Distance meter',
    group: 'Projects',
    summary: 'The HC-SR04 times an echo to measure distance, shown on the OLED.',
    ...circuit((c) => {
      c.part('ultrasonic', 'j8', {cm: 40});
      c.wire('h2:VIN', 'f8', RED);
      c.wire('h1:D5', 'f9');
      c.wire('h1:D18', 'f10', '#34c759');
      c.wire('h1:GND', 'f11', BLACK);
    }),
    code: `"""
Distance meter: the HC-SR04 sends a ping and times how long its echo takes.
Sound covers about 1 cm every 29 microseconds, there and back, so cm = time / 58.
Move the distance slider on the sensor to test it.
"""
from machine import Pin, time_pulse_us
import time
${OLED_SETUP}

trig = Pin(5, Pin.OUT)
echo = Pin(18, Pin.IN)

def distance_cm():
    trig.off()
    time.sleep_us(2)
    trig.on()
    time.sleep_us(10)
    trig.off()
    t = time_pulse_us(echo, 1, 30000)
    return t / 58 if t > 0 else -1

while True:
    d = distance_cm()
    print("Distance:", round(d, 1), "cm")
    oled.fill(0)
    oled.text("Distance", 32, 0)
    oled.text("%.1f cm" % d, 32, 24)
    oled.rect(0, 48, 128, 10, 1)
    oled.fill_rect(0, 48, int(max(0, min(d, 200)) / 200 * 128), 10, 1)
    oled.show()
    time.sleep(0.3)
`,
  },
  {
    id: 'ohm',
    title: "Ohm's law lab",
    group: 'Projects',
    summary: 'Measure an LED circuit with the multimeter and work out its current.',
    ...circuit((c) => {
      c.power();
      c.led('h1:D2', 3, 'red');
    }),
    code: `"""
Ohm's law lab with the multimeter (Tools at the bottom of the parts tray).
GPIO2 -> LED (e3, e4) -> 220 ohm resistor (d4 to d8) -> GND.

1. Press Run, so GPIO2 drives the LED with 3.3 V.
2. DC volts, red probe in c3 and black in c8: the whole circuit, just over 3 V
   (a little under 3.3 V, because the pin itself drops some voltage).
3. Red in c3, black in c4: the voltage the LED drops, about 2 V.
4. Red in c4, black in c8: the voltage across the resistor, about 1.2 V.
   Steps 3 and 4 add up to step 2.
5. Current = resistor voltage / 220, e.g. 1.16 V / 220 = 0.0053 A = 5.3 mA.
   The same current flows through the LED.
6. Press Stop, switch to ohms and measure c4 to c8: the resistor's 220 ohms.
"""
from machine import Pin
import time

led = Pin(2, Pin.OUT)
led.on()
print("GPIO2 is high. Measure the circuit with the multimeter.")

while True:
    time.sleep(1)
`,
  },
  {
    id: 'counter',
    title: 'Object counter',
    group: 'Projects',
    summary: 'An IR sensor on GPIO4 counts things passing it, like a conveyor belt.',
    ...circuit((c) => {
      c.power();
      c.led('h1:D2', 3, 'yellow');
      c.part('ir', 'j18');
      c.wire('h1:D4', 'f18');
      c.wire('h2:GND', 'f19', BLACK);
      c.wire('h1:3V3', 'f20', RED);
    }),
    code: `"""
Object counter with an FC-51 IR obstacle sensor on GPIO4.
Its OUT pin goes LOW when something is in front of it, and HIGH when it's clear.
Click "Clear" on the sensor to pass an object in front of it, then click again.
"""
${OLED_SETUP}
import time

sensor = Pin(4, Pin.IN)
led = Pin(2, Pin.OUT)
count = 0
was_near = False

while True:
    near = sensor.value() == 0      # LOW means an object is there
    led.value(near)
    if near and not was_near:       # count each object once, as it arrives
        count += 1
        print("Object", count)
    was_near = near
    oled.fill(0)
    oled.text("Objects counted", 4, 0)
    oled.text(str(count), 60, 28)
    oled.text("OBJECT" if near else "clear", 44, 52)
    oled.show()
    time.sleep(0.05)
`,
  },
  {
    id: 'smartbin',
    title: 'Smart bin',
    group: 'Projects',
    summary: 'Ultrasonic sensor opens a servo lid when a hand comes close.',
    ...circuit((c) => {
      c.part('ultrasonic', 'j8', {cm: 40});
      c.wire('h2:VIN', 'f8', RED);
      c.wire('h1:D5', 'f9');
      c.wire('h1:D18', 'f10', '#34c759');
      c.wire('h1:GND', 'f11', BLACK);
      c.part('servo', 'j23');
      c.wire('h2:GND', 'f23', BLACK);
      c.wire('bb:g8', 'bb:g24', RED);
      c.wire('h2:D13', 'f25', '#ff9f0a');
    }),
    code: `"""
Smart bin: measure distance with the HC-SR04 and open the lid (servo)
when something is closer than 15 cm. Move the distance slider to test it.
"""
from machine import Pin, PWM, time_pulse_us
import time
${OLED_SETUP}

trig = Pin(5, Pin.OUT)
echo = Pin(18, Pin.IN)
lid = PWM(Pin(13), freq=50)

def distance_cm():
    trig.off()
    time.sleep_us(2)
    trig.on()
    time.sleep_us(10)
    trig.off()
    t = time_pulse_us(echo, 1, 30000)
    return t / 58 if t > 0 else -1

def angle(deg):
    lid.duty(int(26 + deg / 180 * 102))

while True:
    d = distance_cm()
    open_lid = 0 < d < 15
    angle(110 if open_lid else 0)
    oled.fill(0)
    oled.text("Smart bin", 0, 0)
    oled.text("%d cm" % d, 0, 24)
    oled.text("OPEN" if open_lid else "closed", 0, 44)
    oled.show()
    time.sleep(0.2)
`,
  },
  {
    id: 'alarm',
    title: 'Motion alarm',
    group: 'Projects',
    summary: 'A PIR motion module on GPIO27 sounds the buzzer when it sees movement.',
    ...circuit((c) => {
      c.power();
      c.part('pir', 'f16');
      c.wire('h2:GND', 'j16', BLACK);
      c.wire('h2:D27', 'j17');
      c.wire('h2:VIN', 'j18', RED);
      c.part('buzzer', 'e26');
      c.wire('h2:D25', 'a26', '#0a84ff');
      c.wire('a29', c.rail('T-', 29), BLACK);
    }),
    code: `"""
Motion alarm: when the PIR sensor sees movement, beep.
Toggle "motion" on the sensor to walk past it.
"""
from machine import Pin, PWM
import time

pir = Pin(27, Pin.IN)
buzzer = PWM(Pin(25), freq=880, duty=0)

while True:
    if pir.value():
        print("Movement!")
        for _ in range(3):
            buzzer.duty(512)
            time.sleep(0.1)
            buzzer.duty(0)
            time.sleep(0.1)
    time.sleep(0.2)
`,
  },
];
