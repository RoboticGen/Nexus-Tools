"use client";

import { ChevronRight, CircuitBoard, Download, FileText, Folder, FolderOpen, Globe, Package, Pencil, Plus, Puzzle, Save, Trash2, Upload, X } from "lucide-react";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { Tree, type NodeApi, type NodeRendererProps, type TreeApi } from "react-arborist";
import { toast } from "sonner";

import { Avatar } from "@nexus-tools/design-system/components/avatar";
import { FloatingToys } from "@nexus-tools/design-system/components/floating-toys";
import { Button } from "@nexus-tools/design-system/components/ui/button";
import { ConfirmDialog } from "@nexus-tools/design-system/components/ui/confirm-dialog";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from "@nexus-tools/design-system/components/ui/context-menu";
import { Input } from "@nexus-tools/design-system/components/ui/input";
import { downloadFile, pickFile } from "@nexus-tools/design-system/lib/code-files";
import { cn } from "@nexus-tools/design-system/lib/utils";

import type { Project, useProjects } from "@nexus-tools/projects/use-projects";

type File = Project["files"][number];
/** A project's files of one type, together in a folder of their own. */
type FileFolder = { id: string; name: string; inside: File[] };
type Item = Project | File | FileFolder;

const ICONS = { blocks: Puzzle, python: FileText, world: Globe, library: Package, circuit: CircuitBoard };

/** Projects take turns with these, so a list of them is easy to tell apart. */
const TINTS = ["bg-brand-teal/20", "bg-brand-gold/25", "bg-brand-coral/20"];

/** Folders have fixed names, and a library is imported by its name. */
const hasFixedName = (item: Item) => "inside" in item || ("type" in item && item.type === "library");

/** The folders inside a project, by type of file. The other files are directly in the project. */
export type Folders = Partial<Record<File["type"], string>>;

function childrenOf(item: Item, folders: Folders): Item[] | null {
  if ("inside" in item) return item.inside;
  if (!("files" in item)) return null;
  const inFolders = Object.entries(folders).map(([type, name]) => ({
    id: `${item.id}/${name}`,
    name,
    inside: item.files.filter((file) => file.type === type),
  }));
  return [...item.files.filter((file) => !folders[file.type]), ...inFolders.filter((folder) => folder.inside.length)];
}

/** The project a row is in, or is. */
function projectOf(node: NodeApi<Item>): Project {
  while (node.level > 0 && node.parent) node = node.parent;
  return node.data as Project;
}

/** What the rows need from the panel. A context, so the rows aren't rebuilt (losing a half-typed name) when it changes. */
const RowActions = createContext<{
  openId: string | null;
  /** Of an imported project that isn't saved. */
  unsavedId?: string;
  open: (project: Project) => void;
  close: () => void;
  rename: (node: NodeApi<Item>) => void;
  askDelete: (item: Item) => void;
} | null>(null);

