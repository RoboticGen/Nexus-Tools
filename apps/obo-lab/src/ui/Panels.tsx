import {Alert} from '@nexus-tools/design-system/components/ui/alert';
import {Button} from '@nexus-tools/design-system/components/ui/button';
import {RotateCw, Spline, Trash2, X} from 'lucide-react';
import {useEffect, useMemo, useRef, useState} from 'react';

import {BATTERY_ICON, METER_ICON, PART_ICONS} from './icons';
import {GPIO_INFO} from '../board/layout';
import {BOARD_SPECS, type BoardSize} from '../circuit/boards';
import {BEEP_OHMS, measureOhms, measureVolts, type MeterMode} from '../circuit/meter';
import {DHT_RANGE, LED_COLORS, NEOPIXEL_SIZES, PARTS, RESISTOR_VALUES, TRAY_GROUPS, formatDht, formatOhms, legLabel, legSockets, pixelCount, type LedColor, type NeopixelSize, type Part, type PartProps, type PartType} from '../circuit/parts';
import {boardRails, packVolts, type Battery} from '../circuit/power';
import {SOCKET_BY_ID} from '../circuit/sockets';
import {ix} from '../scene/ix';
import {beep, out} from '../sim/engine';
import {actions, useStore, type State} from '../store';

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

function Section({title, children}: {title: string; children: React.ReactNode}) {
  return (
    <section className="bg-muted/40 rounded-2xl p-2" aria-label={title}>
      <h3 className="mb-1.5 px-1 text-xs font-bold">{title}</h3>
      {children}
    </section>
  );
}

/** something to take from the tray: pressing it picks it up, so it can be dragged onto the board */
function Item({icon, name, hint, on, onPick}: {icon: React.ReactNode; name: string; hint: string; on: boolean; onPick: () => void}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      title={hint}
      onPointerDown={(e) => e.button === 0 && onPick()}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onPick()}
      className={`focus-ring bg-paper flex min-h-18 touch-none flex-col items-center justify-center gap-1 rounded-xl border p-1.5 text-center text-[11px] leading-tight font-medium select-none [&_svg]:size-7.5 ${on ? 'border-brand-gold ring-brand-gold/30 ring-3' : 'hover:border-brand-teal'}`}
    >
      {icon}
      {name}
    </button>
  );
}

const GRID = 'grid grid-cols-[repeat(auto-fill,minmax(76px,1fr))] gap-1.5';

export function Tray() {
  const placing = useStore((s) => s.placing?.type);
  const wireColor = useStore((s) => s.wireColor);
  const battery = useStore((s) => s.battery);
  const placingBoard = useStore((s) => s.placingBoard);
  const meterOn = useStore((s) => !!s.meter);
  return (
    <div className="scrollbar-thin flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-2" aria-label="Parts">
      {TRAY_GROUPS.map((g) => (
        <Section key={g.title} title={g.title}>
          <div className={GRID}>
            {g.types.map((t) => (
              <Item key={t} icon={PART_ICONS[t]} name={PARTS[t].name} hint={PARTS[t].blurb} on={placing === t} onPick={() => pick(t)} />
            ))}
            {g.battery && (
              <Item
                icon={BATTERY_ICON}
                name="Battery"
                hint="A 2×18650 battery holder (7.4 V). Its lead plugs into the board's BAT connector."
                on={!!battery}
                onPick={() => {
                  ix.ghost = null;
                  actions.plugBattery();
                }}
              />
            )}
          </div>
        </Section>
      ))}
      <Section title="Breadboards">
        <div className={GRID}>
          {BOARD_ITEMS.map((b) => (
            <Item
              key={b.size}
              icon={<BoardIcon size={b.size} />}
              name={`${b.label} board`}
              hint={`${BOARD_SPECS[b.size].name}: ${BOARD_SPECS[b.size].holes} holes. Put it on the desk next to the OBO PLAY.`}
              on={placingBoard === b.size}
              onPick={() => pickBoard(b.size)}
            />
          ))}
        </div>
      </Section>
      <Section title="Tools">
        <div className={GRID}>
          <Item
            icon={METER_ICON}
            name="Multimeter"
            hint="Put the red and black probes in two free holes or pins to test continuity, volts or resistance."
            on={meterOn}
            onPick={() => {
              ix.ghost = null;
              useStore.setState({meter: meterOn ? null : {mode: 'cont', red: null, black: null, next: 'red'}, placing: null, wiringFrom: null, selection: null});
            }}
          />
        </div>
      </Section>
      <Section title="Wire">
        <div className="flex flex-wrap gap-2 px-1 pb-1" role="radiogroup" aria-label="Wire colour">
          {WIRE_COLORS.map((c) => (
            <Swatch key={c} color={c} on={wireColor === c} onPick={() => useStore.setState({wireColor: c})} />
          ))}
        </div>
      </Section>
    </div>
  );
}

