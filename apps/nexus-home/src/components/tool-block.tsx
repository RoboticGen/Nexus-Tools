import { Avatar } from "@nexus-tools/design-system/components/avatar";
import { cn } from "@nexus-tools/design-system/lib/utils";

import type { ToolId } from "@/lib/tools";

/** Text beside a tool's scene, over the tool's character on a round backdrop. A phone has no room to spare for them. */
export function ToolBlock({ tool, className, children }: { tool: ToolId; className?: string; children: React.ReactNode }) {
  return (
    <div className={cn("glass bg-muted/40 relative overflow-hidden rounded-[2.5rem] p-6 sm:p-8", className)}>
      {children}
      <Avatar backdrop tool={tool} className="absolute right-12 bottom-0 w-52 max-md:hidden lg:right-1/2 lg:w-60 lg:translate-x-1/2 xl:w-72" />
    </div>
  );
}