function ProjectRow({ node, style }: NodeRendererProps<Item>) {
  const { openId, unsavedId, open, close, rename, askDelete } = useContext(RowActions)!;
  const project = "files" in node.data ? node.data : null;
  const isOpen = [openId, unsavedId].includes(projectOf(node).id);
  // A name already used here is never saved: Enter leaves it to be corrected, leaving the field puts the old name back.
  const submit = (input: HTMLInputElement, leaving: boolean) => {
    const name = input.value.trim();
    const used = node.parent?.children?.some((other) => other.id !== node.id && other.data.name.toLowerCase() === name.toLowerCase());
    if (!used) return node.submit(name);
    toast.warning(`“${name}” is already used. Choose another name.`);
    if (leaving) node.reset();
    else input.select();
  };
  const Icon = "type" in node.data ? ICONS[node.data.type] : node.isOpen ? FolderOpen : Folder;
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild disabled={"inside" in node.data}>
        <div
          // Its indent, and room for the arrow inside the rounded corner.
          style={{ ...style, paddingLeft: Number(style.paddingLeft ?? 0) + 10 }}
          onDoubleClick={() => rename(node)}
          className={cn(
            "group flex h-[calc(100%-4px)] cursor-pointer items-center gap-2 rounded-lg pr-2 text-xs select-none",
            project ? [TINTS[node.childIndex % 3], "hover:brightness-95 dark:hover:brightness-125"] : "hover:bg-accent hover:text-accent-foreground",
            isOpen && "font-medium",
            isOpen && project && "ring-brand-teal ring-2 ring-inset"
          )}
        >
          <ChevronRight
            aria-hidden="true"
            className={cn("size-3.5 shrink-0 transition-transform", node.isOpen && "rotate-90", node.isLeaf && "invisible")}
          />
          <Icon aria-hidden="true" className={cn("size-3.5 shrink-0", isOpen ? "text-brand-teal" : "text-muted-foreground")} />
          {node.isEditing ? (
            <Input
              autoFocus
              aria-label={`Rename ${node.data.name}`}
              defaultValue={node.data.name}
              maxLength={60}
              className="h-6 px-1 text-xs md:text-xs"
              onFocus={(e) => e.currentTarget.select()}
              onClick={(e) => e.stopPropagation()}
              onDoubleClick={(e) => e.stopPropagation()}
              onBlur={(e) => submit(e.currentTarget, true)}
              onKeyDown={(e) => {
                if (e.key === "Enter") submit(e.currentTarget, false);
                if (e.key === "Escape") node.reset();
              }}
            />
          ) : (
            <span className="min-w-0 flex-1 truncate" title={node.data.name}>
              {node.data.name}
            </span>
          )}
          {project?.id === unsavedId && project && !node.isEditing && <span className="text-muted-foreground shrink-0">not saved</span>}
        </div>
      </ContextMenuTrigger>
      {/* Without these, closing the menu takes the focus back from the rename field, and a click in the menu also clicks the row. */}
      <ContextMenuContent onCloseAutoFocus={(e) => e.preventDefault()} onClick={(e) => e.stopPropagation()}>
        {project && !isOpen && (
          <ContextMenuItem onSelect={() => open(project)}>
            <FolderOpen aria-hidden="true" />
            Open
          </ContextMenuItem>
        )}
        {project && project.id === openId && (
          <ContextMenuItem onSelect={() => close()}>
            <X aria-hidden="true" />
            Close project
          </ContextMenuItem>
        )}
        {!hasFixedName(node.data) && (
          <ContextMenuItem onSelect={() => rename(node)}>
            <Pencil aria-hidden="true" />
            Rename
          </ContextMenuItem>
        )}
        <ContextMenuItem variant="destructive" onSelect={() => askDelete(node.data)}>
          <Trash2 aria-hidden="true" />
          Delete
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}

/** Saves the editor's work as a new project. While a project is open, which saves itself, it starts a new one instead. Only for students, mentors and admins. */
export function SaveAsProjectButton({ projects: p }: { projects: ReturnType<typeof useProjects> }) {
  const [saving, setSaving] = useState(false);
  if (!p.canSave) return null;
  if (p.openId) {
    return (
      <Button size="sm" onClick={() => void p.close()} title="This project is saved. Start a new, empty one.">
        <Plus aria-hidden="true" />
        New project
      </Button>
    );
  }
  return (
    <Button
      size="sm"
      disabled={saving || !p.ready || !p.projects}
      onClick={() => {
        setSaving(true);
        void p.create().finally(() => setSaving(false));
      }}
    >
      <Save aria-hidden="true" />
      Save as project
    </Button>
  );
}

/** Puts the whole project in the editor in a zip on the computer, and opens such a zip. For everyone. */
export function ProjectFileButtons({ projects: p }: { projects: ReturnType<typeof useProjects> }) {
  const [importing, setImporting] = useState<Awaited<ReturnType<typeof p.readExport>>>(null); // waits for a yes to replace unsaved work
  const importFile = async () => {
    const project = await p.readExport(await pickFile(p.importTypes));
    if (project && p.hasUnsavedWork()) setImporting(project);
    else if (project) void p.importProject(project);
  };
  const exportFile = async () => {
    const project = await p.exportProject();
    if (!project) return;
    downloadFile(`${project.name}.zip`, project.zip, "application/zip");
    toast.success(`Exported ${project.name}.zip`);
  };
  return (
    <>
      <Button size="sm" variant="outline" disabled={!p.ready} onClick={() => void importFile()} title="Open a project that was exported to this computer">
        <Upload aria-hidden="true" />
        Import
      </Button>
      <Button size="sm" variant="outline" disabled={!p.ready} onClick={() => void exportFile()} title="Save the whole project on this computer, as a .zip">
        <Download aria-hidden="true" />
        Export
      </Button>
      <ConfirmDialog
        open={importing !== null}
        onOpenChange={(isOpen) => !isOpen && setImporting(null)}
        title={`Import ${importing?.name}?`}
        description="Your current work isn't saved in a project. Importing this project replaces it."
        confirmLabel="Import project"
        onConfirm={() => {
          if (importing) void p.importProject(importing);
          setImporting(null);
        }}
      />
    </>
  );
}

