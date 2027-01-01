"use client";

import { forgetBlocks, openBlocks, registerToolbox, replaceProgram, restoreBlocks, saveBlocks } from "@nexus-tools/blockly-python-generator";
import { BlocklyPanel } from "@nexus-tools/design-system/components/ui/blockly-panel";
import { Button } from "@nexus-tools/design-system/components/ui/button";
import { useBlockly } from "@nexus-tools/design-system/hooks/use-blockly";
import * as Blockly from "blockly";
import { Eraser } from "lucide-react";
import { useEffect, useRef, type ReactNode, type RefObject } from "react";

import { EXAMPLE_XML } from "@/blocks/examples";
import { compileWorkspace, darkTheme, theme, toolbox } from "@/blocks/robot-blocks";
import { workspaceToPython, xmlToPython } from "@/blocks/robot-python";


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
  actions,
  title = "Blocks",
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
  actions?: ReactNode;
  title?: ReactNode;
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

  const onClear = () => {
    if (!workspace) return;
    Blockly.dialog.confirm("Remove all blocks?", (ok) => {
      if (ok) workspace.clear();
    });
  };

  return (
    <BlocklyPanel
      title={title}
      className="h-full"
      workspace={workspace}
      actions={
        <>
          {actions}
          <Button size="sm" variant="outline" onClick={onClear} title="Remove all blocks">
            <Eraser aria-hidden="true" />
            Clear
          </Button>
        </>
      }
    >
      {/* Blockly measures this element; min-h-0 lets the flex parent shrink it below its content. */}
      <div ref={ref} className="h-full min-h-0 w-full overflow-hidden" />
    </BlocklyPanel>
  );
}
