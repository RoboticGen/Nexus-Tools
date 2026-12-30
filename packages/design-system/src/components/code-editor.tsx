"use client";

import { Copy, Download, Eraser, Play, Save, Zap } from "lucide-react";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState, forwardRef, useImperativeHandle } from "react";
import { toast } from "sonner";

import { Button } from "@nexus-tools/design-system/components/ui/button";
import { CodeEditorPanel } from "@nexus-tools/design-system/components/ui/code-editor-panel";
import { ToolbarSeparator } from "@nexus-tools/design-system/components/ui/toolbar";
import { useTheme } from "@nexus-tools/design-system/hooks/use-theme";

import type { ProgramHelp } from "@nexus-tools/monaco-editor";

const MonacoCodeEditorComponent = dynamic(
  () => import("@nexus-tools/monaco-editor").then((mod) => ({ default: mod.MonacoCodeEditor })),
  {
    ssr: false,
    loading: () => (
      <div className="text-muted-foreground flex h-full items-center justify-center">
        Loading editor...
      </div>
    ),
  }
);

interface CodeTab {
  id: string;
  name: string;
  code: string;
  /**
   * True for a tab opened from the device file list. The scratch tab the editor starts with is
   * named after `defaultFileName` — "main.py" by default, which is also the commonest filename on
   * an ESP32 — so matching an incoming file by name alone would focus the scratch buffer and show
   * the wrong contents. Only device-opened tabs are candidates for reuse.
   */
  fromDevice?: boolean;
  /** A project's file whose tab was closed: it stays in the project. */
  closed?: boolean;
  /** Still as the editor started it. */
  untouched?: boolean;
}

/** What the editor shows when there is no file. */
const blankTab = (code = ""): CodeTab => ({ id: `tab-${Date.now()}`, name: "main.py", code, untouched: true });

const MAX_NAME = 60;

interface CodeEditorProps {
  code: string;
  onChange: (code: string) => void;
  /** Omit for an always-editable buffer; pass a boolean for a generated one, which follows `code` until the user takes over. */
  isEditing?: boolean;
  /** Fires when the active file changes, so a device sidebar can highlight it. */
  onActiveTabChange?: (filename: string) => void;
  onRun?: () => void;
  onRunInESP32?: () => void;
  onCopy: () => void;
  /** Exports only the code shown, for an app whose projects have no Export of their own. */
  onExport?: () => void;
  onClear?: () => void;
  /** Saves every file here to the device; the device's own files, opened here, aren't among them. */
  onSaveToDevice?: (files: { name: string; content: string }[]) => void;
  /** Saves one of the device's own files back. */
  onSaveDeviceFile?: (filename: string, content: string) => void;
  isConnected?: boolean;
  /** Name of the tab the editor opens with. */
  defaultFileName?: string;
  title?: React.ReactNode;
  /** See `Panel`. */
  main?: boolean;
  /** Buttons before the editor's own. */
  actions?: React.ReactNode;
  /** Closing a tab keeps its file, for a project that holds it. Device files always just close. */
  keepClosedFiles?: boolean;
  /** The code of the main.py shown when there is no file. Default: none. */
  blankCode?: string;
  /** Fires when a file is added, edited, renamed or closed. */
  onFilesChange?: () => void;
  /** Buttons kept together as one group right after the title: on the title's row when they fit, on the next row when they don't. */
  groupActions?: boolean;
  /** One buffer and no file tabs, for an app that only ever runs one program. */
  singleFile?: boolean;
  /** Docked under the editor, inside the panel. */
  footer?: React.ReactNode;
  /** Breakpoints, the lines a running program picks out, and suggestions, for an app whose Python can do that. */
  help?: ProgramHelp;
  className?: string;
}

export interface CodeEditorHandle {
  openFileInTab: (filename: string, content: string) => void;
  /** Shows the tab a device file is already open in. False when it has none. */
  focusTab: (filename: string) => boolean;
  /** Replaces the active tab's code in place, keeping every other tab. */
  setActiveTabCode: (code: string) => void;
  /** Every file but the device's, closed ones included. */
  getFiles: () => { key: string; name: string; content: string; untouched?: boolean }[];
  /** Replaces every file but the device's, with a tab for only one: `show`, or the first; or for all, with `allTabs`. None: a blank main.py. */
  setFiles: (files: { id: string; name: string; content: string }[], show?: string, allTabs?: boolean) => void;
  /** Adds a file and shows it. A name that is used gets a number. */
  addFile: (name: string, code: string) => void;
  showFile: (key: string) => void;
  renameFile: (key: string, name: string) => void;
  removeFile: (key: string) => void;
}