/** The app's character where the projects would be, with toys floating behind the pane. */
function NoProjects({ app, children }: { app: React.ComponentProps<typeof Avatar>["tool"]; children: string }) {
  return (
    <div className="text-muted-foreground bg-card/60 relative isolate m-2 flex flex-1 flex-col items-center justify-end overflow-hidden rounded-2xl pt-4 text-sm">
      <FloatingToys behind="panel" />
      <p className="bg-card/80 rounded-full px-3 py-1">{children}</p>
      <Avatar backdrop tool={app} className="mt-2 w-48" />
    </div>
  );
}

/** The student's projects as a folder tree. Pass the result of `useProjects`. */
export function ProjectsPanel({ projects: p, folders = {} }: { projects: ReturnType<typeof useProjects>; folders?: Folders }) {
  const tree = useRef<TreeApi<Item>>(null);
  const [opening, setOpening] = useState<{ project: Project; file?: string } | null>(null); // waits for a yes to replace unsaved work
  const [deleting, setDeleting] = useState<Item | null>(null);
  const click = useRef<ReturnType<typeof setTimeout>>(undefined);

  // A new project's name is typed in the tree, once it is drawn there; not if the panel is hidden.
  useEffect(() => {
    if (!p.createdId) return;
    const frame = requestAnimationFrame(() => {
      if (tree.current?.listEl.current?.offsetParent) void tree.current.edit(p.createdId!);
    });
    return () => cancelAnimationFrame(frame);
  }, [p.createdId]);

  if (!p.canSave && !p.unsaved) return <NoProjects app={p.app}>{p.signedIn ? "Projects are available for students, mentors and admins." : "Sign in to save projects."}</NoProjects>;

  const open = (project: Project, file?: string) => {
    if (project !== p.unsaved && p.hasUnsavedWork()) setOpening({ project, file });
    else void p.open(project, file);
  };

  const items = [...(p.unsaved ? [p.unsaved] : []), ...((p.canSave && p.projects) || [])];

  const rename = (node: NodeApi<Item>) => {
    clearTimeout(click.current);
    if (!hasFixedName(node.data)) void node.edit();
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* A grid, so the tree's 100% height also resolves on phones, where the panel has no height of its own. */}
      <div className="grid min-h-64 flex-1 grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)] p-2 [&_[role^=tree]]:outline-none">
        {p.projects?.length === 0 && !items.length ? (
          <div className="flex">
            <NoProjects app={p.app}>No projects yet</NoProjects>
          </div>
        ) : (
          <RowActions value={{ openId: p.openId, unsavedId: p.unsaved?.id, open, close: () => void p.close(), rename, askDelete: setDeleting }}>
            <Tree<Item>
              ref={tree}
              aria-label="Projects"
              data={items}
              childrenAccessor={(item) => childrenOf(item, folders)}
              disableEdit={hasFixedName}
              openByDefault={false}
              disableDrag
              disableDrop
              disableMultiSelection
              width="100%"
              height="100%"
              rowHeight={34}
              indent={14}
              className="scrollbar-thin"
              rowClassName="min-w-0! w-full"
              onActivate={(node) => {
                if (!node.isLeaf) return node.toggle();
                // Waits, so the first click of a double-click, which renames, doesn't open the project.
                clearTimeout(click.current);
                click.current = setTimeout(() => open(projectOf(node), node.id), 250);
              }}
              onRename={({ id, name, node }) => {
                const next = name.trim();
                if (!next || next === node.data.name) return;
                void ("files" in node.data ? p.renameProject(id, next) : p.renameFile(id, next));
              }}
            >
              {ProjectRow}
            </Tree>
          </RowActions>
        )}
      </div>

      <ConfirmDialog
        open={opening !== null}
        onOpenChange={(isOpen) => !isOpen && setOpening(null)}
        title={`Open ${opening?.project.name}?`}
        description="Your current work isn't saved in a project. Opening this project replaces it."
        confirmLabel="Open project"
        onConfirm={() => {
          if (opening) void p.open(opening.project, opening.file);
          setOpening(null);
        }}
      />
      <ConfirmDialog
        open={p.askLink !== null}
        onOpenChange={(isOpen) => !isOpen && p.answerLink(false)}
        title={p.askLink === "new" ? "Start a new project?" : `Open ${p.projects?.find(({ id }) => id === p.askLink)?.name ?? "this project"}?`}
        description="Your current work isn't saved in a project. Going on replaces it."
        confirmLabel={p.askLink === "new" ? "New project" : "Open project"}
        onConfirm={() => p.answerLink(true)}
      />
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(isOpen) => !isOpen && setDeleting(null)}
        title={`Delete ${deleting?.name}?`}
        description="This can't be undone."
        confirmLabel="Delete"
        tone="danger"
        onConfirm={() => {
          if (deleting) void ("files" in deleting ? p.remove(deleting.id) : p.removeFile(deleting.id));
          setDeleting(null);
        }}
      />
    </div>
  );
}
