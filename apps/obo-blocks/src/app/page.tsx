"use client";

import { BlocklyDialogs } from "@nexus-tools/design-system/components/blockly-dialogs";
import { CodeAndOutput } from "@nexus-tools/design-system/components/code-and-output";
import { SaveAsProjectButton } from "@nexus-tools/design-system/components/projects-panel";
import { useSnowfall } from "@nexus-tools/design-system/components/snowfall";
import { WorkspaceLayout, WorkspaceColumn } from "@nexus-tools/design-system/components/ui/workspace-layout";
import { WorkspaceNavbar } from "@nexus-tools/design-system/components/workspace-navbar";
import { WorkspaceSidebar } from "@nexus-tools/design-system/components/workspace-sidebar";
import { useDevice } from "@nexus-tools/design-system/hooks/use-device";
import { exportCode } from "@nexus-tools/design-system/lib/code-files";
import { useProjects } from "@nexus-tools/projects/use-projects";
import { usePyodideRunner } from "@nexus-tools/pyodide-executor";
import dynamic from "next/dynamic";
import { useState } from "react";
import { toast } from "sonner";

import type { BlocksHandle } from "@/components/blockly-editor";

// Blockly needs the browser: it measures its own container.
const BlocklyEditor = dynamic(() => import("@/components/blockly-editor").then((mod) => mod.BlocklyEditor), {
  ssr: false,
  loading: () => <div className="text-muted-foreground flex h-full items-center justify-center">Loading Blockly...</div>,
});

export default function Home() {
  const [code, setCode] = useState("");
  const [canvas, setCanvas] = useState<BlocksHandle | null>(null);
  const device = useDevice();
  const snowfall = useSnowfall();
  const projects = useProjects({
    app: "obo-blocks",
    ready: canvas !== null,
    getFiles: () => (canvas ? [{ key: "blocks", type: "blocks", name: "blocks", content: canvas.save() }] : []),
    loadFiles: (files) => !!canvas?.open(files?.[0]?.content as object | undefined),
  });
  const { runCode, stopCode, output, clearOutput } = usePyodideRunner({ onError: (error) => toast.error(error) });

  return (
    <WorkspaceLayout
      header={<WorkspaceNavbar title="Obo Blocks" logoSrc="/brand/obo-blocks-wordmark.webp" logoSrcDark="/brand/obo-blocks-wordmark-dark.webp" actions={snowfall.button} connectionState={device.connectionState} onBeforeLogout={projects.save} />}
      sidebar={<WorkspaceSidebar projects={projects} filesProps={{ ...device.filesProps, onOpenFileInEditor: undefined }} />}
    >
      <WorkspaceColumn grow={3} minWidth={471}>
        <BlocklyEditor
          actions={<SaveAsProjectButton projects={projects} />}
          projectOpen={projects.openId !== null}
          onCodeChange={(next) => {
            setCode(next);
            projects.changed();
          }}
          onHandle={setCanvas}
        />
      </WorkspaceColumn>

      <WorkspaceColumn grow={2} minWidth={452}>
        <CodeAndOutput
          minCodeHeight={218}
          device={device}
          defaultFileName="main.py"
          code={code}
          onChange={setCode}
          onExport={() => exportCode(code)}
          isEditing={false}
          singleFile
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
      {snowfall.snow}
    </WorkspaceLayout>
  );
}
