import {describe, expect, it} from 'vitest';

import board from './BoardPanel.tsx?raw';
import {PREVIEWS} from './ButtonPreview';
import menus from './Menus.tsx?raw';
import undo from '../../../../packages/design-system/src/components/ui/undo-buttons.tsx?raw';

describe('button previews', () => {
  it('has a preview for every button that asks for one', () => {
    const names = [...(undo + board + menus).matchAll(/data-preview="(\w+)"/g)].map((m) => m[1]);
    expect(names.length).toBeGreaterThan(4);
    for (const n of names) expect(PREVIEWS[n]?.art, n).toBeTruthy();
  });

  it('keeps every description to ten words', () => {
    for (const [n, p] of Object.entries(PREVIEWS)) expect(p.desc.split(/\s+/).length, n).toBeLessThanOrEqual(10);
  });
});
