// The circuit as a simple 2D diagram, for checking the wiring and learning how diagrams work.
// Built from the same nets the simulator solves, so what it shows is what will run; while the
// code runs, LEDs glow, the buzzer sings and the button can be pressed right here.

import {Badge} from '@nexus-tools/design-system/components/ui/badge';
import {Button} from '@nexus-tools/design-system/components/ui/button';
import {CircleHelp, Maximize, Minus, Plus} from 'lucide-react';
import {useEffect, useMemo, useRef, useState, type ReactNode} from 'react';

import {PART_ICONS} from './icons';
import {checkCircuit} from '../circuit/check';
import {TWO_LEG, layoutDiagram, type DNode, type Term} from '../circuit/diagram';
import {LED_COLORS, PARTS, formatOhms, type Part} from '../circuit/parts';
import {out} from '../sim/engine';
import {actions, useStore} from '../store';

import type {Wire} from '../circuit/solve';

/** re-render whenever the simulation publishes new outputs */
function useLive() {
  const [, tick] = useState(0);
  useEffect(() => {
    let raf = 0;
    let seen = out.version;
    const loop = () => {
      if (out.version !== seen) {
        seen = out.version;
        tick((n) => n + 1);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);
}

const INK = 'var(--dia-ink)';

// ---------------------------------------------------------------------------------- symbols

/** GND: three shrinking bars, the same in every circuit diagram */
function Ground({t}: {t: Term}) {
  const d = t.side === 'r' ? 1 : -1;
  const x = t.x + d * 16;
  return (
    <g className="dia-sym" stroke={INK} strokeWidth={2} strokeLinecap="round">
      <path d={`M${t.x} ${t.y}H${x}V${t.y + 8}`} fill="none" />
      <path d={`M${x - 9} ${t.y + 8}h18M${x - 6} ${t.y + 13}h12M${x - 3} ${t.y + 18}h6`} />
      <title>GND: where the electricity goes back to</title>
    </g>
  );
}

/** power: a bar on a short post, labelled with its voltage */
function Power({t}: {t: Term}) {
  const d = t.side === 'r' ? 1 : -1;
  const x = t.x + d * 16;
  const v = t.net === '5V' ? '5V' : '3.3V';
  return (
    <g className="dia-sym">
      <path d={`M${t.x} ${t.y}H${x}V${t.y - 10}M${x - 8} ${t.y - 10}h16`} stroke="var(--tone-danger)" strokeWidth={2} strokeLinecap="round" fill="none" />
      <text x={x} y={t.y - 15} textAnchor="middle" className="dia-volt">
        {v}
      </text>
      <title>{v === '5V' ? 'Power from the VIN pin (5 V from USB)' : 'Power from the 3V3 pin (3.3 V)'}</title>
    </g>
  );
}

/** a leg that isn't connected to anything: a red question mark the student can't miss */
function Open({t}: {t: Term}) {
  const d = t.side === 'r' ? 1 : -1;
  const x = t.x + d * 18;
  return (
    <g className="dia-open">
      <path d={`M${t.x} ${t.y}H${x}`} strokeDasharray="3 3" />
      <circle cx={x + d * 8} cy={t.y} r={8} />
      <text x={x + d * 8} y={t.y + 4} textAnchor="middle">
        ?
      </text>
      <title>This leg isn’t connected to anything yet</title>
    </g>
  );
}

function Lead({x0, x1, y}: {x0: number; x1: number; y: number}) {
  return <path d={`M${x0} ${y}H${x1}`} stroke={INK} strokeWidth={2} />;
}

function TwoLeg({node, part, hot}: {node: DNode; part: Part; hot: boolean}) {
  const [l, r] = node.terms;
  const y = l.y;
  const cx = node.x + node.w / 2;
  const name = PARTS[part.type].name;
  let body: ReactNode = null;
  let sub = '';
  if (part.type === 'resistor') {
    sub = formatOhms(part.props.ohms ?? 220);
    const zig = Array.from({length: 6}, (_, i) => `l${4} ${i % 2 ? 8 : -8}`).join(' ');
    body = (
      <>
        <Lead x0={l.x} x1={cx - 24} y={y} />
        <path d={`M${cx - 24} ${y}l2 -4 ${zig} l4 ${8} l2 -4`} stroke={INK} strokeWidth={2} fill="none" strokeLinejoin="round" />
        <Lead x0={cx + 24} x1={r.x} y={y} />
      </>
    );
  } else if (part.type === 'led') {
    const fwd = l.leg === 'A' ? 1 : -1; // the triangle points the way current flows: + to −
    const hex = LED_COLORS[part.props.color ?? 'red'].hex;
    const glow = out.leds[part.id] ?? 0;
    const tip = cx + fwd * 10;
    body = (
      <>
        <Lead x0={l.x} x1={r.x} y={y} />
        {glow > 0.02 && <circle cx={cx} cy={y} r={20} fill={hex} opacity={0.25 + glow * 0.45} className="dia-glow" />}
        <path d={`M${cx - fwd * 10} ${y - 11}L${tip} ${y}L${cx - fwd * 10} ${y + 11}Z`} fill={glow > 0.02 ? hex : 'var(--dia-fill)'} stroke={INK} strokeWidth={2} strokeLinejoin="round" />
        <path d={`M${tip} ${y - 11}V${y + 11}`} stroke={INK} strokeWidth={2.4} />
        <path d={`M${cx + 2} ${y - 14}l6 -8m-4 0h4v4M${cx + 9} ${y - 12}l6 -8m-4 0h4v4`} stroke={hex} strokeWidth={1.6} fill="none" strokeLinecap="round" />
        <text x={l.x + 10} y={y - 6} className="dia-pol">
          {l.leg === 'A' ? '+' : '−'}
        </text>
        <text x={r.x - 16} y={y - 6} className="dia-pol">
          {r.leg === 'A' ? '+' : '−'}
        </text>
      </>
    );
    sub = `${part.props.color ?? 'red'}`;
  } else if (part.type === 'ldr') {
    body = (
      <>
        <Lead x0={l.x} x1={cx - 16} y={y} />
        <circle cx={cx} cy={y} r={17} fill="var(--dia-fill)" stroke={INK} strokeWidth={2} />
        <rect x={cx - 12} y={y - 5} width={24} height={10} rx={2} fill="none" stroke={INK} strokeWidth={2} />
        <path d={`M${cx - 34} ${y - 18}l9 6m-4 1h4l-1-4M${cx - 34} ${y - 6}l9 3m-4 2h4l-2-4`} stroke="var(--brand-gold)" strokeWidth={1.8} fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <Lead x0={cx + 16} x1={r.x} y={y} />
      </>
    );
    sub = `${Math.round((part.props.light ?? 0.7) * 100)}% light`;
  } else if (part.type === 'buzzer') {
    const singing = (out.buzzers[part.id] ?? 0) > 0;
    const plus = l.leg === '+' ? l : r;
    body = (
      <>
        <Lead x0={l.x} x1={r.x} y={y} />
        <path d={`M${cx - 14} ${y - 8}h8l10 -9v34l-10 -9h-8z`} transform={`translate(0 ${-8})`} fill="var(--dia-fill)" stroke={INK} strokeWidth={2} strokeLinejoin="round" />
        {singing && <path d={`M${cx + 10} ${y - 14}q6 6 0 12M${cx + 15} ${y - 19}q10 11 0 22`} stroke="var(--brand-teal)" strokeWidth={2} fill="none" strokeLinecap="round" className="dia-wave" />}
        <text x={plus.x + (plus.side === 'l' ? 10 : -16)} y={y - 6} className="dia-pol">
          +
        </text>
      </>
    );
    sub = singing ? `${Math.round(out.buzzers[part.id])} Hz` : '';
  } else if (part.type === 'button') {
    const down = useStore.getState().pressed.has(part.id);
    body = (
      <>
        <Lead x0={l.x} x1={cx - 16} y={y} />
        <Lead x0={cx + 16} x1={r.x} y={y} />
        <circle cx={cx - 16} cy={y} r={3} fill={INK} />
        <circle cx={cx + 16} cy={y} r={3} fill={INK} />
        <g className="dia-switch" style={{transform: `translateY(${down ? 0 : -9}px)`}}>
          <path d={`M${cx - 20} ${y - 3}h40M${cx} ${y - 3}v-9M${cx - 7} ${y - 12}h14`} stroke={INK} strokeWidth={2.4} strokeLinecap="round" />
        </g>
      </>
    );
    sub = down ? 'pressed: connected!' : 'press me';
  }
  return (
    <g className={`dia-part ${hot ? 'hot' : ''}`}>
      <rect x={node.x} y={node.y - 18} width={node.w} height={node.h + 30} rx={10} className="dia-hit" />
      <text x={cx} y={node.y - 4} textAnchor="middle" className="dia-name">
        {name}
      </text>
      {body}
      {sub && (
        <text x={cx} y={node.y + node.h + 4} textAnchor="middle" className="dia-sub">
          {sub}
        </text>
      )}
    </g>
  );
}

/** a module pin's name: its hint ("signal", "GND"), or the leg's own name when the hint is only a sign */
const pinName = (t: Term) => {
  const h = t.hint.replace(/ \(.*\)$/, '');
  return h.length > 1 ? h : t.leg;
};

function liveNote(part: Part) {
  if (part.type === 'pir') return part.props.motion ? '👋 sees movement (click to stop)' : 'no movement (click to wave)';
  if (part.type === 'ultrasonic') return `${Math.round(part.props.cm ?? 30)} cm away`;
  if (part.type === 'pot') return `turned ${Math.round((part.props.pos ?? 0.5) * 100)}%`;
  if (part.type === 'servo') {
    const a = out.servos[part.id];
    return a == null ? 'waiting for PWM' : `${Math.round(a)}°`;
  }
  if (part.type === 'rgbled') return '';
  if (part.type === 'solar') return `${Math.round((part.props.light ?? 0.8) * 100)}% sun`;
  return '';
}

function Module({node, part, hot}: {node: DNode; part: Part; hot: boolean}) {
  const rgb = part.type === 'rgbled' ? out.rgb[part.id] : undefined;
  const note = liveNote(part);
  return (
    <g className={`dia-part ${hot ? 'hot' : ''}`}>
      <rect x={node.x} y={node.y} width={node.w} height={node.h} rx={12} className="dia-box" />
      <g transform={`translate(${node.x + 8} ${node.y + 6}) scale(0.82)`}>{PART_ICONS[part.type]}</g>
      <text x={node.x + 40} y={node.y + 23} className="dia-name">
        {PARTS[part.type].name}
      </text>
      {rgb && rgb.some((c) => c > 0.02) && (
        <circle cx={node.x + node.w - 20} cy={node.y + 20} r={9} fill={`rgb(${rgb.map((c) => Math.round(Math.min(1, c) * 255)).join(',')})`} className="dia-glow" />
      )}
      {node.terms.map((t) => (
        <g key={t.leg}>
          <circle cx={t.x} cy={t.y} r={3.2} className="dia-pin" />
          <text x={t.x + (t.side === 'l' ? 9 : -9)} y={t.y + 4} textAnchor={t.side === 'l' ? 'start' : 'end'} className="dia-pinlabel">
            {pinName(t)}
          </text>
        </g>
      ))}
      {note && (
        <text x={node.x + node.w / 2} y={node.y + node.h + 16} textAnchor="middle" className="dia-sub">
          {note}
        </text>
      )}
    </g>
  );
}

function Board({node}: {node: DNode}) {
  const running = out.result;
  return (
    <g>
      <rect x={node.x} y={node.y} width={node.w} height={node.h} rx={14} className="dia-board" />
      <text x={node.x + 16} y={node.y + 28} className="dia-board-title">
        ESP32
      </text>
      <text x={node.x + 16} y={node.y + 45} className="dia-board-sub">
        OBO PLAY board
      </text>
      {node.terms.map((t) => {
        const v = running?.volts(t.net);
        const high = v != null && v > 1.6;
        return (
          <g key={t.net}>
            <rect x={t.x - 44} y={t.y - 10} width={44} height={20} rx={6} className={`dia-board-pin ${high ? 'high' : ''}`} />
            <text x={t.x - 22} y={t.y + 4} textAnchor="middle" className="dia-board-pinlabel">
              {t.leg}
            </text>
          </g>
        );
      })}
      {node.terms.length === 0 && (
        <text x={node.x + 16} y={node.y + 80} className="dia-board-sub">
          No pins used yet
        </text>
      )}
      {/* the DevKit's own blue LED on D2, which several programs light */}
      <g transform={`translate(${node.x + 22} ${node.y + node.h - 22})`}>
        {out.onboardLed > 0.02 && <circle r={11} fill="#2f7dff" opacity={0.4 + out.onboardLed * 0.5} className="dia-glow" />}
        <circle r={5} fill={out.onboardLed > 0.02 ? '#7fb2ff' : '#21506e'} stroke="#2a6f93" />
        <text x={12} y={4} className="dia-board-sub">
          LED on D2
        </text>
      </g>
    </g>
  );
}

// ---------------------------------------------------------------------------------- the view

const LEGEND: {key: string; label: string; sym: ReactNode}[] = [
  {key: 'line', label: 'Line: one connection', sym: <path d="M2 12h30" stroke="var(--brand-teal)" strokeWidth={2.6} strokeLinecap="round" />},
  {key: 'dot', label: 'Dot: lines joined here', sym: <><path d="M2 12h30M17 12v10" stroke={INK} strokeWidth={2} /><circle cx={17} cy={12} r={3.6} fill={INK} /></>},
  {key: 'gnd', label: 'GND: electricity goes back', sym: <path d="M17 2v8M8 10h18M11 15h12M14 20h6" stroke={INK} strokeWidth={2} strokeLinecap="round" />},
  {key: 'pwr', label: 'Power: 3.3 V or 5 V', sym: <path d="M17 22V8M9 8h16" stroke="var(--tone-danger)" strokeWidth={2} strokeLinecap="round" />},
  {key: 'res', label: 'Resistor: slows current', sym: <path d="M2 12h6l2-4 4 8 4-8 4 8 4-8 2 4h6" stroke={INK} strokeWidth={2} fill="none" strokeLinejoin="round" />},
  {key: 'led', label: 'LED: lights up from + to −', sym: <><path d="M2 12h30" stroke={INK} strokeWidth={2} /><path d="M11 4l10 8-10 8z" fill="var(--dia-fill)" stroke={INK} strokeWidth={2} strokeLinejoin="round" /><path d="M21 4v16" stroke={INK} strokeWidth={2.4} /></>},
  {key: 'sw', label: 'Switch: joins when pressed', sym: <><path d="M2 14h9M23 14h9M9 8h16" stroke={INK} strokeWidth={2} strokeLinecap="round" /><circle cx={11} cy={14} r={2.6} fill={INK} /><circle cx={23} cy={14} r={2.6} fill={INK} /></>},
];

/** a one-line verdict on the wiring: the same checks Run does, then the simulator's own warnings */
function WiringCheck({parts, wires}: {parts: Part[]; wires: Wire[]}) {
  const problems = useMemo(() => checkCircuit(parts, wires), [parts, wires]);
  const first = problems[0];
  if (first) {
    const text = problems.length > 1 ? `${problems.length} problems · ${first.text}` : first.text;
    return (
      <Badge tone={first.level === 'danger' ? 'danger' : 'warning'} title={problems.map((p) => p.text).join('\n')}>
        ⚠ {text}
      </Badge>
    );
  }
  const warn = out.result?.warnings.find((w) => w.level !== 'info');
  if (warn) return <Badge tone="danger">⚠ {warn.text}</Badge>;
  return <Badge tone="success">✓ Every leg is connected and nothing is backwards</Badge>;
}

type View = {k: number; x: number; y: number};
const FIT: View = {k: 1, x: 0, y: 0};

/** wheel or pinch to zoom around the pointer, drag empty space to pan */
function usePanZoom(svg: React.RefObject<SVGSVGElement | null>) {
  const [view, setView] = useState<View>(FIT);
  const toSvg = (cx: number, cy: number) => {
    const m = svg.current?.getScreenCTM();
    if (!m) return {x: 0, y: 0};
    const p = new DOMPoint(cx, cy).matrixTransform(m.inverse());
    return {x: p.x, y: p.y};
  };
  const zoomAt = (factor: number, cx?: number, cy?: number) =>
    setView((v) => {
      const k = Math.min(3, Math.max(0.5, v.k * factor));
      const r = svg.current?.getBoundingClientRect();
      const p = toSvg(cx ?? (r ? r.left + r.width / 2 : 0), cy ?? (r ? r.top + r.height / 2 : 0));
      // keep the point under the pointer still while the scale changes
      return {k, x: p.x - ((p.x - v.x) * k) / v.k, y: p.y - ((p.y - v.y) * k) / v.k};
    });
  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      zoomAt(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0025)), e.clientX, e.clientY);
    };
    el.addEventListener('wheel', wheel, {passive: false});
    return () => el.removeEventListener('wheel', wheel);
  });
  const drag = useRef<{px: number; py: number; v: View; id: number} | null>(null);
  const handlers = {
    onPointerDown: (e: React.PointerEvent) => {
      if ((e.target as Element).closest('.dia-part, .dia-line')) return;
      drag.current = {px: e.clientX, py: e.clientY, v: view, id: e.pointerId};
      (e.currentTarget as Element).setPointerCapture(e.pointerId);
    },
    onPointerMove: (e: React.PointerEvent) => {
      const g = drag.current;
      if (!g || g.id !== e.pointerId) return;
      const a = toSvg(g.px, g.py);
      const b = toSvg(e.clientX, e.clientY);
      setView({...g.v, x: g.v.x + (b.x - a.x), y: g.v.y + (b.y - a.y)});
    },
    onPointerUp: () => (drag.current = null),
  };
  return {view, setView, zoomAt, handlers, moved: view.k !== 1 || view.x !== 0 || view.y !== 0};
}

