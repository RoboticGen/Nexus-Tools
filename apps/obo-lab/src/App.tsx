import {CodeAndOutput} from '@nexus-tools/design-system/components/code-and-output';
import {DeviceFileManager} from '@nexus-tools/design-system/components/device-file-manager';
import {ProjectsPanel, SaveAsProjectButton} from '@nexus-tools/design-system/components/projects-panel';
import {CommandLine} from '@nexus-tools/design-system/components/ui/command-line';
import {ConfirmDialog} from '@nexus-tools/design-system/components/ui/confirm-dialog';
import {TabbedPanel} from '@nexus-tools/design-system/components/ui/tabbed-panel';
import {WorkspaceColumn, WorkspaceLayout} from '@nexus-tools/design-system/components/ui/workspace-layout';
import {WorkspaceNavbar} from '@nexus-tools/design-system/components/workspace-navbar';
import {useDevice} from '@nexus-tools/design-system/hooks/use-device';
import {copyLibraries, importsOf, withLibraries} from '@nexus-tools/design-system/lib/board-libraries';
import {useCallback, useEffect, useRef, useState} from 'react';

import {ix} from './scene/ix';
import {debug, run, sendInput, stop} from './sim/engine';
import ssd1306 from './sim/python/ssd1306.py?raw';
import {actions, toast, useStore, type ConsoleLine} from './store';
import {BoardPanel} from './ui/BoardPanel';
import {ButtonPreview} from './ui/ButtonPreview';
import {DebugBar, useCodeHelp} from './ui/CodeHelp';
import {ExamplesMenu, LearnMenu} from './ui/Menus';
import {SocketTooltip, Tray} from './ui/Panels';
import {Preflight} from './ui/Preflight';
import {useLabProjects} from './use-lab-projects';

import type {Example} from './examples';
import type {SerialPort} from '@nexus-tools/esp32-uploader';

const TONES = {out: undefined, err: 'danger', sys: 'info'} as const;
const toOutput = (lines: ConsoleLine[]) => lines.map(({kind, text}) => ({text, tone: TONES[kind]}));

/** MicroPython on a board has no driver for the OLED: a program that uses it gets it copied along. */
const copyDriver = async (code: string, port: SerialPort) => !importsOf(code).has('ssd1306') || copyLibraries([{path: 'ssd1306.py', code: ssd1306}], port);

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

function useShortcuts(onRun: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // sliders and buttons keep shortcuts working; only text fields and the editor swallow them
      const typing = (e.target as HTMLElement)?.closest?.('input:not([type=range]):not([type=checkbox]), textarea, .monaco-editor, [contenteditable]');
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation(); // the editor has its own use for these keys
        onRun();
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
  }, [onRun]);
}

/** Where a program that uses input() gets its answer. */
function Answer({onWaiting}: {onWaiting: () => void}) {
  const waiting = useStore((s) => s.awaitingInput);
  const asks = useStore((s) => (s.run === 'running' || s.run === 'booting') && /\binput\s*\(/.test(s.ranCode ?? ''));
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!waiting) return;
    onWaiting();
    field.current?.focus({preventScroll: true});
  }, [waiting, onWaiting]);
  if (!asks) return null;
  return <CommandLine ref={field} prompt="›" label="Answer your program" placeholder={waiting ? 'Your program is waiting: type and press Enter' : 'Type a line for input()'} onSend={sendInput} />;
}

