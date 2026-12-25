import * as Blockly from 'blockly/core';

/** Blocks in the flyout are always drawn at this scale, whatever the canvas is zoomed to. */
const FLYOUT_SCALE = 0.7;

/** Same-size blocks in every category; Blockly makes the flyout as wide as the open category's widest block. */
export class FixedScaleFlyout extends Blockly.VerticalFlyout {
  override getFlyoutScale(): number {
    return FLYOUT_SCALE;
  }
}
