#!/usr/bin/env node
// Copies the Pyodide runtime into an app's public folder, so the app serves Python itself instead of
// loading it from a CDN: it works offline, and on cross-origin isolated pages, which can't load
// scripts from other sites that don't opt in. Usage: node copy-pyodide.mjs <destination folder>
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";

const FILES = ["pyodide.mjs", "pyodide.asm.mjs", "pyodide.asm.wasm", "python_stdlib.zip", "pyodide-lock.json"];

const dest = resolve(process.argv[2] ?? "public/pyodide");
// Resolved from this package, which pins the Pyodide version every app gets.
const source = dirname(createRequire(import.meta.url).resolve("pyodide/package.json"));
const { version } = JSON.parse(readFileSync(join(source, "package.json"), "utf8"));

mkdirSync(dest, { recursive: true });
let copied = 0;
for (const file of FILES) {
  const from = join(source, file);
  const to = join(dest, file);
  if (existsSync(to) && statSync(to).size === statSync(from).size && statSync(to).mtimeMs >= statSync(from).mtimeMs) continue;
  copyFileSync(from, to);
  copied++;
}
// Generated: keep it out of git.
writeFileSync(join(dest, ".gitignore"), "*\n");
console.log(copied ? `Copied Pyodide ${version} to ${dest}` : `Pyodide ${version} is up to date in ${dest}`);
