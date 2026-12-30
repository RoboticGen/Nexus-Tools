/**
 * @license
 * Copyright 2023 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { BRAND, BRAND_DEEP, TONE } from "@nexus-tools/design-system/lib/palette";
import * as Blockly from "blockly/core";

type Arg = { type: string; name?: string; [option: string]: unknown };

/** Ends an input that holds only text, so the text sits between its neighbours. */
const gap: Arg = { type: "input_dummy" };
const value = (name: string, check: string | null = null): Arg => ({ type: "input_value", name, check });
const statements = (name: string): Arg => ({ type: "input_statement", name });
const text = (name: string, initial: string): Arg => ({ type: "field_input", name, text: initial });
const number = (name: string, initial = 0, limits: { min?: number; max?: number; precision?: number } = {}): Arg => ({ type: "field_number", name, value: initial, ...limits });
const choice = (name: string, ...options: [label: string, value: string][]): Arg => ({ type: "field_dropdown", name, options });
/** A variable that holds a `type` object, such as a Pin. */
const device = (type: "Pin" | "ADC" | "PWM" | "I2C", name: string, variable = type.toLowerCase()): Arg => ({
  type: "field_variable",
  name,
  variable,
  variableTypes: [type],
  defaultType: type,
});

/** `%1`, `%2`… in `message` stand for `args`. */
const block = (type: string, colour: string, message: string, args: Arg[], shape: object) => ({ type, colour, message0: message, args0: args, ...shape });
const returns = (type: string, colour: string, message: string, args: Arg[] = [], output: string | null = null) => block(type, colour, message, args, { output });
const does = (type: string, colour: string, message: string, args: Arg[]) => block(type, colour, message, args, { previousStatement: null, nextStatement: null });
const operator = (type: string, symbol: string, output: string | null = null, check: string | null = null) =>
  returns(type, BRAND_DEEP.green, `%1 ${symbol} %2 %3`, [value("left", check), gap, value("right", check)], output);

const { sky, gold, green, teal, grey } = BRAND_DEEP;
const whole = { min: 0, precision: 1 };
const tens = { min: 0, precision: 10 };

