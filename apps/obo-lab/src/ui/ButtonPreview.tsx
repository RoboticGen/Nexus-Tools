import {useEffect, useId, useLayoutEffect, useRef, useState, type JSX, type ReactNode, type SVGProps} from 'react';

const NAVY = '#022f49', CYAN = '#219cbc', YELLOW = '#fdb713', RED = '#e0352b', BOARD = '#1f4fa8', CHIP = '#1c1f24', HOLE = '#c9d3db';
const LOOP = '2.4s';
const STILL_AT = 1.7; // seconds: every scene has finished and not yet faded out
const HOVER_MS = 350;
const HOLD_MS = 500;
const SLOP = 10;

const k = (...ts: number[]) => ts.map((t) => +t.toFixed(3)).join(';');

function Ani({a, v, t, discrete}: {a: string; v: string; t: string; discrete?: boolean}) {
  return <animate attributeName={a} values={v} keyTimes={t} calcMode={discrete ? 'discrete' : 'linear'} dur={LOOP} repeatCount="indefinite" />;
}
const Show = ({at}: {at: number}) => <Ani a="opacity" v="0;1" t={k(0, at)} discrete />;
const Fade = ({at, out = true}: {at: number; out?: boolean}) => <Ani a="opacity" v={out ? '1;1;0;0' : '0;0;1;1'} t={k(0, at, at + 0.06, 1)} />;
const Morph = ({from, to, at, end}: {from: string; to: string; at: number; end: number}) => <Ani a="points" v={`${from};${from};${to};${to}`} t={k(0, at, end, 1)} />;

const Draw = ({from, to, ...p}: SVGProps<SVGPathElement> & {from: number; to: number}) => (
  <path pathLength={1} strokeDasharray="1 2" fill="none" strokeLinecap="round" strokeLinejoin="round" {...p}>
    <Ani a="stroke-dashoffset" v="1.1;1.1;0;0" t={k(0, from, to, 1)} />
  </path>
);

const Tip = ({path, t, pts = '0;0;1;1', children}: {path: string; t: string; pts?: string; children: ReactNode}) => (
  <g>
    {children}
    <animateMotion path={path} keyPoints={pts} keyTimes={t} calcMode="linear" dur={LOOP} repeatCount="indefinite" />
  </g>
);

const Tap = ({x, y, at}: {x: number; y: number; at: number}) => (
  <circle cx={x} cy={y} r={0} fill="none" stroke={CYAN} strokeWidth={2}>
    <Ani a="r" v="0;0;14;14" t={k(0, at, at + 0.12, 1)} />
    <Ani a="opacity" v="0;0;1;0;0" t={k(0, at, at + 0.005, at + 0.12, 1)} />
  </circle>
);

/** the button being pressed, top right, drawn with the button's own icon */
const Press = ({d, at}: {d: string; at: number}) => (
  <g transform="translate(128 6)">
    <rect width={26} height={26} rx={7} fill="#fff" stroke={NAVY} strokeOpacity={0.2}>
      <Ani a="fill" v={`#fff;#fff;${YELLOW};${YELLOW};#fff;#fff`} t={k(0, at, at + 0.02, at + 0.14, at + 0.2, 1)} />
    </rect>
    <path d={d} transform="translate(1 1)" fill="none" stroke={NAVY} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
    <Tap x={13} y={13} at={at} />
  </g>
);

const Cursor = () => <path d="M0 0v14l4-4 3 7 3-1-3-7h5z" fill="#fff" stroke={NAVY} strokeWidth={1.5} strokeLinejoin="round" />;

// Same drawings as the buttons' own icons.
const UNDO = 'M9 14 4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3';
const REDO = 'm15 14 5-5-5-5M20 9H9a5 5 0 0 0 0 10h3';
const CUBE = 'M12 2 3 7v10l9 5 9-5V7zM3 7l9 5 9-5M12 12v10';
const TOP = 'M6 4h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM4 12h16';
const DIAGRAM = 'M2 7h4M11 7h3l1.5-2.5 2 5 2-5L21 7h1M22 7v10H17M6 4v6M8.5 5.5v3M2 7v10h6M8 17l3-3 3 3-3 3z';

