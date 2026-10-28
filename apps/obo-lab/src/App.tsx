import {Suspense, lazy, useEffect, useState} from 'react';
import {Scene} from './scene/Scene';
import {ix} from './scene/ix';
import {run, stop} from './sim/engine';
import {actions, useStore} from './store';
import {CodePanel} from './ui/CodePanel';
import {Console, Inspector, SocketTooltip, Toast, Tray, Warnings} from './ui/Panels';
import {OboGuide} from './ui/OboGuide';
import {Splash} from './ui/Splash';
import {TopBar} from './ui/TopBar';

const Celebrate = lazy(() => import('./ui/Celebrate'));

function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement)?.closest('input, textarea, .cm-editor');
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key === 'Enter') {
        e.preventDefault();
        run();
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
        if (st.placing || st.wiringFrom || st.selection) {
          useStore.setState({placing: null, wiringFrom: null, selection: null});
          ix.ghost = null;
        } else if (st.run === 'running') stop();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (st.selection) actions.remove(st.selection);
      } else if (e.key.toLowerCase() === 'r') {
        if (st.placing) useStore.setState({placing: {...st.placing, rot: (st.placing.rot + 1) % 4}});
        else if (st.selection?.kind === 'part') actions.rotatePart(st.selection.id);
      } else if (e.key === '1') actions.setView('angle');
      else if (e.key === '2') actions.setView('top');
      else if (e.key === '3') actions.setView('front');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

export default function App() {
  useShortcuts();
  const [codeOpen, setCodeOpen] = useState(() => window.innerWidth > 900);
  const [width, setWidth] = useState(440);
  const celebrate = useStore((s) => s.celebrate);
  const [party, setParty] = useState(0);
  useEffect(() => {
    if (celebrate) setParty(celebrate);
  }, [celebrate]);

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
      <TopBar codeOpen={codeOpen} onToggleCode={() => setCodeOpen(!codeOpen)} />
      <main className={`workspace ${codeOpen ? 'with-code' : ''}`}>
        <section className="stage">
          <Scene />
          <Tray />
          <Warnings />
          <div className="dock">
            <Inspector />
          </div>
          <OboGuide />
          <Splash />
          <SocketTooltip />
          <Toast />
          {party > 0 && (
            <Suspense fallback={null}>
              <Celebrate key={party} onDone={() => setParty(0)} />
            </Suspense>
          )}
        </section>
        <aside className="code" aria-label="Code">
          <div className="resizer" onPointerDown={drag} />
          <div className="code-head">
            <span>main.py</span>
            <span className="muted">MicroPython · ESP32</span>
          </div>
          <CodePanel />
          <Console />
        </aside>
      </main>
    </div>
  );
}
