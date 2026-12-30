import {Fragment, useEffect, useMemo, useRef, useState} from 'react';
import {useStore as useZustand} from 'zustand';

import {BATTERY_ICON, Icon, METER_ICON, PART_ICONS} from './icons';
import {GPIO_INFO} from '../board/layout';
import {BOARD_SPECS, type BoardSize} from '../circuit/boards';
import {BEEP_OHMS, measureOhms, measureVolts, type MeterMode} from '../circuit/meter';
import {DHT_RANGE, LED_COLORS, NEOPIXEL_SIZES, PARTS, RESISTOR_VALUES, TRAY_GROUPS, formatDht, formatOhms, legLabel, legSockets, pixelCount, type LedColor, type NeopixelSize, type Part, type PartProps, type PartType} from '../circuit/parts';
import {boardRails, packVolts, type Battery} from '../circuit/power';
import {SOCKET_BY_ID} from '../circuit/sockets';
import {ix} from '../scene/ix';
import {beep, out, sendInput} from '../sim/engine';
import {actions, toast, useStore, type State} from '../store';

// ---------------------------------------------------------------------------------- parts tray

const WIRE_COLORS = ['auto', '#ff3b30', '#1c1c1e', '#ffcc00', '#34c759', '#0a84ff', '#ff9f0a', '#bf5af2', '#f2f2f7'];

/** a breadboard in the tray: wider for bigger boards */
function BoardIcon({size}: {size: BoardSize}) {
  const w = size === 'mini' ? 16 : size === 'half' ? 24 : 30;
  const x = (34 - w) / 2;
  const cols = size === 'mini' ? 4 : size === 'half' ? 6 : 8;
  return (
    <svg width={34} height={34} viewBox="0 0 34 34" aria-hidden>
      <rect x={x} y={8} width={w} height={18} rx={2} fill="#f1f1ec" stroke="#c9ccd1" />
      {size !== 'mini' && (
        <>
          <path d={`M${x + 2} 10.5h${w - 4}`} stroke="#e5322d" strokeWidth="1" />
          <path d={`M${x + 2} 23.5h${w - 4}`} stroke="#2f7dff" strokeWidth="1" />
        </>
      )}
      <path d={`M${x} 17h${w}`} stroke="#d9dad4" strokeWidth="1.4" />
      {Array.from({length: cols}, (_, i) => (
        <g key={i} fill="#3a3d42">
          <rect x={x + 2 + (i * (w - 4)) / cols} y={13} width={1.3} height={1.3} />
          <rect x={x + 2 + (i * (w - 4)) / cols} y={19.5} width={1.3} height={1.3} />
        </g>
      ))}
    </svg>
  );
}

const BOARD_ITEMS: {size: BoardSize; label: string}[] = [
  {size: 'mini', label: 'Mini'},
  {size: 'half', label: 'Half'},
  {size: 'full', label: 'Full'},
];

/** take a breadboard from the tray, or put it back */
function pickBoard(size: BoardSize) {
  ix.ghost = null;
  ix.boardGhost = null;
  useStore.setState((s) => ({placingBoard: s.placingBoard === size ? null : size, placing: null, selection: null, wiringFrom: null, meter: null}));
}

/** take a part from the tray, or put it back */
function pick(type: PartType) {
  if (useStore.getState().placing?.type === type) {
    useStore.setState({placing: null});
    ix.ghost = null;
    return;
  }
  ix.boardGhost = null;
  useStore.setState({placing: {type, props: {}, rot: 0}, placingBoard: null, selection: null, wiringFrom: null, meter: null});
}

