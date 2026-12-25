/**
 * @license
 * Copyright 2023 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

const category = (name: string, style: string, ...types: string[]) => ({
  kind: "category",
  name,
  categorystyle: `${style}_category`,
  contents: types.map((type) => ({ kind: "block", type })),
});
/** A category filled in when it is opened, by the callback registered as `custom`. */
const dynamic = (name: string, style: string, custom: string) => ({ kind: "category", name, categorystyle: `${style}_category`, custom });
const separator = { kind: "sep" };

export const toolbox = {
  kind: "categoryToolbox",
  contents: [
    category("Input/Output", "Input_Output", "print_block"),
    category("List Operations", "list_operations", "list_block", "list_append_block", "list_remove_block", "list_index_get_block", "list_index_set_block"),
    category("Control", "control", "if_block", "if_else_block", "while_block", "for_block"),
    category(
      "Operators", "operators",
      "string_block", "number_block", "add_block", "subtract_block", "multiply_block", "division_block",
      "modulo_block", "power_block", "equal_block", "not_equal_block", "greater_than_block",
      "greater_than_equal_block", "less_than_block", "less_than_equal_block", "true_block", "false_block",
      "int_str_conv_block"
    ),
    separator,
    dynamic("Variables", "variable", "VARIABLE"),
    dynamic("Functions", "procedure", "PROCEDURE"),
    separator,
    category("Sleep", "time", "time_sleep"),
    separator,
    {
      kind: "category",
      name: "Micropython",
      categorystyle: "micropython_category",
      contents: ["pin", "adc", "pwm", "i2c"].map((type) => ({ kind: "button", text: `Create ${type}...`, callbackKey: `CREATE_${type.toUpperCase()}_VARIABLE` })),
    },
    dynamic("Pin", "pin", "PIN"),
    dynamic("ADC", "adc", "ADC"),
    dynamic("PWM", "pwm", "PWM"),
    dynamic("I2C", "i2c", "I2C"),
  ],
};
