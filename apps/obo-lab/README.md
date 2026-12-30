# OBO Lab

Live at **https://obolab.roboticgenacademy.com**.

A 3D simulator of the RoboticGen **OBO PLAY v4.1** kit that runs in the browser. Students wire parts
on the breadboard, write MicroPython, press **Run**, and watch LEDs, the OLED, the buzzer, the servo
and the sensors respond, the same way they do on the real board.

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # circuit solver + every example circuit
npm run build      # static site in dist/
```

## What students can do

- **Load a lesson** from *Examples*. Basics: Blink, LED fade, Push button, Potentiometer, Hello OLED.
  Projects: Traffic light, Knight Rider, Mood lamp, Buzzer melody, Night light, Smart bin, Motion
  alarm. Each one is already wired, so students can press Run first and take it apart afterwards.
- **Build circuits.** Pick a part in the tray and click the breadboard to drop it. A part only
  drops where every leg lands in a free hole. Click a hole, then another hole, to add a jumper.
  Hovering a hole lights up every hole connected to it and shows its voltage. Wires connected to
  GND are coloured black and wires connected to power are red automatically.
- **Use parts in 3D.** Hold the button down, drag the knob module, slide the light level and
  the ultrasonic distance, and switch the PIR module's motion on.
- **Real-looking parts that can't overlap.** The buzzer, 12 mm button, LDR and pin headers are
  KiCad 10 library models; the HC-SR04 is obo-pcbs' own model; the knob and PIR modules and the
  SG90 servo match the kit. Big parts block the holes under them, parts can't be dropped on top
  of each other or on wires, and wires arch over parts in their way.
- **Circuit diagram** (top bar, or key 4). The same circuit as a friendly 2D diagram: the DevKit
  with the pins in use, simple symbols for every part, and one line per connection in the colour
  of its wire, so students can check their wiring and learn how diagrams work. Legs that aren't
  connected show a red “?”. While the code runs, LEDs glow and the button can be pressed there.
- **Debug.** Click left of a line number for a breakpoint, then Step (F10), Continue/Pause (F8)
  and watch `main.py`'s variables while it is stopped.
- **Learn with Obo.** Short videos from the Academy's Learn with Obo series pop up the first time
  a student uses a part they explain (and live in the *Learn* menu). Obo in the corner gives tips,
  explains errors and cheers (with confetti) the first time a circuit comes alive.
- **Light and dark mode**, and *⋯ → Copy a share link* (the project is packed into the URL; nothing
  is uploaded).
- **Learn from mistakes.** The simulator warns about an LED with no resistor, an LED in backwards,
  a short circuit, an overloaded pin or a sensor without 5 V. Python errors highlight the failing
  line and add a plain-English tip.
- **Run on batteries.** *Battery* plugs a 2×18650 holder into the board's BAT connector. Unplug USB
  and run the charge down: BAT goes through a diode and a 5 V regulator, so the 5 V rail sags first
  (the ultrasonic sensor stops working), then the ESP32 browns out.
- Undo and redo, rotate (R), delete (Del), and the camera views (1 = 3D, 2 = top). Work is saved in
  the browser automatically, and *⋯ → Save project* writes a `.obo.json` file to hand in.

## How it is built

| Layer | Files | Notes |
|---|---|---|
| Board model | `public/models/obo-play.glb`, `tools/build_board_model.sh` | The production model from `RoboticGen/obo-pcbs`: its own `tools/export_glb.py` (KiCad 10 board, copper, mask, silkscreen, every STEP/VRML part), merged and meshopt-compressed from 9.9 MB to 0.5 MB. Rebuild with `npm run board:model -- /path/to/obo-pcbs`. |
| Part models | `public/models/parts.glb`, `tools/build_parts_model.py`, `src/scene/PartModels.tsx` | KiCad 10 library STEP models exported with `kicad-cli` (buzzer, Würth 12 mm switch, LDR, headers) plus obo-pcbs' HC-SR04, meshopt-compressed to 100 KB; kit modules and servo modelled in code. |
| Videos | `public/videos/`, `tools/build_videos.py`, `src/ui/Videos.tsx` | Cut with ffmpeg from the committed clips and voice lines of *Learn with Obo E01* in `RoboticGen/obo-educational-videos`, with WebVTT captions. |
| Board geometry | `src/board/layout.ts` | Hole, header, OLED and DevKit positions from `OBO_PLAY_v4.1.kicad_pcb`, used for clicking and snapping. |
| Sockets and parts | `src/circuit/sockets.ts`, `src/circuit/parts.ts` | Every breadboard hole, rail and header pin is a socket on a *bus* (a column strip, a rail, or a board net such as `GPIO23`). Parts are legs on the 0.1" grid plus internal buses. This is the same model as Fritzing's `.fzp`. |
| Solver | `src/circuit/solve.ts` | Nets are found with union-find, then a small modified-nodal-analysis DC solver runs. It handles GPIO drivers, pull-ups, resistors, LEDs (piecewise-linear diodes), buttons, the pot, the LDR, PIR, HC-SR04 and servo PWM. It takes well under a millisecond and re-solves on every change. |
| Power | `src/circuit/power.ts` | The board's power path from the PCB: BAT → SS34 diode → AMS1117-5.0 → 5 V rail → the DevKit's AMS1117-3.3. Gives the solver its rail voltages from USB or the 2×18650 pack's charge. |
| MicroPython | `src/sim/worker.ts`, `src/sim/python/*` | The official MicroPython WebAssembly port runs in a Web Worker, using the `settrace` build so the running line can be shown. `machine` (Pin, PWM, ADC, SoftI2C/I2C, `time_pulse_us`) talks to the page through a `SharedArrayBuffer`, and `time.sleep` blocks with `Atomics.wait`. The OLED is emulated at the SSD1306 command level, so both the standard `ssd1306` driver and the SDK's own `boot.py` driver work unchanged. |
| 3D | `src/scene/*` | three.js through React Three Fiber, with every model built from primitives (no model downloads). The scene renders only when something changes (`frameloop="demand"`). Simulation output is read inside `useFrame` rather than through React state, and LED glow uses additive sprites instead of post-processing. |
| UI | `src/ui/*`, `src/styles.css` | The editor is CodeMirror 6. Colours come from the RoboticGen brand hub (navy `#022F49`, cyan `#219CBC`). Easing curves and springs come from the Opus Motion Library (`src/motion.ts`). |
| Branding | `src/brand/`, `public/brand/` | RoboticGen Academy logo and palette (Obo Yellow `#FDB713`, Cyan `#219CBC`, Navy `#022F49`) and Obo Junior from `RoboticGen/rgen-brand-hub`. Obo's official SVG is split into arms, head, eyes and body so he can wave, blink, cheer and look worried (`src/brand/Obo.tsx`). |
| Obo | `src/ui/OboGuide.tsx`, `src/ui/Celebrate.tsx`, `src/ui/Splash.tsx` | Obo welcomes students on the loading screen, sits in the corner with tips (click him), explains errors, and jumps in with confetti and sparkles from the Opus Motion Library the first time a circuit lights up. |

### Hosting

The page must be **cross-origin isolated** for `SharedArrayBuffer`. The Vite dev and preview servers
send the headers, and `vercel.json` sets them on Vercel. For any other host, send:

```
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: require-corp
```

## Fritzing

`docs/fritzing-analysis.md` explains how Fritzing models parts, buses, nets and simulation, citing
its source files. The simulator reuses those *concepts*: connectors plus buses, nets computed on
demand, a debounced DC solve, and per-part feedback. It contains no Fritzing code or part files.
Fritzing is GPL-3 and its parts library is CC-BY-SA, so reusing either would carry those licences
into this project.

## Licences to check before shipping

- **Remotion:** the celebration overlay uses `@remotion/player`. Remotion is free only for
  individuals and companies with up to 3 employees; larger companies need a
  [Remotion company licence](https://remotion.dev/license). If RoboticGen is over that size, either
  get the licence (then pass `acknowledgeRemotionLicense` in `src/ui/Celebrate.tsx`) or remove the
  overlay. The rest of the simulator does not depend on it.
- `src/sim/python/ssd1306.py` comes from micropython-lib (MIT). The MicroPython WebAssembly port is
  MIT.
