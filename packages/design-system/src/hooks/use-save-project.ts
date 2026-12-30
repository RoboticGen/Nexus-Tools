"use client";

import { serialStreamManager, sha256, type SerialPort } from "@nexus-tools/esp32-uploader";
import { useRef, useState } from "react";
import { toast } from "sonner";

export interface ProgramFile {
  name: string;
  content: string;
}

/** What a save waits for a yes to. */
export interface SaveQuestion {
  /** The files on the board that would be replaced. */
  replaced: string[];
  noMain: boolean;
  onYes: () => void;
}

/** Saves a project's Python files to the board. */
export function useSaveProject(noun: string, serialPort: SerialPort | null, onSaved: () => void) {
  const [question, setQuestion] = useState<SaveQuestion | null>(null);
  const busy = useRef(false);
  const savedHere = useRef(new Map<string, string>()); // each file's hash when this page last saved it: replacing that needs no question
  const withoutMain = useRef(""); // the files last saved without a main.py, after a yes

  /** Saves the files that the board doesn't have. Asks first if it would replace a file that isn't from here, or if there is no main.py. `copyLibraries` copies what a program imports; false, with a message, if it couldn't. */
  const saveProject = async (all: ProgramFile[], copyLibraries?: (code: string, port: SerialPort) => Promise<boolean>): Promise<void> => {
    if (!serialPort) return void toast.info(`Connect the ${noun} first`);
    if (busy.current) return; // a second press
    const files = all.filter(({ content }) => content.trim());
    if (!files.length) return void toast.info("There is nothing to save yet.");
    const names = files.map(({ name }) => name);
    const hashes = await Promise.all(files.map(({ content }) => sha256(content)));

    /** Works with the board. Null, with a message, if that failed; `at` is the file it is busy with. */
    const withBoard = async <T>(work: (at: (i: number) => void) => Promise<T>): Promise<T | null> => {
      busy.current = true;
      const notice = toast.loading(`Checking the files on the ${noun}…`);
      let current = 0;
      try {
        await serialStreamManager.initialize(serialPort);
        return await work((i) => {
          current = i;
          toast.loading(`Saving ${names[i]} to the ${noun} (${i + 1} of ${names.length})…`, { id: notice });
        });
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        toast.error(`Couldn't save ${names[current]}: ${reason}. ${current ? `Only ${names.slice(0, current).join(", ")} got saved.` : "No file was saved."}`);
        return null;
      } finally {
        busy.current = false;
        toast.dismiss(notice);
        onSaved();
      }
    };

    const onBoard = await withBoard(() => serialStreamManager.hashFiles(names));
    if (!onBoard) return;

    const write = () =>
      withBoard(async (at) => {
        for (const { content } of files) if (copyLibraries && !(await copyLibraries(content, serialPort))) return;
        for (const [i, { name, content }] of files.entries()) {
          at(i);
          if (onBoard[i] !== hashes[i]) await serialStreamManager.writeFile(name, content);
          savedHere.current.set(name, hashes[i]);
        }
        const what = names.length === 1 ? names[0] : `${names.length} files`;
        toast.success(`Saved ${what} to the ${noun}.${names.includes("main.py") ? ` main.py runs whenever the ${noun} powers on.` : ""}`);
      });

    const replaced = names.filter((name, i) => onBoard[i] && ![hashes[i], savedHere.current.get(name)].includes(onBoard[i]));
    const noMain = !names.includes("main.py") && withoutMain.current !== names.join();
    if (!replaced.length && !noMain) return void (await write());
    setQuestion({
      replaced,
      noMain,
      onYes: () => {
        if (noMain) withoutMain.current = names.join();
        void write();
      },
    });
  };

  return { saveProject, saveQuestion: question, onSaveAnswered: () => setQuestion(null) };
}
