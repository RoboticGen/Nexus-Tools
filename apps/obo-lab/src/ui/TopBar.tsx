import {useEffect, useRef, useState} from 'react';
import {EXAMPLES} from '../examples';
import {run, setMuted, sound$, stop} from '../sim/engine';
import {actions, toast, useStore} from '../store';
import {Icon} from './icons';
import {shareLink} from '../share';
import {useVideos} from './Videos';
import {connectKit, disconnectKit, stopKit, uploadToKit} from '../device/kit';
import {librariesFor} from '../device/libraries';

export function TopBar({codeOpen, onToggleCode}: {codeOpen: boolean; onToggleCode: () => void}) {
  const state = useStore((s) => s.run);
  const line = useStore((s) => s.currentLine);
  const [muted, setMute] = useState(sound$.muted);
  const running = state === 'running' || state === 'booting';
  const paused = useStore((s) => s.paused);
  const diagram = useStore((s) => s.diagram);
  // the code was edited since this run started
  const stale = useStore((s) => (s.run === 'running' || s.run === 'booting') && s.ranCode !== null && s.code !== s.ranCode);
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
        <KitMenu />
        <ExamplesMenu />
        <LearnMenu />
        <button data-preview="diagram" className={`icon-btn diagram-btn ${diagram ? 'on' : ''}`} onClick={() => useStore.setState({diagram: !diagram})} title="Circuit diagram (4)" aria-pressed={diagram}>
          {Icon.diagram}
          <span>Diagram</span>
        </button>
        <button data-preview="sound" className="icon-btn sound-btn" onClick={toggleSound} title={muted ? 'Sound off' : 'Sound on'}>
          {muted ? Icon.mute : Icon.sound}
        </button>
        <ThemeToggle />
        <button data-preview="code" className={`icon-btn code-toggle ${codeOpen ? 'on' : ''}`} onClick={onToggleCode} title="Show code">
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
      <ProjectMenu />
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
      <button className="pill-btn" data-preview="examples" onClick={() => setOpen(!open)} aria-expanded={open} aria-label="Examples">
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
    <button data-preview="theme" className="icon-btn theme-btn" onClick={() => useStore.setState({theme: next})} title={`Switch to ${next} mode`} aria-label={`Switch to ${next} mode`}>
      <span key={theme} className="theme-icon">
        {theme === 'dark' ? Icon.moon : Icon.sun}
      </span>
    </button>
  );
}

/** the real OBO PLAY on a USB cable: connect, upload and run, stop */
function KitMenu() {
  const [open, setOpen] = useState(false);
  const ref = useClickAway(open, () => setOpen(false));
  const kit = useStore((s) => s.kit);
  const code = useStore((s) => s.code);
  const libs = librariesFor(code);
  const on = kit.status === 'ready' || kit.status === 'busy';
  return (
    <div className="menu" ref={ref}>
      <button data-preview="kit" className={`pill-btn kit-btn ${on ? 'is-on' : ''}`} onClick={() => setOpen(!open)} aria-expanded={open} title="Upload to your OBO PLAY over USB">
        {Icon.usb}
        <span className="pill-label">Kit</span>
        <i className="kit-dot" />
      </button>
      {open && (
        <div className="menu-pop kit-pop">
          <div className="menu-label">Your OBO PLAY</div>
          {kit.status === 'unsupported' && (
            <p className="kit-note">Uploading to a real board needs Google Chrome or Microsoft Edge on a computer, and a USB cable.</p>
          )}
          {(kit.status === 'off' || kit.status === 'connecting') && (
            <>
              <p className="kit-note">Plug the board into this computer with a USB cable, then connect. Next time it connects by itself as soon as you plug it in.</p>
              <button className="primary-btn kit-wide" onClick={connectKit} disabled={kit.status === 'connecting'}>
                {kit.status === 'connecting' ? 'Connecting…' : 'Connect board'}
              </button>
              <p className="kit-hint">In the list, pick the port called CP2102, CH340 or USB Serial.</p>
            </>
          )}
          {on && (
            <>
              <div className="kit-status">
                <i className="kit-dot" /> Connected <span className="muted">· {kit.label}</span>
              </div>
              {kit.status === 'busy' ? (
                <div className="kit-progress">
                  <span>{kit.step}</span>
                  <div className="kit-bar">
                    <i style={{width: `${Math.round((kit.progress ?? 0) * 100)}%`}} />
                  </div>
                </div>
              ) : (
                <div className="kit-actions">
                  <button className="primary-btn" onClick={uploadToKit}>
                    {Icon.upload} Upload &amp; run
                  </button>
                  <button className="ghost-btn" onClick={stopKit} title="Stop the program on the board (Ctrl-C)">
                    {Icon.stop} Stop
                  </button>
                </div>
              )}
              <p className="kit-hint">
                Saves your code on the board as main.py, so it runs every time the board starts. Its prints show in the serial monitor.
                {libs.length > 0 && (
                  <>
                    {' '}
                    Needs {libs.map((l) => l.file).join(', ')}: copied over if the board doesn't have it.
                  </>
                )}
              </p>
              <button className="menu-item kit-disconnect" onClick={disconnectKit} disabled={kit.status === 'busy'}>
                Disconnect
              </button>
            </>
          )}
        </div>
      )}
    </div>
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

function ProjectMenu() {
  const [open, setOpen] = useState(false);
  const ref = useClickAway(open, () => setOpen(false));
  const file = useRef<HTMLInputElement>(null);
  const save = () => {
    const {parts, wires, boards, battery, code, projectName} = useStore.getState();
    const blob = new Blob([JSON.stringify({app: 'obo-play-sim', version: 1, projectName, parts, wires, boards, battery, code}, null, 2)], {type: 'application/json'});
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
    <div className="menu project-menu" ref={ref}>
      <button className="icon-btn project-edit" onClick={() => setOpen(!open)} aria-expanded={open} aria-label="Project menu" title="New, open or save">
        {Icon.chevron}
      </button>
      {open && (
        <div className="menu-pop project-pop">
          {/* on small phones the theme switch lives here instead of in the bar */}
          <button
            className="menu-item compact theme-item"
            onClick={() => {
              useStore.setState((s) => ({theme: s.theme === 'dark' ? 'light' : 'dark'}));
              setOpen(false);
            }}
          >
            {useStore.getState().theme === 'dark' ? Icon.sun : Icon.moon} {useStore.getState().theme === 'dark' ? 'Light mode' : 'Dark mode'}
          </button>
          <button
            className="menu-item compact"
            onClick={() => {
              shareLink();
              setOpen(false);
            }}
          >
            {Icon.share} Copy a share link
          </button>
          <button className="menu-item compact" onClick={save}>
            {Icon.download} Save to a file
          </button>
          <button
            className="menu-item compact"
            onClick={() => {
              file.current?.click();
              setOpen(false);
            }}
          >
            {Icon.folder} Open a file…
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
            {Icon.plus} New empty project
          </button>
        </div>
      )}
      {/* outside the popup, so closing the menu doesn't unmount it while the file picker is open */}
      <input ref={file} type="file" accept=".json,application/json" hidden onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = ''; // lets the same file be opened again
          if (f) open_(f);
        }}
      />
    </div>
  );
}
