// Libraries a program may import that MicroPython on the ESP32 doesn't include. Before an upload
// the app asks the board for each one the code imports and copies over any that are missing.

import ssd1306 from './libs/ssd1306.py?raw';

export type Library = {module: string; file: string; source: string; what: string};

export const LIBRARIES: Library[] = [{module: 'ssd1306', file: 'ssd1306.py', source: ssd1306, what: 'the OLED screen driver'}];

/** the bundled libraries this code imports (import x / from x import y) */
export function librariesFor(code: string): Library[] {
  const used = new Set<string>();
  for (const m of code.matchAll(/^\s*(?:from\s+([\w.]+)\s+import|import\s+([\w.,\s]+))/gm)) {
    for (const name of (m[1] ?? m[2]).split(',')) used.add(name.trim().split(/\s+/)[0].split('.')[0]);
  }
  return LIBRARIES.filter((l) => used.has(l.module));
}
