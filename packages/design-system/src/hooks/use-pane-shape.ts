import { useEffect, type RefObject } from "react";

/** A corner of the outline: where it is, and how round. */
type Corner = [x: number, y: number, radius: number];

const px = (value: string) => parseFloat(value) || 0;

/** Makes neighbouring corners fit the edge between them. */
function fitCorners(corners: Corner[]) {
  for (let pass = 0; pass < 4; pass++) {
    corners.forEach((corner, i) => {
      const next = corners[(i + 1) % corners.length];
      const length = Math.hypot(next[0] - corner[0], next[1] - corner[1]);
      if (corner[2] + next[2] <= length) return;
      const [small, large] = corner[2] <= next[2] ? [corner, next] : [next, corner];
      small[2] = Math.min(small[2], length / 2);
      large[2] = length - small[2];
    });
  }
}

/** The SVG path of an outline, clockwise. */
function pathOf(outline: Corner[]) {
  fitCorners(outline);
  let path = "";
  outline.forEach(([x, y, r], i) => {
    const before = outline[(i - 1 + outline.length) % outline.length];
    const after = outline[(i + 1) % outline.length];
    const from = [Math.sign(before[0] - x), Math.sign(before[1] - y)];
    const to = [Math.sign(after[0] - x), Math.sign(after[1] - y)];
    path += `${i ? "L" : "M"}${x + from[0] * r} ${y + from[1] * r}A${r} ${r} 0 0 ${from[0] * to[1] > from[1] * to[0] ? 0 : 1} ${x + to[0] * r} ${y + to[1] * r}`;
  });
  return `${path}Z`;
}

/** The room around a row of buttons on its glass, the gap between the glass and the pane, and how round the glass is. */
const PAD = 7;
const GAP = 8;
const GLASS = 18;
/** Rows that differ less than this in width share one step of the cutout. */
const STEP = 32;

/** The rows that the buttons in a cutout take, in the buttons' order. */
function rowsOf(island: HTMLElement, left: boolean) {
  const rows: { width: number; top: number; bottom: number }[] = [];
  for (const button of island.querySelectorAll<HTMLElement>(":scope > :not([aria-hidden])")) {
    const top = button.offsetTop - PAD;
    const width = (left ? button.offsetLeft + button.offsetWidth : island.offsetWidth - button.offsetLeft) + PAD;
    const row = rows.find((row) => row.top === top);
    if (row) row.width = Math.max(row.width, width);
    else rows.push({ width, top, bottom: top + button.offsetHeight + 2 * PAD });
  }
  return rows;
}

/** Puts a sheet of glass behind each row of buttons in a top cutout, and returns the cutout's outline: a step for each row, seen from the pane's right end. */
function drawRows(cutout: HTMLElement, radius: number) {
  const island = cutout.firstElementChild as HTMLElement;
  const left = cutout.dataset.cut === "tl";
  // Of two rows the wider one goes on top, so the steps always lead down to the pane's end.
  const [first, second] = rowsOf(island, left);
  island.toggleAttribute("data-flip", !!second && second.width - first.width >= STEP);
  const rows = rowsOf(island, left).sort((a, b) => a.top - b.top);
  const glass = rows
    .map(({ width, top, bottom }) => {
      const [from, to] = (left ? [0, width] : [island.offsetWidth - width, island.offsetWidth]).map((x, i) => x + (i ? -0.5 : 0.5));
      return pathOf([[from, top + 0.5, GLASS], [to, top + 0.5, GLASS], [to, bottom - 0.5, GLASS], [from, bottom - 0.5, GLASS]]);
    })
    .join("");
  cutout.style.setProperty("--rows", `path("${glass}")`);
  cutout.querySelector("path")?.setAttribute("d", glass);

  const round = GLASS + GAP;
  const outline: Corner[] = [];
  let above = 0; // where the last step ended
  rows.forEach(({ bottom }, i) => {
    const wide = Math.max(...rows.slice(i).map((row) => row.width)) + GAP;
    const next = Math.max(0, ...rows.slice(i + 1).map((row) => row.width)) + GAP;
    if (i < rows.length - 1 && wide - next < STEP) return (rows[i + 1].width = Math.max(rows[i + 1].width, wide - GAP));
    outline.push([wide, above, above ? round : radius], [wide, bottom + GAP, round]);
    above = bottom + GAP;
  });
  if (above) outline.push([0, above, radius]);
  return outline;
}

/** Draws the pane as one outline: its rounded box less its cutout, every corner a true arc that shares its centre with the island inside it. */
function drawPane(pane: HTMLElement) {
  const width = pane.clientWidth;
  let height = pane.clientHeight;
  if (!width) return;
  const radius = px(getComputedStyle(pane).borderTopLeftRadius) || (width < 640 ? 28 : 40);
  const corners: Record<string, Corner[]> = { tl: [[0, 0, radius]], tr: [[width, 0, radius]], br: [[width, height, radius]], bl: [[0, height, radius]] };
  const cutout = pane.querySelector<HTMLElement>("[data-cut]");
  if (cutout?.firstElementChild) {
    const { offsetWidth: w, offsetHeight: h } = cutout;
    const { paddingLeft, paddingRight } = getComputedStyle(cutout);
    const r = Math.max(px(paddingLeft), px(paddingRight)) + px(getComputedStyle(cutout.firstElementChild).borderTopLeftRadius);
    if (cutout.dataset.cut?.startsWith("t")) {
      const steps = drawRows(cutout, radius);
      if (steps.length && cutout.dataset.cut === "tl") corners.tl = steps.reverse();
      else if (steps.length) corners.tr = steps.map(([x, y, round]) => [width - x, y, round]);
    } else if (w > width - 20) {
      // Across the whole pane: it just ends above it.
      height -= h;
      corners.br = [[width, height, radius]];
      corners.bl = [[0, height, radius]];
    } else if (cutout.dataset.cut === "br") {
      corners.br = [[width, height - h, radius], [width - w, height - h, r], [width - w, height, radius]];
    } else {
      corners.bl = [[w, height, radius], [w, height - h, r], [0, height - h, radius]];
    }
  }
  const outline = [...corners.tl, ...corners.tr, ...corners.br, ...corners.bl]; // clockwise
  pane.style.setProperty("--shape", `path("${pathOf(outline)}")`);
}

/** Keeps the pane's shape right as it, and what stands in its cutout, change size. */
export function usePaneShape(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const pane = ref.current;
    if (!pane) return;
    const observer = new ResizeObserver(() => drawPane(pane));
    const cuts = [...pane.querySelectorAll("[data-cut]")];
    // The buttons too: one that comes, goes or changes its label can change a row's width and nothing else.
    const watch = () => [pane, ...cuts, ...cuts.flatMap((cut) => [...(cut.firstElementChild?.children ?? [])])].forEach((part) => observer.observe(part));
    const buttons = new MutationObserver(watch);
    cuts.forEach((cut) => cut.firstElementChild && buttons.observe(cut.firstElementChild, { childList: true }));
    watch();
    return () => {
      observer.disconnect();
      buttons.disconnect();
    };
  }, [ref]);
}
