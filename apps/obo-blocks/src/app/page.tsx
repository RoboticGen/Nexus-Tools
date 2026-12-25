"use client";

import { BlocklyDialogs } from "@nexus-tools/design-system/components/blockly-dialogs";
import { CodeAndOutput } from "@nexus-tools/design-system/components/code-and-output";
import { DeviceFileManager } from "@nexus-tools/design-system/components/device-file-manager";
import { WorkspaceLayout, WorkspaceColumn } from "@nexus-tools/design-system/components/ui/workspace-layout";
import { WorkspaceNavbar } from "@nexus-tools/design-system/components/workspace-navbar";
import { useDevice } from "@nexus-tools/design-system/hooks/use-device";
import { usePyodideRunner } from "@nexus-tools/pyodide-executor";
import dynamic from "next/dynamic";
import { useState } from "react";
import { toast } from "sonner";

// Blockly needs the browser: it measures its own container.
const BlocklyEditor = dynamic(() => import("@/components/blockly-editor").then((mod) => mod.BlocklyEditor), {
  ssr: false,
  loading: () => <div className="text-muted-foreground flex h-full items-center justify-center">Loading Blockly...</div>,
});

export default function Home() {
  const [code, setCode] = useState("");
  const [isEditing, setIsEditing] = useState(false);
  const device = useDevice();
  const { runCode, stopCode, output, clearOutput } = usePyodideRunner({ onError: (error) => toast.error(error) });

  return (
    <WorkspaceLayout
      header={<WorkspaceNavbar title="Obo Blocks" logoSrc="/brand/obo-blocks-wordmark.webp" logoSrcDark="/brand/obo-blocks-wordmark-dark.webp" connectionState={device.connectionState} />}
      sidebar={<DeviceFileManager {...device.filesProps} />}
    >
      <WorkspaceColumn grow={3} collapsible collapsedSize={0}>
        <BlocklyEditor onCodeChange={setCode} />
      </WorkspaceColumn>

      <WorkspaceColumn grow={2}>
        <CodeAndOutput
          device={device}
          defaultFileName="main.py"
          code={code}
          onChange={setCode}
          isEditing={isEditing}
          onEditToggle={(editing) => {
            setIsEditing(editing);
            toast.info(editing ? "Editing enabled" : "Editing disabled");
          }}
          output={output}
          onRun={() => {
            if (!code.trim()) return toast.info("No code to run");
            void runCode(code);
            toast.info("Code execution started");
          }}
          onStop={() => {
            stopCode();
            toast.info("Code execution stopped");
          }}
          onClear={() => {
            clearOutput();
            toast.info("Terminal cleared");
          }}
        />
      </WorkspaceColumn>

      {/* Replaces Blockly's native window.prompt for variable creation. Not a column — WorkspaceLayout renders it outside the panel group. */}
      <BlocklyDialogs />
    </WorkspaceLayout>
  );
}
