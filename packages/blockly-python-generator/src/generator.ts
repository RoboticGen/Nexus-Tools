/**
 * @license
 * Copyright 2023 Google LLC
 * SPDX-License-Identifier: Apache-2.0
 */

import { Order, type PythonGenerator } from "blockly/python";

import type { Block } from "blockly/core";

/** Reads a block's parts while it is turned into Python. */
interface Parts {
  /** A field, as it is. */
  field(name: string): string;
  /** A text field, escaped for a double-quoted Python string. */
  text(name: string): string;
  /** The name of the variable in a field. */
  variable(name: string): string;
  /** The code plugged into a value input, or "". */
  value(name: string): string;
  /** The indented code inside a statement input. */
  statements(name: string): string;
}
type Write = (parts: Parts) => string;

/** Python for our own blocks. Blockly's own (variables, functions, maths) use its built-in Python generators. */
export const forBlock: PythonGenerator["forBlock"] = {};

const ESCAPES: Record<string, string> = { "\\": "\\\\", '"': '\\"', "\n": "\\n", "\r": "\\r", "\t": "\\t" };

const parts = (block: Block, generator: PythonGenerator): Parts => ({
  field: (name) => String(block.getFieldValue(name)),
  text: (name) => String(block.getFieldValue(name)).replace(/[\\"\n\r\t]/g, (c) => ESCAPES[c]),
  variable: (name) => generator.getVariableName(block.getFieldValue(name)),
  value: (name) => generator.valueToCode(block, name, Order.ATOMIC),
  statements: (name) => generator.statementToCode(block, name),
});

/** Blocks that plug into another block. */
function expressions(blocks: Record<string, Write>, order = Order.ATOMIC) {
  for (const [type, write] of Object.entries(blocks)) forBlock[type] = (block, generator) => [write(parts(block, generator as PythonGenerator)), order];
}
/** Blocks that stack. `needs` is a module they import. */
function commands(blocks: Record<string, Write>, needs?: string) {
  for (const [type, write] of Object.entries(blocks)) {
    forBlock[type] = (block, generator) => {
      if (needs) (generator as unknown as { definitions_: Record<string, string> }).definitions_[`import_${needs}`] = `import ${needs}`;
      return write(parts(block, generator as PythonGenerator));
    };
  }
}
const operator = (symbol: string): Write => (b) => `${b.value("left")} ${symbol} ${b.value("right")}`;
/** 0 instead of a ZeroDivisionError. */
const safeDivide = (symbol: string): Write => (b) => `(${b.value("left")} ${symbol} ${b.value("right")} if ${b.value("right")} != 0 else 0)`;

expressions({
  string_block: (b) => `"${b.text("input")}"`,
  number_block: (b) => b.field("input"),
  true_block: () => "True",
  false_block: () => "False",
  input_block: (b) => `input("${b.text("input")}")\n`,
  int_str_conv_block: (b) => `str(${b.field("number")})`,
  add_block: operator("+"),
  subtract_block: operator("-"),
  multiply_block: operator("*"),
  division_block: safeDivide("/"),
  power_block: operator("**"),
  equal_block: operator("=="),
  not_equal_block: operator("!="),
  greater_than_block: operator(">"),
  less_than_block: operator("<"),
  greater_than_equal_block: operator(">="),
  less_than_equal_block: operator("<="),
  range_block: (b) => {
    const [start, end, step] = ["start", "end", "step"].map(b.value);
    return `range(${start ? [start, end, end && step].filter(Boolean).join(",") : end})`;
  },
  list_block: (b) => `[${b.text("input")}]`,
  list_index_get_block: (b) => `${b.value("input")}[${b.field("index")}]`,
});
expressions({ modulo_block: safeDivide("%") }, Order.MULTIPLICATIVE);

commands({
  print_block: (b) => `print(${b.value("value")})\n`,
  if_block: (b) => `if ${b.value("condition")}:\n${b.statements("statement")}`,
  if_else_block: (b) => `if ${b.value("condition")}:\n${b.statements("statement")}\nelse : \n${b.statements("else")}`,
  while_block: (b) => `while ${b.value("condition")}:\n${b.statements("statement")}`,
  for_block: (b) => `for ${b.variable("variable")} in ${b.value("value")} :\n${b.statements("statement")}`,
  list_append_block: (b) => `${b.value("list")}.append(${b.value("value")})\n`,
  list_remove_block: (b) => `${b.value("list")}.remove(${b.value("value")})\n`,
  list_index_set_block: (b) => `${b.value("input")}[${b.field("index")}] = "${b.text("value")}"\n`,
});
commands({ time_sleep: (b) => `time.sleep(${b.field("time")})\n` }, "time");

const createI2C: Write = (b) => `${b.variable("i2c")} = machine.I2C(scl=${b.variable("sclPin")},sda=${b.variable("sdaPin")},freq=${b.field("frequency")})\n`;
commands(
  {
    pin_state: (b) => `${b.variable("pin_variable")}.${b.field("pin_states")}()\n`,
    pin_mode: (b) => `${b.variable("pinVariable")} = machine.Pin(${b.field("pin_number")},machine.Pin.${b.field("pinMode")})\n`,
    pin_value: (b) => `${b.variable("pin_variable")}.value(${b.field("pin_values")})\n`,
    create_adc: (b) => `${b.variable("adc_variable")} = machine.ADC(${b.variable("pin_variable")})\n`,
    read_adc: (b) => `${b.variable("Var")} = ${b.variable("ADC")}.read_u16()\n`,
    read_micro_volt: (b) => `${b.variable("Var")} = ${b.variable("ADC")}.read_uv()\n`,
    create_pwm: (b) => `${b.variable("PWM")} = machine.PWM(${b.variable("Pin")}, freq=${b.field("frequency")}, duty_u16=${b.field("duty")})\n`,
    set_pwm_duty: (b) => `${b.variable("PWM")}.duty_u16(${b.field("duty_cycle")})\n`,
    init_pwm: (b) => `${b.variable("PWM")}.init(freq=${b.field("frequency")},duty_ns=${b.field("duty")})\n`,
    deinitilize_pwm: (b) => `${b.variable("PWM")}.deinit()\n`,
    set_duty_ns: (b) => `${b.variable("PWM")}.duty_ns(${b.field("duty_ns")})\n`,
    set_frequency: (b) => `${b.variable("PWM")}.freq(${b.field("frequency")})\n`,
    i2c: createI2C,
    i2c_init: createI2C,
    deint_i2c: (b) => `${b.variable("i2c")}.deint()\n`,
    i2c_scan: (b) => `${b.variable("I2C")}.scan()\n`,
  },
  "machine"
);
