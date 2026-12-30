// Small hand-drawn icons for the parts tray and toolbar (inline SVG, no icon font).

import type {ReactElement} from 'react';
import type {PartType} from '../circuit/parts';

const S = {width: 34, height: 34, viewBox: '0 0 34 34', fill: 'none', 'aria-hidden': true} as const;
const leg = '#9aa3ad';

export const PART_ICONS: Record<PartType, ReactElement> = {
  led: (
    <svg {...S}>
      <path d="M14 22v9M20 22v6" stroke={leg} strokeWidth="1.6" strokeLinecap="round" />
      <path d="M10 22h14v-1H10z" fill="#d6332a" />
      <path d="M11 21V13a6 6 0 0 1 12 0v8z" fill="#ff3b30" />
      <path d="M14 11a3 3 0 0 1 3-3" stroke="#fff" strokeOpacity=".7" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  ),
  rgbled: (
    <svg {...S}>
      <path d="M11 22v9M15 22v10M19 22v9M23 22v8" stroke={leg} strokeWidth="1.4" strokeLinecap="round" />
      <defs>
        <linearGradient id="rgbg" x1="0" x2="1">
          <stop offset="0" stopColor="#ff3b30" />
          <stop offset=".5" stopColor="#30d158" />
          <stop offset="1" stopColor="#2f7dff" />
        </linearGradient>
      </defs>
      <path d="M10 22V13a7 7 0 0 1 14 0v9z" fill="url(#rgbg)" opacity=".9" />
    </svg>
  ),
  resistor: (
    <svg {...S}>
      <path d="M2 17h30" stroke={leg} strokeWidth="1.6" />
      <rect x="9" y="12" width="16" height="10" rx="5" fill="#e6cfa2" />
      <path d="M13 12v10M16.5 12v10M20 12v10" stroke="#e03131" strokeWidth="1.6" />
      <path d="M23 12.5v9" stroke="#c8a24a" strokeWidth="1.6" />
    </svg>
  ),
  button: (
    <svg {...S}>
      <path d="M12 3v6M22 3v6M12 25v6M22 25v6" stroke={leg} strokeWidth="1.8" strokeLinecap="round" />
      <rect x="7" y="7" width="20" height="20" rx="1.5" fill="#26272b" />
      <rect x="8.5" y="8.5" width="17" height="17" rx="1" fill="#c9ced6" />
      <circle cx="17" cy="17" r="5" fill="#17181b" />
      <circle cx="15.5" cy="15.5" r="1.6" fill="#fff" opacity=".3" />
    </svg>
  ),
  pot: (
    <svg {...S}>
      <rect x="6" y="8" width="22" height="20" rx="3" fill="#2357c9" />
      <circle cx="17" cy="18" r="7" fill="#f4f1ea" />
      <path d="M17 18l-4-4" stroke="#5b5f66" strokeWidth="2" strokeLinecap="round" />
    </svg>
  ),
  buzzer: (
    <svg {...S}>
      <circle cx="17" cy="17" r="12" fill="#1c1d20" stroke="#6b7480" strokeWidth="1.2" />
      <circle cx="17" cy="17" r="7" fill="none" stroke="#3a3f47" strokeWidth="1.4" />
      <circle cx="17" cy="17" r="2.6" fill="#000" stroke="#55606b" />
      <path d="M28 9c2 2 3 5 3 8s-1 6-3 8" stroke="#219cbc" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  ),
  ldr: (
    <svg {...S}>
      <path d="M14 22v9M20 22v9" stroke={leg} strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="17" cy="15" r="8" fill="#d8d2c6" />
      <path d="M12 11h10v2.6H12v2.6h10v2.6H12" stroke="#b5512c" strokeWidth="1.4" />
      <path d="M27 4l-3 3M31 9l-4 1" stroke="#ffb020" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  ),
  solar: (
    <svg {...S}>
      <path d="M15 27v5M19 27v5" stroke={leg} strokeWidth="1.6" strokeLinecap="round" />
      <path d="M6 12h22l-3 15H9z" fill="#1d3a6b" stroke="#c9ced6" strokeWidth="1.2" strokeLinejoin="round" />
      <path d="M17 12v15M7.5 19.5h19" stroke="#7d94b8" strokeWidth="1" />
      <circle cx="27" cy="6" r="3" fill="#ffb020" />
    </svg>
  ),
  pir: (
    <svg {...S}>
      <rect x="4" y="20" width="26" height="10" rx="1.5" fill="#1f6b3a" />
      <path d="M7 21a10 10 0 0 1 20 0z" fill="#f2f2ee" stroke="#d6d6d0" />
      <path d="M12 16l2 2M17 13v3M22 16l-2 2" stroke="#c9c9c2" strokeWidth="1.2" />
    </svg>
  ),
  ultrasonic: (
    <svg {...S}>
      <rect x="2" y="9" width="30" height="16" rx="1.5" fill="#1d5fbf" />
      <circle cx="10" cy="17" r="6" fill="#c9ced6" />
      <circle cx="24" cy="17" r="6" fill="#c9ced6" />
      <circle cx="10" cy="17" r="4" fill="#2a2c30" />
      <circle cx="24" cy="17" r="4" fill="#2a2c30" />
    </svg>
  ),
  servo: (
    <svg {...S}>
      <rect x="6" y="12" width="20" height="17" rx="2" fill="#2f7dff" opacity=".9" />
      <rect x="3" y="15" width="26" height="3" rx="1" fill="#2f7dff" />
      <circle cx="12" cy="10" r="3" fill="#e9ecf1" />
      <path d="M12 10l13-4" stroke="#f5f6f8" strokeWidth="3.2" strokeLinecap="round" />
    </svg>
  ),
  neopixel: (
    <svg {...S}>
      <path d="M13 23v8M17 23v8M21 23v8" stroke={leg} strokeWidth="1.6" strokeLinecap="round" />
      <rect x="2" y="10" width="30" height="13" rx="2" fill="#1c1d20" />
      {['#ff3b30', '#ff9f0a', '#ffcc00', '#30d158', '#2f7dff', '#bf5af2'].map((c, i) => (
        <rect key={c} x={4.2 + i * 4.4} y="14.5" width="3.4" height="3.4" rx=".8" fill={c} />
      ))}
    </svg>
  ),
  ir: (
    <svg {...S}>
      <path d="M14 27v5M17 27v5M20 27v5" stroke={leg} strokeWidth="1.6" strokeLinecap="round" />
      <rect x="9" y="9" width="16" height="18" rx="1.5" fill="#1d5fbf" />
      <rect x="10.5" y="3" width="5" height="7" rx="2.5" fill="#e9eef5" stroke="#b9c2cc" strokeWidth=".6" />
      <rect x="18.5" y="3" width="5" height="7" rx="2.5" fill="#26272b" />
      <rect x="13" y="15" width="6" height="6" rx="1" fill="#3d8bfd" stroke="#fff" strokeWidth=".8" />
      <circle cx="22" cy="23.5" r="1.3" fill="#30d158" />
    </svg>
  ),
  dht: (
    <svg {...S}>
      <path d="M13 26v6M17 26v6M21 26v6" stroke={leg} strokeWidth="1.6" strokeLinecap="round" />
      <rect x="8" y="3" width="18" height="23" rx="2" fill="#2f86d6" />
      <path d="M11 7h12M11 10.5h12M11 14h12M11 17.5h12M11 21h12" stroke="#1a5c9e" strokeWidth="1.6" />
    </svg>
  ),
};