// The OBO PLAY seen from above, and the same corners tilted as in the 3D view.
const FLAT = {board: '40,22 120,22 120,78 40,78', bread: '48,40 112,40 112,72 48,72', chip: '54,26 90,26 90,36 54,36'};
const TILT = {board: '52,30 108,30 128,76 32,76', bread: '52.4,44.8 107.6,44.8 116.7,71.1 43.3,71.1', chip: '60.9,33.3 87.4,33.3 88.3,41.5 58.6,41.5'};
const HOLES = 'M52 48h56M52 56h56M52 64h56';

const Kit = ({from, to, at, end}: {from: typeof FLAT; to: typeof FLAT; at: number; end: number}) => (
  <>
    <polygon points={from.board} fill={BOARD}>
      <Morph from={from.board} to={to.board} at={at} end={end} />
    </polygon>
    <polygon points={from.bread} fill="#fff">
      <Morph from={from.bread} to={to.bread} at={at} end={end} />
    </polygon>
    <polygon points={from.chip} fill={CHIP}>
      <Morph from={from.chip} to={to.chip} at={at} end={end} />
    </polygon>
  </>
);

const FlatKit = () => (
  <>
    <rect x={40} y={22} width={80} height={56} rx={6} fill={BOARD} />
    <rect x={48} y={40} width={64} height={32} rx={3} fill="#fff" />
    <rect x={54} y={26} width={36} height={10} rx={2} fill={CHIP} />
    <path d={HOLES} stroke={HOLE} strokeWidth={2.5} strokeDasharray="0.1 5" strokeLinecap="round" />
  </>
);

const Led = () => (
  <g>
    <circle cx={80} cy={56} r={6} fill={RED} />
    <circle cx={78} cy={54} r={2} fill="#fff" opacity={0.6} />
  </g>
);

