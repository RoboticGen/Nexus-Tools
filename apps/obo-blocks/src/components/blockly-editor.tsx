"use client";

import { darkTheme, downloadBlocks, forgetBlocks, importBlocks, openBlocks, registerToolbox, restoreBlocks, saveBlocks, theme, toolbox } from "@nexus-tools/blockly-python-generator";
import { BlocklyPanel } from "@nexus-tools/design-system/components/ui/blockly-panel";
import { Button } from "@nexus-tools/design-system/components/ui/button";
import { useBlockly } from "@nexus-tools/design-system/hooks/use-blockly";
import { pickFile } from "@nexus-tools/design-system/lib/code-files";
import { pythonGenerator, registerHardwareCategories } from "@nexus-tools/micropython-esp32";
import * as Blockly from "blockly";
import { Download, Upload } from "lucide-react";
import { useEffect } from "react";
import { toast } from "sonner";

const STORAGE_KEY = "blockly-workspace";
registerToolbox();

/** Reads and replaces the blocks on the canvas, for saving them in a project. */
export interface BlocksHandle {
  save: () => object;
  /** No blocks: an empty canvas. False if they couldn't be loaded; the canvas is then unchanged. */
  open: (blocks?: object) => boolean;
}

export function BlocklyEditor({
  actions,
  projectOpen,
  onCodeChange,
  onHandle,
}: {
  /** Buttons before Import and Export. */
  actions?: React.ReactNode;
  /** An open project is saved in the database; only other work is kept in this browser. */
  projectOpen: boolean;
  onCodeChange: (code: string) => void;
  /** Called with the canvas's handle once it is drawn, and with null when it is gone. */
  onHandle: (handle: BlocksHandle | null) => void;
}) {
  const { ref, workspace } = useBlockly({
    toolbox,
    theme,
    darkTheme,
    onReady: (workspace) => {
      registerHardwareCategories(workspace);
      restoreBlocks(workspace, STORAGE_KEY);
    },
    onChange: (workspace) => {
      if (!projectOpen) saveBlocks(workspace, STORAGE_KEY);
      onCodeChange(pythonGenerator.workspaceToCode(workspace));
    },
  });

  useEffect(() => {
    if (projectOpen) forgetBlocks(STORAGE_KEY);
  }, [projectOpen]);

  useEffect(() => {
    if (!workspace) return;
    onHandle({
      save: () => Blockly.serialization.workspaces.save(workspace),
      open: (blocks) => openBlocks(workspace, blocks),
    });
    return () => onHandle(null);
  }, [workspace, onHandle]);

  const onImport = async () => {
    if (!workspace) return;
    const file = await pickFile(".json");
    const blocks = await file.text().then(JSON.parse).catch(() => null);
    if (blocks?.blocks && importBlocks(workspace, blocks)) toast.success("Workspace imported successfully");
    else toast.error("Those blocks couldn't be loaded. Your blocks are unchanged.");
  };

  const onExport = () => {
    if (!workspace?.getAllBlocks(false).length) return toast.info("No blocks to export");
    downloadBlocks("workspace.json", Blockly.serialization.workspaces.save(workspace));
    toast.success("Workspace exported as workspace.json");
  };

  return (
    <BlocklyPanel
      main
      className="h-full"
      workspace={workspace}
      actions={
        <>
          {actions}
          <Button size="sm" variant="outline" onClick={() => void onImport()} title="Import workspace JSON">
            <Upload aria-hidden="true" />
            Import
          </Button>
          <Button size="sm" variant="outline" onClick={onExport} title="Export workspace JSON">
            <Download aria-hidden="true" />
            Export
          </Button>
        </>
      }
    >
      {/* Blockly measures this element, so it needs real dimensions; `min-h-0` stops the flex parent refusing to shrink it below its content. */}
      <div ref={ref} className="h-full min-h-0 w-full overflow-hidden" />
    </BlocklyPanel>
  );
}
