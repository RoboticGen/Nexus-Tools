import { downloadFile } from '@nexus-tools/design-system/lib/code-files';
import * as Blockly from 'blockly/core';

import { replaceProgram } from './trash';

/** Keeps the program in this browser. */
export function saveBlocks(workspace: Blockly.Workspace, key: string) {
  try {
    localStorage.setItem(key, JSON.stringify(Blockly.serialization.workspaces.save(workspace)));
  } catch {
    // Storage can throw (blocked site data, sandboxed iframes): not saved this time; nothing else depends on it.
  }
}

/** Removes the program saveBlocks kept. */
export function forgetBlocks(key: string) {
  try {
    localStorage.removeItem(key);
  } catch {
    // Storage can throw; then there is nothing kept either.
  }
}

/** Loads the program saveBlocks kept. False if there is none to load. */
export function restoreBlocks(workspace: Blockly.Workspace, key: string): boolean {
  try {
    const saved = localStorage.getItem(key);
    if (saved) Blockly.serialization.workspaces.load(JSON.parse(saved), workspace);
    return !!saved;
  } catch {
    return false;
  }
}

/** Swaps the program for one from a file. False if it couldn't be loaded; the old program is then put back. */
export function importBlocks(workspace: Blockly.WorkspaceSvg, blocks: object): boolean {
  const { load, save } = Blockly.serialization.workspaces;
  const before = save(workspace);
  let loaded = true;
  replaceProgram(workspace, () => {
    try {
      load(blocks, workspace);
    } catch {
      loaded = false;
      load(before, workspace);
    }
  });
  const [first] = workspace.getTopBlocks(true);
  if (loaded && first) workspace.centerOnBlock(first.id);
  return loaded;
}

/** Opens a saved program, or an empty canvas. Undo can't go back to the blocks before it. False if it couldn't be loaded; the old program is then put back. */
export function openBlocks(workspace: Blockly.WorkspaceSvg, blocks: object = {}): boolean {
  const loaded = importBlocks(workspace, blocks);
  if (loaded) workspace.clearUndo();
  return loaded;
}

/** Saves a JSON file of blocks to the user's computer. */
export function downloadBlocks(filename: string, blocks: object) {
  downloadFile(filename, JSON.stringify(blocks, null, 2), 'application/json');
}
