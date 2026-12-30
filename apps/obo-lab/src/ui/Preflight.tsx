// Shown when Run finds wiring problems: what is wrong, in plain words, with "Show me" to pick the
// part out on the board, and the choice to fix it first or run anyway.

import {AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle} from '@nexus-tools/design-system/components/ui/alert-dialog';
import {Button} from '@nexus-tools/design-system/components/ui/button';
import {Spline} from 'lucide-react';

import {PARTS} from '../circuit/parts';
import {run} from '../sim/engine';
import {useStore} from '../store';
import {PART_ICONS} from './icons';

export function Preflight() {
  const pre = useStore((s) => s.preflight);
  const parts = useStore((s) => s.parts);
  const close = () => useStore.setState({preflight: null});
  if (!pre) return null;
  const danger = pre.problems.some((p) => p.level === 'danger');
  const show = (partId?: string) => {
    close();
    if (partId) useStore.setState({selection: {kind: 'part', id: partId}, diagram: false});
  };
  return (
    <AlertDialog open onOpenChange={close}>
      <AlertDialogContent className="sm:max-w-lg!">
        <AlertDialogHeader>
          <AlertDialogTitle>{danger ? 'Stop! Check your wiring first' : 'Let’s check your circuit first'}</AlertDialogTitle>
          <AlertDialogDescription>
            Obo found {pre.problems.length === 1 ? 'one thing' : `${pre.problems.length} things`} that could stop it working
            {danger ? ', and one could damage a real board' : ''}:
          </AlertDialogDescription>
        </AlertDialogHeader>
        <ul className="scrollbar-thin grid max-h-[50dvh] gap-2 overflow-y-auto">
          {pre.problems.map((p) => {
            const part = p.partId ? parts.find((q) => q.id === p.partId) : undefined;
            return (
              <li key={p.key} data-tone={p.level === 'danger' ? 'danger' : 'warning'} data-appearance="soft" className="flex items-center gap-2.5 rounded-lg border px-2.5 py-2 text-sm">
                <span className="shrink-0 [&_svg]:size-7">{part ? PART_ICONS[part.type] : <Spline aria-hidden="true" />}</span>
                <span className="text-foreground flex-1">
                  {part && <b className="block text-xs">{PARTS[part.type].name}</b>}
                  {p.text}
                </span>
                {part && (
                  <Button size="xs" variant="outline" onClick={() => show(part.id)}>
                    Show me
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
        <AlertDialogFooter>
          <Button variant="outline" onClick={() => run(pre.stepping, true)}>
            Run anyway
          </Button>
          <Button variant="secondary" onClick={() => show(pre.problems.find((p) => p.partId)?.partId)} autoFocus>
            I’ll fix it
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
