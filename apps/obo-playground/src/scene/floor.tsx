import { Grid } from "@react-three/drei";

import type { SceneColors } from "./world-scene";
import type { ThreeElements } from "@react-three/fiber";

/** Wide enough to never see the edge. */
const ENDLESS = 200;

/**
 * The floor with its grid lines, `size` metres wide, or running on forever without one; `cell` is a grid square.
 * The floor is drawn first and leaves no depth behind. Otherwise, from a few metres away, the graphics card
 * can't tell it from the lines a millimetre above it, and they flicker.
 */
export function Floor({ size, cell, colors, ...props }: { size?: number; cell: number; colors: SceneColors } & ThreeElements["mesh"]) {
  const width = size ?? ENDLESS;
  return (
    <>
      <mesh rotation-x={-Math.PI / 2} receiveShadow renderOrder={-1} {...props}>
        <planeGeometry args={[width, width]} />
        <meshStandardMaterial color={colors.floor} roughness={1} depthWrite={false} />
      </mesh>
      {size ? (
        <gridHelper key={colors.grid} args={[size, Math.round(size / cell), colors.grid, colors.grid]} position-y={0.001} />
      ) : (
        // args: as wide as the lines reach before they fade out, around the camera
        <Grid args={[2, 2]} infiniteGrid followCamera cellSize={cell} sectionSize={cell * 5} cellColor={colors.grid} sectionColor={colors.wall} sectionThickness={0.8} fadeDistance={25} position-y={0.001} />
      )}
    </>
  );
}
