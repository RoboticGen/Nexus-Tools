import * as Blockly from 'blockly/core';

const FLYOUT_SCALE = 0.85;

export class FixedScaleFlyout extends Blockly.VerticalFlyout {
  override getFlyoutScale(): number {
    return FLYOUT_SCALE;
  }
}
