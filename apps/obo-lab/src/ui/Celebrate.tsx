// "It works!" burst: confetti and sparkles from the Opus Motion Library in Academy colours,
// fired from the corner Obo (who cheers himself; see OboGuide). Lazy chunk: the simulator
// never waits for Remotion to load.

import {useEffect} from 'react';
import {MotionPlayer} from '../opus-motion';

const ACADEMY = ['#FDB713', '#219CBC', '#022F49', '#E87A55', '#54AFE7', '#43B268'];

export default function Celebrate({onDone}: {onDone: () => void}) {
  useEffect(() => {
    const t = setTimeout(onDone, 3600);
    return () => clearTimeout(t);
  }, [onDone]);
  return (
    <div className="celebrate" aria-hidden>
      <div className="celebrate-fx">
        <MotionPlayer
          motion="confetti-burst"
          overlay
          props={{palette: ACADEMY, count: 80, delay: 2, power: 0.7, x: 0.78, y: 0.82, spread: 140, shapes: ['circle', 'square', 'capsule', 'triangle']}}
          format="square"
          width={420}
          height={420}
          loop="once"
          autoPlay
          playOnView={false}
          lazy={false}
          style={{width: 420, height: 420}}
        />
      </div>
      <div className="celebrate-fx">
        <MotionPlayer
          motion="sparkle-burst"
          overlay
          props={{variant: 'repair', delay: 6, count: 9, colors: ['#FDB713', '#219CBC', '#43B268', '#E87A55'], x: 0.8, y: 0.74, ticks: false, taps: 1}}
          format="square"
          width={420}
          height={420}
          loop="once"
          autoPlay
          playOnView={false}
          lazy={false}
          style={{width: 420, height: 420}}
        />
      </div>
    </div>
  );
}
