import {Button} from '@nexus-tools/design-system/components/ui/button';
import {DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger} from '@nexus-tools/design-system/components/ui/dropdown-menu';
import {BookOpen, FilePlus, GraduationCap} from 'lucide-react';

import {EXAMPLES, type Example} from '../examples';
import {useStore} from '../store';
import {useVideos} from './Videos';

/** `onPick` gets null for an empty board. */
export function ExamplesMenu({onPick}: {onPick: (example: Example | null) => void}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="sm" variant="ghost" data-preview="examples" aria-label="Examples">
          <BookOpen aria-hidden="true" />
          <span className="hidden sm:inline">Examples</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="scrollbar-thin max-h-[min(22rem,var(--radix-dropdown-menu-content-available-height))] w-72">
        <DropdownMenuItem onSelect={() => onPick(null)}>
          <FilePlus aria-hidden="true" />
          Empty board
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {(['Basics', 'Projects'] as const).flatMap((group) => [
          <DropdownMenuLabel key={group}>{group}</DropdownMenuLabel>,
          ...EXAMPLES.filter((e) => e.group === group).map((e) => (
            <DropdownMenuItem key={e.id} onSelect={() => onPick(e)} className="flex-col items-start gap-0">
              <strong className="font-medium">{e.title}</strong>
              <span className="text-muted-foreground text-xs">{e.summary}</span>
            </DropdownMenuItem>
          )),
        ])}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function LearnMenu() {
  const videos = useVideos();
  if (!videos.length) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="sm" variant="ghost" aria-label="Learn">
          <GraduationCap aria-hidden="true" />
          <span className="hidden sm:inline">Learn</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80">
        <DropdownMenuLabel>Videos with Obo</DropdownMenuLabel>
        {videos.map((v) => (
          <DropdownMenuItem key={v.id} onSelect={() => useStore.setState({video: v.id})} className="gap-3">
            <img src={`/videos/${v.id}.jpg`} alt="" width={88} height={50} className="rounded-md" />
            <span className="flex flex-col">
              <strong className="font-medium">{v.title}</strong>
              <span className="text-muted-foreground text-xs">{v.caption}</span>
            </span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
