import * as Blockly from 'blockly/core';

import { OboCategory } from './categories';
import { FixedScaleFlyout } from './flyout';
import { registerTrashcan } from './trash';

/** Makes Blockly use our category list, block list and trash can. Call before `Blockly.inject`. */
export function registerToolbox() {
  Blockly.registry.register(
    Blockly.registry.Type.TOOLBOX_ITEM,
    Blockly.ToolboxCategory.registrationName,
    OboCategory,
    true,
  );
  Blockly.registry.register(Blockly.registry.Type.FLYOUTS_VERTICAL_TOOLBOX, Blockly.registry.DEFAULT, FixedScaleFlyout, true);
  registerTrashcan();
}