export function Tray() {
  const placing = useStore((s) => s.placing);
  const wireColor = useStore((s) => s.wireColor);
  const battery = useStore((s) => s.battery);
  const placingBoard = useStore((s) => s.placingBoard);
  const [open, setOpen] = useState(true);
  const meterOn = useStore((s) => !!s.meter);
  let order = 0;
  if (!open)
    return (
      <button className="tray-open" onClick={() => setOpen(true)} title="Show parts">
        {PART_ICONS.led}
        Parts
      </button>
    );
  return (
    <aside
      className="tray"
      aria-label="Parts"
      onWheel={(e) => {
        // laid out as a strip on narrow screens: let a plain mouse wheel move it sideways
        const el = e.currentTarget;
        const strip = el.scrollWidth > el.clientWidth && el.scrollHeight <= el.clientHeight;
        if (!strip || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
        // Firefox counts wheel steps in lines or pages, not pixels
        el.scrollLeft += e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? el.clientWidth : 1);
      }}
    >
      <div className="tray-head">
        <span className="tray-title">Parts</span>
        <button className="icon-btn tray-hide" onClick={() => setOpen(false)} title="Hide parts" aria-label="Hide parts">
          {Icon.chevron}
        </button>
      </div>
      {TRAY_GROUPS.map((g) => (
        <Fragment key={g.title}>
          <div className="tray-title">{g.title}</div>
          <div className="tray-grid" role="group" aria-label={g.title}>
            {g.types.map((t) => (
              <button
                key={t}
                className={`tray-item ${placing?.type === t ? 'on' : ''}`}
                style={{animationDelay: `${120 + order++ * 35}ms`}}
                onPointerDown={(e) => {
                  if (e.button === 0) pick(t);
                }}
                title={PARTS[t].blurb}
              >
                {PART_ICONS[t]}
                <span>{PARTS[t].name}</span>
              </button>
            ))}
            {g.battery && (
              <button
                className={`tray-item ${battery ? 'on' : ''}`}
                style={{animationDelay: `${120 + order++ * 35}ms`}}
                onPointerDown={(e) => {
                  if (e.button !== 0) return;
                  ix.ghost = null;
                  actions.plugBattery();
                }}
                title="A 2×18650 battery holder (7.4 V). Its lead plugs into the board's BAT connector."
              >
                {BATTERY_ICON}
                <span>Battery</span>
              </button>
            )}
          </div>
        </Fragment>
      ))}
      <div className="tray-title">Breadboards</div>
      <div className="tray-grid">
        {BOARD_ITEMS.map((b) => (
          <button
            key={b.size}
            className={`tray-item ${placingBoard === b.size ? 'on' : ''}`}
            style={{animationDelay: `${120 + order++ * 35}ms`}}
            onPointerDown={(e) => {
              if (e.button === 0) pickBoard(b.size);
            }}
            title={`${BOARD_SPECS[b.size].name}: ${BOARD_SPECS[b.size].holes} holes. Put it on the desk next to the OBO PLAY.`}
          >
            <BoardIcon size={b.size} />
            <span>{b.label} board</span>
          </button>
        ))}
      </div>
      <div className="tray-title">Tools</div>
      <div className="tray-grid">
        <button
          className={`tray-item ${meterOn ? 'on' : ''}`}
          style={{animationDelay: `${120 + order++ * 35}ms`}}
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            ix.ghost = null;
            useStore.setState({meter: meterOn ? null : {mode: 'cont', red: null, black: null, next: 'red'}, placing: null, wiringFrom: null, selection: null});
          }}
          title="Put the red and black probes in two free holes or pins to test continuity, volts or resistance."
        >
          {METER_ICON}
          <span>Multimeter</span>
        </button>
      </div>
      <div className="tray-title">Wire</div>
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
    </aside>
  );
}

// ---------------------------------------------------------------------------------- inspector

function DhtSliders({id, props}: {id: string; props: PartProps}) {
  const r = DHT_RANGE[props.dhtModel ?? 'dht11'];
  const t = props.tempC ?? 24;
  const h = props.humidity ?? 55;
  return (
    <>
      <label className="slider">
        <span className="slider-value">🌡 {formatDht(props, t)} °C</span>
        <input type="range" min={r.t[0]} max={r.t[1]} step={r.step} value={t} aria-label="Temperature (°C)" onChange={(e) => actions.setProps(id, {tempC: +e.target.value}, false)} />
      </label>
      <label className="slider">
        <span className="slider-value">💧 {formatDht(props, h)} %</span>
        <input type="range" min={r.h[0]} max={r.h[1]} step={r.step} value={h} aria-label="Humidity (%)" onChange={(e) => actions.setProps(id, {humidity: +e.target.value}, false)} />
      </label>
    </>
  );
}

/** switch DHT model, pulling the readings into the new model's range */
function dhtModelProps(props: PartProps, dhtModel: 'dht11' | 'dht22'): PartProps {
  const r = DHT_RANGE[dhtModel];
  const clamp = (v: number, [lo, hi]: readonly [number, number]) => Math.min(hi, Math.max(lo, v));
  return {dhtModel, tempC: clamp(props.tempC ?? 24, r.t), humidity: clamp(props.humidity ?? 55, r.h)};
}

