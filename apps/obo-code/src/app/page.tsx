"use client";

import { CodeAndOutput } from "@nexus-tools/design-system/components/code-and-output";
import { DeviceFileManager } from "@nexus-tools/design-system/components/device-file-manager";
import { WorkspaceLayout, WorkspaceColumn } from "@nexus-tools/design-system/components/ui/workspace-layout";
import { WorkspaceNavbar } from "@nexus-tools/design-system/components/workspace-navbar";
import { useDevice } from "@nexus-tools/design-system/hooks/use-device";
import { usePythonRunner } from "@nexus-tools/skulpt-executor";
import { useState } from "react";
import { toast } from "sonner";

import { TurtleWorkspace } from "@/components/turtle-workspace";

const DEFAULT_CODE = `import turtle

colors = ['red', 'purple', 'blue', 'green', 'orange', 'yellow']
t = turtle.Turtle()

for x in range(360):
  t.pencolor(colors[x % 6])
  t.width(x // 100 + 1)
  t.forward(x)
  t.left(59)
`;

export default function Home() {
  const [code, setCode] = useState(DEFAULT_CODE);
  const [background, setBackground] = useState<string>("No-Background");
  const device = useDevice();

  const { runCode, stopCode, isRunning, output, clearOutput } = usePythonRunner({
    onError: (error) => toast.error(error),
    onSuccess: () => {},
  });

  const handleRun = () => {
    if (!code.trim()) return toast.info("No code to run");
    if (isRunning) return toast.info("Code is already running");
    void runCode(code);
  };

  const handleStop = () => {
    if (!isRunning) return toast.info("No code is running");
    stopCode();
    toast.info("Code execution stopped");
  };

  const handleClear = () => {
    if (isRunning) return toast.info("Stop the code execution first");
    clearOutput();
    // Skulpt's turtle draws outside React.
    document.querySelectorAll("#turtle-canvas > :is(canvas, svg)").forEach((layer) => layer.remove());
    toast.info("Terminal cleared");
  };

  return (
    <WorkspaceLayout
      header={<WorkspaceNavbar title="Obo Code" logoSrc="/brand/obo-code-wordmark.webp" logoSrcDark="/brand/obo-code-wordmark-dark.webp" connectionState={device.connectionState} />}
      sidebar={<DeviceFileManager {...device.filesProps} />}
    >
      {/*
        `grow` rather than `width="340px"`: a fixed-width column is pinned
        (WorkspaceLayout sets minSize === maxSize for it), and the turtle canvas
        is obo-code's primary output — the pre-migration layout gave it `2fr`.
        Weights keep it resizable while the editor still opens as the wider half.
      */}
      <WorkspaceColumn grow={3}>
        <CodeAndOutput
          device={device}
          defaultFileName="test.py"
          code={code}
          onChange={setCode}
          output={output}
          onRun={handleRun}
          onStop={handleStop}
          onClear={handleClear}
        />
      </WorkspaceColumn>

      {/*
        `collapsible` + `collapsedSize={0}`: dragging the divider past the min
        snaps the turtle canvas shut and gives the editor the full row, then
        drags back open — obo-code is often used for plain Python with no
        turtle output at all.
      */}
      <WorkspaceColumn
        grow={2}
        collapsible
        collapsedSize={0}
      >
        <TurtleWorkspace background={background} onBackgroundChange={setBackground} />
      </WorkspaceColumn>
    </WorkspaceLayout>
  );
}
