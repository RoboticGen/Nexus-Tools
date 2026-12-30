// Wiring checks a teacher would do before plugging in the USB cable: shorts, backwards LEDs,
// legs left in an empty column, a part with both legs in one column, and modules missing power.
// They read the wiring alone (no code has to run), so Run can warn before anything starts.

import {legLabel, legSockets, PARTS, type Part, type PartType} from './parts';
import {buildNets, type Wire} from './solve';
import {SOCKET_BY_ID} from './sockets';

export type Problem = {key: string; level: 'warn' | 'danger'; partId?: string; text: string};

const POWER = new Set(['3V3', '5V']);
const isSource = (net: string) => POWER.has(net) || net.startsWith('GPIO');
const pinName = (net: string) => (net.startsWith('GPIO') ? `D${net.slice(4)}` : net === '5V' ? 'VIN' : net);
/** parts that let current through in either direction, so "a resistor to GND" counts as GND side */
const PASSIVE: ReadonlySet<PartType> = new Set(['resistor', 'ldr']);

const called = (t: PartType) => (/[A-Z]{2}/.test(PARTS[t].name) ? PARTS[t].name : PARTS[t].name.toLowerCase());

export function checkCircuit(parts: Part[], wires: Wire[]): Problem[] {
  const dsu = buildNets(parts, wires);
  const net = (p: Part, leg: string) => dsu.find(`${p.id}:${leg}`);
  const wireNet = (w: Wire) => dsu.find(SOCKET_BY_ID.get(w.a)?.bus ?? `wire:${w.id}`);
  const out: Problem[] = [];

  // shorts first: everything else is moot while one is there
  for (const rail of ['3V3', '5V'])
    if (dsu.find(rail) === dsu.find('GND'))
      out.push({key: `short-${rail}`, level: 'danger', text: `Short circuit: ${pinName(rail)} is joined straight to GND. Find the wire that connects them and move it.`});
  if (dsu.find('3V3') === dsu.find('5V')) out.push({key: 'short-3v3-5v', level: 'danger', text: 'VIN (5 V) is joined straight to 3V3. Those two must never touch.'});

  // how many things touch each net: part legs, plus the board's own pins and wire ends
  const touch = new Map<string, number>();
  const bump = (n: string) => touch.set(n, (touch.get(n) ?? 0) + 1);
  for (const p of parts) {
    const def = PARTS[p.type];
    const joined = new Set((def.buses ?? []).flatMap((b) => b.slice(1)));
    for (const l of def.legs) if (!joined.has(l.name)) bump(net(p, l.name));
  }
  for (const w of wires) bump(wireNet(w));

  // which side of the circuit a net is on: straight to a pin/power, straight to GND, or through
  // a resistor to one of those
  const board = (n: string) => (n === dsu.find('GND') ? 'gnd' : isSource(n) || [...POWER].some((r) => dsu.find(r) === n) ? 'src' : null);
  // a solar cell powers a circuit on its own: its + is a source and its − the circuit's ground
  const solarPlus = new Set(parts.filter((p) => p.type === 'solar').map((p) => net(p, '+')));
  const solarMinus = new Set(parts.filter((p) => p.type === 'solar').map((p) => net(p, '-')));
  const direct = (n: string) => board(n) ?? (solarPlus.has(n) ? 'src' : solarMinus.has(n) ? 'gnd' : null);
  const srcName = (n: string) => (solarPlus.has(n) && !board(n) ? "the solar cell's +" : pinName(n));
  const gndName = (n: string) => (solarMinus.has(n) && !board(n) ? 'its − lead' : 'GND');
  const side = (n: string): 'gnd' | 'src' | null => {
    const d = direct(n);
    if (d) return d;
    for (const p of parts) {
      if (!PASSIVE.has(p.type)) continue;
      const [a, b] = PARTS[p.type].legs.map((l) => net(p, l.name));
      if (a === n && direct(b)) return direct(b);
      if (b === n && direct(a)) return direct(a);
    }
    return null;
  };

  for (const p of parts) {
    const def = PARTS[p.type];
    const name = called(p.type);
    const socks = legSockets(p);
    const joined = new Set((def.buses ?? []).flatMap((b) => b.slice(1)));
    const legs = def.legs.filter((l) => !joined.has(l.name));

    // a leg alone in its column (no other leg, no wire, no board pin)
    for (const l of legs) {
      const n = net(p, l.name);
      const i = def.legs.indexOf(l);
      const s = socks[i];
      const boardPin = board(n) !== null;
      if (!boardPin && (touch.get(n) ?? 0) <= 1)
        out.push({key: `open-${p.id}-${l.name}`, level: 'warn', partId: p.id, text: `The ${name}'s ${legLabel(p.type, l.name, p.props).text} (${s?.label ?? '?'}) isn't connected to anything. Add a wire from its column.`});
    }

    // two-legged parts with both legs in one column do nothing
    if (legs.length === 2 && net(p, legs[0].name) === net(p, legs[1].name))
      out.push({key: `same-${p.id}`, level: 'warn', partId: p.id, text: `Both legs of the ${name} are in the same column, so no current goes through it. Turn it so its legs are in different columns.`});

    if (p.type === 'led') {
      const a = net(p, 'A');
      const k = net(p, 'K');
      if (side(a) === 'gnd' && side(k) === 'src')
        out.push({key: `rev-${p.id}`, level: 'warn', partId: p.id, text: 'This LED is backwards: its long leg (+) goes to GND and its short leg (−) to the pin. Turn it around.'});
      else if (direct(a) === 'src' && direct(k) === 'gnd')
        out.push({key: `nores-${p.id}`, level: 'warn', partId: p.id, text: `This LED has no resistor: ${srcName(a)} goes straight through it to ${gndName(k)}, which can burn it out. Add a 220 Ω resistor.`});
    }
    if (p.type === 'rgbled') {
      const k = net(p, 'K');
      const anode = p.props.common === 'anode';
      if (anode ? k === dsu.find('GND') : [...POWER].some((r) => dsu.find(r) === k))
        out.push({key: `common-${p.id}`, level: 'warn', partId: p.id, text: `This RGB LED is set to common ${anode ? 'anode, but its longest leg goes to GND' : 'cathode, but its longest leg goes to power'}. Pick "Common ${anode ? 'cathode' : 'anode'}" if that's your LED, or wire that leg to ${anode ? '3V3' : 'GND'}.`});
    }
    if (p.type === 'buzzer' && side(net(p, '+')) === 'gnd' && side(net(p, '-')) === 'src')
      out.push({key: `rev-${p.id}`, level: 'warn', partId: p.id, text: 'The buzzer is backwards: its + leg goes to GND. Turn it around.'});

    // modules: power and GND legs must reach power and GND
    if (p.type === 'pir' || p.type === 'ultrasonic' || p.type === 'servo' || p.type === 'pot') {
      for (const l of def.legs) {
        const {sign} = legLabel(p.type, l.name, p.props);
        const n = net(p, l.name);
        if (sign === '+' && direct(n) !== 'src' && !POWER.has(n))
          out.push({key: `pwr-${p.id}`, level: 'warn', partId: p.id, text: `The ${name}'s ${legLabel(p.type, l.name, p.props).text} isn't connected to power. Wire it to ${p.type === 'pot' || p.type === 'pir' ? '3V3' : 'VIN'}.`});
        if (sign === '-' && n !== dsu.find('GND'))
          out.push({key: `gnd-${p.id}`, level: 'warn', partId: p.id, text: `The ${name}'s ${legLabel(p.type, l.name, p.props).text} isn't connected to GND.`});
      }
    }
  }

  // a board pin wired straight to GND or power
  for (const w of wires)
    for (const id of [w.a, w.b]) {
      const bus = SOCKET_BY_ID.get(id)?.bus ?? '';
      if (!bus.startsWith('GPIO')) continue;
      const n = dsu.find(bus);
      const to = n === dsu.find('GND') ? 'GND' : [...POWER].some((r) => dsu.find(r) === n) ? 'power' : null;
      if (to && !out.some((q) => q.key === `pin-${bus}`)) out.push({key: `pin-${bus}`, level: 'danger', text: `${pinName(bus)} is wired straight to ${to}. That can damage the pin.`});
    }
  return out;
}
