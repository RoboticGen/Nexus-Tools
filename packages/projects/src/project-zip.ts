import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";

import type { ProjectData } from "./use-projects";

const MAX_SIZE = 100_000_000; // bytes, unpacked
const MAX_NAME = 60;
const NOT_A_PROJECT = "That file isn't a project.";

/** What is in the zip, in project.json. */
interface Contents {
  app: string;
  version: 1;
  name: string;
  files: { type: string; name: string; path: string }[];
}

/** A name that every computer accepts for a file. */
const fileName = (name: string) => name.replace(/[\\/:*?"<>|\p{Cc}]/gu, "_").replace(/^\.+|[. ]+$/g, "_");

/** A zip with one folder: the Python files as they are, the others as JSON in a folder for each type, and project.json. */
export function writeZip(app: string, { name, files }: ProjectData) {
  const contents: Contents = { app, version: 1, name, files: [] };
  const zip: Record<string, Uint8Array> = {};
  for (const { type, name, content } of files) {
    let path = type === "python" ? fileName(name) : `${type}/${fileName(name)}.json`;
    // Names that only differ in capitals are one file on Windows.
    while (path.toLowerCase() === "project.json" || Object.keys(zip).some((other) => other.toLowerCase() === path.toLowerCase())) path = `_${path}`;
    zip[path] = strToU8(type === "python" ? String(content) : JSON.stringify(content, null, 2));
    contents.files.push({ type, name, path });
  }
  zip["project.json"] = strToU8(JSON.stringify(contents, null, 2));
  return zipSync(Object.fromEntries(Object.entries(zip).map(([path, bytes]) => [`${fileName(name)}/${path}`, bytes])));
}

/** Reads such a zip. It may come from anyone, so nothing in it is trusted. Throws a message for the student. */
export function readZip(app: string, bytes: Uint8Array): ProjectData {
  let size = 0;
  let zip: Record<string, Uint8Array> = {};
  let contents: Partial<Contents> | null = null;
  let folder = "";
  try {
    zip = unzipSync(bytes, { filter: (file) => (size += file.originalSize) <= MAX_SIZE });
    const path = Object.keys(zip).find((path) => /^([^/]+\/)?project\.json$/.test(path)) ?? "";
    folder = path.slice(0, -"project.json".length);
    contents = JSON.parse(strFromU8(zip[path])) as Partial<Contents> | null;
  } catch {
    // told below
  }
  if (size > MAX_SIZE) throw new Error("That project is too big.");
  if (!contents || typeof contents.app !== "string" || !Array.isArray(contents.files)) throw new Error(NOT_A_PROJECT);
  if (contents.app !== app) {
    const tool = /^obo-[a-z]+$/.test(contents.app) ? contents.app.replace("obo-", "OBO ").replace(/ ./, (letter) => letter.toUpperCase()) : "another tool";
    throw new Error(`That project is from ${tool}. Import it there.`);
  }
  const used = new Set<string>();
  const files = contents.files.map((file) => {
    const { type, name, path } = (file ?? {}) as Partial<Contents["files"][number]>;
    const found = typeof path === "string" && zip[folder + path];
    if (typeof type !== "string" || typeof name !== "string" || !name.trim() || name.length > MAX_NAME || !(found instanceof Uint8Array)) throw new Error(NOT_A_PROJECT);
    const key = `${type}/${name.toLowerCase()}`;
    if (used.has(key)) throw new Error(NOT_A_PROJECT);
    used.add(key);
    return { type, name, content: contentOf(type, strFromU8(found)) };
  });
  return { name: (typeof contents.name === "string" && contents.name.trim().slice(0, MAX_NAME)) || "Imported project", files };
}

function contentOf(type: string, text: string): unknown {
  if (type === "python") return text;
  try {
    const content: unknown = JSON.parse(text);
    if (content && typeof content === "object") return content;
  } catch {
    // told below
  }
  throw new Error(NOT_A_PROJECT);
}
