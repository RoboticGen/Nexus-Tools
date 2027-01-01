"use client";

import { downloadBlocks, forgetBlocks, importBlocks, openBlocks, registerToolbox, replaceProgram, restoreBlocks, saveBlocks } from "@nexus-tools/blockly-python-generator";
import { BlocklyPanel } from "@nexus-tools/design-system/components/ui/blockly-panel";
import { Button } from "@nexus-tools/design-system/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@nexus-tools/design-system/components/ui/dropdown-menu";
import { useBlockly } from "@nexus-tools/design-system/hooks/use-blockly";
import { pickFile } from "@nexus-tools/design-system/lib/code-files";
import * as Blockly from "blockly";
import { ChevronDown, Download, Eraser, FolderOpen, Upload } from "lucide-react";
import { useEffect, useRef, type ReactNode, type RefObject } from "react";
import { toast } from "sonner";

import { EXAMPLE_XML } from "@/blocks/examples";
import { projectFile, readProjectFile } from "@/blocks/project-file";
import { compileWorkspace, darkTheme, theme, toolbox } from "@/blocks/robot-blocks";
import { workspaceToPython, xmlToPython } from "@/blocks/robot-python";

import type { Track } from "@/sim/track";

const STORAGE_KEY = "obo-playground.blocks";
const { load, save } = Blockly.serialization.workspaces;
registerToolbox();

function loadExample(workspace: Blockly.Workspace, xml = EXAMPLE_XML) {
  replaceProgram(workspace, () => {
    workspace.clear();
    Blockly.Xml.domToWorkspace(Blockly.utils.xml.textToDom(xml), workspace);
  });
}

/** The program from last time, or the first example. */
function restore(workspace: Blockly.Workspace) {
  if (!restoreBlocks(workspace, STORAGE_KEY)) loadExample(workspace);
}

/**
 * Works on the saved program through a headless (never drawn) workspace. Blockly draws only once
 * its area has a size, and the code panel can start hidden, so until then Run and example loading
 * go through this instead of the visible workspace. With `blocks`, on those instead.
 */
function withSaved<T>(work: (workspace: Blockly.Workspace) => T, blocks?: object | null): T {
  const workspace = new Blockly.Workspace();
  try {
    if (blocks) load(blocks, workspace);
    else restore(workspace);
    return work(workspace);
  } finally {
    workspace.dispose();
  }
}

/** Reads and replaces the blocks on the canvas, for the files of a project. */
export interface BlocksHandle {
  save: () => object;
  /** No blocks: an empty canvas. False if they couldn't be loaded; the canvas is then unchanged. */
  open: (blocks?: object) => boolean;
  /** Still the example the canvas starts with. */
  isExample: () => boolean;
  /** An example's program, as blocks and as Python. */
  fromExample: (xml: string) => { blocks: object; python: string };
}

export function BlocksEditor({
  visible,
  projectOpen,
  onHandle,
  onChange,
  getCodeRef,
  getPythonRef,
  loadBlocksRef,
  world,
  onImportWorld,
  actions,
  title = "Blocks",
  groupActions,
}: {
  /** False while another editor is shown in its place. */
  visible: boolean;
  /** An open project is saved in the database; only other work is kept in this browser. */
  projectOpen: boolean;
  onHandle: (handle: BlocksHandle | null) => void;
  /** Called when the program changed. */
  onChange: () => void;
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
  // Blocks opened while the canvas is hidden: Blockly can't measure text there, so they are drawn once it shows.
  const waiting = useRef<object | null>(null);

  useEffect(() => {
    if (projectOpen) forgetBlocks(STORAGE_KEY);
  }, [projectOpen]);

  // Until the visible workspace is drawn: Run compiles the saved program, and an example is saved,
  // so the workspace opens with it.
  useEffect(() => {
    getCodeRef.current = () => withSaved(compileWorkspace, waiting.current);
    loadBlocksRef.current = (xml) =>
      withSaved((workspace) => {
        loadExample(workspace, xml);
        waiting.current = save(workspace);
        saveBlocks(workspace, STORAGE_KEY);
      });
    return () => {
      getCodeRef.current = null;
      if (getPythonRef) getPythonRef.current = null;
      loadBlocksRef.current = null;
    };
  }, [getCodeRef, getPythonRef, loadBlocksRef]);

  const { ref, workspace } = useBlockly({
    toolbox,
    theme,
    darkTheme,
    onReady: (workspace) => {
      if (waiting.current) openBlocks(workspace, waiting.current);
      else restore(workspace);
      waiting.current = null;
      getCodeRef.current = () => compileWorkspace(workspace);
      if (getPythonRef) getPythonRef.current = () => workspaceToPython(workspace);
      loadBlocksRef.current = (xml) => loadExample(workspace, xml);
    },
    onChange: (workspace) => {
      if (!projectOpen) saveBlocks(workspace, STORAGE_KEY);
      onChange();
    },
  });

  useEffect(() => {
    onHandle({
      save: () => waiting.current ?? (workspace ? save(workspace) : withSaved(save)),
      open: (blocks = {}) => {
        if (workspace && ref.current?.offsetParent) return openBlocks(workspace, blocks);
        try {
          withSaved(() => {}, blocks); // throws if they can't be loaded
        } catch {
          return false;
        }
        waiting.current = blocks;
        return true;
      },
      isExample: () => !waiting.current && (workspace ? workspaceToPython(workspace) : withSaved(workspaceToPython)) === xmlToPython(EXAMPLE_XML),
      fromExample: (xml) => {
        const headless = new Blockly.Workspace();
        try {
          Blockly.Xml.domToWorkspace(Blockly.utils.xml.textToDom(xml), headless);
          return { blocks: save(headless), python: workspaceToPython(headless) };
        } finally {
          headless.dispose();
        }
      },
    });
    return () => onHandle(null);
  }, [workspace, ref, onHandle]);

  useEffect(() => {
    if (!visible || !workspace) return;
    const frame = requestAnimationFrame(() => {
      if (waiting.current) openBlocks(workspace, waiting.current);
      waiting.current = null;
    });
    return () => cancelAnimationFrame(frame);
  }, [visible, workspace]);

  const onExport = () => {
    if (!workspace) return;
    const file = projectFile(Blockly.serialization.workspaces.save(workspace), world.key, world.track);
    downloadBlocks(`obo-playground-${world.track.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.json`, file);
  };

  const onImport = async () => {
    if (!workspace) return;
    const file = await pickFile(".json,application/json");
    let project;
    try {
      project = readProjectFile(await file.text());
    } catch (err) {
      toast.error((err as Error).message);
      return;
    }
    if (!importBlocks(workspace, project.blocks as object)) {
      toast.error("Those blocks couldn't be loaded. Your blocks are unchanged.");
      return;
    }
    if (project.world) onImportWorld(project.world.key, project.world.track);
    toast.success(project.world ? `Imported ${file.name} on ${project.world.track.name}.` : `Imported ${file.name}.`);
  };

  const onClear = () => {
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
              <DropdownMenuItem onSelect={() => void onImport()}>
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
        </>
      }
    >
      {/* Blockly measures this element; min-h-0 lets the flex parent shrink it below its content. */}
      <div ref={ref} className="h-full min-h-0 w-full overflow-hidden" />
    </BlocklyPanel>
  );
}
