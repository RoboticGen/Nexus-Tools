import { serialStreamManager, sha256, type SerialPort } from "@nexus-tools/esp32-uploader";
import { toast } from "sonner";

import type { useDevice } from "@nexus-tools/design-system/hooks/use-device";
import type { ProgramFile } from "@nexus-tools/design-system/hooks/use-save-project";

const BOARD_FOLDER = "/lib"; // where MicroPython looks for libraries

export interface LibraryFile {
  path: string;
  code: string;
}

/** The modules a program imports, by their first name: `a` for `import a.b`. */
export function importsOf(code: string) {
  // Texts and comments can look like imports, and a `;`, `:` or `#` in them means nothing.
  const bare = code.replace(/("""|''')[\s\S]*?\1|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|#.*/g, (match) => (match[0] === "#" ? "" : '""'));
  // An import starts a line, or follows `;` or `:` on it.
  const found = [...bare.matchAll(/(?:^|[;:])[ \t]*(?:from[ \t]+([\w.]+)|import[ \t]+([^;\n]+))/gm)];
  const names = found.flatMap(([, from, list]) => (from ? [from] : list.split(",").map((name) => name.trim().split(/\s/)[0])));
  return new Set(names.map((name) => name.split(".")[0]));
}

/** Copies library files to the board, those it doesn't have. False, with a message, if it couldn't: don't run the program. */
export async function copyLibraries(files: LibraryFile[], serialPort: SerialPort) {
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
}

/** The same device, which first copies the libraries a program needs, with `copy`, when it runs or saves one. A project's files for which `canSave` is false, with a message, aren't saved. */
export function withLibraries(
  device: ReturnType<typeof useDevice>,
  copy: (code: string, serialPort: SerialPort) => Promise<boolean>,
  canSave: (file: ProgramFile) => boolean = () => true
) {
  const { serialPort } = device.filesProps;
  const copyFirst = async (code: string, then: () => Promise<void>) => {
    if (!serialPort || (await copy(code, serialPort))) await then();
  };
  return {
    ...device,
    run: (code: string) => copyFirst(code, () => device.run(code)),
    editorProps: {
      ...device.editorProps,
      onSaveToDevice: async (files: ProgramFile[]) => {
        const programs = files.filter(canSave);
        if (programs.length || !files.length) await device.saveProject(programs, copy);
      },
      onSaveDeviceFile: (name: string, code: string) => copyFirst(code, () => device.save(name, code)),
    },
  };
}
