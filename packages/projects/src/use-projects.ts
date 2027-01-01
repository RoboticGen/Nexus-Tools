"use client";

import { useSession } from "next-auth/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { canSaveProjects } from "./can-save";
import { readZip, writeZip } from "./project-zip";

const SAVE_DELAY = 300; // after the last change, so one drop or a typed word is one save
const RETRY_DELAY = 15000; // after a save that failed
const SLOW = 4000; // before the student is told that it takes long
const TIMEOUT = 60_000;
const NOTICE = "project-save"; // one notice that is replaced, not a pile of them
const LIST_NOTICE = "project-list";

export interface ProjectFile {
  type: "blocks" | "python" | "world" | "library" | "circuit";
  name: string;
  content: unknown;
}

/** A file in the editor. */
export interface EditorFile extends ProjectFile {
  /** Stays the same when the file is renamed. For a file from a project it is the saved file's id. */
  key: string;
  /** Still as the app put it there: nothing would be lost without it, and it isn't added to an open project. */
  untouched?: boolean;
}

/** A saved file with its content. */
export type SavedFile = ProjectFile & { id: string };

export interface Project {
  id: string;
  name: string;
  files: (Omit<ProjectFile, "content"> & { id: string })[];
}

/** A project as Export writes it and Import reads it. Its files may be of more types than are saved in the database. */
export interface ProjectData {
  name: string;
  files: { type: string; name: string; content: unknown }[];
}

interface UseProjectsOptions {
  /** Names this app's place in the browser's storage. */
  app: "obo-code" | "obo-blocks" | "obo-playground" | "obo-lab";
  /** False until the editor can be read and loaded. */
  ready: boolean;
  /** What is in the editor now, closed files of the open project included. */
  getFiles: () => EditorFile[];
  /** Puts a project (no files if they were deleted) in the editor, or the app's starting state for null. False if it couldn't be loaded; the editor is then unchanged. `show` is the file to show first. */
  loadFiles: (files: SavedFile[] | null, show?: string) => boolean;
  /** For an app whose projects hold several files: the same changes made to one of them in the editor. */
  tabs?: {
    show: (key: string) => void;
    rename: (key: string, name: string) => void;
    remove: (key: string) => void;
  };
  /** Big files that the others use, e.g. a world's 3D models. Each is saved once, and never listed. */
  models?: (exporting?: boolean) => { name: string; read: () => Promise<unknown> }[];
  /** What Export puts in the zip besides those, e.g. work that isn't in a project. On Import, `loadFiles` gets it back. */
  extras?: () => ProjectData["files"];
  /** Reads what this app's Export wrote before it made a zip. Throws a message for the student. */
  readOldExport?: (text: string) => ProjectData["files"];
}

/** The id of an imported project until it is saved. */
const UNSAVED = "unsaved";

/** The project in the editor; `saved` is each file's content, as JSON, when it was last saved. */
interface OpenProject {
  id: string;
  files: { id: string; key: string; type: string; name: string; saved: string }[];
  models: Set<string>; // the names of those saved
}

class RequestError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

