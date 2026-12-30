"use client";

import dynamic from "next/dynamic";

// Only in the browser: the board is drawn with WebGL, and the project comes from the browser's storage.
const App = dynamic(() => import("@/App"), { ssr: false });

export default function Page() {
  return <App />;
}
