// Branded loading screen while the board model and fonts arrive; fades out by itself.

import {useProgress} from '@react-three/drei';
import {useEffect, useState} from 'react';

import {Obo} from '../brand/Obo';

export function Splash({onLoaded}: {onLoaded: () => void}) {
  const {active, progress} = useProgress();
  const [gone, setGone] = useState(false);
  const done = !active && progress >= 100;
  useEffect(() => {
    if (!done) return;
    onLoaded();
    const t = setTimeout(() => setGone(true), 650);
    return () => clearTimeout(t);
  }, [done, onLoaded]);
  if (gone) return null;
  return (
    <div className={`splash ${done ? 'out' : ''}`} aria-busy={!done}>
      <Obo mood="wave" size={150} />
      <img src="/brand/academy-logo.webp" alt="RoboticGen Academy" width={260} height={83} />
      <img className="splash-wordmark" src="/brand/obo-lab-wordmark.webp" alt="OBO Lab" width={280} height={58} />
      <div className="splash-bar">
        <i style={{transform: `scaleX(${Math.max(0.06, progress / 100)})`}} />
      </div>
    </div>
  );
}
