"use client";

import { FixedScaleFlyout, OboCategory } from "@nexus-tools/blockly-python-generator";
import { BlocklyPanel } from "@nexus-tools/design-system/components/ui/blockly-panel";
import { Button } from "@nexus-tools/design-system/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@nexus-tools/design-system/components/ui/dropdown-menu";
import { useTheme } from "@nexus-tools/design-system/hooks/use-theme";
import { DARK_CLASS } from "@nexus-tools/design-system/lib/theme";
import * as Blockly from "blockly";
import "blockly/blocks";
import { ChevronDown, Download, Eraser, FolderOpen, Upload } from "lucide-react";
import { useEffect, useRef, useState, type ChangeEvent, type ReactNode, type RefObject } from "react";
import { toast } from "sonner";

import { EXAMPLE_XML } from "@/blocks/examples";
import { projectFile, readProjectFile } from "@/blocks/project-file";
import { compileWorkspace, darkTheme, theme, toolbox } from "@/blocks/robot-blocks";
import { workspaceToPython } from "@/blocks/robot-python";

import type { Track } from "@/sim/track";

const STORAGE_KEY = "obo-playground.blocks";

// Blockly uses the same flyout class for the toolbox and the trash, on opposite sides.
// Scale the actual trash workspace so Blockly keeps the drag targets aligned with the previews.
class PlaygroundFlyout extends FixedScaleFlyout {
  override getFlyoutScale() {
    if (this.toolboxPosition_ === this.targetWorkspace.toolboxPosition) return super.getFlyoutScale();

    const { width, height } = this.targetWorkspace.getMetricsManager().getViewMetrics();
    if (width <= 0 || height <= 0) return super.getFlyoutScale();
    let widest = 0;
    let tallest = 0;
    for (const item of this.getContents()) {
      const box = item.getElement().getBoundingRectangle();
      widest = Math.max(widest, box.getWidth());
      tallest = Math.max(tallest, box.getHeight());
    }
    // Leave room to drop onto the canvas. Match the padding in VerticalFlyout's width calculation.
    const available = Math.max(1, width * 0.55 - Blockly.Scrollbar.scrollbarThickness);
    return Math.min(0.65, available / (widest + 1.5 * this.MARGIN + this.tabWidth_), height / (tallest + 2 * this.MARGIN));
  }
}

function loadExample(workspace: Blockly.Workspace, xml = EXAMPLE_XML) {
  workspace.clear();
  Blockly.Xml.domToWorkspace(Blockly.utils.xml.textToDom(xml), workspace);
}

// Storage can throw (blocked site data, sandboxed iframes); the workspace must still work.
function restore(workspace: Blockly.Workspace) {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      Blockly.serialization.workspaces.load(JSON.parse(saved), workspace);
      return;
    }
  } catch {
    // fall through to the example
  }
  loadExample(workspace);
}

function save(workspace: Blockly.Workspace) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(Blockly.serialization.workspaces.save(workspace)));
  } catch {
    // not saved this time; nothing else depends on it
  }
}

/**
 * Works on the saved program through a headless (never drawn) workspace. Blockly draws only once
 * its area has a size, and the code panel can start hidden, so until then Run and example loading
 * go through this instead of the visible workspace.
 */
function withSaved<T>(work: (workspace: Blockly.Workspace) => T): T {
  const workspace = new Blockly.Workspace();
  try {
    restore(workspace);
    return work(workspace);
  } finally {
    workspace.dispose();
  }
}

