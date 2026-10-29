import {useEffect, useRef, useState} from 'react';
import {EXAMPLES} from '../examples';
import {shareLink} from '../share';
import {useVideos} from './Videos';
import {run, setMuted, sound$, stop} from '../sim/engine';
import {actions, toast, useStore} from '../store';
import {Icon} from './icons';

export function TopBar({codeOpen, onToggleCode}: {codeOpen: boolean; onToggleCode: () => void}) {
  const state = useStore((s) => s.run);
  const name = useStore((s) => s.projectName);
  const line = useStore((s) => s.currentLine);
  const canUndo = useStore((s) => s.past.length > 0);
  const canRedo = useStore((s) => s.future.length > 0);
  const [muted, setMute] = useState(sound$.muted);
  const running = state === 'running' || state === 'booting';
  const paused = useStore((s) => s.paused);
  const diagram = useStore((s) => s.diagram);
  // the code was edited since this run started
  const stale = useStore((s) => (s.run === 'running' || s.run === 'booting') && s.ranCode !== null && s.code !== s.ranCode);

  return (
    <header className="topbar">
      <div className="brand">
        <img className="brand-logo only-light" src="/brand/academy-logo.png" alt="RoboticGen Academy" width={120} height={38} />
        <img className="brand-logo only-dark" src="/brand/academy-logo-dark.png" alt="RoboticGen Academy" width={120} height={38} />
        <div className="brand-text">
          <span className="brand-name">OBO PLAY</span>
          <span className="brand-sub">Simulator</span>
        </div>
        <input
          className="project-name"
          value={name}
          aria-label="Project name"
          onChange={(e) => useStore.setState({projectName: e.target.value})}
          spellCheck={false}
        />
      </div>

      <div className="run-group">
        <button className={`run-btn ${running ? 'is-stop' : ''}`} onClick={() => (running ? stop() : run())} title={running ? 'Stop (Esc)' : 'Run (⌘/Ctrl + Enter)'}>
          <span className="run-icon">{running ? Icon.stop : Icon.play}</span>
          {running ? 'Stop' : 'Run'}
        </button>
        <span className={`status status-${paused ? 'paused' : state}`} aria-live="polite">
          <i />
          {state === 'booting' && 'Starting…'}
          {state === 'running' && (paused ? `Paused · line ${paused.line}` : line ? `Running · line ${line}` : 'Running')}
          {state === 'idle' && 'Ready'}
          {state === 'done' && 'Finished'}
          {state === 'error' && 'Error'}
        </span>
        {stale && (
          <button className="rerun" onClick={() => run()} title="Your code changed since you pressed Run">
            {Icon.play} Run again
          </button>
        )}
      </div>

      <div className="tools">
        <ExamplesMenu />
        <LearnMenu />
        <div className="seg" role="group" aria-label="History">
          <button className="icon-btn" onClick={actions.undo} disabled={!canUndo} title="Undo (⌘/Ctrl + Z)">
            {Icon.undo}
          </button>
          <button className="icon-btn" onClick={actions.redo} disabled={!canRedo} title="Redo (⌘/Ctrl + Shift + Z)">
            {Icon.redo}
          </button>
        </div>
        <div className="seg" role="group" aria-label="Camera">
          <button className="icon-btn" onClick={() => actions.setView('angle')} title="3D view (1)">
            {Icon.cube}
          </button>
          <button className="icon-btn" onClick={() => actions.setView('top')} title="Top view (2)">
            {Icon.top}
          </button>
        </div>
        <button className={`icon-btn diagram-btn ${diagram ? 'on' : ''}`} onClick={() => useStore.setState({diagram: !diagram})} title="Circuit diagram (4)" aria-pressed={diagram}>
          {Icon.diagram}
          <span>Diagram</span>
        </button>
        <button
          className="icon-btn"
          onClick={() => {
            setMuted(!muted);
            setMute(!muted);
          }}
          title={muted ? 'Sound off' : 'Sound on'}
        >
          {muted ? Icon.mute : Icon.sound}
        </button>
        <ThemeToggle />
        <FileMenu />
        <button className={`icon-btn code-toggle ${codeOpen ? 'on' : ''}`} onClick={onToggleCode} title="Show code">
          {Icon.code}
        </button>
      </div>
    </header>
  );
}

function useClickAway(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: PointerEvent) => ref.current && !ref.current.contains(e.target as Node) && close();
    const k = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('pointerdown', h);
    window.addEventListener('keydown', k);
    return () => {
      window.removeEventListener('pointerdown', h);
      window.removeEventListener('keydown', k);
    };
  }, [open, close]);
  return ref;
}

