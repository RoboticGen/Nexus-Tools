// Branded loading screen while the board model and fonts arrive; fades out by itself.

import {useProgress} from '@react-three/drei';
import {useEffect, useState} from 'react';
import {Obo} from '../brand/Obo';

export function Splash() {
  const {active, progress} = useProgress();
  const [gone, setGone] = useState(false);
  const done = !active && progress >= 100;
  useEffect(() => {
    if (!done) return;
    const t = setTimeout(() => setGone(true), 650);
    return () => clearTimeout(t);
  }, [done]);
  if (gone) return null;
  return (
    <div className={`splash ${done ? 'out' : ''}`} aria-busy={!done}>
      <Obo mood="wave" size={150} />
      <img className="only-light" src="/brand/academy-logo.png" alt="RoboticGen Academy" width={260} height={83} />
      <img className="only-dark" src="/brand/academy-logo-dark.png" alt="RoboticGen Academy" width={260} height={83} />
      <div className="splash-title">OBO PLAY Simulator</div>
      <div className="splash-bar">
        <i style={{transform: `scaleX(${Math.max(0.06, progress / 100)})`}} />
      </div>
    </div>
  );
}
