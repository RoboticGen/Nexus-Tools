/**
 * Language Constraints (bundled)
 *
 * The agents are not given a catalogue of supported blocks — the model already
 * knows MicroPython. What it does need is the list of patterns this platform
 * cannot draw as blocks, and that list is the only guardrail in the prompt.
 *
 * It is held here as a module constant, not read from disk at runtime: a
 * `readFileSync` of `language_constraints.md` resolves in `next dev` but not in
 * a built app, where the file is never copied next to the compiled route. That
 * failure is silent — the agents would keep answering, with no restrictions at
 * all. `language_constraints.md` remains in this folder as the readable copy;
 * edit both together.
 */

export const KNOWLEDGE_BASE: string = `## ⚠️ IMPORTANT CONSTRAINTS

This is **not a general-purpose Python IDE**. The platform can only generate Python/MicroPython code from the specific blocks listed below.

**NEVER suggest code patterns that have no corresponding block**, such as:
- \`import\` statements written by hand (only \`import machine\` and \`import time\` are auto-injected)
- \`class\` definitions
- \`try / except\` blocks
- \`lambda\` expressions
- \`with\` statements (context managers)
- Dictionary or tuple literals
- String slicing or formatting (\`f-strings\`, \`.format()\`, \`%\`)
- Do not use comma separated items in \`print()\`
- \`break\` / \`continue\` / \`pass\` statements
- Do not use tuple unpacking or multiple assignments (e.g., \`a, b = 1, 2\`). Use separate variable assignment statements instead.
- Multi-line string literals
- File I/O (\`open()\`, \`read()\`, \`write()\`)
- Any third-party library beyond \`machine\` and \`time\`

If a user asks for something outside these blocks, **tell them clearly it is not supported** and suggest the closest block-based alternative.
`;
