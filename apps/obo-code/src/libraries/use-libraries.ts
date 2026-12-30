import { serialStreamManager, sha256, type SerialPort } from "@nexus-tools/esp32-uploader";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { LIBRARIES, type Library, type Place, type Version } from "./catalog";
import { importsOf } from "./imports";

import type { EditorFile, SavedFile } from "@nexus-tools/projects/use-projects";

const TIMEOUT = 20_000;
const MAX_SIZE = 200_000; // characters; the biggest is about 23,000
const BOARD_FOLDER = "/lib"; // where MicroPython looks for libraries

/** A library as saved in a project. */
interface Content {
  files: { path: string; code: string }[];
  /** Not known for libraries installed before it was saved. */
  version?: Version;
}
const filesOf = (file: EditorFile) => (file.content as Content).files;

/** Gets a library's code from GitHub. */
async function download(library: Library, version: Version): Promise<Content> {
  const files = library.files.map(async ({ source, as }) => {
    const url = `https://raw.githubusercontent.com/${library.repo}/${version.commit}/${source}`;
    const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT) });
    if (!response.ok) throw new Error(`GitHub answered ${response.status}`);
    const code = await response.text();
    if (code.length > MAX_SIZE) throw new Error("the library is too big");
    return { path: as ?? source.slice(source.lastIndexOf("/") + 1), code };
  });
  return { files: await Promise.all(files), version };
}

/** The libraries installed in the open project, and getting them to where a program runs. */
export function useLibraries() {
  const saved = useRef<EditorFile[]>([]);
  const project = useRef(0); // counts projects opened, to notice another one during a download
  const [installed, setInstalled] = useState<{ name: string; version?: Version }[]>([]);

  const replace = (files: EditorFile[]) => {
    saved.current = files;
    setInstalled(files.map((file) => ({ name: file.name, version: (file.content as Content).version })));
  };

  /** The installed libraries that `code` imports, and one of them that can't work in this place, if any. */
  const find = (code: string, place: Place) => {
    const imports = importsOf(code);
    const used = saved.current.filter((file) => filesOf(file).some(({ path }) => imports.has(path.replace(/\/.*|\.py$/, ""))));
    return { used, wrong: used.find((file) => LIBRARIES.some((library) => library.name === file.name && !library.runsOn.includes(place))) };
  };

  /** The installed libraries that `code` imports. Null, with a message, if one can't work in this place. */
  const usedBy = (code: string, place: Place) => {
    const { used, wrong } = find(code, place);
    if (!wrong) return used;
    toast.warning(
      place === "browser"
        ? `${wrong.name} works only on the ESP32. Use “Run in ESP32”.`
        : `${wrong.name} works only in the browser. Use “Run”.`
    );
    return null;
  };

  return {
    installed,
    getFiles: () => saved.current,
    load: (files: SavedFile[] | null) => {
      project.current++;
      replace((files ?? []).filter((file) => file.type === "library" && Array.isArray((file.content as Partial<Content>).files)).map((file) => ({ ...file, key: file.id })));
    },
    /** Shows how to use a library. False if `key` isn't one. */
    show: (key: string) => {
      const file = saved.current.find((other) => other.key === key);
      if (file) toast.info(`To use this library: ${LIBRARIES.find((library) => library.name === file.name)?.usage ?? `import ${file.name}`}`);
      return !!file;
    },
    /** False if `key` isn't a library. */
    remove: (key: string) => {
      const rest = saved.current.filter((file) => file.key !== key);
      if (rest.length === saved.current.length) return false;
      replace(rest);
      return true;
    },
    /** Downloads a library from GitHub into the open project, over the version it has. False, with a message, if it couldn't. */
    install: async (library: Library, version: Version) => {
      const into = project.current;
      try {
        const content = await download(library, version);
        if (project.current !== into) return false;
        const old = saved.current.find((file) => file.name === library.name);
        replace([...saved.current.filter((file) => file !== old), { key: `library-${library.name}`, type: "library", name: library.name, ...old, content }]);
        toast.success(`${library.title} is installed. To use it: ${library.usage}`);
        return true;
      } catch {
        toast.error(`Couldn't download ${library.title} from GitHub. Check your internet connection and try again.`);
        return false;
      }
    },
    /** The files of the libraries `code` uses, for running it in the browser. Null: don't run it. */
    forBrowser: (code: string) => {
      const used = usedBy(code, "browser");
      return used && Object.fromEntries(used.flatMap(filesOf).map(({ path, code }) => [path, code]));
    },
    /** False, with a message, for a program that the board can't run because it imports a library for the browser. */
    canSave: ({ name, content }: { name: string; content: string }) => {
      const { wrong } = find(content, "esp32");
      if (wrong) toast.warning(`${name} is not saved to the device: it uses ${wrong.name}, which works only in the browser.`);
      return !wrong;
    },
    /** Copies the libraries `code` uses to the board, if it doesn't have them. False, with a message: don't run it. */
    copyToBoard: async (code: string, serialPort: SerialPort) => {
      const used = usedBy(code, "esp32");
      if (!used?.length) return !!used;
      const files = used.flatMap(filesOf);
      const paths = files.map(({ path }) => `${BOARD_FOLDER}/${path}`);
      const notice = toast.loading("Checking the libraries on the board…");
      try {
        await serialStreamManager.initialize(serialPort);
        const { error } = await serialStreamManager.executeRawREPL(`import os\ntry: os.mkdir('${BOARD_FOLDER}')\nexcept OSError: pass`);
        if (error) throw new Error(error);
        const onBoard = await serialStreamManager.hashFiles(paths);
        for (const [i, file] of files.entries()) {
          if (onBoard[i] === (await sha256(file.code))) continue;
          toast.loading(`Copying ${file.path} to the board…`, { id: notice });
          await serialStreamManager.writeFile(paths[i], file.code);
        }
        return true;
      } catch (error) {
        toast.error(`Couldn't copy the libraries to the board: ${error instanceof Error ? error.message : String(error)}`);
        return false;
      } finally {
        toast.dismiss(notice);
      }
    },
  };
}
