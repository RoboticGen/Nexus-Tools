import {expect, test, vi} from 'vitest';

import {actions, useStore} from './store';

vi.stubGlobal('window', globalThis); // autosave's timer
const parts = () => useStore.getState().parts.map((p) => p.type);

test('undo and redo follow the circuit, not the code or a sensor being played with', () => {
  actions.clearBoard();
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
