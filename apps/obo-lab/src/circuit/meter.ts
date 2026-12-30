// Multimeter readings between the red and black probes (each a socket id).

import {SOCKET_BY_ID} from './sockets';
import {analyse, buildNets, passiveEls, type El, type SolveResult, type Wire} from './solve';

import type {Part} from './parts';

export type MeterMode = 'cont' | 'volts' | 'ohms';

/** at or above this the meter shows OL */
export const OPEN_OHMS = 20e6;
/** continuity beeps below this, like a classroom meter */
export const BEEP_OHMS = 30;

const TEST_R = 1000;
const REF = '\0black';

/** Ω between the probes from the passive parts alone, as if the power were off; Infinity when open */
export function measureOhms(parts: Part[], wires: Wire[], pressed: ReadonlySet<string>, red: string, black: string) {
  const nets = buildNets(parts, wires);
  const a = SOCKET_BY_ID.get(red)!.bus;
  const ref = nets.find(SOCKET_BY_ID.get(black)!.bus);
  // the black probe is the reference node; analyse() looks the reference up by the name 'GND'
  const node = (k: string) => (k === 'GND' || nets.find(k) === ref ? REF : nets.find(k));
  const els: El[] = [{k: 'V', a, v: 1, r: TEST_R}, ...parts.flatMap((p) => passiveEls(p, pressed))];
  const v = analyse(els, node).volts(a) ?? 0;
  const r = (TEST_R * v) / (1 - v);
  return r >= OPEN_OHMS || !(r >= 0) ? Infinity : r;
}

/** DC volts of the red probe relative to the black one */
export function measureVolts(result: SolveResult, red: string, black: string) {
  return (result.volts(SOCKET_BY_ID.get(red)!.bus) ?? 0) - (result.volts(SOCKET_BY_ID.get(black)!.bus) ?? 0);
}
