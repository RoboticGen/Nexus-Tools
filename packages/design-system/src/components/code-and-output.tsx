import { CodeEditor } from "@nexus-tools/design-system/components/code-editor";
import { ESP32OutputPanel } from "@nexus-tools/design-system/components/esp32-output-panel";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@nexus-tools/design-system/components/ui/resizable";
import { minPercent, useBoxSize } from "@nexus-tools/design-system/hooks/use-box-size";
import { copyCode } from "@nexus-tools/design-system/lib/code-files";

import type { useDevice } from "@nexus-tools/design-system/hooks/use-device";

type CodeAndOutputProps = Pick<React.ComponentProps<typeof CodeEditor>, "main" | "code" | "onChange" | "isEditing" | "defaultFileName" | "singleFile" | "actions" | "keepClosedFiles" | "onFilesChange" | "onExport" | "help" | "footer"> & {
  device: ReturnType<typeof useDevice>;
  /** The program run in the browser. */
  output: React.ComponentProps<typeof ESP32OutputPanel>["output"];
  /** Docked under that output. */
  outputFooter?: React.ReactNode;
  /** Omit for an app with a Run button of its own. */
  onRun?: () => void;
  onStop: () => void;
  onClear: () => void;
  /** The shortest the editor can be dragged, in px. Default: a fifth of the height. */
  minCodeHeight?: number;
};

/** The shortest the output can be dragged, in px. */
const MIN_OUTPUT = 174;
/** The handle between the two, and the space around it. */
const HANDLE = 17;

/** The Python editor over the Output / REPL / Flasher panel, with a handle between them. */
export function CodeAndOutput({ device, output, outputFooter, onRun, onStop, onClear, minCodeHeight = 0, ...editor }: CodeAndOutputProps) {
  const { code } = editor;
  const [boxRef, box] = useBoxSize<HTMLDivElement>();
  const min = (px: number) => minPercent(px, box.height - HANDLE, minCodeHeight + MIN_OUTPUT);
  return (
    <div ref={boxRef}>
      <ResizablePanelGroup direction="vertical" className="gap-2">
        <ResizablePanel defaultSize={62} minSize={minCodeHeight && box.height ? min(minCodeHeight) : 20}>
          <CodeEditor
            {...device.editorProps}
            {...editor}
            onRun={
              onRun &&
              (() => {
                device.runner.hide();
                onRun();
              })
            }
            onRunInESP32={() => void device.run(code)}
            onCopy={() => void copyCode(code)}
            className="h-full"
          />
        </ResizablePanel>
        <ResizableHandle withHandle />
        <ResizablePanel defaultSize={38} minSize={box.height ? Math.min(80, min(MIN_OUTPUT)) : 15}>
          <ESP32OutputPanel {...device.outputProps({ output, onStop, onClear })} outputFooter={!device.runner.showing && outputFooter} className="h-full" />
        </ResizablePanel>
      </ResizablePanelGroup>
    </div>
  );
}
