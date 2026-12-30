import {expect, test, vi} from 'vitest';

import {actions, circuitFile, isStartCircuit, useStore} from './store';

vi.stubGlobal('window', globalThis); // autosave's timer
const parts = () => useStore.getState().parts.map((p) => p.type);
const find = (type: string) => useStore.getState().parts.find((p) => p.type === type)!;

test('undo and redo follow the circuit, not the code or a sensor being played with', () => {
  actions.clearAll();
  useStore.temporal.getState().clear();

  const id = actions.addPart('ldr', 0, 0, 0, {});
  useStore.setState({code: 'print(1)'});
  actions.setProps(id, {light: 0.9}, false);
  actions.addPart('led', 0, 0, 0, {});
  expect(useStore.temporal.getState().pastStates).toHaveLength(2);

  actions.undo();
  expect(parts()).toEqual(['ldr']);
  expect(useStore.getState()).toMatchObject({code: 'print(1)', selection: null, parts: [{props: {light: 0.9}}]});
  actions.undo();
  expect(parts()).toEqual([]);
  actions.redo();
  actions.redo();
  expect(parts()).toEqual(['ldr', 'led']);
});

test('a circuit saved in a project comes back the same, and something else is refused', () => {
  actions.loadExample('traffic');
  actions.addBoard('half', 100, 0);
  actions.plugBattery();
  const saved = JSON.parse(JSON.stringify(circuitFile()));
  actions.loadCircuit(null);
  expect(isStartCircuit(circuitFile())).toBe(true);

  expect(actions.loadCircuit(saved)).toBe(true);
  expect(circuitFile()).toEqual(saved);
  expect(useStore.temporal.getState().pastStates).toHaveLength(0); // undo can't leave the project
  expect(actions.loadCircuit({parts: 'no'})).toBe(false);
  expect(circuitFile()).toEqual(saved);
});

test('an example is work once it is changed, not while its sensors are played with', () => {
  actions.loadExample('night');
  actions.setProps(find('ldr').id, {light: 0.1}, false);
  expect(isStartCircuit(circuitFile())).toBe(true);
  actions.setProps(find('led').id, {color: 'blue'});
  expect(isStartCircuit(circuitFile())).toBe(false);
});
