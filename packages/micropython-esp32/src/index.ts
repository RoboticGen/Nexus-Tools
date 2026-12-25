/** MicroPython for the ESP32: the Python generator, and the toolbox categories for its hardware. */

import { forBlock } from "@nexus-tools/blockly-python-generator";
import * as Blockly from "blockly/core";
import { PythonGenerator, pythonGenerator as blocklyPython } from "blockly/python";

class MicropythonGenerator extends PythonGenerator {
  constructor() {
    super();
    this.addReservedWords("time,Pin");
    Object.assign(this.forBlock, blocklyPython.forBlock, forBlock);
  }

  /** Blockly's own, without the "x = None" line it writes for every variable. */
  override init(workspace: Blockly.Workspace) {
    super.init(workspace);
    delete this.definitions_["variables"];
  }

  /** Imports and functions first, then the program. */
  override finish(code: string) {
    const definitions = Object.values(this.definitions_).join("\n");
    this.isInitialized = false;
    return definitions ? `${definitions}\n${code}` : code;
  }
}

export const pythonGenerator = new MicropythonGenerator();

/** The blocks for each kind of hardware object. */
const HARDWARE = {
  Pin: ["pin_state", "pin_mode", "pin_value"],
  ADC: ["create_adc", "read_adc", "read_micro_volt"],
  PWM: ["create_pwm", "set_pwm_duty", "init_pwm", "deinitilize_pwm", "set_duty_ns", "set_frequency"],
  I2C: ["i2c", "i2c_init", "deint_i2c", "i2c_scan"],
};

/** Fills the toolbox's Pin, ADC, PWM and I2C categories, and runs their "Create…" buttons. */
export function registerHardwareCategories(workspace: Blockly.WorkspaceSvg) {
  for (const [type, blocks] of Object.entries(HARDWARE)) {
    workspace.registerToolboxCategoryCallback(type.toUpperCase(), () => [
      ...workspace.getVariableMap().getVariablesOfType(type).map((variable) => ({
        kind: "block",
        type: "variables_get",
        fields: { VAR: { name: variable.getName(), type } },
      })),
      ...blocks.map((block) => ({ kind: "block", type: block })),
    ]);
    workspace.registerButtonCallback(`CREATE_${type.toUpperCase()}_VARIABLE`, () => Blockly.Variables.createVariableButtonHandler(workspace, undefined, type));
  }
}