/** Keyed by a button's data-preview. Descriptions are for 11–14-year-olds: ten words at most. */
export const PREVIEWS: Record<string, {desc: string; art: JSX.Element}> = {
  undo: {
    desc: 'Take back your last change.',
    art: (
      <>
        <FlatKit />
        <g>
          <Fade at={0.4} />
          <Led />
        </g>
        <Press d={UNDO} at={0.36} />
      </>
    ),
  },
  redo: {
    desc: 'Bring back what you just undid.',
    art: (
      <>
        <FlatKit />
        <g>
          <Fade at={0.4} out={false} />
          <Led />
        </g>
        <Press d={REDO} at={0.36} />
      </>
    ),
  },
  angle: {
    desc: 'See the board at an angle. Drag to turn it.',
    art: (
      <>
        <polygon points="32,76 128,76 128,82 32,82" fill="#163a80">
          <Fade at={0.42} out={false} />
        </polygon>
        <Kit from={FLAT} to={TILT} at={0.24} end={0.5} />
        <Press d={CUBE} at={0.2} />
      </>
    ),
  },
  top: {
    desc: 'Look straight down on the board. Drag to slide it.',
    art: (
      <>
        <g>
          <animateTransform attributeName="transform" type="translate" values="0 0;0 0;-14 0;8 0;8 0" keyTimes={k(0, 0.58, 0.7, 0.84, 1)} dur={LOOP} repeatCount="indefinite" />
          <polygon points="32,76 128,76 128,82 32,82" fill="#163a80">
            <Fade at={0.3} />
          </polygon>
          <Kit from={TILT} to={FLAT} at={0.24} end={0.5} />
        </g>
        <g>
          <Show at={0.54} />
          <Tip path="M96 60h-14h22" t={k(0, 0.58, 0.7, 0.84, 1)} pts={k(0, 0, 14 / 36, 1, 1)}>
            <Cursor />
          </Tip>
        </g>
        <Press d={TOP} at={0.2} />
      </>
    ),
  },
  diagram: {
    desc: 'See your circuit drawn with symbols.',
    art: (
      <>
        <text x={8} y={44} fontSize={12} fontWeight={700} fill={CYAN}>
          D4
        </text>
        <Draw d="M28 40h12l4-7 6 14 6-14 6 14 6-14 4 7h14" from={0.2} to={0.45} stroke={NAVY} strokeWidth={3} />
        <Draw d="M92 31v18l14-9zM106 31v18" from={0.45} to={0.58} stroke={RED} strokeWidth={3} />
        <Draw d="M106 40h14v30M110 70h20M114 76h12M118 82h4" from={0.58} to={0.75} stroke={NAVY} strokeWidth={3} />
        <Press d={DIAGRAM} at={0.12} />
      </>
    ),
  },
  code: {
    desc: 'Show or hide your Python code.',
    art: (
      <>
        <g transform="translate(-22 0)">
          <FlatKit />
        </g>
        <g>
          <animateTransform attributeName="transform" type="translate" values="70 0;70 0;0 0;0 0" keyTimes={k(0, 0.12, 0.3, 1)} dur={LOOP} repeatCount="indefinite" />
          <rect x={102} y={10} width={54} height={80} rx={6} fill="#fbfdfe" stroke={NAVY} strokeOpacity={0.2} />
          <Draw d="M110 24h20" from={0.34} to={0.42} stroke="#7a3bd1" strokeWidth={4} />
          <Draw d="M110 36h36" from={0.42} to={0.52} stroke={NAVY} strokeWidth={4} />
          <Draw d="M116 48h28" from={0.52} to={0.6} stroke="#0f8a5f" strokeWidth={4} />
          <Draw d="M116 60h18" from={0.6} to={0.66} stroke="#c2410c" strokeWidth={4} />
          <Draw d="M110 72h30" from={0.66} to={0.74} stroke={NAVY} strokeWidth={4} />
        </g>
      </>
    ),
  },
  sound: {
    desc: 'Turn the buzzer’s sound on or off.',
    art: (
      <g transform="translate(46 18) scale(2.6)" fill="none" stroke={NAVY} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round">
        <path d="M11 5 6 9H3v6h3l5 4z" fill={NAVY} />
        <path d="M15.5 8.5a5 5 0 0 1 0 7" stroke={CYAN}>
          <Ani a="opacity" v="0;1;0" t={k(0, 0.18, 0.62)} discrete />
        </path>
        <path d="M18.5 5.5a9 9 0 0 1 0 13" stroke={CYAN}>
          <Ani a="opacity" v="0;1;0" t={k(0, 0.32, 0.62)} discrete />
        </path>
        <path d="m22 9-6 6M16 9l6 6" stroke={RED}>
          <Show at={0.62} />
        </path>
      </g>
    ),
  },
  theme: {
    desc: 'Switch between light and dark colours.',
    art: (
      <>
        <rect x={14} y={10} width={132} height={80} rx={8} fill="#f0f7fa" stroke={NAVY} strokeOpacity={0.15} />
        <rect x={14} y={10} width={0} height={80} rx={8} fill="#0d1b24">
          <Ani a="width" v="0;0;132;132" t={k(0, 0.25, 0.55, 1)} />
        </rect>
        <rect x={14} y={10} width={132} height={14} rx={8} fill="#fff" opacity={0.85}>
          <Ani a="fill" v="#fff;#fff;#1b2a35;#1b2a35" t={k(0, 0.25, 0.55, 1)} />
        </rect>
        <FlatKit />
      </>
    ),
  },
  kit: {
    desc: 'Send your code to a real OBO PLAY over USB.',
    art: (
      <>
        <rect x={10} y={24} width={52} height={36} rx={4} fill="#fbfdfe" stroke={NAVY} strokeWidth={2.5} />
        <path d="M17 33h22M17 41h30M17 49h16" stroke={CYAN} strokeWidth={3} strokeLinecap="round" />
        <path d="M4 66h64l-4 6H8z" fill={NAVY} />
        <Draw d="M68 62c18 0 16 14 38 12" from={0.1} to={0.32} stroke="#3b4652" strokeWidth={3} />
        <rect x={104} y={34} width={46} height={46} rx={5} fill={BOARD} />
        <rect x={110} y={40} width={26} height={9} rx={2} fill={CHIP} />
        <circle cx={140} cy={66} r={5} fill="#5c3a00">
          <Ani a="fill" v={`#5c3a00;#5c3a00;${YELLOW};${YELLOW}`} t={k(0, 0.64, 0.66, 1)} />
        </circle>
        {[0.36, 0.44].map((s) => (
          <g key={s}>
            <Ani a="opacity" v="0;1;0" t={k(0, s, s + 0.16)} discrete />
            <Tip path="M68 62c18 0 16 14 38 12" t={k(0, s, s + 0.16, 1)}>
              <circle r={3.5} fill={YELLOW} />
            </Tip>
          </g>
        ))}
      </>
    ),
  },
  examples: {
    desc: 'Open a ready-made project, then press Run.',
    art: (
      <>
        {[0, 1, 2].map((i) => (
          <g key={i}>
            <Show at={0.08 + i * 0.1} />
            <animateTransform attributeName="transform" type="translate" values="0 -8;0 -8;0 0;0 0" keyTimes={k(0, 0.08 + i * 0.1, 0.16 + i * 0.1, 1)} dur={LOOP} repeatCount="indefinite" />
            <rect x={12 + i * 48} y={22} width={40} height={56} rx={6} fill="#fff" stroke={i === 1 ? CYAN : NAVY} strokeOpacity={i === 1 ? 1 : 0.2} strokeWidth={i === 1 ? 2.5 : 1}>
              {i === 1 && <Ani a="stroke-opacity" v="0;0;1;1" t={k(0, 0.55, 0.56, 1)} discrete />}
            </rect>
            <rect x={18 + i * 48} y={28} width={28} height={22} rx={3} fill={[RED, YELLOW, CYAN][i]} opacity={0.85} />
            <path d={`M${18 + i * 48} 58h24M${18 + i * 48} 66h16`} stroke={NAVY} strokeWidth={3} strokeLinecap="round" opacity={0.5} />
          </g>
        ))}
        <Tap x={56} y={50} at={0.55} />
      </>
    ),
  },
};

