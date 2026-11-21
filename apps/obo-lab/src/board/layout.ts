// OBO PLAY v4.1 physical layout, taken from RoboticGen/obo-pcbs (obo-play/OBO_PLAY_v4.1.kicad_pcb
// and tools/make_breadboard_model.py). World units are millimetres: x right, y up, z toward the
// student. KiCad (x, y) maps to world (x - 150, z = y - 110), so the board spans -50..50 on x and z.

export const P = 2.54; // 0.1 inch pitch
export const BOARD = {w: 100, d: 100, t: 1.6, r: 5};
export const TOP = BOARD.t; // board top surface

export const kx = (x: number) => x - 150;
export const kz = (y: number) => y - 110;

// ---------------------------------------------------------------------------------- breadboard

export const BB = {
  cx: kx(147.48),
  cz: kz(130.82),
  w: 82.5,
  d: 54.5,
  h: 8.5,
  cols: 30,
};
export const BB_TOP = TOP + BB.h;
export const ROWS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'] as const;
export type Row = (typeof ROWS)[number];

/** model y (up = toward the headers) of a terminal row */
export const rowModelY = (r: number) => (r < 5 ? 3 * P / 2 + (4 - r) * P : -(3 * P / 2 + (r - 5) * P));
export const holeX = (col: number) => BB.cx + (col - 1 - 14.5) * P;
export const holeZ = (rowIndex: number) => BB.cz - rowModelY(rowIndex);

/** the four power rails; `sign` is what the silkscreen says */
export const RAILS = [
  {id: 'T+', y: 21.59, sign: '+'},
  {id: 'T-', y: 19.05, sign: '-'},
  {id: 'B+', y: -19.05, sign: '+'},
  {id: 'B-', y: -21.59, sign: '-'},
] as const;
export type RailId = (typeof RAILS)[number]['id'];
export const RAIL_COUNT = 25;
export const railX = (n: number) => BB.cx + ((Math.floor(n / 5) * 6 + (n % 5)) - 14) * P;
export const railZ = (rail: RailId) => BB.cz - RAILS.find((r) => r.id === rail)!.y;

// ---------------------------------------------------------------------------------- headers

/** the female breakout headers students plug jumpers into, plus the ones the DevKit sits in */
export const HEADER_H = 8.5;
export const HEADER_TOP = TOP + HEADER_H;

type HeaderDef = {cx: number; cz: number; rot180: boolean; labels: string[]};

// pad order 1..15 (labels as printed on the board silkscreen)
const LEFT_ROW = ['D23', 'D22', 'TX0', 'RX0', 'D21', 'D19', 'D18', 'D5', 'TX2', 'RX2', 'D4', 'D2', 'D15', 'GND', '3V3'];
const RIGHT_ROW = ['VIN', 'GND', 'D13', 'D12', 'D14', 'D27', 'D26', 'D25', 'D33', 'D32', 'D35', 'D34', 'VN', 'VP', 'EN'];

export const HEADERS: Record<'h1' | 'h2' | 'h5' | 'h6', HeaderDef> = {
  h1: {cx: kx(125.527), cz: kz(101.656), rot180: true, labels: LEFT_ROW},
  h2: {cx: kx(167.437), cz: kz(101.656), rot180: false, labels: RIGHT_ROW},
  h5: {cx: kx(134.417), cz: kz(64.191), rot180: false, labels: RIGHT_ROW},
  h6: {cx: kx(134.417), cz: kz(89.591), rot180: true, labels: LEFT_ROW},
};
export const headerPadX = (h: HeaderDef, pad: number) => {
  const local = -17.78 + (pad - 1) * P;
  return h.rot180 ? h.cx - local : h.cx + local;
};

/** silkscreen label -> circuit net */
export const LABEL_NET: Record<string, string> = {
  '3V3': '3V3',
  GND: 'GND',
  VIN: '5V',
  EN: 'EN',
  TX0: 'GPIO1',
  RX0: 'GPIO3',
  TX2: 'GPIO17',
  RX2: 'GPIO16',
  VP: 'GPIO36',
  VN: 'GPIO39',
};
export const netOfLabel = (label: string) => LABEL_NET[label] ?? `GPIO${label.slice(1)}`;

// ---------------------------------------------------------------------------------- modules on the board

/** DOIT DevKit as placed in the obo-pcbs GLB export (USB end on the left) */
export const DEVKIT = {
  x0: kx(107.04),
  x1: kx(157.54),
  z0: kz(62.57),
  z1: kz(91.07),
  top: 14.0,
};

/** active area of the OLED glass in the obo-pcbs GLB export */
export const OLED = {
  cx: kx((169.01 + 190.75) / 2),
  cz: kz((70.85 + 81.71) / 2),
  y: 15.21,
  screen: {w: 21.74, d: 10.86},
};

export const BAT = {cx: kx(193.9813), cz: kz(102.672)};
export const MOUNT_HOLES: [number, number][] = [
  [kx(103.556), kz(63.556)],
  [kx(196.52), kz(63.556)],
  [kx(103.556), kz(156.52)],
  [kx(196.52), kz(156.52)],
];

/** ESP32 pins and what they can do (shown on hover so students learn the board) */
export const GPIO_INFO: Record<number, string> = {
  0: 'boot strap',
  1: 'serial TX (used by USB)',
  2: 'on-board blue LED',
  3: 'serial RX (used by USB)',
  4: 'touch, ADC2',
  5: 'boot strap',
  12: 'boot strap, ADC2',
  13: 'ADC2, touch',
  14: 'ADC2, touch',
  15: 'boot strap, ADC2',
  16: 'UART2 RX',
  17: 'UART2 TX',
  18: 'SPI SCK',
  19: 'SPI MISO',
  21: 'I2C SDA (OLED)',
  22: 'I2C SCL (OLED)',
  23: 'SPI MOSI',
  25: 'DAC1, ADC2',
  26: 'DAC2, ADC2',
  27: 'ADC2, touch',
  32: 'ADC1',
  33: 'ADC1',
  34: 'input only, ADC1',
  35: 'input only, ADC1',
  36: 'input only, ADC1 (VP)',
  39: 'input only, ADC1 (VN)',
};
export const INPUT_ONLY = new Set([34, 35, 36, 39]);
export const VALID_GPIO = new Set([0, 1, 2, 3, 4, 5, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 23, 25, 26, 27, 32, 33, 34, 35, 36, 39]);
export const ADC_PINS = new Set([32, 33, 34, 35, 36, 39, 0, 2, 4, 12, 13, 14, 15, 25, 26, 27]);