export default function DiagramView() {
  const parts = useStore((s) => s.parts);
  const wires = useStore((s) => s.wires);
  const d = useMemo(() => layoutDiagram(parts, wires), [parts, wires]);
  // what is picked out belongs to this drawing: a new one starts with nothing
  const [picked, setPicked] = useState<{of: typeof d; hot: {net?: string; part?: string; label: string}} | null>(null);
  const hot = picked?.of === d ? picked.hot : null;
  const setHot = (h: {net?: string; part?: string; label: string} | null) => setPicked(h && {of: d, hot: h});
  const [legend, setLegend] = useState(() => window.innerWidth > 900);
  useStore((s) => s.pressed); // redraw switches as they are pressed
  useLive();
  const byId = new Map(parts.map((p) => [p.id, p]));
  const svg = useRef<SVGSVGElement>(null);
  const pz = usePanZoom(svg);
  const running = useStore((s) => s.run === 'running');
  const hotNets = hot?.part ? new Set(d.nodes.find((n) => n.id === hot.part)?.terms.map((t) => t.net)) : hot?.net ? new Set([hot.net]) : null;

  const press = (id: string, down: boolean) =>
    useStore.setState((s) => {
      const next = new Set(s.pressed);
      if (down) next.add(id);
      else next.delete(id);
      return {pressed: next};
    });

  return (
    <div className="diagram" aria-label="Circuit diagram">
      <div className="diagram-head">
        <div className="dia-title">
          <strong>Circuit diagram</strong>
          <span>Each line is one connection. Its colour matches your wire, so you can check them one by one.</span>
          {!d.empty && <WiringCheck parts={parts} wires={wires} />}
        </div>
        <div className="flex shrink-0 gap-0.5" role="group" aria-label="Zoom">
          <Button size="icon-sm" variant="ghost" onClick={() => pz.zoomAt(1 / 1.25)} aria-label="Zoom out">
            <Minus aria-hidden="true" />
          </Button>
          <Button size="icon-sm" variant="ghost" onClick={() => pz.setView({k: 1, x: 0, y: 0})} aria-label="Fit to screen" disabled={!pz.moved}>
            <Maximize aria-hidden="true" />
          </Button>
          <Button size="icon-sm" variant="ghost" onClick={() => pz.zoomAt(1.25)} aria-label="Zoom in">
            <Plus aria-hidden="true" />
          </Button>
        </div>
        <Button size="sm" variant={legend ? 'default' : 'outline'} aria-pressed={legend} onClick={() => setLegend(!legend)}>
          <CircleHelp aria-hidden="true" />
          Symbols
        </Button>
      </div>
      {d.empty ? (
        <div className="diagram-empty">
          <span>{PART_ICONS.led}</span>
          Add a part to the breadboard and its circuit diagram appears here.
        </div>
      ) : (
        <div className="diagram-scroll">
          <svg
            ref={svg}
            viewBox={`-30 0 ${d.w + 30} ${d.h}`}
            style={{maxWidth: (d.w + 30) * 1.7, maxHeight: d.h * 1.7}}
            role="img"
            aria-label="Circuit diagram of your project"
            className={pz.moved ? 'zoomed' : ''}
            {...pz.handlers}
          >
            <g transform={`translate(${pz.view.x} ${pz.view.y}) scale(${pz.view.k})`}>
            <g className={`dia-lines ${hotNets ? 'dim' : ''}`}>
              {d.lines.map((l) => (
                <g
                  key={l.net}
                  className={`dia-line ${hotNets?.has(l.net) ? 'hot' : ''}`}
                  style={{['--wire' as string]: l.color ?? 'var(--dia-ink-soft)'}}
                  onPointerEnter={() => setHot({net: l.net, label: l.label})}
                  onPointerLeave={() => setHot(null)}
                >
                  {l.segs.map((s, i) => (
                    <path key={i} d={`M${s[0]} ${s[1]}L${s[2]} ${s[3]}`} className="dia-hitline" />
                  ))}
                  {l.paths.map((p, i) => (
                    <path key={`v${i}`} d={p} />
                  ))}
                  {/* while the code runs, a powered line shows electricity moving along it */}
                  {running && (out.result?.volts(l.net) ?? 0) > 1.6 && l.paths.map((p, i) => <path key={`f${i}`} d={p} className="dia-flow" />)}
                  {l.dots.map(([x, y], i) => (
                    <circle key={i} cx={x} cy={y} r={4.2} />
                  ))}
                </g>
              ))}
            </g>
            {d.nodes.map((n) => {
              if (n.type === 'board') return <Board key="board" node={n} />;
              const part = byId.get(n.id)!;
              const isHot = hot?.part === n.id;
              return (
                <g
                  key={n.id}
                  onPointerEnter={() => setHot({part: n.id, label: `${PARTS[part.type].name}: ${PARTS[part.type].blurb}`})}
                  onPointerLeave={() => {
                    setHot(null);
                    if (part.type === 'button') press(part.id, false);
                  }}
                  onPointerDown={part.type === 'button' ? () => press(part.id, true) : undefined}
                  onPointerUp={part.type === 'button' ? () => press(part.id, false) : undefined}
                  onClick={() => {
                    if (part.type === 'pir') actions.setProps(part.id, {motion: !part.props.motion}, false);
                    useStore.setState({selection: {kind: 'part', id: part.id}});
                  }}
                  style={{cursor: part.type === 'button' || part.type === 'pir' ? 'pointer' : undefined}}
                >
                  {TWO_LEG.has(part.type) ? <TwoLeg node={n} part={part} hot={isHot} /> : <Module node={n} part={part} hot={isHot} />}
                  {n.terms.map((t) =>
                    t.kind === 'gnd' ? <Ground key={t.leg} t={t} /> : t.kind === 'power' ? <Power key={t.leg} t={t} /> : t.kind === 'open' ? <Open key={t.leg} t={t} /> : null,
                  )}
                </g>
              );
            })}
            </g>
          </svg>
        </div>
      )}
      <div className={`diagram-hint ${hot ? 'in' : ''}`} aria-live="polite">
        {hot?.label}
      </div>
      {legend && !d.empty && (
        <ul className="diagram-legend" aria-label="What the symbols mean">
          {LEGEND.map((s) => (
            <li key={s.key}>
              <svg width={34} height={24} viewBox="0 0 34 24" aria-hidden>
                {s.sym}
              </svg>
              {s.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