function ExamplesMenu() {
  const [open, setOpen] = useState(false);
  const ref = useClickAway(open, () => setOpen(false));
  const groups = ['Basics', 'Projects'] as const;
  return (
    <div className="menu" ref={ref}>
      <button className="pill-btn" onClick={() => setOpen(!open)} aria-expanded={open}>
        {Icon.book}
        <span className="pill-label">Examples</span>
      </button>
      {open && (
        <div className="menu-pop examples-pop">
          {groups.map((g) => (
            <div key={g}>
              <div className="menu-label">{g}</div>
              {EXAMPLES.filter((e) => e.group === g).map((e, i) => (
                <button
                  key={e.id}
                  className="menu-item"
                  style={{animationDelay: `${i * 22}ms`}}
                  onClick={() => {
                    stop(true);
                    actions.loadExample(e.id);
                    setOpen(false);
                    toast(`Loaded “${e.title}”. Press Run!`);
                  }}
                >
                  <strong>{e.title}</strong>
                  <span>{e.summary}</span>
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function ThemeToggle() {
  const theme = useStore((s) => s.theme);
  const next = theme === 'dark' ? 'light' : 'dark';
  return (
    <button className="icon-btn theme-btn" onClick={() => useStore.setState({theme: next})} title={`Switch to ${next} mode`} aria-label={`Switch to ${next} mode`}>
      <span key={theme} className="theme-icon">
        {theme === 'dark' ? Icon.moon : Icon.sun}
      </span>
    </button>
  );
}

function LearnMenu() {
  const [open, setOpen] = useState(false);
  const ref = useClickAway(open, () => setOpen(false));
  const videos = useVideos();
  if (!videos.length) return null;
  return (
    <div className="menu" ref={ref}>
      <button className="pill-btn" onClick={() => setOpen(!open)} aria-expanded={open}>
        {Icon.learn}
        <span className="pill-label">Learn</span>
      </button>
      {open && (
        <div className="menu-pop learn-pop">
          <div className="menu-label">Videos with Obo</div>
          {videos.map((v, i) => (
            <button
              key={v.id}
              className="menu-item video-item"
              style={{animationDelay: `${i * 30}ms`}}
              onClick={() => {
                useStore.setState({video: v.id});
                setOpen(false);
              }}
            >
              <img src={`/videos/${v.id}.jpg`} alt="" width={88} height={50} />
              <span>
                <strong>{v.title}</strong>
                <span>{v.caption}</span>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function FileMenu() {
  const [open, setOpen] = useState(false);
  const ref = useClickAway(open, () => setOpen(false));
  const file = useRef<HTMLInputElement>(null);
  const save = () => {
    const {parts, wires, code, projectName} = useStore.getState();
    const blob = new Blob([JSON.stringify({app: 'obo-play-sim', version: 1, projectName, parts, wires, code}, null, 2)], {type: 'application/json'});
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${projectName.replace(/[^\w-]+/g, '-').toLowerCase() || 'project'}.obo.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    setOpen(false);
  };
  const open_ = async (f: File) => {
    try {
      const data = JSON.parse(await f.text());
      if (!Array.isArray(data.parts) || !Array.isArray(data.wires) || typeof data.code !== 'string') throw new Error('bad file');
      stop(true);
      actions.loadProject(data);
      toast(`Opened ${f.name}`);
    } catch {
      toast('That file isn’t an OBO PLAY project');
    }
  };
  return (
    <div className="menu" ref={ref}>
      <button className="icon-btn" onClick={() => setOpen(!open)} aria-expanded={open} title="Project">
        {Icon.more}
      </button>
      {open && (
        <div className="menu-pop file-pop">
          <button
            className="menu-item compact"
            onClick={() => {
              shareLink();
              setOpen(false);
            }}
          >
            Copy a share link
          </button>
          <button className="menu-item compact" onClick={save}>
            Save project to a file
          </button>
          <button className="menu-item compact" onClick={() => file.current?.click()}>
            Open a project file…
          </button>
          <button
            className="menu-item compact danger"
            onClick={() => {
              stop(true);
              actions.clearBoard();
              useStore.setState({code: 'from machine import Pin\nimport time\n\n', projectName: 'My project'});
              setOpen(false);
            }}
          >
            New empty board
          </button>
          <input ref={file} type="file" accept=".json,application/json" hidden onChange={(e) => e.target.files?.[0] && open_(e.target.files[0])} />
        </div>
      )}
    </div>
  );
}
