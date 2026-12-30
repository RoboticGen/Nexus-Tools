import {describe, expect, it} from 'vitest';

import {PREVIEWS} from './ButtonPreview';
import panels from './Panels.tsx?raw';
import topBar from './TopBar.tsx?raw';

describe('button previews', () => {
  it('has a preview for every button that asks for one', () => {
    const names = [...(topBar + panels).matchAll(/data-preview="(\w+)"/g)].map((m) => m[1]);
    expect(names.length).toBeGreaterThan(5);
    for (const n of names) expect(PREVIEWS[n]?.art, n).toBeTruthy();
  });

  it('keeps every description to ten words', () => {
    for (const [n, p] of Object.entries(PREVIEWS)) expect(p.desc.split(/\s+/).length, n).toBeLessThanOrEqual(10);
  });
});
