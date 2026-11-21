// Names for a part's legs, stacked just in front of the part, one row per leg, each with the colour
// its strip of joined holes lights up in (see scene/LegGuides).

import {useLayoutEffect, useMemo, useRef} from 'react';
import * as THREE from 'three';
import {legGuides, useFocusPart, type Guide} from '../scene/LegGuides';
import {ix} from '../scene/ix';

function Label({id, g, row, front}: {id: string; g: Guide; row: number; front: number}) {
  const el = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!el.current) return;
    // in front of the part (toward the student), legs left to right stacked top to bottom
    const at = new THREE.Vector3(g.socket.x, g.socket.y + 1, front + 4 + row * 4.2);
    ix.chips.set(id, {el: el.current, at});
    ix.repositionChips?.();
    return () => {
      ix.chips.delete(id);
    };
  }, [id, g, row, front]);
  return (
    <div className="leg-label" ref={el} style={{['--leg' as string]: g.color}}>
      <i />
      {g.text}
    </div>
  );
}

export function LegLabels() {
  const part = useFocusPart();
  const guides = useMemo(() => (part ? legGuides(part) : []), [part]);
  return (
    <div className="leg-labels" aria-hidden>
      {part &&
        guides.map((g, i) => (
          <Label key={`${part.id}:${g.leg}`} id={`leg:${part.id}:${g.leg}`} g={g} row={i} front={Math.max(...guides.map((q) => q.socket.z))} />
        ))}
    </div>
  );
}
