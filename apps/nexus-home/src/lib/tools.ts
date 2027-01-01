/** The tools this site leads to. `id` is also the name their projects are saved under, and `tint` the colour of their island. */
export const TOOLS = [
  { id: "obo-code", name: "Obo Code", short: "Code", tint: "bg-brand-teal/15 dark:bg-brand-teal", about: "Write real Python in your browser. Draw with a turtle, then send your program to a board." },
  { id: "obo-blocks", name: "Obo Blocks", short: "Blocks", tint: "bg-brand-gold/20 dark:bg-brand-gold", about: "Snap blocks together and watch them turn into Python. A gentle way to start coding." },
  { id: "obo-playground", name: "Obo Playground", short: "Playground", tint: "bg-brand-coral/20 dark:bg-brand-coral", about: "Build a 3D world, then program a robot car to drive through it." },
  { id: "obo-lab", name: "Obo Lab", short: "Lab", tint: "bg-brand-green/20 dark:bg-brand-green", about: "Wire LEDs, sensors and motors on a 3D board, then bring them to life with Python." },
] as const;

export type ToolId = (typeof TOOLS)[number]["id"];

/** A saved project as the pages show it. */
export interface ProjectCard {
  id: string;
  app: ToolId;
  name: string;
  files: number;
  /** When it was last edited, e.g. "yesterday". */
  edited: string;
  /** Opens it in its tool. */
  href: string;
}
