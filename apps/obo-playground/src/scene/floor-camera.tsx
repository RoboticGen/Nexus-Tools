import { CameraControls, CameraControlsImpl } from "@react-three/drei";

const { ACTION } = CameraControlsImpl;

/** The camera of every world. Moving it slides along the floor and turning it stops just above, so the floor is never seen from below. */
export function FloorCamera(props: React.ComponentProps<typeof CameraControls>) {
  return (
    <CameraControls
      makeDefault
      minDistance={0.15}
      maxPolarAngle={Math.PI / 2 - 0.04}
      smoothTime={0.2}
      mouseButtons-right={ACTION.SCREEN_PAN}
      touches-two={ACTION.TOUCH_DOLLY_SCREEN_PAN}
      touches-three={ACTION.TOUCH_SCREEN_PAN}
      {...props}
    />
  );
}
