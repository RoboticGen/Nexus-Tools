"use client";

import { darkTheme, downloadBlocks, importBlocks, registerToolbox, restoreBlocks, saveBlocks, theme, toolbox } from "@nexus-tools/blockly-python-generator";
import { BlocklyPanel } from "@nexus-tools/design-system/components/ui/blockly-panel";
import { Button } from "@nexus-tools/design-system/components/ui/button";
import { useBlockly } from "@nexus-tools/design-system/hooks/use-blockly";
import { pickFile } from "@nexus-tools/design-system/lib/code-files";
import { pythonGenerator, registerHardwareCategories } from "@nexus-tools/micropython-esp32";
import * as Blockly from "blockly";
import { Download, Upload } from "lucide-react";
import { toast } from "sonner";

const STORAGE_KEY = "blockly-workspace";
registerToolbox();

export function BlocklyEditor({ onCodeChange }: { onCodeChange: (code: string) => void }) {
  const { ref, workspace } = useBlockly({
    toolbox,
    theme,
    darkTheme,
    onReady: (workspace) => {
      registerHardwareCategories(workspace);
      restoreBlocks(workspace, STORAGE_KEY);
    },
    onChange: (workspace) => {
      saveBlocks(workspace, STORAGE_KEY);
      onCodeChange(pythonGenerator.workspaceToCode(workspace));
    },
  });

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
      className="h-full"
      workspace={workspace}
      actions={
        <>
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