function Swatch({color, name = color, on, onPick}: {color: string; name?: string; on: boolean; onPick: () => void}) {
  const auto = color === 'auto';
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      aria-label={name}
      title={auto ? 'Automatic: black for GND, red for power' : name}
      className={`focus-ring size-6 rounded-full border text-[10px] font-extrabold text-white ${on ? 'ring-brand-teal ring-offset-card ring-2 ring-offset-1' : ''}`}
      style={{background: auto ? 'conic-gradient(#ff3b30, #ffcc00, #34c759, #0a84ff, #bf5af2, #ff3b30)' : color}}
      onClick={onPick}
    >
      {auto && 'A'}
    </button>
  );
}

function Chip({on, ...props}: {on: boolean} & React.ComponentProps<'button'>) {
  return <Button size="xs" variant={on ? 'default' : 'outline'} aria-pressed={on} {...props} />;
}

// ---------------------------------------------------------------------------------- inspector

function DhtSliders({id, props}: {id: string; props: PartProps}) {
  const r = DHT_RANGE[props.dhtModel ?? 'dht11'];
  const t = props.tempC ?? 24;
  const h = props.humidity ?? 55;
  return (
    <>
      <label className="flex items-center gap-2 text-xs font-medium">
        <span className="min-w-14 tabular-nums">🌡 {formatDht(props, t)} °C</span>
        <input type="range" min={r.t[0]} max={r.t[1]} step={r.step} value={t} aria-label="Temperature (°C)" onChange={(e) => actions.setProps(id, {tempC: +e.target.value}, false)} />
      </label>
      <label className="flex items-center gap-2 text-xs font-medium">
        <span className="min-w-14 tabular-nums">💧 {formatDht(props, h)} %</span>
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

const HINT = 'bg-card/90 pop-in rounded-xl border px-4 py-2 text-xs shadow-sm backdrop-blur';
const KEY = 'bg-paper rounded border px-1.5 py-px text-[11px] font-semibold';
const INSPECTOR = 'bg-card/90 pop-in flex max-w-190 flex-wrap items-center gap-3 rounded-2xl border px-3 py-2.5 shadow-sm backdrop-blur';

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
      <div className={HINT} key="placing-board">
        <kbd className={KEY}>Click</kbd> a free spot on the desk to put the {BOARD_SPECS[placingBoard].name.toLowerCase()} · <kbd className={KEY}>Esc</kbd> cancel
      </div>
    );
  if (board)
    return (
      <div className={INSPECTOR} key={board.id}>
        <div className="bg-paper grid size-11 place-items-center rounded-xl">
          <BoardIcon size={board.size} />
        </div>
        <div className="max-w-75">
          <div className="text-sm font-semibold">{BOARD_SPECS[board.size].name}</div>
          <div className="text-muted-foreground text-xs">{BOARD_SPECS[board.size].holes} holes. To move it, drag it by the groove down its middle: its parts and wires come along.</div>
        </div>
        <div className="ml-auto flex gap-0.5">
          <Button size="icon-sm" variant="ghost" className="text-tone-danger" onClick={() => actions.remove(sel)} title="Delete (Del)">
            <Trash2 aria-hidden="true" />
          </Button>
        </div>
      </div>
    );
  if (placing)
    return (
      <div className={HINT} key="placing">
        <kbd className={KEY}>Click</kbd> a spot on the breadboard to drop the {/[A-Z]{2}/.test(PARTS[placing.type].name) ? PARTS[placing.type].name : PARTS[placing.type].name.toLowerCase()} · <kbd className={KEY}>R</kbd> rotate ·{' '}
        <kbd className={KEY}>Esc</kbd> cancel
      </div>
    );
  if (wiring)
    return (
      <div className={HINT} key="wiring">
        Now click the hole where the wire should end · <kbd className={KEY}>Esc</kbd> cancel
      </div>
    );
  if (sel?.kind === 'battery' && battery) return <BatteryInspector battery={battery} />;
  if (!sel || (!part && !wire))
    return (
      <div className={HINT} key="idle">
        <Spline aria-hidden="true" className="text-brand-teal mr-1.5 inline size-4" />
        Click any hole to start a wire, or pick a part · drag to orbit, scroll to zoom
      </div>
    );

  if (wire) {
    const a = SOCKET_BY_ID.get(wire.a)!;
    const b = SOCKET_BY_ID.get(wire.b)!;
    return (
      <div className={INSPECTOR} key={wire.id}>
        <div className="text-sm font-semibold">
          Wire <span className="text-muted-foreground font-normal">{a.label} → {b.label}</span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {WIRE_COLORS.slice(1).map((c) => (
            <Swatch key={c} color={c} on={wire.color === c} onPick={() => actions.setWireColor(wire.id, c)} />
          ))}
        </div>
        <Button size="icon-sm" variant="ghost" className="text-tone-danger" onClick={() => actions.remove(sel)} title="Delete (Del)">
          <Trash2 aria-hidden="true" />
        </Button>
      </div>
    );
  }

  const def = PARTS[part!.type];
  const p = part!;
  return (
    <div className={INSPECTOR} key={p.id}>
      <div className="bg-paper grid size-11 place-items-center rounded-xl">{PART_ICONS[p.type]}</div>
      <div className="max-w-75">
        <div className="text-sm font-semibold">{def.name}</div>
        <div className="text-muted-foreground text-xs">{def.blurb}</div>
        <LegList part={p} />
      </div>
      {p.type === 'led' && (
        <div className="flex flex-wrap items-center gap-1.5">
          {(Object.keys(LED_COLORS) as LedColor[]).map((c) => (
            <Swatch key={c} color={LED_COLORS[c].hex} name={c} on={p.props.color === c} onPick={() => actions.setProps(p.id, {color: c})} />
          ))}
        </div>
      )}
      {p.type === 'resistor' && (
        <div className="flex flex-wrap items-center gap-1.5">
          {RESISTOR_VALUES.map((r) => (
            <Chip key={r} on={p.props.ohms === r} onClick={() => actions.setProps(p.id, {ohms: r})}>
              {formatOhms(r)}
            </Chip>
          ))}
        </div>
      )}
      {p.type === 'neopixel' && (
        <div className="flex flex-wrap items-center gap-1.5">
          {(Object.entries(NEOPIXEL_SIZES) as [string, string][]).map(([n, label]) => (
            <Chip key={n} on={pixelCount(p.props) === +n} onClick={() => actions.setProps(p.id, {pixels: +n as NeopixelSize})}>
              {label}
            </Chip>
          ))}
        </div>
      )}
      {p.type === 'rgbled' && (
        <div className="flex flex-wrap items-center gap-1.5">
          {(['cathode', 'anode'] as const).map((c) => (
            <Chip key={c} on={(p.props.common ?? 'cathode') === c} onClick={() => actions.setProps(p.id, {common: c})}>
              Common {c} ({c === 'anode' ? '+' : '−'})
            </Chip>
          ))}
        </div>
      )}
      {p.type === 'dht' && (
        <>
          <div className="flex flex-wrap items-center gap-1.5">
            {(['dht11', 'dht22'] as const).map((m) => (
              <Chip key={m} on={(p.props.dhtModel ?? 'dht11') === m} onClick={() => actions.setProps(p.id, dhtModelProps(p.props, m))}>
                {m.toUpperCase()}
              </Chip>
            ))}
          </div>
          <DhtSliders id={p.id} props={p.props} />
        </>
      )}
      {p.type === 'pot' && (
        <label className="flex items-center gap-2 text-xs font-medium">
          <span>Knob</span>
          <input type="range" min={0} max={1} step={0.01} value={p.props.pos ?? 0.5} onChange={(e) => actions.setProps(p.id, {pos: +e.target.value}, false)} />
        </label>
      )}
      {(p.type === 'ldr' || p.type === 'solar') && (
        <label className="flex items-center gap-2 text-xs font-medium">
          <span>Light</span>
          <input type="range" min={0} max={1} step={0.01} value={p.props.light ?? 0.5} onChange={(e) => actions.setProps(p.id, {light: +e.target.value}, false)} />
        </label>
      )}
      {p.type === 'ultrasonic' && (
        <label className="flex items-center gap-2 text-xs font-medium">
          <span>{Math.round(p.props.cm ?? 30)} cm</span>
          <input type="range" min={2} max={200} value={p.props.cm ?? 30} onChange={(e) => actions.setProps(p.id, {cm: +e.target.value}, false)} />
        </label>
      )}
      <div className="ml-auto flex gap-0.5">
        <Button size="icon-sm" variant="ghost" onClick={() => actions.rotatePart(p.id)} title="Rotate (R)">
          <RotateCw aria-hidden="true" />
        </Button>
        <Button size="icon-sm" variant="ghost" className="text-tone-danger" onClick={() => actions.remove(sel)} title="Delete (Del)">
          <Trash2 aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}

/** which hole each leg is in: "+ long leg → e10" */
function LegList({part}: {part: Part}) {
  const socks = legSockets(part);
  return (
    <div className="text-muted-foreground mt-1 flex flex-wrap gap-x-2.5 gap-y-1 text-[11px] [&_b]:text-foreground [&_b]:font-mono">
      {PARTS[part.type].legs.map((l, i) => {
        const {text, sign} = legLabel(part.type, l.name, part.props);
        return (
          <span key={l.name} className={sign === '+' ? 'text-tone-danger-contrast' : sign === '-' ? 'text-foreground' : undefined}>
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
    <div className={INSPECTOR} key="battery">
      <div className="bg-paper grid size-11 place-items-center rounded-xl">{BATTERY_ICON}</div>
      <div className="max-w-75">
        <div className="text-sm font-semibold">Battery holder (2 × 18650)</div>
        <div className="text-muted-foreground text-xs">
          {packVolts(battery).toFixed(1)} V into BAT → {rails.v5.toFixed(1)} V rail → {rails.v33.toFixed(1)} V for the ESP32
          {rails.on ? '' : ': too low, it browns out'}
        </div>
      </div>
      <label className="flex items-center gap-2 text-xs font-medium">
        <span>{Math.round(battery.charge * 100)}%</span>
        <input type="range" min={0} max={1} step={0.01} value={battery.charge} onChange={(e) => actions.setBattery({charge: +e.target.value})} aria-label="Charge" />
      </label>
      <div className="flex flex-wrap items-center gap-1.5">
        <Chip on={battery.usb} onClick={() => actions.setBattery({usb: !battery.usb})}>
          USB {battery.usb ? 'plugged in' : 'unplugged'}
        </Chip>
      </div>
      <div className="ml-auto flex gap-0.5">
        <Button size="icon-sm" variant="ghost" className="text-tone-danger" onClick={() => actions.remove({kind: 'battery', id: 'battery'})} title="Unplug (Del)">
          <Trash2 aria-hidden="true" />
        </Button>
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
    <Chip on={next === which} onClick={() => set({next: which})} title={`Next tap places the ${which} probe`}>
      <i className="size-2.5 rounded-full border" style={{background: which === 'red' ? '#e5322b' : '#26272b'}} />
      {at ? SOCKET_BY_ID.get(at)!.label : which === 'red' ? 'Red' : 'Black'}
    </Chip>
  );
  return (
    <div className={INSPECTOR} key="meter">
      <div className="bg-paper grid size-11 place-items-center rounded-xl">{METER_ICON}</div>
      <div className="flex w-36 flex-col gap-1">
        <div className={`meter-lcd ${connected ? 'ok' : ''}`} aria-live="polite">
          {reading}
        </div>
        <div className="text-muted-foreground text-xs">{note}</div>
      </div>
      <div className="flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Meter mode">
          {METER_MODES.map((m) => (
            <Chip key={m.id} on={mode === m.id} onClick={() => set({mode: m.id})}>
              {m.label}
            </Chip>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {probe('red', red)}
          {probe('black', black)}
        </div>
      </div>
      <div className="ml-auto flex gap-0.5">
        <Button size="icon-sm" variant="ghost" onClick={() => useStore.setState({meter: null})} title="Put the meter away (Esc)" aria-label="Put the meter away">
          <X aria-hidden="true" />
        </Button>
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

// ---------------------------------------------------------------------------------- warnings

const TONE = {danger: 'danger', warn: 'warning', info: 'info'} as const;

export function Warnings() {
  const warnings = useStore((s) => s.warnings);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const shown = warnings.filter((w) => !hidden.has(w.key)).slice(0, 3);
  return (
    <div className="pointer-events-none absolute top-2 right-13 left-24 z-15 flex flex-col items-center gap-2" aria-live="polite">
      {shown.map((w) => (
        <Alert key={w.key} tone={TONE[w.level]} role={undefined} className="bg-card! pop-in pointer-events-auto max-w-140 cursor-pointer py-2 pr-2 text-xs shadow-sm" onClick={() => w.partId && useStore.setState({selection: {kind: 'part', id: w.partId}})}>
          <span className="flex items-start gap-2">
            <span className="flex-1">{w.text}</span>
            <Button
              size="icon-xs"
              variant="ghost"
              className="-my-0.5"
              aria-label="Dismiss"
              onClick={(e) => {
                e.stopPropagation();
                setHidden(new Set(hidden).add(w.key));
              }}
            >
              <X aria-hidden="true" />
            </Button>
          </span>
        </Alert>
      ))}
    </div>
  );
}
