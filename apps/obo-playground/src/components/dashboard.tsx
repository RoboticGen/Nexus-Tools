"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@nexus-tools/design-system/components/ui/card";
import { cn } from "@nexus-tools/design-system/lib/utils";

import { LINE_SITES, NEAR_WALL, SENSOR_RANGE, TOP_SPEED } from "@/sim/mujoco-world";
import { useSimulationSnapshot } from "@/sim/use-simulation";

import type { SimulationClient } from "@/sim/simulation-client";
import type { Track } from "@/sim/track";

const BAR_FULL_SCALE_M = 1; // bars fill at 1 m; the number shows the real reading

// A row needs about 15rem for label, bar and number on one line. In a narrower column (tablets, a
// dragged splitter) the bar would shrink to nothing, so it moves to a full-width line of its own under
// the label and number instead of disappearing.
function Row({ label, value, children }: { label: string; value: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <span className="text-muted-foreground w-14 shrink-0">{label}</span>
      <div className="bg-paper relative order-last h-2 w-full overflow-hidden rounded-full @[15rem]:order-none @[15rem]:w-auto @[15rem]:flex-1">{children}</div>
      <span className="ml-auto shrink-0 text-right font-mono text-xs whitespace-nowrap tabular-nums @[15rem]:w-24">{value}</span>
    </div>
  );
}

function SignedBar({ value }: { value: number }) {
  const v = Math.max(-1, Math.min(1, value || 0));
  const pct = Math.abs(v) * 50;
  return (
    <>
      <div className="bg-border absolute inset-y-0 left-1/2 w-px" />
      <div
        className={cn("absolute inset-y-0 rounded-full", v >= 0 ? "bg-tone-brand" : "bg-tone-warning")}
        style={{ left: `${v >= 0 ? 50 : 50 - pct}%`, width: `${pct}%` }}
      />
    </>
  );
}

function Fill({ fraction, className }: { fraction: number; className: string }) {
  return (
    <div
      className={cn("absolute inset-y-0 left-0 rounded-full", className)}
      style={{ width: `${Math.max(0, Math.min(1, fraction)) * 100}%` }}
    />
  );
}

// The panel (a size container) has a fixed height, and all the cards should be seen at once. The height that
// their lines of text leave is shared out as space (--gap); when there is little, the text gets smaller too.
// With the line sensors they have one more line and more gaps, so that starts earlier.
const SIZES = "[--gap:clamp(2px,(100cqh-210px)/43,4px)] [--line:1.25rem] [--text:0.875rem]";
const SHORT = "[@container_(max-height:18rem)]:[--gap:clamp(0.6px,(100cqh-161px)/43,4px)] [@container_(max-height:18rem)]:[--line:0.9375rem] [@container_(max-height:18rem)]:[--text:0.75rem]";
const SIZES_WITH_LINE = "[--gap:clamp(2px,(100cqh-230px)/53,4px)] [--line:1.25rem] [--text:0.875rem]";
const SHORT_WITH_LINE = "[@container_(max-height:20.5rem)]:[--gap:clamp(0.6px,(100cqh-176px)/53,4px)] [@container_(max-height:20.5rem)]:[--line:0.9375rem] [@container_(max-height:20.5rem)]:[--text:0.75rem]";
const TITLE = "text-(length:--text) leading-(--line) group-data-[size=sm]/card:text-(length:--text)";

export function Dashboard({
  simulation,
  track,
}: {
  simulation: SimulationClient;
  track: Track;
}) {
  const snap = useSimulationSnapshot(simulation);
  const sensors = snap?.sensors ?? { front: SENSOR_RANGE, left: SENSOR_RANGE, right: SENSOR_RANGE };
  const hasLine = !!(track.line || track.tape);
  return (
    <div className={cn(hasLine ? [SIZES_WITH_LINE, SHORT_WITH_LINE] : [SIZES, SHORT], "@container flex shrink-0 grow flex-col gap-[max(calc(var(--gap)*4),0.1875rem)] p-px [&>*]:grow [&>*]:gap-[calc(var(--gap)*3)] [&>*]:py-[calc(var(--gap)*3)] [&>*]:text-(length:--text) [&>*]:leading-(--line)")}>
      <Card size="sm" className="bg-brand-teal/15 ring-0">
        <CardHeader>
          <CardTitle className={TITLE}>Distance sensors</CardTitle>
        </CardHeader>
        <CardContent className="flex grow flex-col justify-evenly gap-[calc(var(--gap)*2)]">
          {(["front", "left", "right"] as const).map((dir) => {
            const d = sensors[dir];
            return (
              <Row key={dir} label={dir[0].toUpperCase() + dir.slice(1)} value={d >= SENSOR_RANGE ? "—" : `${(d * 100).toFixed(1)} cm`}>
                <Fill fraction={d / BAR_FULL_SCALE_M} className={d < NEAR_WALL ? "bg-tone-danger" : "bg-tone-success"} />
              </Row>
            );
          })}
        </CardContent>
      </Card>

      {hasLine && (
        <Card size="sm" className="bg-brand-sky/15 ring-0">
          <CardContent className="flex grow items-center justify-between gap-2">
            <CardTitle className={cn(TITLE, "whitespace-nowrap")}>Line sensors</CardTitle>
            {/* In a narrow panel the circles shrink; the title stays on one line. */}
            <ol aria-label="Line sensors, left to right" className="flex min-w-0 flex-1 justify-end gap-1">
              {(snap?.lineSensors ?? LINE_SITES.map(() => 0)).map((on, i) => (
                <li
                  key={i}
                  className={cn(
                    "flex aspect-square max-w-(--line) flex-1 items-center justify-center rounded-full border font-mono text-[0.625rem] leading-none",
                    on ? "bg-foreground border-foreground text-background" : "border-muted-foreground/50 text-muted-foreground"
                  )}
                >
                  {i}
                  <span className="sr-only">{on ? "on the line" : "off the line"}</span>
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
      )}

      <Card size="sm" className="bg-brand-gold/15 ring-0">
        <CardHeader>
          <CardTitle className={TITLE}>Motion</CardTitle>
        </CardHeader>
        <CardContent className="flex grow flex-col justify-evenly gap-[calc(var(--gap)*2)]">
          <Row label="Speed" value={`${((snap?.speed ?? 0) * 100).toFixed(1)} cm/s`}>
            <Fill fraction={(snap?.speed ?? 0) / TOP_SPEED} className="bg-tone-brand" />
          </Row>
          {/* positive = turning right, the same sign as the drive block's turn */}
          <Row label="Turning" value={`${(-(snap?.omega ?? 0)).toFixed(2)} rad/s`}>
            <SignedBar value={-(snap?.omega ?? 0) / 8} />
          </Row>
        </CardContent>
      </Card>

      <Card size="sm" className="bg-brand-coral/15 ring-0">
        <CardHeader>
          <CardTitle className={TITLE}>Motors</CardTitle>
        </CardHeader>
        <CardContent className="flex grow flex-col justify-evenly gap-[calc(var(--gap)*2)]">
          <Row label="Left" value={(snap?.motorL ?? 0).toFixed(2)}>
            <SignedBar value={snap?.motorL ?? 0} />
          </Row>
          <Row label="Right" value={(snap?.motorR ?? 0).toFixed(2)}>
            <SignedBar value={snap?.motorR ?? 0} />
          </Row>
        </CardContent>
      </Card>
    </div>
  );
}
