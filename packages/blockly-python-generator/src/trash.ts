import * as Blockly from 'blockly/core';

import { FixedScaleFlyout } from './flyout';

const CLEAR_TRASH = 'OBO_CLEAR_TRASH';
/** Event groups that start with this swap the whole program, so what they delete isn't the user's trash. */
const REPLACE_GROUP = 'replace-program:';
/** Canvas left showing beside a wide trash window, in px: a click there closes it. */
const CANVAS_STRIP = 48;

/** Runs `load`, which swaps the workspace's program for another. The old blocks stay out of the trash, and one undo brings them back. */
export function replaceProgram(workspace: Blockly.Workspace, load: (workspace: Blockly.Workspace) => void) {
  const group = Blockly.Events.getGroup();
  Blockly.Events.setGroup(REPLACE_GROUP + Blockly.utils.idGenerator.genUid());
  try {
    load(workspace);
  } finally {
    Blockly.Events.setGroup(group);
  }
}

/** Members Blockly's Trashcan has but types as private. It offers no other way to choose what goes in. */
interface TrashcanInternals {
  /** Deleted blocks as JSON, newest first. */
  readonly contents: string[];
  onDelete(event: Blockly.Events.Abstract): void;
  cleanBlockJson(json: Blockly.serialization.blocks.State): object;
}
const TrashcanBase = Blockly.Trashcan as unknown as new (
  workspace: Blockly.WorkspaceSvg,
) => Pick<Blockly.Trashcan, keyof Blockly.Trashcan> & TrashcanInternals;

/** Holds only what the user deleted from the canvas and hasn't brought back. */
class OboTrashcan extends TrashcanBase {
  /** The event group of the block last dragged in from the toolbox. */
  private newBlockGroup = '';

  constructor(workspace: Blockly.WorkspaceSvg) {
    super(workspace);
    workspace.registerButtonCallback(CLEAR_TRASH, () => this.emptyContents());
  }

  /** Blockly's trash listens to every workspace event through this. */
  override onDelete(event: Blockly.Events.Abstract) {
    if (event.group.startsWith(REPLACE_GROUP)) return;
    if (event.type === Blockly.Events.BLOCK_CREATE) {
      const { json } = event as Blockly.Events.BlockCreate;
      // Undone, or dragged back out of the trash: it is on the canvas again.
      const at = json ? this.contents.indexOf(JSON.stringify(this.cleanBlockJson(json))) : -1;
      if (at === -1) this.newBlockGroup = event.group;
      else if (this.contents.length === 1) this.emptyContents();
      else this.contents.splice(at, 1);
      return;
    }
    // Not an undo or a loaded file, nor a new block dropped straight back on the toolbox.
    if (event.recordUndo && (!event.group || event.group !== this.newBlockGroup)) super.onDelete(event);
  }

  /** Forgets all but the newest `count` blocks. */
  keep(count: number) {
    this.contents.length = Math.min(this.contents.length, count);
  }
}

/** The trash window: the toolbox's block size, a button to empty it, and only as many blocks as fit its height. */
class TrashFlyout extends FixedScaleFlyout {
  /** As wide as its widest block, but never the whole canvas: a longer block is cut off at the right. */
  override getWidth(): number {
    const canvas = this.targetWorkspace?.getMetricsManager().getViewMetrics().width ?? 0;
    return canvas > 0 ? Math.min(this.width_, Math.max(canvas - CANVAS_STRIP, 0)) : this.width_;
  }

  override show(blocks: Blockly.utils.toolbox.FlyoutItemInfoArray) {
    const button = { kind: 'button', text: 'Clear trash', callbackkey: CLEAR_TRASH, 'web-class': 'oboClearTrash' };
    super.show([button, ...blocks]);

    // The oldest blocks, at the bottom, are dropped for good when they don't fit. The newest always stays.
    const height = this.targetWorkspace.getMetricsManager().getViewMetrics().height / this.getFlyoutScale();
    const shown = this.getContents().filter((item) => item.getType() === 'block');
    const overflow = shown.findIndex((item, i) => i > 0 && item.getElement().getBoundingRectangle().bottom + this.MARGIN > height);
    if (overflow === -1) return;
    (this.targetWorkspace.trashcan as unknown as OboTrashcan).keep(overflow);
    super.show([button, ...blocks.slice(0, overflow)]);
  }
}

/** Makes Blockly build our trash can for every workspace that has one. */
export function registerTrashcan() {
  Blockly.WorkspaceSvg.newTrashcan = (workspace) => {
    // The trash can takes its window's class from these options, as the toolbox does; it alone gets ours.
    const { options } = workspace;
    const { plugins } = options;
    options.plugins = { ...plugins, [String(Blockly.registry.Type.FLYOUTS_VERTICAL_TOOLBOX)]: TrashFlyout };
    try {
      return new OboTrashcan(workspace) as unknown as Blockly.Trashcan;
    } finally {
      options.plugins = plugins;
    }
  };
}