export const BATTERY_ICON = (
  <svg {...S}>
    <path d="M14 6V2.5M20 6V2.5" stroke={leg} strokeWidth="1.6" strokeLinecap="round" />
    <path d="M14 2.5h-3" stroke="#1c1c1e" strokeWidth="1.6" strokeLinecap="round" />
    <path d="M20 2.5h3" stroke="#e5322b" strokeWidth="1.6" strokeLinecap="round" />
    <rect x="8" y="6" width="18" height="26" rx="2" fill="#26272b" />
    <rect x="10.5" y="9" width="5.5" height="20" rx="2.75" fill="#3a8fd6" />
    <rect x="18" y="9" width="5.5" height="20" rx="2.75" fill="#3a8fd6" />
  </svg>
);

export const METER_ICON = (
  <svg {...S}>
    <path d="M12 30c-3 2-7 1-8-2M22 30c3 2 7 1 8-2" stroke="#9aa3ad" strokeWidth="1.4" strokeLinecap="round" />
    <rect x="8" y="2" width="18" height="28" rx="3" fill="#fdb713" />
    <rect x="11" y="5" width="12" height="7" rx="1.5" fill="#1f2a1f" />
    <path d="M13 9.5h3M18 9.5h3" stroke="#7ee2a8" strokeWidth="1.4" strokeLinecap="round" />
    <circle cx="17" cy="19" r="4" fill="#26272b" />
    <path d="M17 19l2-2.5" stroke="#fff" strokeWidth="1.2" strokeLinecap="round" />
    <circle cx="13" cy="27" r="1.4" fill="#e5322b" />
    <circle cx="21" cy="27" r="1.4" fill="#1c1c1e" />
  </svg>
);

const I = {width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true} as const;

