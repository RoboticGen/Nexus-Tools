// MicroPython editor (CodeMirror 6) with the running line and the error line highlighted, plus
// completions for the OBO PLAY API so students discover Pin, PWM, ADC and the OLED methods.

import {autocompletion, completeFromList, type Completion} from '@codemirror/autocomplete';
import {python} from '@codemirror/lang-python';
import {HighlightStyle, syntaxHighlighting} from '@codemirror/language';
import {EditorState, RangeSet, StateEffect, StateField, type Extension} from '@codemirror/state';
import {Decoration, EditorView, GutterMarker, gutter, keymap, type DecorationSet} from '@codemirror/view';
import {tags as t} from '@lezer/highlight';
import {basicSetup} from 'codemirror';
import {useEffect, useRef} from 'react';

import {debug, run} from '../sim/engine';
import {useStore} from '../store';

const setLines = StateEffect.define<{current: number | null; error: number | null; paused: boolean}>();
const setBreaks = StateEffect.define<number[]>();

class BreakMarker extends GutterMarker {
  toDOM() {
    const d = document.createElement('span');
    d.className = 'cm-bp';
    return d;
  }
}
const breakMarker = new BreakMarker();

const breakField = StateField.define<number[]>({
  create: () => useStore.getState().breakpoints,
  update(v, tr) {
    for (const e of tr.effects) if (e.is(setBreaks)) return e.value;
    return v;
  },
});

/** click in this gutter to stop the program at that line */
const breakGutter = gutter({
  class: 'cm-bp-gutter',
  markers: (view) => {
    const lines = view.state.field(breakField);
    const doc = view.state.doc;
    return RangeSet.of(lines.filter((l) => l <= doc.lines).map((l) => breakMarker.range(doc.line(l).from)));
  },
  initialSpacer: () => breakMarker,
  domEventHandlers: {
    mousedown(view, block) {
      debug.toggleBreakpoint(view.state.doc.lineAt(block.from).number);
      return true;
    },
  },
});

/** syntax colours from CSS variables, so the editor follows light and dark mode */
const highlight = HighlightStyle.define([
  {tag: [t.keyword, t.controlKeyword, t.definitionKeyword, t.moduleKeyword, t.operatorKeyword], color: 'var(--syn-keyword)', fontWeight: '600'},
  {tag: [t.string, t.special(t.string)], color: 'var(--syn-string)'},
  {tag: [t.number, t.bool, t.null], color: 'var(--syn-number)'},
  {tag: [t.comment, t.lineComment], color: 'var(--syn-comment)', fontStyle: 'italic'},
  {tag: [t.function(t.variableName), t.function(t.propertyName)], color: 'var(--syn-function)'},
  {tag: [t.definition(t.variableName), t.className], color: 'var(--syn-def)'},
  {tag: [t.propertyName], color: 'var(--syn-prop)'},
  {tag: [t.operator, t.punctuation, t.bracket], color: 'var(--syn-punct)'},
]);

const lineField = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(deco, tr) {
    for (const e of tr.effects) {
      if (!e.is(setLines)) continue;
      const out = [];
      const doc = tr.state.doc;
      const {current, error, paused} = e.value;
      if (error && error <= doc.lines) out.push(Decoration.line({class: 'cm-error-line'}).range(doc.line(error).from));
      if (current && current <= doc.lines && current !== error) out.push(Decoration.line({class: paused ? 'cm-pause-line' : 'cm-run-line'}).range(doc.line(current).from));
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
  '&': {height: '100%', fontSize: '13.5px', background: 'transparent', color: 'var(--text)'},
  '.cm-scroller': {fontFamily: '"JetBrains Mono Variable", ui-monospace, SFMono-Regular, Menlo, monospace', lineHeight: '1.65'},
  '.cm-gutters': {background: 'transparent', border: 'none', color: 'var(--gutter)'},
  '.cm-activeLineGutter': {background: 'transparent', color: 'var(--heading)'},
  '.cm-activeLine': {background: 'var(--active-line)'},
  '.cm-content': {caretColor: 'var(--cyan)'},
  '.cm-cursor': {borderLeftColor: 'var(--cyan)'},
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground': {background: 'rgba(33,156,188,0.24) !important'},
  '.cm-run-line': {background: 'rgba(33,156,188,0.16)', boxShadow: 'inset 3px 0 0 #219cbc', transition: 'background 160ms'},
  '.cm-pause-line': {background: 'rgba(253,183,19,0.22)', boxShadow: 'inset 3px 0 0 #fdb713'},
  '.cm-error-line': {background: 'rgba(255,69,58,0.14)', boxShadow: 'inset 3px 0 0 #ff453a'},
  '.cm-tooltip': {background: 'var(--surface)', color: 'var(--text)', border: '1px solid var(--hair)'},
  '.cm-tooltip-autocomplete': {borderRadius: '10px', overflow: 'hidden'},
  '.cm-tooltip-autocomplete ul li[aria-selected]': {background: 'var(--cyan)', color: '#fff'},
  '.cm-bp-gutter': {width: '16px', cursor: 'pointer'},
  '.cm-bp-gutter .cm-gutterElement': {display: 'flex', alignItems: 'center', justifyContent: 'center'},
  '.cm-foldGutter': {color: 'var(--gutter)'},
});

export function CodePanel() {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);

  useEffect(() => {
    const ext: Extension[] = [
      breakField,
      breakGutter,
      basicSetup,
      python(),
      syntaxHighlighting(highlight),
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
      if (s.breakpoints !== p.breakpoints) v.dispatch({effects: setBreaks.of(s.breakpoints)});
      if (s.currentLine !== p.currentLine || s.errorLine !== p.errorLine || s.paused !== p.paused) {
        v.dispatch({effects: setLines.of({current: s.currentLine, error: s.errorLine, paused: !!s.paused})});
        if (s.paused && s.paused.line <= v.state.doc.lines) v.dispatch({effects: EditorView.scrollIntoView(v.state.doc.line(s.paused.line).from, {y: 'nearest'})});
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