export function Inspector() {
  const sel = useStore((s) => s.selection);
  const part = useStore((s) => (s.selection?.kind === 'part' ? s.parts.find((p) => p.id === s.selection!.id) : undefined));
  const wire = useStore((s) => (s.selection?.kind === 'wire' ? s.wires.find((w) => w.id === s.selection!.id) : undefined));
  const placing = useStore((s) => s.placing);
  const wiring = useStore((s) => s.wiringFrom);
  const battery = useStore((s) => s.battery);
  const meter = useStore((s) => s.meter);
  const placingBoard = useStore((s) => s.placingBoard);
  const board = useStore((s) => (s.selection?.kind === 'board' ? s.boards.find((b) => b.id === s.selection!.id) : undefined));

  if (meter) return <Meter meter={meter} />;
  if (placingBoard)
    return (
      <div className="hint" key="placing-board">
        <span className="kbd">Click</span> a free spot on the desk to put the {BOARD_SPECS[placingBoard].name.toLowerCase()} · <span className="kbd">Esc</span> cancel
      </div>
    );
  if (board)
    return (
      <div className="inspector" key={board.id}>
        <div className="insp-icon">
          <BoardIcon size={board.size} />
        </div>
        <div className="insp-body">
          <div className="insp-title">{BOARD_SPECS[board.size].name}</div>
          <div className="insp-blurb">{BOARD_SPECS[board.size].holes} holes. To move it, drag it by the groove down its middle: its parts and wires come along.</div>
        </div>
        <div className="insp-actions">
          <button className="icon-btn danger" onClick={() => actions.remove(sel)} title="Delete (Del)">
            {Icon.trash}
          </button>
        </div>
      </div>
    );
  if (placing)
    return (
      <div className="hint" key="placing">
        <span className="kbd">Click</span> a spot on the breadboard to drop the {/[A-Z]{2}/.test(PARTS[placing.type].name) ? PARTS[placing.type].name : PARTS[placing.type].name.toLowerCase()} · <span className="kbd">R</span> rotate ·{' '}
        <span className="kbd">Esc</span> cancel
      </div>
    );
  if (wiring)
    return (
      <div className="hint" key="wiring">
        Now click the hole where the wire should end · <span className="kbd">Esc</span> cancel
      </div>
    );
  if (sel?.kind === 'battery' && battery) return <BatteryInspector battery={battery} />;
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
      {p.type === 'neopixel' && (
        <div className="chips">
          {(Object.entries(NEOPIXEL_SIZES) as [string, string][]).map(([n, label]) => (
            <button key={n} className={`chip ${pixelCount(p.props) === +n ? 'on' : ''}`} onClick={() => actions.setProps(p.id, {pixels: +n as NeopixelSize})}>
              {label}
            </button>
          ))}
        </div>
      )}
      {p.type === 'rgbled' && (
        <div className="chips">
          {(['cathode', 'anode'] as const).map((c) => (
            <button key={c} className={`chip ${(p.props.common ?? 'cathode') === c ? 'on' : ''}`} onClick={() => actions.setProps(p.id, {common: c})}>
              Common {c} ({c === 'anode' ? '+' : '−'})
            </button>
          ))}
        </div>
      )}
      {p.type === 'dht' && (
        <>
          <div className="chips">
            {(['dht11', 'dht22'] as const).map((m) => (
              <button key={m} className={`chip ${(p.props.dhtModel ?? 'dht11') === m ? 'on' : ''}`} onClick={() => actions.setProps(p.id, dhtModelProps(p.props, m))}>
                {m.toUpperCase()}
              </button>
            ))}
          </div>
          <DhtSliders id={p.id} props={p.props} />
        </>
      )}
      {p.type === 'pot' && (
        <label className="slider">
          <span>Knob</span>
          <input type="range" min={0} max={1} step={0.01} value={p.props.pos ?? 0.5} onChange={(e) => actions.setProps(p.id, {pos: +e.target.value}, false)} />
        </label>
      )}
      {(p.type === 'ldr' || p.type === 'solar') && (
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
        const {text, sign} = legLabel(part.type, l.name, part.props);
        return (
          <span key={l.name} className={`insp-leg ${sign === '+' ? 'plus' : sign === '-' ? 'minus' : ''}`}>
            {text} <b>{socks[i]?.label ?? 'not in a hole'}</b>
          </span>
        );
      })}
    </div>
  );
}

