import {Suspense, lazy, useEffect, useState} from 'react';

import {watchForKit} from './device/kit';
import {ix} from './scene/ix';
import {Scene} from './scene/Scene';
import {debug, prewarm, run, stop} from './sim/engine';
import {actions, useStore} from './store';
import {ButtonPreview} from './ui/ButtonPreview';
import {OboGuide} from './ui/OboGuide';
import {BoardControls, Console, CopyCode, Inspector, SocketTooltip, Toast, Tray, Warnings} from './ui/Panels';
import {Preflight} from './ui/Preflight';
import {SensorChips} from './ui/SensorChips';
import {Splash} from './ui/Splash';
import {TopBar} from './ui/TopBar';
import {VideoCard} from './ui/Videos';

if (process.env.NODE_ENV === 'development') {
  // handy for poking at the simulator from the devtools console
  Promise.all([import('./store'), import('./sim/engine'), import('@react-three/fiber')]).then(([store, engine, fiber]) => {
    // `step(n)` renders n frames by hand, e.g. while the tab is in the background
    const step = (n = 60) => {
      let t = performance.now();
      for (let i = 0; i < n; i++) fiber.advance((t += 16.7), true);
    };
    Object.assign(window, {obo: {store: store.useStore, actions: store.actions, engine, step}});
  });
}

const DiagramView = lazy(() => import('./ui/Diagram'));
const loadCodePanel = () => import('./ui/CodePanel');
const CodePanel = lazy(() => loadCodePanel().then((m) => ({default: m.CodePanel})));
const DebugBar = lazy(() => loadCodePanel().then((m) => ({default: m.DebugBar})));

// the MicroPython engine and the editor wait until the board is on screen, so they don't compete with it
function afterBoardLoads() {
  prewarm();
  void loadCodePanel();
}

function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // sliders and buttons keep shortcuts working; only text fields and the editor swallow them
      const typing = (e.target as HTMLElement)?.closest?.('input:not([type=range]):not([type=checkbox]), textarea, .monaco-editor, [contenteditable]');
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation(); // the editor has its own use for these keys
        run();
        return;
      }
      if (e.key === 'F8') {
        e.preventDefault();
        e.stopPropagation();
        if (useStore.getState().paused) debug.continue();
        else debug.pause();
        return;
      }
      if (e.key === 'F10') {
        e.preventDefault();
        e.stopPropagation();
        debug.step();
        return;
      }
      if (typing) return;
      const st = useStore.getState();
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) actions.redo();
        else actions.undo();
      } else if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        actions.redo();
      } else if (e.key === 'Escape') {
        if (st.placing || st.placingBoard || st.wiringFrom || st.selection || st.meter) {
          useStore.setState({placing: null, placingBoard: null, wiringFrom: null, selection: null, meter: null});
          ix.ghost = null;
          ix.boardGhost = null;
        } else if (st.run === 'running') stop();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (st.selection) actions.remove(st.selection);
      } else if (e.key.toLowerCase() === 'r') {
        if (st.placing) useStore.setState({placing: {...st.placing, rot: (st.placing.rot + 1) % 4}});
        else if (st.selection?.kind === 'part') actions.rotatePart(st.selection.id);
      } else if (e.key === '1') actions.setView('angle');
      else if (e.key === '2') actions.setView('top');
      else if (e.key === '3') actions.setView('front');
      else if (e.key === '4') useStore.setState({diagram: !st.diagram});
    };
    // before the editor sees them
    window.addEventListener('keydown', onKey, {capture: true});
    return () => window.removeEventListener('keydown', onKey, {capture: true});
  }, []);
}

function useTheme() {
  const theme = useStore((s) => s.theme);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#0b1620' : '#ffffff');
  }, [theme]);
}

export default function App() {
  useShortcuts();
  useTheme();
  useEffect(() => {
    watchForKit();
  }, []);
  const [codeOpen, setCodeOpen] = useState(() => window.innerWidth > 900);
  const diagram = useStore((s) => s.diagram);
  const [editorOn, setEditorOn] = useState(codeOpen);
  // input() needs the serial monitor, which lives in the code panel
  useEffect(
    () =>
      useStore.subscribe((s, p) => {
        if (!s.awaitingInput || p.awaitingInput) return;
        setCodeOpen(true);
        setEditorOn(true);
      }),
    [],
  );
  const [width, setWidth] = useState(440);

  const drag = (e: React.PointerEvent) => {
    const x0 = e.clientX;
    const w0 = width;
    const move = (ev: PointerEvent) => setWidth(Math.min(760, Math.max(320, w0 - (ev.clientX - x0))));
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      document.body.classList.remove('resizing');
    };
    document.body.classList.add('resizing');
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  return (
    <div className="app" style={{['--code-w' as string]: `${width}px`}}>
      <TopBar codeOpen={codeOpen} onToggleCode={() => {
          setCodeOpen(!codeOpen);
          setEditorOn(true);
        }} />
      <main className={`workspace ${codeOpen ? 'with-code' : ''}`}>
        <section className={`stage ${diagram ? 'show-diagram' : ''}`}>
          <Scene />
          <SensorChips />
          {diagram && (
            <Suspense fallback={null}>
              <DiagramView />
            </Suspense>
          )}
          <Tray />
          <Warnings />
          <BoardControls />
          <div className="dock">
            <Inspector />
          </div>
          <OboGuide />
          <VideoCard />
          <Preflight />
          <Splash onLoaded={afterBoardLoads} />
          <SocketTooltip />
          <Toast />
          <ButtonPreview />
        </section>
        <aside className="code" aria-label="Code">
          <div className="resizer" onPointerDown={drag} />
          <div className="code-head">
            <span>main.py</span>
            <span className="code-head-end">
              <span className="muted">MicroPython · ESP32</span>
              <CopyCode />
            </span>
          </div>
          {editorOn && (
            <Suspense fallback={null}>
              <CodePanel />
              <DebugBar />
            </Suspense>
          )}
          <Console />
        </aside>
      </main>
    </div>
  );
}
