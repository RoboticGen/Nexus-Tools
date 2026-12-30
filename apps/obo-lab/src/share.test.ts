import {afterEach, expect, it, vi} from 'vitest';
import {openSharedLink, shareLink} from './share';
import {stop} from './sim/engine';
import {useStore} from './store';

vi.mock('./sim/engine', () => ({stop: vi.fn()}));

afterEach(() => vi.unstubAllGlobals());

it('a share link carries the whole project, battery included', async () => {
  let url = '';
  const location = {origin: 'https://lab.test', pathname: '/', hash: ''};
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('location', location);
  vi.stubGlobal('history', {replaceState: () => {}});
  vi.stubGlobal('navigator', {clipboard: {writeText: async (t: string) => void (url = t)}});

  const {parts, wires} = useStore.getState();
  expect(parts.length).toBeGreaterThan(0);
  const project = {parts, wires, boards: [], battery: {charge: 0.5, usb: false}, code: 'print("hi")\n', projectName: 'Torch'};
  useStore.setState(project);
  await shareLink();

  useStore.setState({parts: [], wires: [], battery: null, code: '', projectName: ''});
  location.hash = new URL(url).hash;
  await openSharedLink();
  expect(useStore.getState()).toMatchObject(project);
  expect(stop).toHaveBeenCalled();
});
