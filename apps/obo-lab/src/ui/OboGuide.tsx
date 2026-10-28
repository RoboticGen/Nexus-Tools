// Obo Junior keeps students company in the corner of the workspace: he waves when a program
// starts, looks worried and explains when something breaks, and shares a tip when clicked.

import {useEffect, useState} from 'react';
import {Obo, type OboMood} from '../brand/Obo';
import {useStore} from '../store';
import {Icon} from './icons';

const TIPS = [
  'Hover over any hole to see everything it’s connected to.',
  'Every LED needs a resistor. 220 Ω is a good choice.',
  'The long leg of an LED is + and goes towards the pin.',
  'Holes a to e in a column are connected. So are f to j.',
  'The OLED already uses GPIO21 (SDA) and GPIO22 (SCL).',
  'Press R to turn a part, and Delete to remove it.',
  'Stuck? Open Examples and press Run to see one that works.',
  'GPIO 34, 35, 36 and 39 can only read, not write.',
];

export function OboGuide() {
  const tip = useStore((s) => s.tip);
  const run = useStore((s) => s.run);
  const danger = useStore((s) => s.warnings.some((w) => w.level === 'danger'));
  const celebrate = useStore((s) => s.celebrate);
  const [wave, setWave] = useState(false);
  const [cheer, setCheer] = useState(false);
  const [n, setN] = useState(0);

  // the circuit came alive: Obo jumps, cheers and says so
  useEffect(() => {
    if (!celebrate) return;
    setCheer(true);
    useStore.setState({tip: {text: 'It works! 🎉 You made it light up.', mood: 'cheer'}});
    const t = setTimeout(() => {
      setCheer(false);
      if (useStore.getState().tip?.mood === 'cheer') useStore.setState({tip: null});
    }, 3600);
    return () => clearTimeout(t);
  }, [celebrate]);

  useEffect(() => {
    if (run !== 'running') return;
    setWave(true);
    const t = setTimeout(() => setWave(false), 1800);
    return () => clearTimeout(t);
  }, [run]);

  const mood: OboMood = cheer ? 'cheer' : tip?.mood === 'oops' ? 'oops' : danger ? 'think' : wave ? 'wave' : tip ? 'wave' : 'idle';

  return (
    <div className="guide">
      {tip && (
        <div className={`guide-bubble ${tip.mood === 'oops' ? 'is-oops' : ''} ${tip.mood === 'cheer' ? 'is-cheer' : ''}`} key={tip.text}>
          <span>{tip.text}</span>
          <button className="warn-x" aria-label="Close" onClick={() => useStore.setState({tip: null})}>
            {Icon.close}
          </button>
        </div>
      )}
      <button
        className={`guide-obo ${cheer ? 'is-cheer' : ''}`}
        aria-label="Ask Obo for a tip"
        onClick={() => {
          useStore.setState({tip: tip ? null : {text: TIPS[n % TIPS.length], mood: 'wave'}});
          setN(n + 1);
        }}
      >
        <Obo mood={mood} size={92} />
      </button>
    </div>
  );
}