async function request<T>(path: string, method = "GET", body?: string): Promise<T> {
  // keepalive lets a save finish after the page closes. Browsers allow it only for small bodies.
  const keepalive = (body?.length ?? 0) < 60_000;
  let notice: string | number | undefined;
  const slow = setTimeout(() => (notice = toast.loading("This is taking longer than usual…")), SLOW);
  const res = await fetch(`/api/projects${path}`, { method, body, keepalive, signal: AbortSignal.timeout(TIMEOUT) }).finally(() => {
    clearTimeout(slow);
    if (notice !== undefined) toast.dismiss(notice); // without an id it dismisses every notice
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new RequestError(data?.error ?? "Projects can't be reached right now. Try again.", res.status);
  return data as T;
}

const messageOf = (error: unknown) =>
  error instanceof RequestError ? error.message : "Projects can't be reached. Check your internet connection.";
const showError = (error: unknown) => toast.error(messageOf(error));

const showSaved = () => toast.success("Saved", { id: NOTICE, duration: 2000 });

const isEmpty = (file: EditorFile) => file.untouched || JSON.stringify(file.content) === "{}";

/** Remembers the open project for the next visit. Storage can throw (blocked site data): then it just isn't reopened. */
function remember(key: string, id: string | null) {
  try {
    if (id) localStorage.setItem(key, id);
    else localStorage.removeItem(key);
  } catch {
    // nothing else depends on it
  }
}

function remembered(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

const LINK = /^(new|[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i;

/** Takes `?project=` out of the address, so a reload doesn't follow the link again. Anything but "new" or a project's id is ignored. */
function takeLink() {
  const url = new URL(window.location.href);
  const link = url.searchParams.get("project");
  if (link === null) return null;
  url.searchParams.delete("project");
  window.history.replaceState(window.history.state, "", url);
  return LINK.test(link) ? link : null;
}

/** The student's saved projects, and the one in the editor, which saves itself. Give the result to `ProjectsPanel`. */
export function useProjects({ app, ready, getFiles, loadFiles, tabs, models, extras, readOldExport }: UseProjectsOptions) {
  const { data: session, status } = useSession();
  const signedIn = status === "authenticated" && !session.error;
  const canSave = signedIn && canSaveProjects(session.user.roles);
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [createdId, setCreatedId] = useState<string | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  const [askLink, setAskLink] = useState<string | null>(null);
  const [unsaved, setUnsaved] = useState<Project | null>(null); // an imported project that isn't saved yet
  const imported = useRef(new Map<string, unknown>()); // its models
  const open = useRef<OpenProject | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const queue = useRef<Promise<boolean>>(Promise.resolve(true));
  const storageKey = `${app}.project`;

  const editor = useRef({ getFiles, loadFiles, tabs, models });
  useEffect(() => {
    editor.current = { getFiles, loadFiles, tabs, models };
  });

  /** Makes the editor's content belong to this project, or to none. `loaded` are the files just put in the editor. */
  const attach = useCallback(
    (project: Project | null, loaded?: SavedFile[], savedModels?: string[]) => {
      clearTimeout(timer.current);
      const inEditor = project ? editor.current.getFiles() : [];
      open.current = project && {
        id: project.id,
        files: project.files.map(({ id, type, name }) => {
          // Blockly may save the same blocks a little differently, so what it has now is compared, not what was loaded.
          const python = type === "python" && loaded?.find((file) => file.id === id);
          // Without tabs a project has one file, so its name is only what the tree shows.
          const file = python
            ? { key: id, content: python.content }
            : (inEditor.find((other) => other.key === id) ??
              inEditor.find((other) => other.type === type && (!editor.current.tabs || other.name === name)));
          return { id, key: file?.key ?? id, type, name, saved: file ? JSON.stringify(file.content) : "" };
        }),
        models: new Set(savedModels),
      };
      setOpenId(project?.id ?? null);
      setUnsaved(null);
      setSaveFailed(false);
      toast.dismiss(NOTICE);
      remember(storageKey, project?.id ?? null);
    },
    [storageKey]
  );

  /** Sends the files that differ from their last save. False if one couldn't be saved; it is tried again later. */
  const saveNow = useCallback(async (): Promise<boolean> => {
    clearTimeout(timer.current);
    const project = open.current;
    if (!project) return true;
    /** Changes this project's files in the list. */
    const list = (change: (files: Project["files"]) => Project["files"]) =>
      setProjects((all) => all && all.map((p) => (p.id === project.id ? { ...p, files: change(p.files) } : p)));
    let sent = false;
    try {
      // One after another: a new file may use the name another one just gave up.
      for (const current of editor.current.getFiles()) {
        const { key, type, name, content } = current;
        const json = JSON.stringify(content);
        const file = project.files.find((f) => f.key === key);
        const renamed = !!file && !!editor.current.tabs && file.name !== name;
        if (file ? file.saved === json && !renamed : isEmpty(current)) continue;
        sent = true;
        if (file) {
          const before = file.name;
          file.saved = json;
          if (renamed) file.name = name;
          try {
            await request(`/files/${file.id}`, "PATCH", `{"content":${json}${renamed ? `,"name":${JSON.stringify(name)}` : ""}}`);
            if (renamed) list((files) => files.map((f) => (f.id === file.id ? { ...f, name } : f)));
            continue;
          } catch (error) {
            file.saved = "";
            file.name = before;
            if (!(error instanceof RequestError && error.status === 404)) throw error;
            // The file was deleted on another device: add it again below.
            project.files = project.files.filter((f) => f !== file);
            list((files) => files.filter((f) => f.id !== file.id));
          }
        }
        const added = await request<Project>(`/${project.id}`, "POST", JSON.stringify({ files: [{ type, name, content }] }));
        project.files.push({ id: added.files[0].id, key, type, name, saved: json });
        list((files) => [...files, ...added.files]);
      }
      for (const { name, read } of editor.current.models?.() ?? []) {
        if (project.models.has(name)) continue;
        const content = (await read()) ?? imported.current.get(name);
        if (!content) continue; // not in this browser any more
        sent = true;
        await request(`/${project.id}`, "POST", JSON.stringify({ files: [{ type: "model", name, content }] }));
        project.models.add(name);
      }
      if (open.current === project && sent) {
        setSaveFailed(false);
        showSaved();
      }
      return true;
    } catch (error) {
      if (open.current !== project) return false;
      if (error instanceof RequestError && error.status === 404) {
        // Deleted on another device: the work stays in the editor.
        attach(null);
        setProjects((list) => list && list.filter((p) => p.id !== project.id));
        showError(error);
      } else {
        setSaveFailed(true);
        toast.error(error instanceof RequestError && error.status < 500 ? error.message : "Not saved. Trying again…", { id: NOTICE, duration: Infinity });
      }
      return false;
    }
  }, [attach]);

  /** Saves after any save still being sent, so an older one can't arrive last. */
  const save = useCallback(() => (queue.current = queue.current.then(saveNow)), [saveNow]);

  /** Lists the files that the editor has now in the imported project. */
  const listUnsaved = useCallback(() => {
    setUnsaved((project) => {
      const files = project && editor.current.getFiles().map(({ key, type, name }) => ({ id: key, type, name }));
      return files && JSON.stringify(files) !== JSON.stringify(project.files) ? { ...project, files } : project;
    });
  }, []);

  /** Call when the editor's content changed. */
  const changed = useCallback(() => {
    if (!open.current) return listUnsaved();
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void save(), SAVE_DELAY);
  }, [save, listUnsaved]);

  /** Saves the open project before the editor's content is replaced. False: stop, or changes would be lost. */
  const saveFirst = useCallback(async () => {
    const saved = await save();
    if (!saved) toast.error("Your latest changes aren't saved yet. Try again in a moment.");
    return saved;
  }, [save]);

  const openProject = useCallback(
    async (project: Pick<Project, "id">, show?: string) => {
      const { files, models: savedModels } = await request<{ files: SavedFile[]; models: string[] }>(`/${project.id}`);
      if (!(await saveFirst())) return;
      if (editor.current.loadFiles(files, show)) attach({ id: project.id, name: "", files }, files, savedModels);
      else toast.error("That project couldn't be loaded. Your work is unchanged.");
    },
    [attach, saveFirst]
  );

  const loadList = useCallback(async function load(): Promise<void> {
    try {
      setProjects(await request<Project[]>(""));
      toast.dismiss(LIST_NOTICE);
    } catch (error) {
      toast.error(messageOf(error), { id: LIST_NOTICE, duration: Infinity, action: { label: "Try again", onClick: () => void load() } });
    }
  }, []);

  useEffect(() => {
    if (canSave) void loadList();
  }, [canSave, loadList]);

  /** Follows a link to a project, or to a "new" one. */
  const followLink = useCallback(
    (link: string) => {
      if (link !== "new") return openProject({ id: link }).catch(showError);
      attach(null);
      editor.current.loadFiles(null);
    },
    [attach, openProject]
  );

  // On a new visit, follow the link it came with, or reopen the last project. If its student signed out, or another signed in, clear it from the editor.
  const visited = useRef(false);
  useEffect(() => {
    if (!ready || status === "loading" || visited.current) return;
    visited.current = true;
    const link = takeLink();
    const id = remembered(storageKey);
    if (link && canSave) {
      // Work in the editor that is in no project would be lost, so the student is asked first.
      if (!id && editor.current.getFiles().some((file) => !isEmpty(file))) setAskLink(link);
      else void followLink(link);
      return;
    }
    if (!id) return;
    const clear = () => {
      editor.current.loadFiles(null);
      attach(null);
    };
    if (!canSave) return clear();
    openProject({ id }).catch((error) => {
      if (error instanceof RequestError && error.status === 404) return clear();
      attach(null);
      showError(error);
    });
  }, [ready, status, canSave, storageKey, openProject, followLink, attach]);

  const signInLost = !!session?.error;
  useEffect(() => {
    if (signInLost && open.current) toast.warning("You've been signed out. Sign in again to keep saving.", { duration: Infinity });
  }, [signInLost]);

  // Leaving the page or the tab: don't wait for the timer.
  useEffect(() => {
    const onHide = () => document.visibilityState === "hidden" && void saveNow();
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, [saveNow]);

  useEffect(() => {
    if (!saveFailed) return;
    const retry = setInterval(() => void save(), RETRY_DELAY);
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => {
      clearInterval(retry);
      window.removeEventListener("beforeunload", warn);
    };
  }, [saveFailed, save]);

  /** Changes the list at once, then on the server; if that fails, the list is read again. */
  const update = (next: Project[], path: string, method: string, body?: object) => {
    setProjects(next);
    return request(path, method, body && JSON.stringify(body)).catch((error) => {
      showError(error);
      void loadList();
    });
  };

  return {
    app,
    signedIn,
    canSave,
    ready,
    projects,
    openId,
    /** An imported project that isn't saved yet. Its files are in the editor. */
    unsaved,
    /** True if the editor holds a project, saved or not. */
    inProject: openId !== null || unsaved !== null,
    /** The project made last, for the panel to ask for its name. */
    createdId,
    /** True if opening a project would lose work that is in no project. */
    hasUnsavedWork: () => !open.current && getFiles().some((file) => !isEmpty(file)),
    /** The project ("new" or an id) a link leads to, waiting for a yes to replace unsaved work. */
    askLink,
    answerLink: (yes: boolean) => {
      if (yes && askLink) void followLink(askLink);
      setAskLink(null);
    },
    save,
    changed,
    /** Opens a project, showing one of its files; if it is already open, only shows the file. */
    open: async (project: Project, show?: string) => {
      if (project.id === UNSAVED) return show && tabs?.show(show);
      if (project.id !== open.current?.id) return openProject(project, show).catch(showError);
      const file = open.current.files.find((f) => f.id === show);
      if (file) tabs?.show(file.key);
    },
    /** A model saved in the open project. */
    loadModel: async (name: string) =>
      imported.current.get(name) ??
      (await request<{ content: unknown }>(`/${open.current?.id}/models/${encodeURIComponent(name)}`)).content,
    /** Saves what is in the editor as a new project, with its imported name or the first free "Untitled project" one, and opens it. */
    create: async () => {
      const used = new Set(projects?.map((p) => p.name.toLowerCase()));
      let name = unsaved?.name ?? "Untitled project1";
      for (let number = 2; used.has(name.toLowerCase()); number++) name = unsaved ? `${unsaved.name.slice(0, 50)} ${number}` : `Untitled project${number}`;
      const files = editor.current.getFiles().map(({ type, name, content }) => ({ type, name, content }));
      if (!files.length) return void toast.info("There is nothing to save yet.");
      try {
        const project = await request<Project>("", "POST", JSON.stringify({ name, files }));
        attach(project);
        showSaved();
        await loadList();
        if (!unsaved) setCreatedId(project.id);
        void save(); // its models
      } catch (error) {
        showError(error);
      }
    },
    /** Leaves the open project and goes back to the app's starting state. False, with a message, if its latest changes couldn't be saved. */
    close: async () => {
      if (!(await saveFirst())) return false;
      attach(null);
      editor.current.loadFiles(null);
      return true;
    },
    renameProject: (id: string, name: string) => {
      if (id === UNSAVED) return setUnsaved((project) => project && { ...project, name });
      return update((projects ?? []).map((p) => (p.id === id ? { ...p, name } : p)), `/${id}`, "PATCH", { name });
    },
    renameFile: async (id: string, name: string) => {
      if (unsaved) {
        tabs?.rename(id, name);
        return void setTimeout(listUnsaved); // once the editor has it
      }
      const file = open.current?.files.find((f) => f.id === id);
      const before = file?.name;
      if (file) {
        file.name = name;
        tabs?.rename(file.key, name);
      }
      const renamed = await update(
        (projects ?? []).map((p) => ({ ...p, files: p.files.map((f) => (f.id === id ? { ...f, name } : f)) })),
        `/files/${id}`,
        "PATCH",
        { name }
      );
      if (!renamed && file && before) file.name = before; // the next save tries again
    },
    /** Deletes one file. If its project is open, the file leaves the editor too. */
    removeFile: (id: string) => {
      if (unsaved?.files.some((f) => f.id === id)) {
        if (tabs) tabs.remove(id);
        else editor.current.loadFiles([]);
        return void setTimeout(listUnsaved);
      }
      const file = open.current?.files.find((f) => f.id === id);
      if (open.current && file) {
        clearTimeout(timer.current);
        open.current.files = open.current.files.filter((f) => f !== file);
        if (tabs) tabs.remove(file.key);
        else editor.current.loadFiles([]);
      }
      return update((projects ?? []).map((p) => ({ ...p, files: p.files.filter((f) => f.id !== id) })), `/files/${id}`, "DELETE");
    },
    /** Deletes a project. If it is open, the editor goes back to the app's starting state once it is deleted. */
    remove: async (id: string) => {
      const wasOpen = open.current?.id === id;
      if (wasOpen || id === UNSAVED) attach(null);
      if (id === UNSAVED) return void editor.current.loadFiles(null);
      const deleted = await update((projects ?? []).filter((p) => p.id !== id), `/${id}`, "DELETE");
      if (deleted && wasOpen && !open.current) editor.current.loadFiles(null);
    },
    /** The project in the editor as a zip, or null, with a message, if it is empty. */
    exportProject: async () => {
      const name = unsaved?.name ?? projects?.find((p) => p.id === openId)?.name ?? "Untitled project";
      const files: ProjectData["files"] = [...editor.current.getFiles(), ...(extras?.() ?? [])].map(({ type, name, content }) => ({ type, name, content }));
      if (files.every(({ content }) => content === "" || JSON.stringify(content) === "{}")) return void toast.info("There is nothing to export yet.");
      const missing = [];
      for (const { name, read } of editor.current.models?.(true) ?? []) {
        const saved = () => request<{ content: unknown }>(`/${open.current?.id}/models/${encodeURIComponent(name)}`).then(({ content }) => content);
        const content = (await read()) ?? imported.current.get(name) ?? (open.current && (await saved().catch(() => null)));
        if (content) files.push({ type: "model", name, content });
        else missing.push(name);
      }
      if (missing.length) toast.warning("Some 3D models couldn't be read, so they aren't in the exported project.");
      return { name, zip: writeZip(app, { name, files }) };
    },
    /** The files that Import can read. */
    importTypes: readOldExport ? ".zip,.json" : ".zip",
    /** Reads an exported project, without opening it. Null, with a message, if it isn't one. */
    readExport: async (file: File): Promise<ProjectData | null> => {
      try {
        if (readOldExport && /\.json$/i.test(file.name)) return { name: file.name.slice(0, -5).slice(0, 60) || "Imported project", files: readOldExport(await file.text()) };
        return readZip(app, new Uint8Array(await file.arrayBuffer()));
      } catch (error) {
        toast.error(error instanceof Error && !(error instanceof SyntaxError) ? error.message : "That file couldn't be read.");
        return null;
      }
    },
    /** Puts an exported project in the editor, as a new one that isn't saved. */
    importProject: async ({ name, files }: ProjectData) => {
      if (!(await saveFirst())) return;
      const before = imported.current;
      imported.current = new Map(files.filter(({ type }) => type === "model").map(({ name, content }) => [name, content]));
      const loaded = files.map((file, i) => ({ ...file, id: `import-${Date.now()}-${i}` }) as SavedFile);
      if (!editor.current.loadFiles(loaded)) {
        imported.current = before;
        return void toast.error("That project couldn't be loaded. Your work is unchanged.");
      }
      attach(null);
      setUnsaved({ id: UNSAVED, name, files: [] });
      setTimeout(listUnsaved);
      toast.success(`Imported ${name}. ${canSave ? "Press “Save as project” to keep it." : "Export it again to keep your changes."}`);
    },
  };
}
