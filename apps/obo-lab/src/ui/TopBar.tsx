import {type ReactNode, useEffect, useRef, useState} from 'react';
import {EXAMPLES} from '../examples';
import {run, setMuted, sound$, stop} from '../sim/engine';
import {actions, toast, useStore} from '../store';
import {Icon} from './icons';

export function TopBar({codeOpen, onToggleCode}: {codeOpen: boolean; onToggleCode: () => void}) {
  const state = useStore((s) => s.run);
  const line = useStore((s) => s.currentLine);
  const canUndo = useStore((s) => s.past.length > 0);
  const canRedo = useStore((s) => s.future.length > 0);
  const [muted, setMute] = useState(sound$.muted);
  const running = state === 'running' || state === 'booting';
  const toggleSound = () => {
    setMuted(!muted);
    setMute(!muted);
  };

  return (
    <header className="topbar">
      <div className="brand">
        <img className="brand-wordmark" src="/brand/obo-lab-wordmark.webp" alt="OBO Lab" width={163} height={34} />
        <ProjectName />
      </div>

      <div className="run-group">
        <button className={`run-btn ${running ? 'is-stop' : ''}`} onClick={() => (running ? stop() : run())} title={running ? 'Stop (Esc)' : 'Run (⌘/Ctrl + Enter)'}>
          <span className="run-icon">{running ? Icon.stop : Icon.play}</span>
          {running ? 'Stop' : 'Run'}
        </button>
        <span className={`status status-${state}`} aria-live="polite">
          <i />
          {state === 'booting' && 'Starting…'}
          {state === 'running' && (line ? `Running · line ${line}` : 'Running')}
          {state === 'idle' && 'Ready'}
          {state === 'done' && 'Finished'}
          {state === 'error' && 'Error'}
        </span>
      </div>

      <div className="tools">
        <ExamplesMenu />
        <div className="seg history" role="group" aria-label="History">
          <button className="icon-btn" onClick={actions.undo} disabled={!canUndo} title="Undo (⌘/Ctrl + Z)">
            {Icon.undo}
          </button>
          <button className="icon-btn" onClick={actions.redo} disabled={!canRedo} title="Redo (⌘/Ctrl + Shift + Z)">
            {Icon.redo}
          </button>
        </div>
        <button className="icon-btn" onClick={toggleSound} title={muted ? 'Sound off' : 'Sound on'}>
          {muted ? Icon.mute : Icon.sound}
        </button>
        <FileMenu>
          <button className="menu-item compact" onClick={toggleSound}>
            {muted ? Icon.mute : Icon.sound} {muted ? 'Sound is off' : 'Sound is on'}
          </button>
        </FileMenu>
        <button className={`icon-btn code-toggle ${codeOpen ? 'on' : ''}`} onClick={onToggleCode} title="Show code">
          {Icon.code}
        </button>
      </div>
    </header>
  );
}

function ProjectName() {
  const name = useStore((s) => s.projectName);
  const input = useRef<HTMLInputElement>(null);
  const before = useRef(name);
  const rename = (projectName: string) => useStore.setState({projectName});
  return (
    <div className="project-name-wrap">
      <input
        ref={input}
        className="project-name"
        value={name}
        size={Math.max(4, name.length)}
        maxLength={60}
        aria-label="Project name"
        spellCheck={false}
        onFocus={() => (before.current = name)}
        onChange={(e) => rename(e.target.value)}
        onBlur={(e) => !e.target.value.trim() && rename(before.current)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
          if (e.key === 'Escape') {
            rename(before.current);
            e.currentTarget.blur();
          }
        }}
      />
      <button
        className="icon-btn project-edit"
        title="Rename project"
        aria-label="Rename project"
        onClick={() => {
          input.current?.focus();
          input.current?.select();
        }}
      >
        {Icon.edit}
      </button>
    </div>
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
      <button className="pill-btn" onClick={() => setOpen(!open)} aria-expanded={open} aria-label="Examples">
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

function FileMenu({children}: {children: ReactNode}) {
  const [open, setOpen] = useState(false);
  const ref = useClickAway(open, () => setOpen(false));
  const file = useRef<HTMLInputElement>(null);
  const save = () => {
    const {parts, wires, battery, code, projectName} = useStore.getState();
    const blob = new Blob([JSON.stringify({app: 'obo-play-sim', version: 1, projectName, parts, wires, battery, code}, null, 2)], {type: 'application/json'});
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
      toast('That file isn’t an OBO Lab project');
    }
  };
  return (
    <div className="menu" ref={ref}>
      <button className="icon-btn" onClick={() => setOpen(!open)} aria-expanded={open} title="Project">
        {Icon.more}
      </button>
      {open && (
        <div className="menu-pop file-pop">
          {/* the top bar hides these tools on phones, so they live here instead */}
          <div className="phone-only" onClick={() => setOpen(false)}>
            {children}
          </div>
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
