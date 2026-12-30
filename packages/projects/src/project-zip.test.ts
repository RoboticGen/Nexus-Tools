import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { describe, expect, it } from "vitest";

import { readZip, writeZip } from "./project-zip";

const project = {
  name: "My robot: v1",
  files: [
    { type: "python", name: "main.py", content: "print('é')\r\n" },
    { type: "python", name: "MAIN.py ", content: "" },
    { type: "python", name: "project.json", content: "x = 1" },
    { type: "python", name: "../../evil.py", content: "y = 1" },
    { type: "world", name: "Maze / big?", content: { items: [1, { a: null }] } },
    { type: "world", name: "Maze _ big_", content: { items: [] } },
  ],
};
const zipOf = (contents: unknown, files: Record<string, string> = {}) =>
  zipSync(Object.fromEntries(Object.entries({ "a/project.json": JSON.stringify(contents), ...files }).map(([path, text]) => [path, strToU8(text)])));

describe("a project's zip", () => {
  it("gives the same project back", () => {
    expect(readZip("obo-code", writeZip("obo-code", project))).toEqual(project);
  });

  it("is one folder with names every computer accepts, and plain Python files", () => {
    const zip = unzipSync(writeZip("obo-code", project));
    const paths = Object.keys(zip);
    expect(paths.every((path) => path.startsWith("My robot_ v1/") && !/[\\:*?"<>|]/.test(path) && !path.split("/").includes(".."))).toBe(true);
    expect(new Set(paths.map((path) => path.toLowerCase())).size).toBe(project.files.length + 1);
    expect(strFromU8(zip["My robot_ v1/main.py"])).toBe("print('é')\r\n");
  });

  it("is read when its folder was renamed, or its files were zipped without one", () => {
    const zip = unzipSync(writeZip("obo-code", project));
    const moved = (folder: string) => zipSync(Object.fromEntries(Object.entries(zip).map(([path, bytes]) => [path.replace("My robot_ v1/", folder), bytes])));
    expect(readZip("obo-code", moved("other/"))).toEqual(project);
    expect(readZip("obo-code", moved(""))).toEqual(project);
  });

  it("names the tool it belongs to", () => {
    expect(() => readZip("obo-code", writeZip("obo-blocks", project))).toThrow("That project is from OBO Blocks. Import it there.");
  });

  it.each([
    ["no zip", strToU8("hello")],
    ["another zip", zipSync({ "photo.png": strToU8("x") })],
    ["null", zipOf(null)],
    ["no list of files", zipOf({ app: "obo-code" })],
    ["a missing file", zipOf({ app: "obo-code", files: [{ type: "python", name: "a.py", path: "a.py" }] })],
    ["a path that isn't a file", zipOf({ app: "obo-code", files: [{ type: "python", name: "a.py", path: "__proto__" }] })],
    ["a file without a name", zipOf({ app: "obo-code", files: [{ type: "python", name: " ", path: "a.py" }] }, { "a/a.py": "" })],
    ["a name used twice", zipOf({ app: "obo-code", files: [{ type: "python", name: "a.py", path: "a.py" }, { type: "python", name: "A.py", path: "a.py" }] }, { "a/a.py": "" })],
    ["broken JSON", zipOf({ app: "obo-code", files: [{ type: "world", name: "w", path: "w.json" }] }, { "a/w.json": "{" })],
  ])("refuses %s", (_, bytes) => {
    expect(() => readZip("obo-code", bytes)).toThrow("That file isn't a project.");
  });
});