/** The Python editor panel shared by obo-code and obo-blocks; they differ only in the read-only buffer, which is the `isEditing` prop. */
export const CodeEditor = forwardRef<CodeEditorHandle, CodeEditorProps>(
  function CodeEditor(
    {
      code,
      onChange,
      isEditing,
      onActiveTabChange,
      onRun,
      onRunInESP32,
      onCopy,
      onExport,
      onClear,
      onSaveToDevice,
      onSaveDeviceFile,
      isConnected = false,
      defaultFileName = "main.py",
      title,
      main,
      actions,
      keepClosedFiles = false,
      blankCode,
      onFilesChange,
      singleFile = false,
      groupActions,
      footer,
      help,
      className,
    },
    ref
  ) {
    const isGenerated = isEditing !== undefined;
    const editable = isEditing ?? true;

    const [tabs, setTabs] = useState<CodeTab[]>([
      { id: "main", name: defaultFileName, code: code || "", untouched: true },
    ]);
    const [activeTabId, setActiveTabId] = useState("main");
    // Monaco ships its own themes and cannot read our CSS tokens, so it must be told which to use.
    const { resolvedTheme } = useTheme();

    const openTabs = tabs.filter((tab) => !tab.closed);
    const activeTab = openTabs.find((tab) => tab.id === activeTabId) || openTabs[0];

    const filesChanged = useRef(onFilesChange);
    useEffect(() => {
      filesChanged.current = onFilesChange;
    });
    useEffect(() => filesChanged.current?.(), [tabs]);

    // A generated buffer follows `code`, but only while not editing — otherwise the next block change overwrites what the user typed.
    useEffect(() => {
      if (!isGenerated || editable) return;
      setTabs((prevTabs) =>
        prevTabs.map((tab) => (tab.id === "main" ? { ...tab, code } : tab))
      );
    }, [code, isGenerated, editable]);

    const handleChange = useCallback(
      (value: string) => {
        // Monaco's read-only path calls `setValue()` without setting its own
        // preventTriggerChangeEvent flag (the editable path does), so every programmatic update
        // echoes back here as though it had been typed. The user cannot type while read-only, so a
        // change event in that state is always that echo.
        //
        // Comparing `value` against the active tab is not enough: this callback closes over the
        // render before the switch, so the echo arrives while `activeTabId` still names the tab we
        // just left, and the new file's text gets written into it — then forwarded to the parent,
        // where obo-blocks' generated-code effect copies it onto the Blockly tab as well. That is
        // how every tab ended up holding the last-opened file.
        if (!editable) return;

        setTabs((prevTabs) =>
          prevTabs.map((tab) => (tab.id === activeTabId ? { ...tab, code: value, untouched: false } : tab))
        );
        onChange(value);
      },
      [editable, activeTabId, onChange]
    );

    const handleAddTab = useCallback(() => {
      const newTabId = `tab-${Date.now()}`;
      let number = tabs.length;
      while (tabs.some((tab) => tab.name === `untitled-${number}.py`)) number++;
      const newTabName = `untitled-${number}.py`;
      setTabs((prevTabs) => [...prevTabs, { id: newTabId, name: newTabName, code: "" }]);
      setActiveTabId(newTabId);
      onActiveTabChange?.(newTabName);
    }, [tabs, onActiveTabChange]);

    const focusTab = useCallback(
      (filename: string) => {
        const existing = tabs.find((tab) => tab.fromDevice && tab.name === filename);
        if (!existing) return false;
        setActiveTabId(existing.id);
        onActiveTabChange?.(filename);
        // The tab's own buffer, not a fresh read of the file: focusing a tab must
        // not discard unsaved edits sitting in it.
        if (!isGenerated) onChange(existing.code);
        return true;
      },
      [tabs, isGenerated, onChange, onActiveTabChange]
    );

    const openFileInTab = useCallback(
      (filename: string, content: string) => {
        // Re-opening a file that is already in a tab focuses that tab rather than
        // appending a second one. Without this, each click in the file sidebar added
        // another tab with the same name, and every copy carried its own `code` — so
        // edits made in one silently diverged from the device content loaded into the
        // next, and whichever tab was saved last won.
        if (focusTab(filename)) return;

        const newTabId = `file-${Date.now()}`;
        setTabs((prevTabs) => [
          ...prevTabs,
          { id: newTabId, name: filename, code: content, fromDevice: true },
        ]);
        setActiveTabId(newTabId);
        onActiveTabChange?.(filename);
        // In generated mode the parent's `code` is the Blockly program, not "whatever buffer is
        // on screen". Reporting a device file through it makes the generated-code effect copy that
        // file over the `main` tab, after which both tabs hold the same text and switching between
        // them appears to do nothing.
        if (!isGenerated) onChange(content);
      },
      [focusTab, isGenerated, onChange, onActiveTabChange]
    );

    const setActiveTabCode = useCallback(
      (value: string) => {
        setTabs((prevTabs) =>
          prevTabs.map((tab) => (tab.id === activeTabId ? { ...tab, code: value } : tab))
        );
        onChange(value);
      },
      [activeTabId, onChange]
    );

    /** Sets the tabs and the one that is shown. */
    const showTabs = (next: CodeTab[], show: CodeTab) => {
      setTabs(next.map((tab) => (tab === show ? { ...tab, closed: false } : tab)));
      setActiveTabId(show.id);
      onActiveTabChange?.(show.name);
      onChange(show.code);
    };

    useImperativeHandle(ref, () => ({
      openFileInTab,
      focusTab,
      setActiveTabCode,
      getFiles: () =>
        tabs.filter((tab) => !tab.fromDevice).map((tab) => ({ key: tab.id, name: tab.name, content: tab.code, untouched: tab.untouched })),
      setFiles: (files, show, allTabs = false) => {
        const loaded = files.length
          ? files.map(({ id, name, content }): CodeTab => ({ id, name, code: content, closed: !allTabs }))
          : [blankTab(blankCode)];
        showTabs([...loaded, ...tabs.filter((tab) => tab.fromDevice)], loaded.find((tab) => tab.id === show) ?? loaded[0]);
      },
      addFile: (name, code) => {
        const stem = name.replace(/\.py$/, "");
        let free = name;
        for (let number = 2; tabs.some((tab) => !tab.fromDevice && tab.name.toLowerCase() === free.toLowerCase()); number++) free = `${stem}_${number}.py`;
        const file: CodeTab = { id: `tab-${Date.now()}`, name: free, code };
        showTabs([...tabs, file], file);
      },
      showFile: (key) => {
        const file = tabs.find((tab) => tab.id === key);
        if (file) showTabs(tabs, file);
      },
      renameFile: (key, name) => setTabs((prevTabs) => prevTabs.map((tab) => (tab.id === key ? { ...tab, name } : tab))),
      removeFile: (key) => {
        const rest = tabs.filter((tab) => tab.id !== key);
        if (!rest.some((tab) => !tab.fromDevice)) rest.unshift(blankTab(blankCode));
        const active = rest.find((tab) => tab.id === activeTabId);
        if (active) setTabs(rest);
        else showTabs(rest, rest.find((tab) => !tab.closed) ?? rest[0]);
      },
    }));

    const handleCloseTab = useCallback(
      (tabId: string) => {
        const others = tabs.filter((tab) => !tab.closed && tab.id !== tabId);
        if (!others.length) return;

        setTabs(
          keepClosedFiles && !tabs.find((tab) => tab.id === tabId)?.fromDevice
            ? tabs.map((tab) => (tab.id === tabId ? { ...tab, closed: true } : tab))
            : tabs.filter((tab) => tab.id !== tabId)
        );

        if (activeTabId === tabId) {
          const nextTab = others[0];
          setActiveTabId(nextTab.id);
          onActiveTabChange?.(nextTab.name);
          onChange(nextTab.code);
        }
      },
      [tabs, keepClosedFiles, activeTabId, onChange, onActiveTabChange]
    );

    const handleSwitchTab = useCallback(
      (tabId: string) => {
        const tabToSwitch = tabs.find((tab) => tab.id === tabId);
        if (tabToSwitch) {
          setActiveTabId(tabId);
          onActiveTabChange?.(tabToSwitch.name);
          if (!isGenerated) onChange(tabToSwitch.code);
        }
      },
      [tabs, isGenerated, onChange, onActiveTabChange]
    );

    const handleRenameTab = useCallback((tabId: string, label: string) => {
      const name = label.slice(0, MAX_NAME);
      // A device's file may share its name with one here, e.g. main.py.
      const isDeviceFile = tabs.find((tab) => tab.id === tabId)?.fromDevice;
      if (!isDeviceFile && tabs.some((tab) => tab.id !== tabId && !tab.fromDevice && tab.name.toLowerCase() === name.toLowerCase())) {
        toast.warning(`“${name}” is already used. Choose another name.`);
        return;
      }
      setTabs((prevTabs) =>
        prevTabs.map((tab) => (tab.id === tabId ? { ...tab, name, untouched: tab.untouched && tab.name === name } : tab))
      );
    }, [tabs]);

    const handleSaveToDevice = useCallback(() => {
      if (activeTab.fromDevice) return onSaveDeviceFile?.(activeTab.name, activeTab.code);
      onSaveToDevice?.(tabs.filter((tab) => !tab.fromDevice).map((tab) => ({ name: tab.name, content: tab.code })));
    }, [tabs, activeTab, onSaveToDevice, onSaveDeviceFile]);

    // At the end of the row of files, or with the other buttons if there is no such row.
    const copyButton = (
      <Button size={singleFile ? "sm" : "xs"} variant={singleFile ? "outline" : "ghost"} onClick={onCopy} title="Copy Code to Clipboard">
        <Copy aria-hidden="true" />
        Copy
      </Button>
    );

    return (
      <CodeEditorPanel
        tabActions={copyButton}
        title={title}
        main={main}
        groupActions={groupActions}
        toolbarLabel="Editor actions"
        className={className}
        readOnly={!editable}
        tabs={singleFile ? undefined : openTabs.map((tab) => ({ id: tab.id, label: tab.name }))}
        activeTab={activeTab.id}
        onTabChange={handleSwitchTab}
        onTabClose={handleCloseTab}
        onTabRename={handleRenameTab}
        onTabAdd={handleAddTab}
        actions={
          <>
            {actions}
            {onRun && (
              <Button size="sm" variant="secondary" onClick={onRun} title="Run Python Code">
                <Play aria-hidden="true" />
                Run
              </Button>
            )}
            {onRunInESP32 && (
              <Button
                size="sm"
                variant="outline"
                onClick={onRunInESP32}
                disabled={!isConnected}
                title={isConnected ? "Run this code on the ESP32 (output in the REPL tab)" : "Connect device first"}
              >
                <Zap aria-hidden="true" />
                Run in ESP32
              </Button>
            )}
            {/* Elsewhere the buttons wrap, and it would be left at the end of a row. */}
            {groupActions && <ToolbarSeparator />}
            {singleFile && copyButton}
            {onExport && (
              <Button size="sm" variant="outline" onClick={onExport} title="Export Code">
                <Download aria-hidden="true" />
                Export
              </Button>
            )}
            {onClear && (
              <Button size="sm" variant="outline" onClick={onClear} title="Clear the code">
                <Eraser aria-hidden="true" />
                Clear
              </Button>
            )}
            {onSaveToDevice && (
              <Button
                size="sm"
                variant="outline"
                onClick={handleSaveToDevice}
                disabled={!isConnected}
                title={isConnected ? "Save every Python file, and the libraries they use, to the device" : "Connect device first"}
              >
                <Save aria-hidden="true" />
                Save Device
              </Button>
            )}
          </>
        }
      >
        <div className="min-h-0 flex-1 pr-3">
          <MonacoCodeEditorComponent
            code={activeTab.code}
            onChange={handleChange}
            language="python"
            theme={resolvedTheme === "dark" ? "vs-dark" : "vs-light"}
            height="100%"
            showMinimap={false}
            readOnly={!editable}
            {...help}
          />
        </div>
        {footer}
      </CodeEditorPanel>
    );
  }
);