export const Icon = {
  play: (
    <svg {...I} fill="currentColor" stroke="none">
      <path d="M7 4.8v14.4a1 1 0 0 0 1.5.86l12-7.2a1 1 0 0 0 0-1.72l-12-7.2A1 1 0 0 0 7 4.8z" />
    </svg>
  ),
  stop: (
    <svg {...I} fill="currentColor" stroke="none">
      <rect x="6" y="6" width="12" height="12" rx="2" />
    </svg>
  ),
  undo: (
    <svg {...I}>
      <path d="M9 14 4 9l5-5" />
      <path d="M4 9h11a5 5 0 0 1 0 10h-3" />
    </svg>
  ),
  redo: (
    <svg {...I}>
      <path d="m15 14 5-5-5-5" />
      <path d="M20 9H9a5 5 0 0 0 0 10h3" />
    </svg>
  ),
  rotate: (
    <svg {...I}>
      <path d="M21 12a9 9 0 1 1-3-6.7L21 8" />
      <path d="M21 3v5h-5" />
    </svg>
  ),
  trash: (
    <svg {...I}>
      <path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14" />
    </svg>
  ),
  cube: (
    <svg {...I}>
      <path d="M12 2 3 7v10l9 5 9-5V7z" />
      <path d="m3 7 9 5 9-5M12 12v10" />
    </svg>
  ),
  diagram: (
    <svg {...I}>
      <path d="M2 7h4M11 7h3l1.5-2.5 2 5 2-5L21 7h1M22 7v10H17" />
      <path d="M6 4v6M8.5 5.5v3" />
      <path d="M2 7v10h6M8 17l3-3 3 3-3 3z" />
    </svg>
  ),
  share: (
    <svg {...I}>
      <path d="M9 15l6-6M10 6.5l1.4-1.4a4 4 0 0 1 5.7 5.7L15.7 12M14 17.5l-1.4 1.4a4 4 0 0 1-5.7-5.7L8.3 12" />
    </svg>
  ),
  usb: (
    <svg {...I}>
      <path d="M12 3v13M9 6l3-3 3 3M7 11v2l5 3 5-3v-3" />
      <circle cx="12" cy="19" r="2" />
      <rect x="15.5" y="8" width="3" height="2.5" rx=".5" />
      <circle cx="7" cy="10" r="1.3" />
    </svg>
  ),
  upload: (
    <svg {...I}>
      <path d="M12 16V4M7 9l5-5 5 5M5 20h14" />
    </svg>
  ),
  fit: (
    <svg {...I}>
      <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
    </svg>
  ),
  top: (
    <svg {...I}>
      <rect x="4" y="4" width="16" height="16" rx="2" />
      <path d="M4 12h16" />
    </svg>
  ),
  sound: (
    <svg {...I}>
      <path d="M11 5 6 9H3v6h3l5 4z" />
      <path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" />
    </svg>
  ),
  mute: (
    <svg {...I}>
      <path d="M11 5 6 9H3v6h3l5 4z" />
      <path d="m22 9-6 6M16 9l6 6" />
    </svg>
  ),
  sun: (
    <svg {...I}>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </svg>
  ),
  moon: (
    <svg {...I}>
      <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
    </svg>
  ),
  learn: (
    <svg {...I}>
      <rect x="2.5" y="4.5" width="19" height="15" rx="3" />
      <path d="m10 9.2 5 2.8-5 2.8z" fill="currentColor" />
    </svg>
  ),
  book: (
    <svg {...I}>
      <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z" />
      <path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5" />
    </svg>
  ),
  chevron: (
    <svg {...I}>
      <path d="m6 9 6 6 6-6" />
    </svg>
  ),
  download: (
    <svg {...I}>
      <path d="M12 4v11M7 10l5 5 5-5M5 20h14" />
    </svg>
  ),
  folder: (
    <svg {...I}>
      <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
    </svg>
  ),
  plus: (
    <svg {...I}>
      <path d="M12 5v14M5 12h14" />
    </svg>
  ),
  copy: (
    <svg {...I}>
      <rect x="9" y="9" width="12" height="12" rx="2" />
      <path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" />
    </svg>
  ),
  check: (
    <svg {...I}>
      <path d="m5 12 5 5 9-10" />
    </svg>
  ),
  code: (
    <svg {...I}>
      <path d="m16 18 6-6-6-6M8 6l-6 6 6 6" />
    </svg>
  ),
  edit: (
    <svg {...I}>
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" />
    </svg>
  ),
  close: (
    <svg {...I}>
      <path d="M18 6 6 18M6 6l12 12" />
    </svg>
  ),
  wire: (
    <svg {...I}>
      <path d="M4 18c0-8 16-4 16-12" />
      <circle cx="4" cy="19" r="1.5" />
      <circle cx="20" cy="5" r="1.5" />
    </svg>
  ),
};
