// Obo Junior keeps students company in the corner of the workspace: he waves when a program
// starts, cheers when the circuit first lights up, looks worried and explains when something breaks,
// and shares a tip when clicked.

import {Button} from '@nexus-tools/design-system/components/ui/button';
import {X} from 'lucide-react';
import {useEffect, useState} from 'react';

import {Obo, type OboMood} from '../brand/Obo';
import {useStore} from '../store';

const touch = typeof matchMedia !== 'undefined' && matchMedia('(hover: none)').matches;

const TIPS = [
  touch ? 'Tap a hole to start a wire, then tap another hole to finish it.' : 'Hover over any hole to see everything it’s connected to.',
  'Every LED needs a resistor. 220 Ω is a good choice.',
  'The long leg of an LED is + and goes towards the pin.',
  'Holes a to e in a column are connected. So are f to j.',
  'The OLED already uses GPIO21 (SDA) and GPIO22 (SCL).',
  touch ? 'Tap a part to turn it or remove it.' : 'Press R to turn a part, and Delete to remove it.',
  'Stuck? Open Examples and press Run to see one that works.',
  'GPIO 34, 35, 36 and 39 can only read, not write.',
];

export function OboGuide() {
  const tip = useStore((s) => s.tip);
  const danger = useStore((s) => s.warnings.some((w) => w.level === 'danger'));
  const [wave, setWave] = useState(false);
  const [n, setN] = useState(0);
  const [party, setParty] = useState(0);
  useEffect(() => {
    let cheering: ReturnType<typeof setTimeout>;
    let waving: ReturnType<typeof setTimeout>;
    const unsubscribe = useStore.subscribe((s, p) => {
      if (s.celebrate !== p.celebrate) {
        clearTimeout(cheering);
        setParty(s.celebrate);
        cheering = setTimeout(() => setParty(0), 3600);
      }
      if (s.run !== p.run && s.run === 'running') {
        clearTimeout(waving);
        setWave(true);
        waving = setTimeout(() => setWave(false), 1800);
      }
    });
    return () => {
      unsubscribe();
      clearTimeout(cheering);
      clearTimeout(waving);
    };
  }, []);

  const mood: OboMood = party ? 'cheer' : tip?.mood === 'oops' ? 'oops' : danger ? 'think' : wave ? 'wave' : tip ? 'wave' : 'idle';

  return (
    <div className="guide">
      {party > 0 ? (
        <div className="guide-bubble is-cheer" key={`cheer-${party}`} role="status">
          It works!
        </div>
      ) : tip && (
        <div className={`guide-bubble ${tip.mood === 'oops' ? 'is-oops' : ''}`} key={tip.text}>
          <span>{tip.text}</span>
          <Button size="icon-xs" variant="ghost" aria-label="Close" onClick={() => useStore.setState({tip: null})}>
            <X aria-hidden="true" />
          </Button>
        </div>
      )}
      <button
        className={`guide-obo ${party ? 'is-cheering' : ''}`}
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
