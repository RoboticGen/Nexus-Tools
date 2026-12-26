"use client";

import { PanelRightClose, PanelRightOpen } from "lucide-react";
import { useState } from "react";

import { DeviceFileManager } from "@nexus-tools/design-system/components/device-file-manager";
import { ProjectsPanel, type Folders } from "@nexus-tools/design-system/components/projects-panel";
import { Button } from "@nexus-tools/design-system/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@nexus-tools/design-system/components/ui/tabs";
import { cn } from "@nexus-tools/design-system/lib/utils";

import type { useProjects } from "@nexus-tools/projects/use-projects";

/** The collapsible rail on the right: the student's projects, any libraries, and the board's files. All tabs stay mounted. */
export function WorkspaceSidebar({
  projects,
  folders,
  libraries,
  filesProps,
}: {
  projects: ReturnType<typeof useProjects>;
  /** See `ProjectsPanel`. */
  folders?: Folders;
  /** The content of a Libraries tab, for an app that has one. */
  libraries?: React.ReactNode;
  /** From `useDevice`. */
  filesProps: React.ComponentProps<typeof DeviceFileManager>;
}) {
  const [expanded, setExpanded] = useState(true);
  const [librariesOpened, setLibrariesOpened] = useState(false); // it reads from GitHub, so not before it is needed
  const tabs = [
    { id: "projects", label: "Projects", content: <ProjectsPanel projects={projects} folders={folders} /> },
    ...(libraries ? [{ id: "libraries", label: "Libraries", content: librariesOpened && libraries }] : []),
    { id: "files", label: "Device Files", content: <DeviceFileManager {...filesProps} className="min-h-0 flex-1" /> },
  ];
  return (
    <aside
      className={cn(
        "border-border bg-card shadow-e2 flex flex-col border-l transition-[width] duration-(--duration-normal) ease-standard",
        !expanded ? "w-12" : libraries ? "w-80" : "w-64"
      )}
    >
      <Tabs defaultValue="projects" onValueChange={(id) => id === "libraries" && setLibrariesOpened(true)} className="min-h-0 flex-1 gap-0">
        <div className="border-border flex h-11 shrink-0 items-center gap-1 border-b px-2">
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => setExpanded(!expanded)}
            aria-expanded={expanded}
            aria-label={expanded ? "Collapse side panel" : "Expand side panel"}
          >
            {expanded ? <PanelRightClose aria-hidden="true" /> : <PanelRightOpen aria-hidden="true" />}
          </Button>
          <TabsList variant="line" className={expanded ? undefined : "hidden"}>
            {tabs.map((tab) => (
              <TabsTrigger key={tab.id} value={tab.id}>
                {tab.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>
        {tabs.map((tab) => (
          <TabsContent
            key={tab.id}
            value={tab.id}
            forceMount
            className={cn("flex min-h-0 flex-col overflow-hidden data-[state=inactive]:hidden", !expanded && "hidden")}
          >
            {tab.content}
          </TabsContent>
        ))}
      </Tabs>
    </aside>
  );
}
