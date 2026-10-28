// MicroPython editor (CodeMirror 6) with the running line and the error line highlighted, plus
// completions for the OBO PLAY API so students discover Pin, PWM, ADC and the OLED methods.

import {autocompletion, completeFromList, type Completion} from '@codemirror/autocomplete';
import {python} from '@codemirror/lang-python';
import {EditorState, StateEffect, StateField, type Extension} from '@codemirror/state';
import {Decoration, EditorView, keymap, type DecorationSet} from '@codemirror/view';
import {basicSetup} from 'codemirror';
import {useEffect, useRef} from 'react';
import {run} from '../sim/engine';
import {useStore} from '../store';

const setLines = StateEffect.define<{current: number | null; error: number | null}>();

const lineField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(deco, tr) {
    for (const e of tr.effects) {
      if (!e.is(setLines)) continue;
      const out = [];
      const doc = tr.state.doc;
      const {current, error} = e.value;
      if (error && error <= doc.lines) out.push(Decoration.line({class: 'cm-error-line'}).range(doc.line(error).from));
      if (current && current <= doc.lines && current !== error) out.push(Decoration.line({class: 'cm-run-line'}).range(doc.line(current).from));
      return Decoration.set(out.sort((a, b) => a.from - b.from));
    }
    return tr.docChanged ? deco.map(tr.changes) : deco;
  },
  provide: (f) => EditorView.decorations.from(f),
});

const api = (label: string, type: Completion['type'], info: string, apply?: string): Completion => ({label, type, info, apply});
const COMPLETIONS: Completion[] = [
  api('machine', 'namespace', 'ESP32 hardware: Pin, PWM, ADC, SoftI2C'),
  api('Pin', 'class', 'Pin(n, Pin.OUT) or Pin(n, Pin.IN, Pin.PULL_UP)'),
  api('Pin.OUT', 'constant', 'output mode'),
  api('Pin.IN', 'constant', 'input mode'),
  api('Pin.PULL_UP', 'constant', 'internal pull-up resistor'),
  api('Pin.PULL_DOWN', 'constant', 'internal pull-down resistor'),
  api('PWM', 'class', 'PWM(Pin(n), freq=1000, duty=512)'),
  api('ADC', 'class', 'ADC(Pin(34)) reads 0-4095'),
  api('ADC.ATTN_11DB', 'constant', 'read the full 0-3.3 V range'),
  api('SoftI2C', 'class', 'SoftI2C(scl=Pin(22), sda=Pin(21))'),
  api('time_pulse_us', 'function', 'time_pulse_us(pin, 1, 30000): length of a pulse in µs'),
  api('ssd1306', 'namespace', 'OLED driver'),
  api('SSD1306_I2C', 'class', 'ssd1306.SSD1306_I2C(128, 64, i2c)'),
  api('sleep', 'function', 'time.sleep(seconds)'),
  api('sleep_ms', 'function', 'time.sleep_ms(milliseconds)'),
  api('ticks_ms', 'function', 'time.ticks_ms(): milliseconds since start'),
  api('value', 'method', 'pin.value() reads, pin.value(1) writes'),
  api('duty', 'method', 'pwm.duty(0-1023)'),
  api('freq', 'method', 'pwm.freq(hz)'),
  api('read', 'method', 'adc.read(): 0-4095'),
  api('text', 'method', 'oled.text("hi", x, y)'),
  api('fill', 'method', 'oled.fill(0) clears the screen'),
  api('show', 'method', 'oled.show() sends the picture to the OLED'),
  api('fill_rect', 'method', 'oled.fill_rect(x, y, w, h, 1)'),
  api('rect', 'method', 'oled.rect(x, y, w, h, 1)'),
  api('hline', 'method', 'oled.hline(x, y, w, 1)'),
  api('pixel', 'method', 'oled.pixel(x, y, 1)'),
];

const theme = EditorView.theme({
  '&': {height: '100%', fontSize: '13.5px', background: 'transparent'},
  '.cm-scroller': {fontFamily: '"JetBrains Mono Variable", ui-monospace, SFMono-Regular, Menlo, monospace', lineHeight: '1.65'},
  '.cm-gutters': {background: 'transparent', border: 'none', color: '#a3b1bd'},
  '.cm-activeLineGutter': {background: 'transparent', color: '#022f49'},
  '.cm-activeLine': {background: 'rgba(33,156,188,0.05)'},
  '.cm-content': {caretColor: '#219cbc'},
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground': {background: 'rgba(33,156,188,0.18) !important'},
  '.cm-run-line': {background: 'rgba(33,156,188,0.16)', boxShadow: 'inset 3px 0 0 #219cbc', transition: 'background 160ms'},
  '.cm-error-line': {background: 'rgba(255,69,58,0.12)', boxShadow: 'inset 3px 0 0 #ff453a'},
  '.cm-tooltip-autocomplete': {borderRadius: '10px', border: '1px solid #d8e0e6', overflow: 'hidden'},
});

export function CodePanel() {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);

  useEffect(() => {
    const ext: Extension[] = [
      basicSetup,
      python(),
      autocompletion({override: [completeFromList(COMPLETIONS)], activateOnTyping: true}),
      lineField,
      theme,
      keymap.of([
        {
          key: 'Mod-Enter',
          run: () => {
            run();
            return true;
          },
        },
      ]),
      EditorView.updateListener.of((u) => {
        if (u.docChanged) useStore.setState({code: u.state.doc.toString(), errorLine: null});
      }),
    ];
    view.current = new EditorView({state: EditorState.create({doc: useStore.getState().code, extensions: ext}), parent: host.current!});
    // keep the editor in sync when an example or a file is loaded
    const unsub = useStore.subscribe((s, p) => {
      const v = view.current!;
      if (s.code !== p.code && s.code !== v.state.doc.toString()) v.dispatch({changes: {from: 0, to: v.state.doc.length, insert: s.code}});
      if (s.currentLine !== p.currentLine || s.errorLine !== p.errorLine) {
        v.dispatch({effects: setLines.of({current: s.currentLine, error: s.errorLine})});
        if (s.errorLine && s.errorLine <= v.state.doc.lines) v.dispatch({effects: EditorView.scrollIntoView(v.state.doc.line(s.errorLine).from, {y: 'center'})});
      }
    });
    return () => {
      unsub();
      view.current?.destroy();
    };
  }, []);

  return <div className="editor" ref={host} />;
}
