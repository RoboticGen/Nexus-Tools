"use client";

import dynamic from "next/dynamic";

// Only in the browser: the board is drawn with WebGL, and the project comes from the browser's storage.
const App = dynamic(() => import("@/App"), { ssr: false });

export default function Page() {
  return (
    <>
      {/* the board model is the biggest download; start it before the 3D code has even loaded */}
      <link rel="preload" href="/models/obo-play.glb" as="fetch" type="model/gltf-binary" crossOrigin="anonymous" />
      <App />
    </>
  );
}