function BatteryInspector({battery}: {battery: Battery}) {
  const rails = boardRails(battery);
  return (
    <div className="inspector" key="battery">
      <div className="insp-icon">{BATTERY_ICON}</div>
      <div className="insp-body">
        <div className="insp-title">Battery holder (2 × 18650)</div>
        <div className="insp-blurb">
          {packVolts(battery).toFixed(1)} V into BAT → {rails.v5.toFixed(1)} V rail → {rails.v33.toFixed(1)} V for the ESP32
          {rails.on ? '' : ': too low, it browns out'}
        </div>
      </div>
      <label className="slider">
        <span>{Math.round(battery.charge * 100)}%</span>
        <input type="range" min={0} max={1} step={0.01} value={battery.charge} onChange={(e) => actions.setBattery({charge: +e.target.value})} aria-label="Charge" />
      </label>
      <div className="chips">
        <button className={`chip ${battery.usb ? 'on' : ''}`} onClick={() => actions.setBattery({usb: !battery.usb})}>
          USB {battery.usb ? 'plugged in' : 'unplugged'}
        </button>
      </div>
      <div className="insp-actions">
        <button className="icon-btn danger" onClick={() => actions.remove({kind: 'battery', id: 'battery'})} title="Unplug (Del)">
          {Icon.trash}
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------------- multimeter

const METER_MODES: {id: MeterMode; label: string}[] = [
  {id: 'cont', label: 'Continuity'},
  {id: 'volts', label: 'DC volts'},
  {id: 'ohms', label: 'Ohms'},
];

function Meter({meter}: {meter: NonNullable<State['meter']>}) {
  const {mode, red, black, next} = meter;
  const parts = useStore((s) => s.parts);
  const wires = useStore((s) => s.wires);
  const pressed = useStore((s) => s.pressed);
  const [, setVersion] = useState(0);
  // volts change with every pin write, which never re-renders React: follow the solver instead
  useEffect(() => {
    if (mode !== 'volts') return;
    let raf = 0;
    let seen = out.version;
    const tick = () => {
      if (out.version !== seen) setVersion((seen = out.version));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [mode]);
  const both = red && black;
  const ohms = useMemo(() => (red && black && mode !== 'volts' ? measureOhms(parts, wires, pressed, red, black) : null), [parts, wires, pressed, red, black, mode]);
  const connected = mode === 'cont' && ohms !== null && ohms < BEEP_OHMS;
  useEffect(() => {
    if (connected) beep();
  }, [connected, red, black]);

  let reading = '—';
  let note = `Tap a free hole or pin for the ${next} probe`;
  if (both && mode === 'volts') {
    const v = out.result ? measureVolts(out.result, red, black) : 0;
    reading = `${(Math.abs(v) < 0.005 ? 0 : v).toFixed(2)} V`;
    note = 'Red (+) measured against black (COM)';
  } else if (both && ohms !== null) {
    reading = mode === 'cont' ? (connected ? 'Connected' : 'OL') : ohms === Infinity ? 'OL' : formatOhms(+ohms.toPrecision(3));
    note = mode === 'cont' ? (connected ? 'Beep! The probes are joined.' : 'Open: no path between the probes') : 'Measured as if the power were off';
  }
  const set = (m: Partial<NonNullable<State['meter']>>) => useStore.setState({meter: {...meter, ...m}});
  const probe = (which: 'red' | 'black', at: string | null) => (
    <button className={`chip probe-chip ${next === which ? 'on' : ''}`} onClick={() => set({next: which})} title={`Next tap places the ${which} probe`}>
      <i className={`probe-dot ${which}`} />
      {at ? SOCKET_BY_ID.get(at)!.label : which === 'red' ? 'Red' : 'Black'}
    </button>
  );
  return (
    <div className="inspector meter" key="meter">
      <div className="insp-icon">{METER_ICON}</div>
      <div className="meter-main">
        <div className={`meter-lcd ${connected ? 'ok' : ''}`} aria-live="polite">
          {reading}
        </div>
        <div className="insp-blurb">{note}</div>
      </div>
      <div className="meter-ctl">
        <div className="chips" role="radiogroup" aria-label="Meter mode">
          {METER_MODES.map((m) => (
            <button key={m.id} role="radio" aria-checked={mode === m.id} className={`chip ${mode === m.id ? 'on' : ''}`} onClick={() => set({mode: m.id})}>
              {m.label}
            </button>
          ))}
        </div>
        <div className="chips">
          {probe('red', red)}
          {probe('black', black)}
        </div>
      </div>
      <div className="insp-actions">
        <button className="icon-btn" onClick={() => useStore.setState({meter: null})} title="Put the meter away (Esc)" aria-label="Put the meter away">
          {Icon.close}
        </button>
      </div>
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
    } else sub = s.label === 'VIN' ? '5 V rail, from USB or BAT' : s.label === '3V3' ? '3.3 V power' : s.label === 'GND' ? 'ground (0 V)' : 'reset (enable)';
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

export function BoardControls() {
  const view = useStore((s) => s.view.name);
  const canUndo = useZustand(useStore.temporal, (s) => s.pastStates.length > 0);
  const canRedo = useZustand(useStore.temporal, (s) => s.futureStates.length > 0);
  return (
    <div className="view-ctl" role="toolbar" aria-label="Board" data-preview-side="left">
      <button className="icon-btn" data-preview="undo" onClick={actions.undo} disabled={!canUndo} title="Undo (⌘/Ctrl + Z)">
        {Icon.undo}
      </button>
      <button className="icon-btn" data-preview="redo" onClick={actions.redo} disabled={!canRedo} title="Redo (⌘/Ctrl + Shift + Z)">
        {Icon.redo}
      </button>
      <i className="view-ctl-sep" />
      <button className={`icon-btn ${view === 'angle' ? 'on' : ''}`} data-preview="angle" onClick={() => actions.setView('angle')} title="3D view (1)">
        {Icon.cube}
      </button>
      <button className={`icon-btn ${view === 'top' ? 'on' : ''}`} data-preview="top" onClick={() => actions.setView('top')} title="Top view (2)">
        {Icon.top}
      </button>
    </div>
  );
}

export function CopyCode() {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1600);
    return () => clearTimeout(t);
  }, [copied]);
  return (
    <button
      className="copy-btn"
      onClick={() =>
        navigator.clipboard.writeText(useStore.getState().code).then(
          () => setCopied(true),
          () => toast('Couldn’t copy. Select the code and press ⌘/Ctrl + C.'),
        )
      }
    >
      {copied ? Icon.check : Icon.copy}
      {copied ? 'Copied' : 'Copy'}
    </button>
  );
}

export function Toast() {
  const toast = useStore((s) => s.toast);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    let hide: ReturnType<typeof setTimeout>;
    const unsubscribe = useStore.subscribe((s, p) => {
      if (s.toast === p.toast) return;
      clearTimeout(hide);
      setVisible(true);
      hide = setTimeout(() => setVisible(false), 2400);
    });
    return () => {
      unsubscribe();
      clearTimeout(hide);
    };
  }, []);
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
  const run = useStore((s) => s.run);
  const waiting = useStore((s) => s.awaitingInput);
  const [open, setOpen] = useState(true);
  const [draft, setDraft] = useState('');
  const box = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const live = run === 'running' || run === 'booting';
  useEffect(() => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [lines, open]);
  useEffect(() => useStore.subscribe((s, p) => s.awaitingInput && !p.awaitingInput && setOpen(true)), []);
  useEffect(() => {
    if (waiting && open) field.current?.focus({preventScroll: true});
  }, [waiting, open]);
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
      {open && (
        <form
          className={`console-input ${waiting ? 'is-waiting' : ''}`}
          onSubmit={(e) => {
            e.preventDefault();
            sendInput(draft);
            setDraft('');
          }}
        >
          <span aria-hidden>›</span>
          <input
            ref={field}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            disabled={!live}
            aria-label="Send a line to your program"
            placeholder={waiting ? 'Your program is waiting: type and press Enter' : live ? 'Type a line for input()' : 'Run a program to type here'}
            spellCheck={false}
            autoComplete="off"
            enterKeyHint="send"
          />
        </form>
      )}
    </section>
  );
}