const definitions = Blockly.common.createBlockDefinitionsFromJsonArray([
  does("print_block", sky, "print %1", [value("value")]),
  returns("input_block", sky, "input %1", [text("input", "prompt")], "String"),

  returns("list_block", TONE.danger, "list %1", [text("input", "1,2,3")]),
  does("list_append_block", TONE.danger, "append %1 %2 to %3 %4", [gap, value("value"), gap, value("list")]),
  does("list_remove_block", TONE.danger, "remove %1 %2 from %3 %4", [gap, value("value"), gap, value("list")]),
  returns("list_index_get_block", TONE.danger, "get index %1 of %2", [number("index", 0, whole), value("input")]),
  does("list_index_set_block", TONE.danger, "set index %1 of %2 to %3", [number("index", 0, whole), value("input"), text("value", "1,2,3")]),

  does("if_block", gold, "if %1 then %2", [value("condition", "Boolean"), statements("statement")]),
  does("if_else_block", gold, "if %1 then %2 else %3", [value("condition", "Boolean"), statements("statement"), statements("else")]),
  does("while_block", gold, "while %1 do %2", [value("condition", "Boolean"), statements("statement")]),
  does("for_block", gold, "for %1 in %2 %3", [{ type: "field_variable", name: "variable", variable: "index" }, value("value"), statements("statement")]),

  returns("string_block", green, "%1", [text("input", "Hello World!")]),
  returns("number_block", green, "%1", [number("input")], "Number"),
  returns("true_block", green, "True", [], "Boolean"),
  returns("false_block", green, "False", [], "Boolean"),
  returns("int_str_conv_block", green, "str %1", [number("number", 0, whole)]),
  returns("range_block", green, "range %1 begin %2 end %3 step %4", [gap, value("start"), value("end"), value("step")]),
  operator("add_block", "+"),
  operator("subtract_block", "-"),
  operator("division_block", "/"),
  operator("multiply_block", "*", null, "Number"),
  operator("modulo_block", "%", null, "Number"),
  operator("power_block", "^", null, "Number"),
  operator("equal_block", "==", "Boolean"),
  operator("not_equal_block", "!=", "Boolean"),
  operator("greater_than_block", ">", "Boolean"),
  operator("less_than_block", "<", "Boolean"),
  operator("greater_than_equal_block", ">=", "Boolean"),
  operator("less_than_equal_block", "<=", "Boolean"),

  does("time_sleep", teal, "Sleep %1 Seconds", [number("time", 0, { min: 0 })]),

  { ...does("pin_state", BRAND.navy, "Set %1 to %2", [device("Pin", "pin_variable"), choice("pin_states", ["On", "On"], ["Off", "Off"])]), inputsInline: true },
  does("pin_mode", BRAND.navy, "Set pin %1 to %2 variable as %3", [number("pin_number", 0, { ...whole, max: 30 }), device("Pin", "pinVariable"), choice("pinMode", ["Input", "IN"], ["Output", "OUT"])]),
  does("pin_value", BRAND.navy, "Set %1 value to %2", [device("Pin", "pin_variable"), choice("pin_values", ["0", "0"], ["1", "1"])]),

  does("create_adc", TONE.dangerDeep, "Create ADC from %1 as %2", [device("Pin", "pin_variable"), device("ADC", "adc_variable")]),
  does("read_adc", TONE.dangerDeep, "Read %1 assign variable to %2", [device("ADC", "ADC"), { type: "field_variable", name: "Var", variable: "var", variableTypes: [""] }]),
  does("read_micro_volt", TONE.dangerDeep, "Read micro volts from %1 and assign to %2", [device("ADC", "ADC"), { type: "field_variable", name: "Var", variable: "var", variableTypes: [""] }]),

  does("create_pwm", BRAND.ink, "Create %1 from %2 with Frequency %3 Duty %4", [device("PWM", "PWM"), device("Pin", "Pin"), number("frequency", 50, tens), number("duty", 8000, tens)]),
  does("init_pwm", BRAND.ink, "Initialize %1 with Frequency %2 Duty %3", [device("PWM", "PWM"), number("frequency", 50, tens), number("duty", 8000, tens)]),
  does("deinitilize_pwm", BRAND.ink, "Deinitialize %1", [device("PWM", "PWM")]),
  does("set_pwm_duty", BRAND.ink, "Set duty cycle of %1 to %2", [device("PWM", "PWM"), number("duty_cycle", 32768, { min: 0 })]),
  does("set_duty_ns", BRAND.ink, "Set duty of %1 to %2 nanoseconds", [device("PWM", "PWM"), number("duty_ns", 5000, { min: 0 })]),
  does("set_frequency", BRAND.ink, "Set frequency of %1 to %2", [device("PWM", "PWM"), number("frequency", 50, { min: 0 })]),

  ...[["i2c", "Create I2C with SCL %1 SDA %2 of frequency %3 assign to %4"], ["i2c_init", "I2C init using SCL %1 SDA %2 with frequency %3 assign to %4"]].map(([type, message]) =>
    does(type, grey, message, [device("Pin", "sclPin", "scl_pin"), device("Pin", "sdaPin", "sda_pin"), number("frequency", 400000, { min: 0 }), device("I2C", "i2c")])
  ),
  does("deint_i2c", grey, "Deinitialize %1", [device("I2C", "i2c")]),
  does("i2c_scan", grey, "Scan for devices using %1", [device("I2C", "I2C")]),
]);

/** Blocks that warn until the workspace also has `count` blocks of one of `makers`. */
const requirements: [needs: string, count: number, makers: string[], types: string[]][] = [
  ["Pin", 1, ["pin_mode"], ["pin_state", "pin_value", "create_pwm"]],
  ["create ADC", 1, ["create_adc"], ["read_adc", "read_micro_volt"]],
  ["create PWM", 1, ["create_pwm"], ["set_pwm_duty", "init_pwm", "deinitilize_pwm", "set_duty_ns", "set_frequency"]],
  ["create two pins", 2, ["pin_mode"], ["i2c", "i2c_init"]],
  ["create i2c", 1, ["i2c_init", "i2c"], ["deint_i2c", "i2c_scan"]],
];
for (const [needs, count, makers, types] of requirements) {
  for (const type of types) {
    definitions[type].onchange = function (this: Blockly.BlockSvg) {
      const made = makers.some((maker) => this.workspace.getBlocksByType(maker).length >= count);
      this.setWarningText(made ? null : `You should initialize ${needs} first`);
    };
  }
}

Blockly.common.defineBlocks(definitions);
