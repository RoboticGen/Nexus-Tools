// Branded loading screen while the board model and fonts arrive; fades out by itself.

import {ThemedImage} from '@nexus-tools/design-system/components/themed-image';
import {Progress} from '@nexus-tools/design-system/components/ui/progress';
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
    <div className={`bg-muted absolute inset-0 z-40 flex flex-col items-center justify-center gap-3.5 transition duration-600 ${done ? 'pointer-events-none scale-104 opacity-0' : ''}`} aria-busy={!done}>
      <Obo mood="wave" size={150} />
      <img src="/brand/academy-logo.webp" alt="RoboticGen Academy" width={260} height={83} />
      <ThemedImage src="/brand/obo-lab-wordmark.webp" alt="Obo Lab" className="w-70" />
      <Progress value={Math.max(6, progress)} className="w-45" aria-label="Loading" />
    </div>
  );
}
