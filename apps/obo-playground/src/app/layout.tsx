import { appMetadata } from "@nexus-tools/design-system/components/app-layout";

import "@/styles/globals.css";

export { AppLayout as default, viewport } from "@nexus-tools/design-system/components/app-layout";

export const metadata = appMetadata(
  "OBO Playground",
  "Program the OBO Car with blocks and watch it drive in a 3D simulator."
);
