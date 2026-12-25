import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { useRef } from "react";
import * as THREE from "three";

import type { Point } from "@/sim/track";

// Pixel dimensions. A thin dark outline separates the controls from both floor themes.
function arrowShape(length: number, head: number, shaft: number) {
  const tail = -length - 10;
  const shape = new THREE.Shape();
  shape.moveTo(tail, -shaft);
  shape.lineTo(-1, -shaft);
  shape.lineTo(-1, -head);
  shape.lineTo(length, 0);
  shape.lineTo(-1, head);
  shape.lineTo(-1, shaft);
  shape.lineTo(tail, shaft);
  shape.closePath();
  return shape;
}

export const MARKER = "build-marker";
const outline = arrowShape(11, 10, 4);
const arrow = arrowShape(9, 7, 2.5);
const overlay = { transparent: true, depthTest: false, depthWrite: false, toneMapped: false };
const start = new THREE.Vector3();
const end = new THREE.Vector3();

/** A dot at a block's end, or an arrow partway along a preview. Both face the camera. */
export function BuildMarker({ from, to, height, isArrow = false, onPointerDown }: {
  from: Point;
  to: Point;
  height: number;
  isArrow?: boolean;
  onPointerDown: (e: ThreeEvent<PointerEvent>) => void;
}) {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ camera, size }) => {
    const marker = ref.current!;
    start.set(from[0], height, -from[1]);
    end.set(to[0], height, -to[1]);
    marker.position.lerpVectors(start, end, isArrow ? 0.72 : 0);

    // Measure the edge on screen so the arrow follows it even in an oblique view.
    const depth = -start.copy(marker.position).applyMatrix4(camera.matrixWorldInverse).z;
    start.set(from[0], height, -from[1]).project(camera);
    end.project(camera);
    const dx = (end.x - start.x) * size.width / 2;
    const dy = (end.y - start.y) * size.height / 2;
    marker.quaternion.copy(camera.quaternion);
    if (isArrow) marker.rotateZ(Math.atan2(dy, dx));
    // Keep a fixed pixel size until the edge gets too short to fit the markers.
    const unitsPerPixel = (2 * depth) / (size.height * camera.projectionMatrix.elements[5]);
    marker.scale.setScalar(unitsPerPixel * Math.min(1, Math.hypot(dx, dy) / 36));
  });

  return (
    <group name={MARKER} ref={ref} onPointerDown={onPointerDown}>
      <mesh renderOrder={10}>
        {isArrow ? <shapeGeometry args={[outline]} /> : <circleGeometry args={[7, 32]} />}
        <meshBasicMaterial {...overlay} color="#132e38" />
      </mesh>
      <mesh renderOrder={11}>
        {isArrow ? <shapeGeometry args={[arrow]} /> : <circleGeometry args={[5.5, 32]} />}
        <meshBasicMaterial {...overlay} color={isArrow ? "#43b268" : "#fdb713"} />
      </mesh>
      {/* The touch target stays larger than the icon. */}
      <mesh visible={false}>
        <circleGeometry args={[isArrow ? 20 : 15, 16]} />
      </mesh>
    </group>
  );
}
