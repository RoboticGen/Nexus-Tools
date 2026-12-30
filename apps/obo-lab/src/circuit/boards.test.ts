import {afterEach, describe, expect, it} from 'vitest';

import {BOARD_SPECS, boardBlocked, boardSockets, type Breadboard} from './boards';
import {checkCircuit} from './check';
import {legSockets, type Part} from './parts';
import {SOCKETS, SOCKET_BY_ID, setExtraSockets} from './sockets';
import {buildNets} from './solve';

const mini: Breadboard = {id: 'brd1', size: 'mini', x: -90, z: 0};
afterEach(() => setExtraSockets([]));

describe('extra breadboards', () => {
  it('have the right number of holes for their size', () => {
    for (const [size, spec] of Object.entries(BOARD_SPECS)) expect(boardSockets({id: 'b', size: size as Breadboard['size'], x: 0, z: 0}).length).toBe(spec.holes);
  });

  it('join five holes per column half, and each rail along its length', () => {
    setExtraSockets(boardSockets({id: 'brd2', size: 'full', x: 0, z: 120}));
    const col = SOCKETS.filter((s) => s.bus === 'brd2:col40top');
    expect(col.map((s) => s.label)).toEqual(['a40', 'b40', 'c40', 'd40', 'e40']);
    expect(SOCKETS.filter((s) => s.bus === 'brd2:railT+').length).toBe(50);
  });

  it('carry a circuit: an LED on a mini board wired to the OBO PLAY passes the checks', () => {
    setExtraSockets(boardSockets(mini));
    const at = (h: string) => SOCKET_BY_ID.get(`brd1:${h}`)!;
    const led: Part = {id: 'led1', type: 'led', x: at('e5').x, z: at('e5').z, rot: 0, props: {color: 'red'}};
    const res: Part = {id: 'r1', type: 'resistor', x: at('b6').x, z: at('b6').z, rot: 0, props: {ohms: 220}};
    expect(legSockets(led).map((s) => s?.id)).toEqual(['brd1:e5', 'brd1:e6']);
    const wires = [
      {id: 'w1', a: 'h2:D25', b: 'brd1:a5', color: '#f00'},
      {id: 'w2', a: 'brd1:a10', b: 'h1:GND', color: '#000'},
    ];
    const nets = buildNets([led, res], wires);
    expect(nets.find('led1:A')).toBe('GPIO25');
    expect(checkCircuit([led, res], wires)).toEqual([]);
  });

  it('must stand on the desk, clear of the OBO PLAY and of each other', () => {
    expect(boardBlocked({size: 'half', x: 0, z: 0}, [])).toMatch(/OBO PLAY/);
    expect(boardBlocked({size: 'mini', x: -90, z: 0}, [])).toBeNull();
    expect(boardBlocked({size: 'mini', x: -95, z: 5}, [mini])).toMatch(/other breadboard/);
    expect(boardBlocked({size: 'mini', x: -95, z: 5}, [mini], [], 'brd1')).toBeNull();
    expect(boardBlocked({size: 'full', x: 0, z: 400}, [])).toMatch(/desk/);
  });
});
