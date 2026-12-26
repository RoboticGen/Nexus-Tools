import { AppLayout, appMetadata } from "@nexus-tools/design-system/components/app-layout";
import { SN_Pro } from "next/font/google";

import "@/styles/globals.css";

export { viewport } from "@nexus-tools/design-system/components/app-layout";

export const metadata = appMetadata(
  "Nexus Tools",
  "Write Python, snap blocks together or drive a robot car in 3D: Obo Code, Obo Blocks and Obo Playground in one place.",
  ["Nexus Tools", "Obo Code", "Obo Blocks", "Obo Playground", "python", "blockly", "robot simulator", "roboticgen academy", "roboticgen"]
);

const font = SN_Pro({ subsets: ["latin"] });

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <AppLayout font={font.className}>{children}</AppLayout>;
}
