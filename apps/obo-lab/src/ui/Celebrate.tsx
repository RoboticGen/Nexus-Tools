// "It works!" moment, played the first time a student's circuit lights up in a run.
// Obo Junior jumps in and cheers, with confetti and sparkles from the Opus Motion Library in
// Academy colours behind him. Lazy chunk: the simulator never waits for Remotion to load.

import {useEffect} from 'react';
import {Obo} from '../brand/Obo';
import {MotionPlayer} from '../opus-motion';

const ACADEMY = ['#FDB713', '#219CBC', '#022F49', '#E87A55', '#54AFE7', '#43B268'];

export default function Celebrate({onDone, text = 'It works!'}: {onDone: () => void; text?: string}) {
  useEffect(() => {
    const t = setTimeout(onDone, 3600);
    return () => clearTimeout(t);
  }, [onDone]);
  return (
    <div className="celebrate" role="status" aria-live="polite">
      <div className="celebrate-fx">
        <MotionPlayer
          motion="confetti-burst"
          overlay
          props={{palette: ACADEMY, count: 90, delay: 4, power: 0.75, y: 0.72, shapes: ['circle', 'square', 'capsule', 'triangle']}}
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
          props={{variant: 'repair', delay: 10, count: 9, colors: ['#FDB713', '#219CBC', '#43B268', '#E87A55'], y: 0.42, ticks: false, taps: 1}}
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
      <div className="celebrate-obo">
        <div className="bubble">{text}</div>
        <Obo mood="cheer" size={170} />
      </div>
    </div>
  );
}
