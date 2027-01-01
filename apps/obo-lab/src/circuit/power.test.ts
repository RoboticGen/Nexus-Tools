import {describe, expect, it} from 'vitest';

import {boardRails, cellVolts} from './power';

describe('power', () => {
  it('runs from USB when no battery is plugged in', () => {
    expect(boardRails(null)).toEqual({v5: 5, v33: 3.3, on: true});
  });
  it('gives full rails from a charged 2×18650 pack on its own', () => {
    expect(boardRails({charge: 1, usb: false})).toEqual({v5: 5, v33: 3.3, on: true});
  });
  it('lets the 5 V rail sag before the ESP32 browns out as the pack runs down', () => {
    const low = boardRails({charge: 0.03, usb: false});
    expect(low.on).toBe(true);
    expect(low.v5).toBeLessThan(4.5);
    expect(boardRails({charge: 0, usb: false}).on).toBe(false);
  });
  it('keeps running on USB with a flat pack', () => {
    expect(boardRails({charge: 0, usb: true}).on).toBe(true);
  });
  it('follows the Li-ion curve', () => {
    expect(cellVolts(1)).toBeCloseTo(4.2);
    expect(cellVolts(0.5)).toBeCloseTo(3.75);
    expect(cellVolts(0)).toBeCloseTo(2.5);
  });
});
