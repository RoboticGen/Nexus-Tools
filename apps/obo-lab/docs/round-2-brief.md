# Round 2 brief (from Govindu, 2026-10-29)

Feedback on the live simulator (https://obo-play-sim.vercel.app) and what to change. Overall the
user likes it. Keep what works; make the rest premium and child-friendly.

## Keep as they are

- **Wires** (look and behaviour).
- **LEDs** (model and glow).
- Overall UI layout, the code editor and its auto-suggestions.
- Obo mascot in the bottom-right corner.

## 3D parts: make them realistic

Everything except LEDs and wires needs a more realistic model, closer to the premium
obo-pcbs board. Use real component STEP/VRML models where obo-pcbs or KiCad's libraries have
them (KiCad 10 is installed at /Applications/KiCad; obo-pcbs has HC-SR04.wrz, and
KiCad's 3D library has tactile switches, trimmers, buzzers, resistors), or build detailed models.

- **HC-SR04 ultrasonic:** the current model has problems. Make it realistic: blue PCB, silver
  mesh transducers, crystal, pin labels.
- **Servo (SG90):** realistic body, mounting tabs, horn and cable.
- **Push buttons:** realistic tactile switch.
- **All sensors:** PIR (HC-SR501 with Fresnel dome), LDR, potentiometer and buzzer, all more
  realistic.
- **Resistors:** check them too (allowed to improve).
- Keep everything light enough to stay smooth (meshopt, instancing).

## Collisions

- Parts must not overlap or collide with each other, including large ones like the PIR, servo
  and HC-SR04 body and the servo on the table.
- Parts and wires must not collide. Wires should route around or over parts.

## Obo

- **Remove the second Obo** that appears in the middle after a run (the celebration overlay).
- Do all the motion from the **bottom-right Obo**: he cheers there, with the confetti and
  sparkles coming from him, plus speech bubbles.

## Left panel (parts tray)

- Fix the alignment, margin and padding problems; it needs a cleaner, more premium layout.

## Dark mode

- Add a dark theme next to the current light one: a toggle that follows the system by default,
  with Academy colours tuned for dark, and the 3D scene background and lighting adjusted to match.

## Short how-to videos

- Use the 2D motion videos from **RoboticGen/obo-educational-videos** (also check its
  `assets/products/` and `projects/foundation/*`, e.g. obo-play-case, knight-rider, mood-lamp,
  smart-bin, railway-gate, traffic-light) to show short clips such as how to use OBO PLAY,
  what an LED is, and what a resistor is and how to use it.
- Pop them up in context (for example the first time a student picks a part, or from a "?" on a
  part), and make them easy to close or mute. Keep them short and keep the page fast: compressed
  clips, lazy-loaded.

## Code: debugging

- Add simple debugging: breakpoints on line numbers, Step, Continue and Pause; show the values of
  variables while paused; keep the running-line highlight. Use the settrace build that is
  already in the worker.

## Check everything

- **Serial monitor**, **OLED** output, all **animations**, every **example**, LED colour
  changes and every part's controls.
- **Examples menu:** its scrollbar does not match the site theme. Style scrollbars everywhere.

## Simple new features (keep the simulator simple)

Add a few small, useful features rather than complex ones. Ideas to evaluate:
- a multimeter-style probe
- a "Check my circuit" helper
- a challenge mode based on the examples
- speed control
- a share link

## Process

1. Play as a child (age 8 to 15): use every example, build circuits from scratch and make
   common mistakes. Write down what is confusing or broken.
2. Evaluate the whole system (UX, UI, performance, accessibility, mobile) and list the
   improvements.
3. Implement them, run the tests and the build, check in the browser, then commit and push to
   RoboticGen/obo-play-sim and redeploy to Vercel (https://obo-play-sim.vercel.app).
