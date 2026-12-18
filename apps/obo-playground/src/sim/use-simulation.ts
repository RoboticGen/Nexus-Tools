import { useSyncExternalStore } from "react";

import type { SimulationClient } from "./simulation-client";

// Status changes ten times a second. Only the panels that show it subscribe, so the page, the
// editors and the 3D scene don't re-render with it (a re-render there delays the next drawn frame).
export function useSimulationSnapshot(simulation: SimulationClient) {
  return useSyncExternalStore(simulation.subscribe, simulation.getSnapshot, simulation.getSnapshot);
}
