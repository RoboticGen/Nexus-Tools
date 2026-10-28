// Motion vocabulary shared by the UI (CSS custom properties in styles.css) and the 3D scene.
// Curves and spring presets come from the Opus Motion Library (src/opus-motion/core/ease.ts),
// so parts dropping onto the breadboard move with the same feel as the celebration overlays.

export const EASE = {
  /** standard UI settle: fast start, long soft landing */
  out: 'cubic-bezier(0.16, 1, 0.3, 1)',
  inOut: 'cubic-bezier(0.65, 0, 0.35, 1)',
  /** small overshoot for pop-ins */
  back: 'cubic-bezier(0.34, 1.56, 0.64, 1)',
};

export const SPRINGS = {
  pop: {damping: 11, stiffness: 160, mass: 0.7},
  soft: {damping: 20, stiffness: 90, mass: 1},
  snappy: {damping: 18, stiffness: 260, mass: 0.6},
  wobble: {damping: 7, stiffness: 120, mass: 0.8},
} as const;

export type SpringName = keyof typeof SPRINGS;

/** a damped spring you step every frame; `settled` tells the scene it can stop rendering */
export class Spring {
  v = 0;
  constructor(
    public x: number,
    public target = x,
    public cfg: SpringName = 'snappy',
  ) {}
  step(dt: number) {
    const {damping, stiffness, mass} = SPRINGS[this.cfg];
    // fixed sub-steps keep stiff springs stable on slow frames
    let t = Math.min(dt, 0.064);
    while (t > 0) {
      const h = Math.min(t, 1 / 240);
      const a = (-stiffness * (this.x - this.target) - damping * this.v) / mass;
      this.v += a * h;
      this.x += this.v * h;
      t -= h;
    }
    return this.x;
  }
  get settled() {
    return Math.abs(this.x - this.target) < 0.002 && Math.abs(this.v) < 0.002;
  }
  snap(x: number) {
    this.x = this.target = x;
    this.v = 0;
  }
}

export const prefersReducedMotion = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
