// The libraries students can find. Only where they are, how to use them and which version we approved is
// kept here: what they do is read from GitHub when the Libraries tab opens (library-details.ts), and the
// code itself when a student presses Install. To update a library, read what changed and set its `commit`.

/** "browser" means the Run button (Skulpt in Obo Code, which lacks some of Python; Pyodide in Obo Playground), "esp32" Run in ESP32 (MicroPython). */
export type Place = "browser" | "esp32";

export interface Library {
  /** The module to import. */
  name: string;
  title: string;
  /** How to import it. */
  usage: string;
  runsOn: Place[];
  repo: string;
  /** The version we checked and approved. Without one, for our own libraries only, it is always the latest. */
  commit?: string;
  /** Files in the repo. Python finds each by its file name, or by `as`. */
  files: { source: string; as?: string }[];
}

/** What GitHub says about a library now. */
export interface LibraryInfo {
  description: string | null;
  topics: string[];
  version: Version;
}

/** A version of a library: its commit, and when that was made, if known. */
export interface Version {
  commit: string;
  updated?: string;
}

export const LIBRARIES: Library[] = [
  { name: "perlin", title: "Perlin noise", usage: "from perlin import SimplexNoise", runsOn: ["browser", "esp32"], repo: "caseman/noise", commit: "bb32991ab97e90882d0e46e578060717c5b90dc5", files: [{ source: "perlin.py" }] },
  { name: "asciichartpy", title: "Text charts", usage: "import asciichartpy", runsOn: ["browser"], repo: "kroitor/asciichart", commit: "e2978630375e3e300908a0903fd91296ba907c57", files: [{ source: "asciichartpy/__init__.py", as: "asciichartpy.py" }] },
  { name: "obocar", title: "OBO Car", usage: "from obocar import OBOCar", runsOn: ["esp32"], repo: "RoboticGen/obo-car-sdk", files: [{ source: "obocar.py" }] },
  { name: "ssd1306", title: "OLED screen (SSD1306)", usage: "from ssd1306 import SSD1306_I2C", runsOn: ["esp32"], repo: "stlehmann/micropython-ssd1306", commit: "9582998cd8991484e974003e7534634939f564bf", files: [{ source: "ssd1306.py" }] },
  { name: "sh1106", title: "OLED screen (SH1106)", usage: "from sh1106 import SH1106_I2C", runsOn: ["esp32"], repo: "robert-hh/SH1106", commit: "fe674238f9e186c4a3801773b2dbd0100a662400", files: [{ source: "sh1106.py" }] },
  { name: "machine_i2c_lcd", title: "LCD screen (I2C)", usage: "from machine_i2c_lcd import I2cLcd", runsOn: ["esp32"], repo: "dhylands/python_lcd", commit: "7affb0bceae672624ce1360a18c90623ca6857c1", files: [{ source: "lcd/lcd_api.py" }, { source: "lcd/machine_i2c_lcd.py" }] },
  { name: "tm1637", title: "4-digit display (TM1637)", usage: "from tm1637 import TM1637", runsOn: ["esp32"], repo: "mcauser/micropython-tm1637", commit: "cc9ecc642787b0c8afcb318a52865b855b4f0e5f", files: [{ source: "tm1637.py" }] },
  { name: "max7219", title: "LED matrix (MAX7219)", usage: "from max7219 import Matrix8x8", runsOn: ["esp32"], repo: "mcauser/micropython-max7219", commit: "22195dcc56dc4e305848573946cdae68b9dd34dc", files: [{ source: "max7219.py" }] },
  { name: "servo", title: "Servo motor", usage: "from servo import Servo", runsOn: ["esp32"], repo: "redoxcode/micropython-servo", commit: "54b915ab27218035b950925696b4a8ef76ae03a2", files: [{ source: "src/servo/__init__.py", as: "servo.py" }] },
  { name: "hcsr04", title: "Ultrasonic sensor (HC-SR04)", usage: "from hcsr04 import HCSR04", runsOn: ["esp32"], repo: "rsc1975/micropython-hcsr04", commit: "17eafe3730ce27a880ba45f4c4891efeb112bf82", files: [{ source: "hcsr04.py" }] },
  { name: "vl53l0x", title: "Laser distance sensor (VL53L0X)", usage: "from vl53l0x import VL53L0X", runsOn: ["esp32"], repo: "kevinmcaleer/vl53l0x", commit: "d71ce30b0efaa4e45a771049056d8c9fdc2755ac", files: [{ source: "vl53l0x.py" }] },
  { name: "ahtx0", title: "Temperature and humidity (AHT10, AHT20)", usage: "from ahtx0 import AHT20", runsOn: ["esp32"], repo: "targetblank/micropython_ahtx0", commit: "d61a3c04512193119cc78bbd156d4af422a42a6c", files: [{ source: "ahtx0.py" }] },
  { name: "bme280_float", title: "Weather sensor (BME280)", usage: "from bme280_float import BME280", runsOn: ["esp32"], repo: "robert-hh/BME280", commit: "a9a708015b149c23cf332f591b8371d217e416c1", files: [{ source: "bme280_float.py" }] },
  { name: "MPU6050", title: "Motion sensor (MPU6050)", usage: "from MPU6050 import MPU6050", runsOn: ["esp32"], repo: "Lezgend/MPU6050-MicroPython", commit: "d73d63cc190e5ea317297ad5464c83b1b5c051d0", files: [{ source: "MPU6050.py" }] },
];