function Art({name}: {name: string}) {
  const ref = useRef<SVGSVGElement>(null);
  useEffect(() => {
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    ref.current!.pauseAnimations();
    ref.current!.setCurrentTime(STILL_AT);
  }, []);
  return (
    <svg ref={ref} viewBox="0 0 160 100" width={168} height={105} aria-hidden="true">
      <g>
        <Ani a="opacity" v="1;1;0" t="0;.88;1" />
        {PREVIEWS[name].art}
      </g>
    </svg>
  );
}

/** A card by the hovered, focused or long-pressed button (any `button[data-preview]`) showing what it does. Render once. */
export function ButtonPreview() {
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();
  const [shown, setShown] = useState<{btn: HTMLButtonElement; name: string; label: string} | null>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let current: HTMLButtonElement | null = null;
    let lastHidden = 0;
    let press: {x: number; y: number; held: boolean} | null = null;
    let swallowClick = false;

    const buttonAt = (e: Event) => {
      const btn = (e.target as Element).closest?.<HTMLButtonElement>('button[data-preview]');
      return btn && PREVIEWS[btn.dataset.preview!] && btn.getAttribute('aria-expanded') !== 'true' ? btn : null;
    };
    // while the card is up it replaces the native tooltip, and aria-label keeps the button's name
    const release = (btn: HTMLButtonElement) => {
      btn.removeAttribute('aria-describedby');
      if (!btn.dataset.labelled) return;
      delete btn.dataset.labelled;
      btn.removeAttribute('aria-label');
      // React has already set a new title if its text changed meanwhile
      if (!btn.hasAttribute('title')) btn.setAttribute('title', btn.dataset.label!);
    };
    const show = (btn: HTMLButtonElement) => {
      clearTimeout(timer);
      if (current) release(current);
      current = btn;
      const title = btn.getAttribute('title');
      if (title) {
        btn.dataset.label = title;
        btn.removeAttribute('title');
        if (!btn.hasAttribute('aria-label')) {
          btn.setAttribute('aria-label', title);
          btn.dataset.labelled = '1';
        }
      }
      btn.setAttribute('aria-describedby', `${id}-d`);
      setShown({btn, name: btn.dataset.preview!, label: title ?? btn.getAttribute('aria-label') ?? ''});
    };
    const hide = () => {
      clearTimeout(timer);
      if (!current) return;
      release(current);
      current = null;
      lastHidden = Date.now();
      setShown(null);
    };

    const onOver = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const btn = buttonAt(e);
      if (btn === current) return;
      if (!btn || e.buttons) return hide();
      const warm = current || Date.now() - lastHidden < 400;
      clearTimeout(timer);
      if (warm) show(btn);
      else timer = setTimeout(() => show(btn), HOVER_MS);
    };
    const onDown = (e: PointerEvent) => {
      swallowClick = false;
      const btn = e.pointerType === 'touch' ? buttonAt(e) : null;
      if (!btn) return hide();
      press = {x: e.clientX, y: e.clientY, held: false};
      timer = setTimeout(() => {
        press!.held = true;
        swallowClick = true;
        show(btn);
      }, HOLD_MS);
    };
    const onMove = (e: PointerEvent) => {
      if (press && !press.held && Math.hypot(e.clientX - press.x, e.clientY - press.y) > SLOP) {
        press = null;
        clearTimeout(timer);
      }
    };
    const onUp = (e: PointerEvent) => {
      if (e.pointerType !== 'touch') return hide();
      press = null;
      hide();
    };
    // a long press shows the card; it must not also press the button. Any other press (Enter
    // included) hides it, so it never covers a menu the button opens.
    const onClick = (e: MouseEvent) => {
      if (!swallowClick) return hide();
      swallowClick = false;
      e.stopPropagation();
      e.preventDefault();
    };
    const onMenu = (e: Event) => {
      if (press) e.preventDefault();
    };
    const onFocus = (e: FocusEvent) => {
      const btn = buttonAt(e);
      if (btn?.matches(':focus-visible')) show(btn);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') hide();
    };

    const on: [EventTarget, string, EventListener, boolean?][] = [
      [document, 'pointerover', onOver as EventListener],
      [document, 'pointerdown', onDown as EventListener, true],
      [document, 'pointermove', onMove as EventListener],
      [document, 'pointerup', onUp as EventListener],
      [document, 'pointercancel', onUp as EventListener],
      [document, 'click', onClick as EventListener, true],
      [document, 'contextmenu', onMenu],
      [document, 'focusin', onFocus as EventListener],
      [document, 'focusout', hide],
      [document, 'keydown', onKey as EventListener],
      [window, 'scroll', hide, true],
      [window, 'resize', hide],
    ];
    for (const [t, n, f, c] of on) t.addEventListener(n, f, c);
    return () => {
      clearTimeout(timer);
      for (const [t, n, f, c] of on) t.removeEventListener(n, f, c);
    };
  }, [id]);

  useLayoutEffect(() => {
    if (!shown) return;
    const card = ref.current!;
    const b = shown.btn.getBoundingClientRect(), c = card.getBoundingClientRect();
    const vw = document.documentElement.clientWidth, vh = document.documentElement.clientHeight;
    const clamp = (v: number, max: number) => Math.max(8, Math.min(v, max - 8));
    // buttons in a column at the right edge (data-preview-side="left") get the card beside them
    if (shown.btn.closest('[data-preview-side="left"]')) {
      card.style.left = `${clamp(b.left - 10 - c.width, vw - c.width)}px`;
      card.style.top = `${clamp(b.top + b.height / 2 - c.height / 2, vh - c.height)}px`;
      return;
    }
    const below = b.bottom + 8;
    card.style.left = `${clamp(b.left + b.width / 2 - c.width / 2, vw - c.width)}px`;
    card.style.top = `${below + c.height <= vh - 8 ? below : Math.max(8, b.top - 8 - c.height)}px`;
  }, [shown]);

  return (
    <div ref={ref} className="btn-preview" role="tooltip" hidden={!shown}>
      {shown && (
        <>
          <Art key={shown.name} name={shown.name} />
          <strong>{shown.label}</strong>
          <span id={`${id}-d`}>{PREVIEWS[shown.name].desc}</span>
        </>
      )}
    </div>
  );
}
