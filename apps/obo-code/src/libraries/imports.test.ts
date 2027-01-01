import { importsOf } from "@nexus-tools/design-system/lib/board-libraries";
import { describe, expect, it } from "vitest";

describe("importsOf", () => {
  it.each([
    ["import perlin", ["perlin"]],
    ["from perlin import SimplexNoise", ["perlin"]],
    ["import a.b as c, d", ["a", "d"]],
    ["  import perlin  # noise", ["perlin"]],
    ["from tm1637 import (\n  TM1637,\n)", ["tm1637"]],
    ["import asciichartpy; print(asciichartpy.plot([1, 3, 2]))", ["asciichartpy"]],
    ["x = 1; import perlin", ["perlin"]],
    ["import a; import b;from c import d", ["a", "b", "c"]],
    ["try: import perlin\nexcept ImportError: import noise", ["perlin", "noise"]],
    ["print('#'); import perlin", ["perlin"]],
    ["import a\r\nimport b\r\n", ["a", "b"]],
  ])("finds the imports in %j", (code, names) => {
    expect([...importsOf(code)]).toEqual(names);
  });

  it.each([
    "# import perlin",
    "x = 1  # then: import perlin",
    "print('first; import perlin')",
    '"""\nimport perlin\n"""',
    "print('it\\'s; import perlin')",
    "important = 1",
    "",
  ])("finds none in %j", (code) => {
    expect([...importsOf(code)]).toEqual([]);
  });
});
