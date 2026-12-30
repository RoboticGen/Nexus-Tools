/** The modules a program imports, by their first name: `a` for `import a.b`. */
export function importsOf(code: string) {
  // Texts and comments can look like imports, and a `;`, `:` or `#` in them means nothing.
  const bare = code.replace(/("""|''')[\s\S]*?\1|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|#.*/g, (match) => (match[0] === "#" ? "" : '""'));
  // An import starts a line, or follows `;` or `:` on it.
  const found = [...bare.matchAll(/(?:^|[;:])[ \t]*(?:from[ \t]+([\w.]+)|import[ \t]+([^;\n]+))/gm)];
  const names = found.flatMap(([, from, list]) => (from ? [from] : list.split(",").map((name) => name.trim().split(/\s/)[0])));
  return new Set(names.map((name) => name.split(".")[0]));
}
