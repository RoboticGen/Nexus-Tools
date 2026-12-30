import {Badge} from '@nexus-tools/design-system/components/ui/badge';
import {Button} from '@nexus-tools/design-system/components/ui/button';
import {Panel, PanelIcon} from '@nexus-tools/design-system/components/ui/panel';
import {UndoButtons} from '@nexus-tools/design-system/components/ui/undo-buttons';
import {Box, CircuitBoard, Grid3x3, Play, Square, Volume2, VolumeX, Workflow} from 'lucide-react';
import {lazy, Suspense, useState} from 'react';
import {useStore as useZustand} from 'zustand';

import {Scene} from '../scene/Scene';
import {prewarm, setMuted, sound$, stop} from '../sim/engine';
import {actions, useStore, type RunState} from '../store';
import {OboGuide} from './OboGuide';
import {Inspector, Warnings} from './Panels';
import {SensorChips} from './SensorChips';
import {Splash} from './Splash';
import {VideoCard} from './Videos';

const DiagramView = lazy(() => import('./Diagram'));

const FLOATING = 'bg-card/85 absolute top-2 z-15 flex gap-0.5 rounded-xl border p-1 shadow-sm backdrop-blur';

function Status() {
  const run = useStore((s) => s.run);
  const line = useStore((s) => s.currentLine);
  const paused = useStore((s) => s.paused);
  const status: Record<RunState, {tone: 'neutral' | 'info' | 'success' | 'warning' | 'danger'; label: string}> = {
    idle: {tone: 'success', label: 'Ready'},
    booting: {tone: 'info', label: 'Starting…'},
    running: paused ? {tone: 'warning', label: `Paused · line ${paused.line}`} : {tone: 'success', label: line ? `Running · line ${line}` : 'Running'},
    done: {tone: 'neutral', label: 'Finished'},
    error: {tone: 'danger', label: 'Error'},
  };
  return (
    <Badge tone={status[run].tone} appearance="dot" className="ml-1 text-white! tabular-nums" aria-live="polite">
      {status[run].label}
    </Badge>
  );
}

/** The board in 3D, or its circuit diagram, with everything that floats over it. */
export function BoardPanel({onRun}: {onRun: () => void}) {
  const running = useStore((s) => s.run === 'running' || s.run === 'booting');
  // the code was edited since this run started
  const stale = useStore((s) => s.ranCode !== null && s.code !== s.ranCode) && running;
  const diagram = useStore((s) => s.diagram);
  const view = useStore((s) => s.view.name);
  const canUndo = useZustand(useStore.temporal, (s) => s.pastStates.length > 0);
  const canRedo = useZustand(useStore.temporal, (s) => s.futureStates.length > 0);
  const [muted, setMute] = useState(sound$.muted);
  return (
    <Panel
      main
      toolbarLabel="Board"
      className="h-full"
      title={
        <>
          <PanelIcon className="bg-brand-green">
            <CircuitBoard />
          </PanelIcon>
          Board
          <Status />
        </>
      }
      actions={
        <>
          {stale && (
            <Button size="sm" onClick={onRun} title="Your code changed since you pressed Run">
              <Play aria-hidden="true" />
              Run again
            </Button>
          )}
          <Button size="sm" variant="secondary" onClick={() => (running ? stop() : onRun())} title={running ? 'Stop (Esc)' : 'Run (Ctrl+Enter)'}>
            {running ? <Square aria-hidden="true" /> : <Play aria-hidden="true" />}
            {running ? 'Stop' : 'Run'}
          </Button>
          <Button size="sm" variant={diagram ? 'default' : 'outline'} data-preview="diagram" aria-pressed={diagram} title="Circuit diagram (4)" onClick={() => useStore.setState({diagram: !diagram})}>
            <Workflow aria-hidden="true" />
            Diagram
          </Button>
          <Button
            size="icon-sm"
            variant="outline"
            data-preview="sound"
            title={muted ? 'Sound off' : 'Sound on'}
            onClick={() => {
              setMuted(!muted);
              setMute(!muted);
            }}
          >
            {muted ? <VolumeX aria-hidden="true" /> : <Volume2 aria-hidden="true" />}
          </Button>
        </>
      }
    >
      <div className={`stage ${diagram ? 'show-diagram' : ''}`}>
        <Scene />
        <SensorChips />
        {diagram && (
          <Suspense fallback={null}>
            <DiagramView />
          </Suspense>
        )}
        <Warnings />
        {!diagram && (
          <>
            <div role="toolbar" aria-label="Edit the circuit" className={`${FLOATING} left-2`}>
              <UndoButtons onUndo={actions.undo} onRedo={actions.redo} canUndo={canUndo} canRedo={canRedo} />
            </div>
            <div role="toolbar" aria-label="Camera view" data-preview-side="left" className={`${FLOATING} right-2 flex-col`}>
              {([['angle', '3D view (1)', Box], ['top', 'Top view (2)', Grid3x3]] as const).map(([name, label, Icon]) => (
                <Button key={name} size="icon-sm" variant={view === name ? 'default' : 'ghost'} data-preview={name} aria-pressed={view === name} title={label} onClick={() => actions.setView(name)}>
                  <Icon aria-hidden="true" className={view === name ? undefined : 'text-brand-teal'} />
                </Button>
              ))}
            </div>
          </>
        )}
        <div className="dock">
          <Inspector />
        </div>
        <OboGuide />
        <VideoCard />
        {/* the MicroPython engine waits until the board is on screen, so they don't compete */}
        <Splash onLoaded={prewarm} />
      </div>
    </Panel>
  );
}
