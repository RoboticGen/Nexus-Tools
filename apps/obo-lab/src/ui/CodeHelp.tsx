// What the code editor knows about a program: the lines it is on or failed at, breakpoints, and
// suggestions for the OBO PLAY API so students discover Pin, PWM, ADC and the OLED methods.

import {Button} from '@nexus-tools/design-system/components/ui/button';
import {Pause, Play, StepForward} from 'lucide-react';

import {debug} from '../sim/engine';
import {useStore} from '../store';

import type {ProgramHelp, Suggestion} from '@nexus-tools/monaco-editor';

const SUGGESTIONS: Suggestion[] = [
  {label: 'machine', kind: 'module', info: 'ESP32 hardware: Pin, PWM, ADC, SoftI2C'},
  {label: 'Pin', kind: 'class', info: 'Pin(n, Pin.OUT) or Pin(n, Pin.IN, Pin.PULL_UP)'},
  {label: 'Pin.OUT', kind: 'constant', info: 'output mode'},
  {label: 'Pin.IN', kind: 'constant', info: 'input mode'},
  {label: 'Pin.PULL_UP', kind: 'constant', info: 'internal pull-up resistor'},
  {label: 'Pin.PULL_DOWN', kind: 'constant', info: 'internal pull-down resistor'},
  {label: 'PWM', kind: 'class', info: 'PWM(Pin(n), freq=1000, duty=512)'},
  {label: 'ADC', kind: 'class', info: 'ADC(Pin(34)) reads 0-4095'},
  {label: 'ADC.ATTN_11DB', kind: 'constant', info: 'read the full 0-3.3 V range'},
  {label: 'SoftI2C', kind: 'class', info: 'SoftI2C(scl=Pin(22), sda=Pin(21))'},
  {label: 'time_pulse_us', kind: 'function', info: 'time_pulse_us(pin, 1, 30000): length of a pulse in µs'},
  {label: 'OLED', kind: 'constant', info: 'the kit’s screen, ready to use: OLED.text("hi", 0, 0), then OLED.show()'},
  {label: 'ssd1306', kind: 'module', info: 'OLED driver'},
  {label: 'SSD1306_I2C', kind: 'class', info: 'ssd1306.SSD1306_I2C(128, 64, i2c)'},
  {label: 'sleep', kind: 'function', info: 'time.sleep(seconds)'},
  {label: 'sleep_ms', kind: 'function', info: 'time.sleep_ms(milliseconds)'},
  {label: 'ticks_ms', kind: 'function', info: 'time.ticks_ms(): milliseconds since start'},
  {label: 'value', kind: 'method', info: 'pin.value() reads, pin.value(1) writes'},
  {label: 'duty', kind: 'method', info: 'pwm.duty(0-1023)'},
  {label: 'freq', kind: 'method', info: 'pwm.freq(hz)'},
  {label: 'read', kind: 'method', info: 'adc.read(): 0-4095'},
  {label: 'text', kind: 'method', info: 'oled.text("hi", x, y)'},
  {label: 'fill', kind: 'method', info: 'oled.fill(0) clears the screen'},
  {label: 'show', kind: 'method', info: 'oled.show() sends the picture to the OLED'},
  {label: 'fill_rect', kind: 'method', info: 'oled.fill_rect(x, y, w, h, 1)'},
  {label: 'rect', kind: 'method', info: 'oled.rect(x, y, w, h, 1)'},
  {label: 'hline', kind: 'method', info: 'oled.hline(x, y, w, 1)'},
  {label: 'pixel', kind: 'method', info: 'oled.pixel(x, y, 1)'},
];

export function useCodeHelp(): ProgramHelp {
  const breakpoints = useStore((s) => s.breakpoints);
  const running = useStore((s) => s.currentLine);
  const paused = useStore((s) => s.paused?.line);
  const error = useStore((s) => s.errorLine);
  // the lines belong to the code that was run, not to one edited or opened since
  const ran = useStore((s) => s.code === s.ranCode);
  return {lines: ran ? {running, paused, error} : undefined, breakpoints, onToggleBreakpoint: debug.toggleBreakpoint, suggestions: SUGGESTIONS};
}

/** step / continue / pause, and what every variable holds while the program is stopped */
export function DebugBar() {
  const running = useStore((s) => s.run === 'running' || s.run === 'booting');
  const paused = useStore((s) => s.paused);
  const count = useStore((s) => s.breakpoints.length);
  return (
    <div className={`border-t ${paused ? 'bg-brand-gold/20' : ''}`}>
      <div className="flex items-center gap-1.5 px-2 py-1.5">
        {paused && (
          <Button size="xs" variant="secondary" onClick={debug.continue} title="Continue (F8)">
            <Play aria-hidden="true" />
            Continue
          </Button>
        )}
        <Button size="xs" variant="outline" onClick={debug.step} title={paused ? 'Run one line (F10)' : 'Run one line at a time (F10)'}>
          <StepForward aria-hidden="true" />
          Step
        </Button>
        {running && !paused && (
          <Button size="xs" variant="outline" onClick={debug.pause} title="Stop at the next line (F8)">
            <Pause aria-hidden="true" />
            Pause
          </Button>
        )}
        <span className={`truncate text-xs ${paused ? 'font-medium' : 'text-muted-foreground'}`}>
          {paused ? `Stopped on line ${paused.line}` : count ? `${count} breakpoint${count > 1 ? 's' : ''}` : 'Click left of a line number to add a breakpoint'}
        </span>
      </div>
      {paused && (
        <dl className="scrollbar-thin grid max-h-36 grid-cols-[minmax(70px,34%)_1fr] gap-x-2.5 gap-y-1 overflow-y-auto px-3 pb-2 font-mono text-xs" aria-label="Variables">
          {paused.vars.length === 0 && <div className="text-muted-foreground col-span-2">No variables yet.</div>}
          {paused.vars.map(([name, value]) => (
            <div className="contents" key={name}>
              <dt className="truncate font-semibold">{name}</dt>
              <dd className="text-tone-success-contrast break-all">{value}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}
