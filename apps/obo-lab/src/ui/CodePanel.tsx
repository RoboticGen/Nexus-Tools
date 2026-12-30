// The MicroPython editor, with the lines the program is on or failed at, breakpoints, and suggestions
// for the OBO PLAY API so students discover Pin, PWM, ADC and the OLED methods.

import {MonacoCodeEditor, type Suggestion} from '@nexus-tools/monaco-editor';

import {debug} from '../sim/engine';
import {useStore} from '../store';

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

export function CodePanel() {
  const code = useStore((s) => s.code);
  const dark = useStore((s) => s.theme === 'dark');
  const breakpoints = useStore((s) => s.breakpoints);
  const running = useStore((s) => s.currentLine);
  const paused = useStore((s) => s.paused?.line);
  const error = useStore((s) => s.errorLine);
  return (
    <div className="editor">
      <MonacoCodeEditor
        code={code}
        onChange={(code) => useStore.setState({code, errorLine: null})}
        theme={dark ? 'vs-dark' : 'vs-light'}
        showMinimap={false}
        lines={{running, paused, error}}
        breakpoints={breakpoints}
        onToggleBreakpoint={debug.toggleBreakpoint}
        suggestions={SUGGESTIONS}
      />
    </div>
  );
}

/** step / continue / pause, and the program's variables while it is stopped */
export function DebugBar() {
  const run = useStore((s) => s.run);
  const paused = useStore((s) => s.paused);
  const bps = useStore((s) => s.breakpoints.length);
  const running = run === 'running' || run === 'booting';
  return (
    <div className={`debugbar ${paused ? 'is-paused' : ''}`}>
      <div className="debug-actions">
        {paused ? (
          <>
            <button className="dbg-btn primary" onClick={debug.continue} title="Continue (F8)">
              ▶ Continue
            </button>
            <button className="dbg-btn" onClick={debug.step} title="Run one line (F10)">
              ⤵ Step
            </button>
            <span className="dbg-status">Stopped on line {paused.line}</span>
          </>
        ) : (
          <>
            <button className="dbg-btn" onClick={debug.step} title="Run one line at a time (F10)">
              ⤵ Step
            </button>
            {running && (
              <button className="dbg-btn" onClick={debug.pause} title="Stop at the next line (F8)">
                ⏸ Pause
              </button>
            )}
            <span className="dbg-status muted">{bps ? `${bps} breakpoint${bps > 1 ? 's' : ''}` : 'Click left of a line number to add a breakpoint'}</span>
          </>
        )}
      </div>
      {paused && (
        <div className="vars" role="table" aria-label="Variables">
          {paused.vars.length === 0 && <div className="muted">No variables yet.</div>}
          {paused.vars.map(([k, v]) => (
            <div className="var" role="row" key={k}>
              <span className="var-k">{k}</span>
              <span className="var-v">{v}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
