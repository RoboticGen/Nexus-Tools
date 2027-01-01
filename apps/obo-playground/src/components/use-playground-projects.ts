import { useProjects, type EditorFile, type SavedFile } from "@nexus-tools/projects/use-projects";
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { toast } from "sonner";

import { PYTHON_EXAMPLE } from "@/blocks/examples";
import { projectFile, readProjectFile, readWorld } from "@/blocks/project-file";
import { getDef } from "@/builder/catalog";
import { exportUpload, importUpload } from "@/builder/glb-upload";
import { builder, type Item } from "@/builder/store";

import type { BlocksHandle } from "./blocks-editor";
import type { Example } from "./world-menu";
import type { Track } from "@/sim/track";
import type { CodeEditorHandle } from "@nexus-tools/design-system/components/code-editor";
import type { useLibraries } from "@nexus-tools/design-system/hooks/use-libraries";

const UPLOAD = "upload:";

/** A blocks file or a world. The Python files are kept by the code editor. */
interface OwnFile {
  key: string;
  type: "blocks" | "world";
  name: string;
  content: object;
  /** The blocks from before any project, which may still be the example. */
  first?: boolean;
}

const itemsOf = (file: OwnFile) => (file.content as { items: Item[] }).items;
/** Imported worlds may come from anyone. */
const isWorld = (content: unknown) => {
  const items = (content as { items?: unknown } | null)?.items;
  return (
    Array.isArray(items) &&
    items.every((item: Partial<Item> | null) => typeof item?.id === "string" && typeof item.def === "string" && [item.x, item.y, item.rot].every(Number.isFinite))
  );
};
const newKey = (type: string) => `${type}-${Date.now()}`;

interface Options {
  blocks: BlocksHandle | null;
  editorRef: RefObject<CodeEditorHandle | null>;
  libraries: ReturnType<typeof useLibraries>;
  /** Python that isn't the student's work: what the editor starts with. */
  blankPython: string;
  showEditor: (editor: "blocks" | "python") => void;
  /** Drives the builder's world, or opens it in Build mode if it isn't ready. */
  runWorld: () => void;
  buildWorld: () => void;
  /** The world on screen left with its project. */
  leaveWorld: () => void;
  /** The preset world on screen, kept in an exported project. Its key is "my-world" if the student's own is shown. */
  preset: { key: string; track: Track };
  showPreset: (preset: { key: string; track: Track }) => void;
}