export function BlocksEditor({
  getCodeRef,
  getPythonRef,
  loadBlocksRef,
  world,
  onImportWorld,
  actions,
  title = "Blocks",
  groupActions,
}: {
  getCodeRef: RefObject<(() => string) | null>;
  getPythonRef?: RefObject<(() => string) | null>;
  /** Set once the workspace exists; replaces its blocks with the given XML. */
  loadBlocksRef: RefObject<((xml: string) => void) | null>;
  /** The current world, saved with the blocks on Export. */
  world: { key: string; track: Track };
  /** Switches to the world an imported file was saved with. */
  onImportWorld: (key: string, track: Track) => void;
  actions?: ReactNode;
  title?: ReactNode;
  /** Buttons kept together as one group right after the title: on the title's row when they fit, on the next row when they don't. */
  groupActions?: boolean;
}) {
  const divRef = useRef<HTMLDivElement>(null);
  const workspaceRef = useRef<Blockly.WorkspaceSvg | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [workspace, setWorkspace] = useState<Blockly.WorkspaceSvg | null>(null);
  const blocklyTheme = useTheme().resolvedTheme === "dark" ? darkTheme : theme;

  // setTheme, not re-inject: re-injecting would drop the blocks.
  useEffect(() => {
    if (workspace && workspace.getTheme() !== blocklyTheme) workspace.setTheme(blocklyTheme);
  }, [workspace, blocklyTheme]);

  useEffect(() => {
    const div = divRef.current;
    if (!div) return;
    Blockly.registry.register(
      Blockly.registry.Type.TOOLBOX_ITEM,
      Blockly.ToolboxCategory.registrationName,
      OboCategory,
      true,
    );

    Blockly.registry.register(
      Blockly.registry.Type.FLYOUTS_VERTICAL_TOOLBOX,
      Blockly.registry.DEFAULT,
      PlaygroundFlyout,
      true,
    );

    // Until the visible workspace is injected: Run compiles the saved program, and an example is
    // saved, so the workspace opens with it.
    getCodeRef.current = () => withSaved(compileWorkspace);
    loadBlocksRef.current = (xml) =>
      withSaved((workspace) => {
        loadExample(workspace, xml);
        save(workspace);
      });

    // Inject only once the container has a real size: Next's dynamic import and flex
    // percentages can take several layout passes. Later sizes come from splitter drags,
    // which never fire window.resize, so Blockly has to be told.
    const observer = new ResizeObserver(([entry]) => {
      if (!entry || entry.contentRect.width <= 0 || entry.contentRect.height <= 0) return;
      if (workspaceRef.current) {
        Blockly.svgResize(workspaceRef.current);
        const trash = workspaceRef.current.trashcan;
        if (trash?.contentsIsOpen()) trash.flyout?.reflow();
        return;
      }
      const workspace = Blockly.inject(div, {
        toolbox,
        // Read off <html> so the first paint is already right; the effect above handles later toggles.
        theme: document.documentElement.classList.contains(DARK_CLASS) ? darkTheme : theme,
        renderer: "zelos",
        // Served from public/media (copied from the blockly package): the page's cross-origin
        // isolation headers (next.config.js) block Blockly's default, static.blockly.com.
        media: "/media/",
        trashcan: true,
        grid: { spacing: 20, length: 1, colour: "#888", snap: false },
        zoom: { controls: true, wheel: true, pinch: true, startScale: window.innerWidth <= 768 ? 0.7 : 0.85, maxScale: 1.5, minScale: 0.5, scaleSpeed: 1.2 },
        // wheel off so a two-finger swipe zooms, as in the 3D view; dragging the background pans.
        move: { scrollbars: { horizontal: true, vertical: true }, drag: true, wheel: false },
      });
      restore(workspace);
      workspace.addChangeListener((e: Blockly.Events.Abstract) => {
        if (e.isUiEvent || e.type === Blockly.Events.FINISHED_LOADING || workspace.isDragging()) return;
        save(workspace);
      });
      workspaceRef.current = workspace;
      setWorkspace(workspace);
      getCodeRef.current = () => compileWorkspace(workspace);
      if (getPythonRef) getPythonRef.current = () => workspaceToPython(workspace);
      loadBlocksRef.current = (xml) => loadExample(workspace, xml);
    });
    observer.observe(div);

    return () => {
      observer.disconnect();
      getCodeRef.current = null;
      if (getPythonRef) getPythonRef.current = null;
      loadBlocksRef.current = null;
      workspaceRef.current?.dispose();
      workspaceRef.current = null;
      setWorkspace(null);
    };
  }, [getCodeRef, getPythonRef, loadBlocksRef]);

  const onExport = () => {
    const workspace = workspaceRef.current;
    if (!workspace) return;
    const file = projectFile(Blockly.serialization.workspaces.save(workspace), world.key, world.track);
    const url = URL.createObjectURL(new Blob([JSON.stringify(file, null, 2)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `obo-playground-${world.track.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const onImport = async (event: ChangeEvent<HTMLInputElement>) => {
    const workspace = workspaceRef.current;
    const file = event.target.files?.[0];
    event.target.value = ""; // lets the same file be picked again
    if (!workspace || !file) return;
    let project;
    try {
      project = readProjectFile(await file.text());
    } catch (err) {
      toast.error((err as Error).message);
      return;
    }
    // load() clears the workspace first, so a file that fails halfway must not cost the student their blocks.
    const before = Blockly.serialization.workspaces.save(workspace);
    try {
      Blockly.serialization.workspaces.load(project.blocks as Blockly.serialization.blocks.State, workspace);
    } catch {
      Blockly.serialization.workspaces.load(before, workspace);
      toast.error("Those blocks couldn't be loaded. Your blocks are unchanged.");
      return;
    }
    if (project.world) onImportWorld(project.world.key, project.world.track);
    toast.success(project.world ? `Imported ${file.name} on ${project.world.track.name}.` : `Imported ${file.name}.`);
  };

  const onClear = () => {
    const workspace = workspaceRef.current;
    if (!workspace) return;
    Blockly.dialog.confirm("Remove all blocks?", (ok) => {
      if (ok) workspace.clear();
    });
  };

  return (
    <BlocklyPanel
      title={title}
      groupActions={groupActions}
      className="h-full"
      workspace={workspace}
      actions={
        <>
          {actions}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="sm" variant="outline">
                <FolderOpen aria-hidden="true" className="text-brand-teal" />
                File
                <ChevronDown aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-48">
              <DropdownMenuItem onSelect={() => fileRef.current?.click()}>
                <Upload aria-hidden="true" />
                Import from file…
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={onExport}>
                <Download aria-hidden="true" />
                Export to file
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onSelect={onClear}>
                <Eraser aria-hidden="true" />
                Clear all blocks
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          {/* Outside the menu, so closing it doesn't unmount the input while the file picker is open. */}
          <input ref={fileRef} type="file" accept=".json,application/json" className="hidden" onChange={onImport} />
        </>
      }
    >
      {/* Blockly measures this element; min-h-0 lets the flex parent shrink it below its content. */}
      <div ref={divRef} className="h-full min-h-0 w-full overflow-hidden" />
    </BlocklyPanel>
  );
}
