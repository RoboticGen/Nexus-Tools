// The libraries students can find. Only where they are and how to use them is kept here: what they do
// and their latest version are read from GitHub when the Libraries tab opens (app/api/libraries), and
// the code itself when a student presses Install.

/** "browser" means the Run button (Skulpt, which lacks some of Python), "esp32" Run in ESP32 (MicroPython). */
export type Place = "browser" | "esp32";

export interface Library {
  /** The module to import. */
  name: string;
  title: string;
  /** How to import it. */
  usage: string;
  runsOn: Place[];
  repo: string;
  /** Files in the repo. Python finds each by its file name, or by `as`. */
  files: { source: string; as?: string }[];
}

/** What GitHub says about a library now. */
export interface LibraryInfo {
  description: string | null;
  topics: string[];
  /** The latest version: its commit, and when it was made. */
  commit: string;
  updated: string;
}

export const LIBRARIES: Library[] = [
  { name: "perlin", title: "Perlin noise", usage: "from perlin import SimplexNoise", runsOn: ["browser", "esp32"], repo: "caseman/noise", files: [{ source: "perlin.py" }] },
  { name: "asciichartpy", title: "Text charts", usage: "import asciichartpy", runsOn: ["browser"], repo: "kroitor/asciichart", files: [{ source: "asciichartpy/__init__.py", as: "asciichartpy.py" }] },
  { name: "obocar", title: "OBO Car", usage: "from obocar import OBOCar", runsOn: ["esp32"], repo: "RoboticGen/obo-car-sdk", files: [{ source: "obocar.py" }] },
  { name: "ssd1306", title: "OLED screen (SSD1306)", usage: "from ssd1306 import SSD1306_I2C", runsOn: ["esp32"], repo: "stlehmann/micropython-ssd1306", files: [{ source: "ssd1306.py" }] },
  { name: "sh1106", title: "OLED screen (SH1106)", usage: "from sh1106 import SH1106_I2C", runsOn: ["esp32"], repo: "robert-hh/SH1106", files: [{ source: "sh1106.py" }] },
  { name: "machine_i2c_lcd", title: "LCD screen (I2C)", usage: "from machine_i2c_lcd import I2cLcd", runsOn: ["esp32"], repo: "dhylands/python_lcd", files: [{ source: "lcd/lcd_api.py" }, { source: "lcd/machine_i2c_lcd.py" }] },
  { name: "tm1637", title: "4-digit display (TM1637)", usage: "from tm1637 import TM1637", runsOn: ["esp32"], repo: "mcauser/micropython-tm1637", files: [{ source: "tm1637.py" }] },
  { name: "max7219", title: "LED matrix (MAX7219)", usage: "from max7219 import Matrix8x8", runsOn: ["esp32"], repo: "mcauser/micropython-max7219", files: [{ source: "max7219.py" }] },
  { name: "servo", title: "Servo motor", usage: "from servo import Servo", runsOn: ["esp32"], repo: "redoxcode/micropython-servo", files: [{ source: "src/servo/__init__.py", as: "servo.py" }] },
  { name: "hcsr04", title: "Ultrasonic sensor (HC-SR04)", usage: "from hcsr04 import HCSR04", runsOn: ["esp32"], repo: "rsc1975/micropython-hcsr04", files: [{ source: "hcsr04.py" }] },
  { name: "vl53l0x", title: "Laser distance sensor (VL53L0X)", usage: "from vl53l0x import VL53L0X", runsOn: ["esp32"], repo: "kevinmcaleer/vl53l0x", files: [{ source: "vl53l0x.py" }] },
  { name: "ahtx0", title: "Temperature and humidity (AHT10, AHT20)", usage: "from ahtx0 import AHT20", runsOn: ["esp32"], repo: "targetblank/micropython_ahtx0", files: [{ source: "ahtx0.py" }] },
  { name: "bme280_float", title: "Weather sensor (BME280)", usage: "from bme280_float import BME280", runsOn: ["esp32"], repo: "robert-hh/BME280", files: [{ source: "bme280_float.py" }] },
  { name: "MPU6050", title: "Motion sensor (MPU6050)", usage: "from MPU6050 import MPU6050", runsOn: ["esp32"], repo: "Lezgend/MPU6050-MicroPython", files: [{ source: "MPU6050.py" }] },
];
