import { CodeEditor } from "@nexus-tools/design-system/components/code-editor";
import { ESP32OutputPanel } from "@nexus-tools/design-system/components/esp32-output-panel";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@nexus-tools/design-system/components/ui/resizable";
import { copyCode, exportCode } from "@nexus-tools/design-system/lib/code-files";

import type { useDevice } from "@nexus-tools/design-system/hooks/use-device";

type CodeAndOutputProps = Pick<React.ComponentProps<typeof CodeEditor>, "code" | "onChange" | "isEditing" | "defaultFileName" | "singleFile" | "actions" | "keepClosedFiles" | "onFilesChange"> & {
  device: ReturnType<typeof useDevice>;
  /** The program run in the browser. */
  output: string;
  onRun: () => void;
  onStop: () => void;
  onClear: () => void;
};

/** The Python editor over the Output / REPL / Flasher panel, with a handle between them. */
export function CodeAndOutput({ device, output, onRun, onStop, onClear, ...editor }: CodeAndOutputProps) {
  const { code } = editor;
  return (
    <ResizablePanelGroup direction="vertical" className="gap-2">
      <ResizablePanel defaultSize={62} minSize={20}>
        <CodeEditor
          {...device.editorProps}
          {...editor}
          onRun={() => {
            device.runner.hide();
            onRun();
          }}
          onRunInESP32={() => void device.run(code)}
          onCopy={() => void copyCode(code)}
          onExport={() => exportCode(code)}
          className="h-full"
        />
      </ResizablePanel>
      <ResizableHandle withHandle />
      <ResizablePanel defaultSize={38} minSize={15}>
        <ESP32OutputPanel {...device.outputProps({ output, onStop, onClear })} className="h-full" />
      </ResizablePanel>
    </ResizablePanelGroup>
  );
}
