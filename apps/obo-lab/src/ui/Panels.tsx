import {useEffect, useRef, useState} from 'react';
import {GPIO_INFO} from '../board/layout';
import {LED_COLORS, PARTS, RESISTOR_VALUES, formatOhms, legLabel, legSockets, type LedColor, type Part, type PartType} from '../circuit/parts';
import {SOCKET_BY_ID} from '../circuit/sockets';
import {out} from '../sim/engine';
import {actions, useStore} from '../store';
import {ix} from '../scene/ix';
import {Icon, PART_ICONS} from './icons';

// ---------------------------------------------------------------------------------- parts tray

const WIRE_COLORS = ['auto', '#ff3b30', '#1c1c1e', '#ffcc00', '#34c759', '#0a84ff', '#ff9f0a', '#bf5af2', '#f2f2f7'];

const GROUPS: {title: string; parts: PartType[]}[] = [
  {title: 'Lights', parts: ['led', 'rgbled']},
  {title: 'Basics', parts: ['resistor', 'button', 'pot', 'buzzer']},
  {title: 'Sensors', parts: ['ldr', 'pir', 'ultrasonic']},
  {title: 'Movement', parts: ['servo']},
];

export function Tray() {
  const placing = useStore((s) => s.placing);
  const wireColor = useStore((s) => s.wireColor);
  const pick = (type: PartType) => {
    if (placing?.type === type) {
      useStore.setState({placing: null});
      ix.ghost = null;
      return;
    }
    useStore.setState({placing: {type, props: {}, rot: 0}, selection: null, wiringFrom: null});
  };
  let n = 0;
  return (
    <aside className="tray" aria-label="Parts">
      <div className="tray-scroll">
        {GROUPS.map((g) => (
          <section className="tray-group" key={g.title}>
            <h3 className="tray-title">{g.title}</h3>
            <div className="tray-grid">
              {g.parts.map((t) => (
                <button
                  key={t}
                  className={`tray-item ${placing?.type === t ? 'on' : ''}`}
                  style={{animationDelay: `${120 + n++ * 30}ms`}}
                  onPointerDown={(e) => {
                    if (e.button === 0) pick(t);
                  }}
                  title={PARTS[t].blurb}
                >
                  <span className="tray-icon">{PART_ICONS[t]}</span>
                  <span className="tray-label">{PARTS[t].name}</span>
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
      <section className="tray-group tray-wires">
        <h3 className="tray-title">Wire colour</h3>
        <div className="swatches" role="radiogroup" aria-label="Wire colour">
          {WIRE_COLORS.map((c) => (
            <button
              key={c}
              role="radio"
              aria-checked={wireColor === c}
              className={`swatch ${wireColor === c ? 'on' : ''} ${c === 'auto' ? 'auto' : ''}`}
              style={c === 'auto' ? undefined : {background: c}}
              onClick={() => useStore.setState({wireColor: c})}
              title={c === 'auto' ? 'Automatic: black for GND, red for power' : c}
            >
              {c === 'auto' ? 'A' : ''}
            </button>
          ))}
        </div>
      </section>
    </aside>
  );
}

// ---------------------------------------------------------------------------------- inspector

export function Inspector() {
  const sel = useStore((s) => s.selection);
  const part = useStore((s) => (s.selection?.kind === 'part' ? s.parts.find((p) => p.id === s.selection!.id) : undefined));
  const wire = useStore((s) => (s.selection?.kind === 'wire' ? s.wires.find((w) => w.id === s.selection!.id) : undefined));
  const placing = useStore((s) => s.placing);
  const wiring = useStore((s) => s.wiringFrom);

  if (placing)
    return (
      <div className="hint" key="placing">
        <span className="kbd">Click</span> a spot on the breadboard to drop the {PARTS[placing.type].name.toLowerCase()} · <span className="kbd">R</span> rotate ·{' '}
        <span className="kbd">Esc</span> cancel
      </div>
    );
  if (wiring)
    return (
      <div className="hint" key="wiring">
        Now click the hole where the wire should end · <span className="kbd">Esc</span> cancel
      </div>
    );
  if (!sel || (!part && !wire))
    return (
      <div className="hint" key="idle">
        {Icon.wire} Click any hole to start a wire · pick a part on the left · drag to orbit, scroll to zoom
      </div>
    );

  if (wire) {
    const a = SOCKET_BY_ID.get(wire.a)!;
    const b = SOCKET_BY_ID.get(wire.b)!;
    return (
      <div className="inspector" key={wire.id}>
        <div className="insp-title">
          Wire <span className="muted">{a.label} → {b.label}</span>
        </div>
        <div className="swatches">
          {WIRE_COLORS.slice(1).map((c) => (
            <button key={c} className={`swatch ${wire.color === c ? 'on' : ''}`} style={{background: c}} onClick={() => actions.setWireColor(wire.id, c)} aria-label={`Colour ${c}`} />
          ))}
        </div>
        <button className="icon-btn danger" onClick={() => actions.remove(sel)} title="Delete (Del)">
          {Icon.trash}
        </button>
      </div>
    );
  }

  const def = PARTS[part!.type];
  const p = part!;
  return (
    <div className="inspector" key={p.id}>
      <div className="insp-icon">{PART_ICONS[p.type]}</div>
      <div className="insp-body">
        <div className="insp-title">{def.name}</div>
        <div className="insp-blurb">{def.blurb}</div>
        <LegList part={p} />
      </div>
      {p.type === 'led' && (
        <div className="chips">
          {(Object.keys(LED_COLORS) as LedColor[]).map((c) => (
            <button
              key={c}
              className={`swatch ${p.props.color === c ? 'on' : ''}`}
              style={{background: LED_COLORS[c].hex}}
              onClick={() => actions.setProps(p.id, {color: c})}
              aria-label={c}
            />
          ))}
        </div>
      )}
      {p.type === 'resistor' && (
        <div className="chips">
          {RESISTOR_VALUES.map((r) => (
            <button key={r} className={`chip ${p.props.ohms === r ? 'on' : ''}`} onClick={() => actions.setProps(p.id, {ohms: r})}>
              {formatOhms(r)}
            </button>
          ))}
        </div>
      )}
      {p.type === 'pot' && (
        <label className="slider">
          <span>Knob</span>
          <input type="range" min={0} max={1} step={0.01} value={p.props.pos ?? 0.5} onChange={(e) => actions.setProps(p.id, {pos: +e.target.value}, false)} />
        </label>
      )}
      {p.type === 'ldr' && (
        <label className="slider">
          <span>Light</span>
          <input type="range" min={0} max={1} step={0.01} value={p.props.light ?? 0.5} onChange={(e) => actions.setProps(p.id, {light: +e.target.value}, false)} />
        </label>
      )}
      {p.type === 'ultrasonic' && (
        <label className="slider">
          <span>{Math.round(p.props.cm ?? 30)} cm</span>
          <input type="range" min={2} max={200} value={p.props.cm ?? 30} onChange={(e) => actions.setProps(p.id, {cm: +e.target.value}, false)} />
        </label>
      )}
      <div className="insp-actions">
        <button className="icon-btn" onClick={() => actions.rotatePart(p.id)} title="Rotate (R)">
          {Icon.rotate}
        </button>
        <button className="icon-btn danger" onClick={() => actions.remove(sel)} title="Delete (Del)">
          {Icon.trash}
        </button>
      </div>
    </div>
  );
}

/** which hole each leg is in: "+ long leg → e10" */
function LegList({part}: {part: Part}) {
  const socks = legSockets(part);
  return (
    <div className="insp-legs">
      {PARTS[part.type].legs.map((l, i) => {
        const {text, sign} = legLabel(part.type, l.name);
        return (
          <span key={l.name} className={`insp-leg ${sign === '+' ? 'plus' : sign === '-' ? 'minus' : ''}`}>
            {text} <b>{socks[i]?.label ?? 'not in a hole'}</b>
          </span>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------------- hover tooltip

export function SocketTooltip() {
  const hover = useStore((s) => s.hoverSocket);
  const placing = useStore((s) => s.placing);
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      if (el.current) el.current.style.transform = `translate(${ix.client.x + 14}px, ${ix.client.y + 16}px)`;
      raf = requestAnimationFrame(tick);
    };
    if (hover) raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [hover]);
  if (!hover || placing) return null;
  const s = SOCKET_BY_ID.get(hover)!;
  const g = /^GPIO(\d+)$/.exec(s.bus);
  const v = out.result?.volts(s.bus);
  let title = s.label;
  let sub = '';
  if (s.kind === 'header') {
    if (g) {
      title = `${s.label} · GPIO${g[1]}`;
      sub = GPIO_INFO[+g[1]] ?? '';
    } else sub = s.label === 'VIN' ? '5 V from USB' : s.label === '3V3' ? '3.3 V power' : s.label === 'GND' ? 'ground (0 V)' : 'reset (enable)';
  } else if (s.kind === 'hole') {
    title = `Row ${s.label[0]}, column ${s.label.slice(1)}`;
    sub = 'connected to the 4 holes in its column half';
  } else {
    sub = 'every hole along this rail is connected';
  }
  return (
    <div className="tip" ref={el}>
      <strong>{title}</strong>
      {sub && <span>{sub}</span>}
      {v != null && Math.abs(v) > 0.005 && <em>{v.toFixed(2)} V</em>}
    </div>
  );
}

// ---------------------------------------------------------------------------------- warnings + toast

export function Warnings() {
  const warnings = useStore((s) => s.warnings);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const shown = warnings.filter((w) => !hidden.has(w.key)).slice(0, 3);
  return (
    <div className="warnings" aria-live="polite">
      {shown.map((w) => (
        <div key={w.key} className={`warn warn-${w.level}`} onClick={() => w.partId && useStore.setState({selection: {kind: 'part', id: w.partId}})}>
          <span className="warn-dot" />
          <span>{w.text}</span>
          <button
            className="warn-x"
            aria-label="Dismiss"
            onClick={(e) => {
              e.stopPropagation();
              setHidden(new Set(hidden).add(w.key));
            }}
          >
            {Icon.close}
          </button>
        </div>
      ))}
    </div>
  );
}

export function Toast() {
  const toast = useStore((s) => s.toast);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!toast) return;
    setVisible(true);
    const t = setTimeout(() => setVisible(false), 2400);
    return () => clearTimeout(t);
  }, [toast]);
  if (!toast) return null;
  return (
    <div className={`toast ${visible ? 'in' : ''}`} role="status">
      {toast.text}
    </div>
  );
}

// ---------------------------------------------------------------------------------- console

export function Console() {
  const lines = useStore((s) => s.console);
  const [open, setOpen] = useState(true);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [lines, open]);
  return (
    <section className={`console ${open ? 'open' : ''}`}>
      <div className="console-head">
        <button className="console-toggle" onClick={() => setOpen(!open)} aria-expanded={open}>
          <span className="chev" />
          <span>Serial monitor</span>
        </button>
        <span className="muted">{lines.length ? `${lines.length} lines` : ''}</span>
        <button className="console-clear" onClick={() => useStore.setState({console: []})} disabled={!lines.length}>
          Clear
        </button>
      </div>
      <div className="console-body" ref={box}>
        {lines.length === 0 && <div className="muted">Output from print() shows up here.</div>}
        {lines.map((l, i) => (
          <div key={i} className={`ln ln-${l.kind}`}>
            {l.text}
          </div>
        ))}
      </div>
    </section>
  );
}
