import { appMetadata } from "@nexus-tools/design-system/components/app-layout";

import "@/styles/globals.css";

export { AppLayout as default, viewport } from "@nexus-tools/design-system/components/app-layout";

export const metadata = appMetadata(
  "Obo Code",
  "Write and run Python code in the browser, with turtle graphics and ESP32 device support.",
  ["Obo Code", "python", "turtle graphics", "esp32", "micropython", "web application", "roboticgen academy", "roboticgen"]
);
