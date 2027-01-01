import { Loop } from "@nexus-tools/design-system/components/loop";
import { cn } from "@nexus-tools/design-system/lib/utils";

/** The moment of each loop that its still picture shows. */
const STILL = { "obo-code": 1.6, "obo-blocks": 0.95, "obo-playground": 1.1, "obo-lab": 1.17 };

interface Props {
  /** Its files are in the app's public/brand/avatars. */
  tool: keyof typeof STILL;
  /** Stands them before a round backdrop, which the block they are in has to crop. */
  backdrop?: boolean;
  className?: string;
}

/** A tool's character, moving in a loop. */
export function Avatar({ tool, backdrop, className }: Props) {
  return (
    <div className={cn("relative aspect-square", className)}>
      {backdrop && <div className="bg-pane/20 dark:bg-pane absolute inset-x-0 top-[34%] aspect-square rounded-full" />}
      <Loop src={`/brand/avatars/${tool}`} still={STILL[tool]} className="size-full" />
    </div>
  );
}