/** A Playground project: any number of blocks files, Python files and worlds, and the installed libraries. One blocks file is on the canvas and at most one world in the builder. */
export function usePlaygroundProjects({ blocks, editorRef, libraries, blankPython, showEditor, runWorld, buildWorld, leaveWorld, preset, showPreset }: Options) {
  const own = useRef<OwnFile[]>([{ key: "blocks", type: "blocks", name: "blocks", content: {}, first: true }]);
  const canvas = useRef("blocks"); // the blocks file on the canvas
  const world = useRef<string | null>(null); // the saved world in the builder
  const [worldSaved, setWorldSaved] = useState(false); // whether there is one, for the buttons
  const [askWorld, setAskWorld] = useState<string | null>(null); // a world waiting for a yes to replace an unsaved one

  const find = (key: string | null) => own.current.find((file) => file.key === key);
  const isUsed = (type: OwnFile["type"], name: string, except?: string) =>
    own.current.some((file) => file.type === type && file.key !== except && file.name.toLowerCase() === name.trim().toLowerCase());
  const freeName = (type: OwnFile["type"], name: string) => {
    let free = name;
    for (let number = 2; isUsed(type, free); number++) free = `${name} ${number}`;
    return free;
  };

  /** The files as they are now: the canvas and the builder have the latest of the two they show. */
  const current = () =>
    own.current.map((file) => {
      if (file.key === canvas.current) return { ...file, content: blocks?.save() ?? file.content };
      if (file.key !== world.current) return file;
      const { name, items } = builder.getState();
      return { ...file, name: name.trim() && !isUsed("world", name, file.key) ? name.trim() : file.name, content: { items } };
    });
  const keepCurrent = () => {
    own.current = current();
  };

  const showInBuilder = (key: string | null, name = "My world", items: Item[] = []) => {
    world.current = key;
    setWorldSaved(key !== null);
    builder.getState().load(name, items);
  };

  const showOnCanvas = (file: OwnFile) => {
    keepCurrent();
    if (!blocks?.open(file.content)) return void toast.error("Those blocks couldn't be loaded.");
    canvas.current = file.key;
  };

  const showWorld = async (key: string, replace = false) => {
    if (key === world.current) return runWorld();
    if (!replace && !world.current && builder.getState().items.length) return setAskWorld(key);
    const file = find(key);
    if (!file) return;
    try {
      const missing = new Set(itemsOf(file).map((item) => item.def).filter((def) => def.startsWith(UPLOAD) && !getDef(def)));
      for (const def of missing) {
        await importUpload((await projects.loadModel(def.slice(UPLOAD.length))) as Parameters<typeof importUpload>[0]);
      }
    } catch {
      toast.error("Some 3D models in this world couldn't be loaded.");
    }
    if (!own.current.includes(file)) return; // another project was opened meanwhile
    keepCurrent();
    showInBuilder(key, file.name, itemsOf(file));
    runWorld();
  };

  const projects = useProjects({
    app: "obo-playground",
    ready: blocks !== null,
    getFiles: (): EditorFile[] => [
      ...current().map(({ first, ...file }) => ({ ...file, untouched: first && !projects.openId && blocks?.isExample() })),
      ...(editorRef.current?.getFiles() ?? []).map((file) => ({
        ...file,
        type: "python" as const,
        untouched: file.untouched && [PYTHON_EXAMPLE, blankPython].includes(file.content),
      })),
      ...libraries.getFiles(),
    ],
    loadFiles: (files: SavedFile[] | null, show?: string) => {
      if (files?.some((file) => file.type === "world" && !isWorld(file.content))) return false;
      const loaded = (files ?? []).flatMap(({ id, type, name, content }): OwnFile[] =>
        type === "blocks" || type === "world" ? [{ key: id, type, name, content: content as object }] : []
      );
      const programs = loaded.filter((file) => file.type === "blocks");
      const program = programs.find((file) => file.key === show) ?? programs[0] ?? { key: newKey("blocks"), type: "blocks", name: "blocks", content: {} };
      if (!blocks?.open(program.content)) return false;
      own.current = programs.length ? loaded : [program, ...loaded];
      canvas.current = program.key;
      const python = (files ?? []).filter((file) => file.type === "python");
      editorRef.current?.setFiles(python.map((file) => ({ ...file, content: String(file.content) })), show);
      libraries.load(files);
      if (world.current) {
        showInBuilder(null);
        leaveWorld();
      }
      if (programs.some((file) => file.key === show)) showEditor("blocks");
      if (python.some((file) => file.id === show)) showEditor("python");
      // After this, when the project counts as open and its models can be read.
      if (loaded.some((file) => file.key === show && file.type === "world")) setTimeout(() => void showWorld(show!));
      // An imported project also has the preset world it was exported with, or shows its own.
      const { world: name, custom } = (files?.find((file) => (file.type as string) === "track")?.content ?? {}) as { world?: unknown; custom?: unknown };
      const presetWorld = readWorld(name, custom);
      const ownWorld = name === undefined ? undefined : loaded.find((file) => file.type === "world");
      if (presetWorld) setTimeout(() => showPreset(presetWorld));
      else if (ownWorld) setTimeout(() => void showWorld(ownWorld.key));
      return true;
    },
    tabs: {
      show: (key) => {
        if (libraries.show(key)) return;
        const file = find(key);
        if (file?.type === "world") return void showWorld(key);
        if (file && key !== canvas.current) showOnCanvas(file);
        if (!file) editorRef.current?.showFile(key);
        showEditor(file ? "blocks" : "python");
      },
      rename: (key, name) => {
        if (!find(key)) return editorRef.current?.renameFile(key, name);
        own.current = own.current.map((file) => (file.key === key ? { ...file, name } : file));
        if (key === world.current) builder.getState().rename(name);
      },
      remove: (key) => {
        if (libraries.remove(key)) return;
        if (!find(key)) return editorRef.current?.removeFile(key);
        own.current = own.current.filter((file) => file.key !== key);
        if (key === world.current) {
          showInBuilder(null);
          leaveWorld();
        }
        if (key !== canvas.current) return;
        let next = own.current.find((file) => file.type === "blocks");
        if (!next) own.current.push((next = { key: newKey("blocks"), type: "blocks", name: "blocks", content: {} }));
        canvas.current = next.key;
        blocks?.open(next.content);
      },
    },
    models: (exporting) => {
      const inBuilder = exporting && !world.current ? builder.getState().items : [];
      const used = [...current().flatMap((file) => (file.type === "world" ? itemsOf(file) : [])), ...inBuilder].map((item) => item.def);
      return [...new Set(used)]
        .filter((def) => def.startsWith(UPLOAD))
        .map((def) => ({ name: def.slice(UPLOAD.length), read: () => exportUpload(def.slice(UPLOAD.length)) }));
    },
    extras: () => {
      const { name, items } = builder.getState();
      const track = { type: "track", name: "track", content: projectFile(undefined, preset.key, preset.track) };
      return world.current || !items.length ? [track] : [{ type: "world", name: freeName("world", name.trim() || "My world"), content: { items } }, track];
    },
    readOldExport: (text) => {
      const { blocks, world } = readProjectFile(text);
      return [
        { type: "blocks", name: "blocks", content: blocks },
        ...(world ? [{ type: "track", name: "track", content: projectFile(undefined, world.key, world.track) }] : []),
      ];
    },
  });

  const { changed } = projects;
  useEffect(
    () => builder.subscribe((now, before) => (now.items !== before.items || now.name !== before.name) && changed()),
    [changed]
  );

  const project = projects.projects?.find((p) => p.id === projects.openId) ?? projects.unsaved;

  return {
    projects,
    worlds: project?.files.filter((file) => file.type === "world") ?? [],
    pickWorld: (id: string) => project && void projects.open(project, id),
    /** Opens an example in blocks and Python files of its own, next to the project's. */
    addExample: (example: Example) => {
      if (!blocks) return;
      const { blocks: content, python } = blocks.fromExample(example.xml);
      const file: OwnFile = { key: newKey("blocks"), type: "blocks", name: freeName("blocks", example.title), content };
      showOnCanvas(file);
      own.current.push(file);
      editorRef.current?.addFile(`${example.title.toLowerCase().replace(/[^a-z0-9]+/g, "_")}.py`, python);
      changed();
    },
    saving: projects.canSave
      ? {
          saved: worldSaved,
          projectOpen: projects.openId !== null,
          onSave: () => {
            const { name, items } = builder.getState();
            const file: OwnFile = { key: newKey("world"), type: "world", name: freeName("world", name.trim() || "My world"), content: { items } };
            own.current.push(file);
            world.current = file.key;
            setWorldSaved(true);
            builder.getState().rename(file.name);
            changed();
          },
          onNew: () => {
            keepCurrent();
            showInBuilder(null);
            buildWorld();
            changed();
          },
        }
      : null,
    /** A saved world keeps its old name if the typed one is empty or used. */
    checkWorldName: useCallback(() => {
      const file = own.current.find((f) => f.key === world.current);
      const { name, rename } = builder.getState();
      if (!file) return;
      const used = own.current.some((f) => f !== file && f.type === "world" && f.name.toLowerCase() === name.trim().toLowerCase());
      if (used) toast.warning(`“${name.trim()}” is already used. Choose another name.`);
      if (used || !name.trim()) rename(file.name);
      else own.current = own.current.map((f) => (f === file ? { ...f, name: name.trim() } : f));
    }, []),
    askWorld: {
      open: askWorld !== null,
      onCancel: () => setAskWorld(null),
      onConfirm: () => {
        if (askWorld) void showWorld(askWorld, true);
        setAskWorld(null);
      },
    },
  };
}
