import "@fontsource-variable/public-sans";
import "@fontsource-variable/jetbrains-mono";
import "@/styles.css";

import type { Metadata, Viewport } from "next";

const title = "OBO Lab: circuits, sensors and code";
const description = "Build circuits on a virtual OBO board and bring them to life with MicroPython.";

export const metadata: Metadata = {
  metadataBase: new URL("https://obolab.roboticgenacademy.com"),
  title,
  description,
  manifest: "/site.webmanifest",
  openGraph: { type: "website", url: "/", title: "OBO Lab", description, images: "/og-image.png" },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = { themeColor: "#0d1220" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        {/* the board model is the biggest download; start it before the 3D code has even loaded */}
        <link rel="preload" href="/models/obo-play.glb" as="fetch" type="model/gltf-binary" crossOrigin="anonymous" />
        {children}
      </body>
    </html>
  );
}