export default function App() {
  const code = useStore((s) => s.code);
  const console = useStore((s) => s.console);
  const help = useCodeHelp();
  const device = useDevice({noun: 'board', initialFileName: 'main.py'});
  const {editorRef, runner, showOutput} = device;

  const hideBoardRun = runner.hide;
  const onRun = useCallback(() => {
    hideBoardRun();
    run();
  }, [hideBoardRun]);
  useShortcuts(onRun);

  const showWaiting = useRef(showOutput);
  useEffect(() => {
    showWaiting.current = showOutput;
  });
  const onWaiting = useCallback(() => showWaiting.current(), []);

  // the files are different programs: what is marked in one means nothing in another
  const board = withLibraries(device, copyDriver);
  const onActiveTabChange = (name: string) => {
    board.editorProps.onActiveTabChange(name);
    useStore.setState({breakpoints: [], errorLine: null});
  };

  // the files kept in this browser from the last visit, read before the editor reports its own and put
  // back before a project is opened
  const [kept] = useState(() => useStore.getState().files.map((file, i) => ({id: `kept-${i}`, ...file})));
  useEffect(() => editorRef.current?.setFiles(kept, undefined, true), [editorRef, kept]);
  const projects = useLabProjects(editorRef);

  const [asking, setAsking] = useState<{example: Example | null} | null>(null); // to replace work that is in no project
  /** Opens an example, or an empty board. An open project is saved and closed first, so it never becomes the example. */
  const open = async (example: Example | null) => {
    if (projects.openId && !(await projects.close())) return;
    stop(true);
    if (example) actions.loadExample(example.id);
    else actions.clearAll();
    editorRef.current?.setFiles([{id: `main-${Date.now()}`, name: 'main.py', content: useStore.getState().code}]);
    if (example) toast(`Loaded “${example.title}”. Press Run!`);
  };

  return (
    <WorkspaceLayout
      header={
        <WorkspaceNavbar
          title="Obo Lab"
          logoSrc="/brand/obo-lab-wordmark.webp"
          connectionState={device.connectionState}
          onBeforeLogout={projects.save}
          actions={
            <>
              <ExamplesMenu onPick={(example) => (projects.hasUnsavedWork() ? setAsking({example}) : void open(example))} />
              <LearnMenu />
            </>
          }
        />
      }
    >
      <WorkspaceColumn grow={30} minWidth={350}>
        <CodeAndOutput
          device={{...board, editorProps: {...board.editorProps, onActiveTabChange}}}
          actions={<SaveAsProjectButton projects={projects} />}
          keepClosedFiles={projects.openId !== null}
          onFilesChange={() => {
            useStore.setState({files: (editorRef.current?.getFiles() ?? []).map(({name, content}) => ({name, content}))});
            projects.changed();
          }}
          defaultFileName="main.py"
          code={code}
          onChange={(code) => useStore.setState({code, errorLine: null})}
          help={help}
          footer={<DebugBar />}
          output={toOutput(console)}
          outputFooter={<Answer onWaiting={onWaiting} />}
          onStop={() => stop()}
          onClear={() => useStore.setState({console: []})}
        />
      </WorkspaceColumn>
      <WorkspaceColumn grow={48} minWidth={436}>
        <BoardPanel onRun={onRun} />
      </WorkspaceColumn>
      <WorkspaceColumn grow={22} minWidth={292}>
        <TabbedPanel
          defaultValue="parts"
          keepMounted
          tabs={[
            {id: 'parts', label: 'Parts', content: <Tray />},
            {id: 'projects', label: 'Projects', content: <ProjectsPanel projects={projects} />},
            {id: 'files', label: 'Device files', content: <DeviceFileManager {...device.filesProps} className="scrollbar-thin min-h-0 flex-1 overflow-y-auto" />},
          ]}
        />
      </WorkspaceColumn>
      <SocketTooltip />
      <ButtonPreview />
      <Preflight />
      <ConfirmDialog
        open={asking !== null}
        onOpenChange={(isOpen) => !isOpen && setAsking(null)}
        title={asking?.example ? `Open the “${asking.example.title}” example?` : 'Start from an empty board?'}
        description="Your circuit and code aren't saved in a project. Going on replaces them."
        confirmLabel={asking?.example ? 'Open example' : 'Empty board'}
        onConfirm={() => {
          if (asking) void open(asking.example);
          setAsking(null);
        }}
      />
    </WorkspaceLayout>
  );
}
