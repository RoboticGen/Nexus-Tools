// Where the board's rails come from. From OBO_PLAY_v4.1.kicad_pcb: BAT (JST-XH) -> D1 SS34 ->
// U13 AMS1117-5.0 -> 5 V rail (DevKit VIN) -> the DevKit's own AMS1117-3.3 -> 3V3. USB feeds VIN.

export type Battery = {
  /** 0 = flat (2.5 V a cell), 1 = full (4.2 V a cell) */
  charge: number;
  /** USB cable still plugged into the DevKit */
  usb: boolean;
};

// Li-ion resting voltage against charge: steep at both ends, flat around 3.7 V
const CELL_CURVE: [number, number][] = [
  [0, 2.5],
  [0.05, 3.2],
  [0.2, 3.6],
  [0.5, 3.75],
  [0.8, 3.95],
  [1, 4.2],
];
const SCHOTTKY_VF = 0.45;
const LDO_DROPOUT = 1.1;
/** below this on 3V3 the ESP32 browns out and resets */
export const BROWNOUT_V = 2.8;

export function cellVolts(charge: number) {
  const c = Math.min(1, Math.max(0, charge));
  const i = CELL_CURVE.findIndex(([q]) => q >= c);
  if (i <= 0) return CELL_CURVE[0][1];
  const [q0, v0] = CELL_CURVE[i - 1];
  const [q1, v1] = CELL_CURVE[i];
  return v0 + ((c - q0) / (q1 - q0)) * (v1 - v0);
}

/** two cells in series */
export const packVolts = (b: Battery) => 2 * cellVolts(b.charge);

export function boardRails(battery: Battery | null) {
  const usb = !battery || battery.usb ? 5 : 0;
  const bat = battery ? Math.min(5, Math.max(0, packVolts(battery) - SCHOTTKY_VF - LDO_DROPOUT)) : 0;
  const v5 = Math.max(usb, bat);
  const v33 = Math.min(3.3, Math.max(0, v5 - LDO_DROPOUT));
  return {v5, v33, on: v33 >= BROWNOUT_V};
}
