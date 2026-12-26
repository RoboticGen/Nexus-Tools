import { serialStreamManager, type SerialPort } from "@nexus-tools/esp32-uploader";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { LIBRARIES, type Library, type Place } from "./catalog";

import type { EditorFile, SavedFile } from "@nexus-tools/projects/use-projects";

const TIMEOUT = 20_000;
const MAX_SIZE = 200_000; // characters; the biggest is about 23,000
const BOARD_FOLDER = "/lib"; // where MicroPython looks for libraries

/** A library as saved in a project. */
interface Content {
  files: { path: string; code: string }[];
}
const filesOf = (file: EditorFile) => (file.content as Content).files;

/** Gets a library's code from GitHub: the version of `commit`. */
async function download(library: Library, commit: string): Promise<Content> {
  const files = library.files.map(async ({ source, as }) => {
    const url = `https://raw.githubusercontent.com/${library.repo}/${commit}/${source}`;
    const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT) });
    if (!response.ok) throw new Error(`GitHub answered ${response.status}`);
    const code = await response.text();
    if (code.length > MAX_SIZE) throw new Error("the library is too big");
    return { path: as ?? source.slice(source.lastIndexOf("/") + 1), code };
  });
  return { files: await Promise.all(files) };
}

/** The modules a program imports, by their first name: `a` for `import a.b`. */
function importsOf(code: string) {
  const lines = [...code.matchAll(/^[ \t]*(?:from[ \t]+([\w.]+)|import[ \t]+([^#\n]+))/gm)];
  const names = lines.flatMap(([, from, list]) => (from ? [from] : list.split(",").map((name) => name.trim().split(/\s/)[0])));
  return new Set(names.map((name) => name.split(".")[0]));
}

/** The libraries installed in the open project, and getting them to where a program runs. */
export function useLibraries() {
  const saved = useRef<EditorFile[]>([]);
  const project = useRef(0); // counts projects opened, to notice another one during a download
  const [installed, setInstalled] = useState<string[]>([]);

  const replace = (files: EditorFile[]) => {
    saved.current = files;
    setInstalled(files.map((file) => file.name));
  };

  /** The installed libraries that `code` imports. Null, with a message, if one can't work in this place. */
  const usedBy = (code: string, place: Place) => {
    const imports = importsOf(code);
    const used = saved.current.filter((file) => filesOf(file).some(({ path }) => imports.has(path.replace(/\/.*|\.py$/, ""))));
    const wrong = used.find((file) => LIBRARIES.some((library) => library.name === file.name && !library.runsOn.includes(place)));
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
      replace((files ?? []).filter((file) => file.type === "library").map((file) => ({ ...file, key: file.id })));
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
    /** Downloads the version of `commit` from GitHub into the open project. False, with a message, if it couldn't. */
    install: async (library: Library, commit: string) => {
      const into = project.current;
      try {
        const content = await download(library, commit);
        if (project.current !== into) return false;
        replace([...saved.current, { key: `library-${library.name}`, type: "library", name: library.name, content }]);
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
    /** Copies the libraries `code` uses to the board, if it doesn't have them. False, with a message: don't run it. */
    copyToBoard: async (code: string, serialPort: SerialPort) => {
      const used = usedBy(code, "esp32");
      if (!used?.length) return !!used;
      const files = used.flatMap(filesOf);
      const paths = files.map(({ path }) => `${BOARD_FOLDER}/${path}`);
      const notice = toast.loading("Checking the libraries on the board…");
      try {
        await serialStreamManager.initialize(serialPort);
        const { output, error } = await serialStreamManager.executeRawREPL(
          `import os\ntry: os.mkdir('${BOARD_FOLDER}')\nexcept OSError: pass\nfor p in ${JSON.stringify(paths)}:\n try: print(os.stat(p)[6])\n except OSError: print(-1)`
        );
        if (error) throw new Error(error);
        const sizes = output.trim().split(/\s+/).map(Number);
        for (const [i, file] of files.entries()) {
          if (sizes[i] === new TextEncoder().encode(file.code).length) continue;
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
