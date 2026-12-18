import { ContinuousCategory } from "@blockly/continuous-toolbox";
import * as Blockly from "blockly/core";

/*
  Scratch-style categories: a coloured circle with the name under it. The circle and the
  column layout come from @blockly/continuous-toolbox's ContinuousCategory. Only the category
  is used, not the plugin's continuous flyout, so each category still opens its own flyout.

  The plugin registers this CSS only inside registerContinuousToolbox(), which would also
  switch on its flyout, so the same rules are registered here, plus theme colours.
  Registered at import time: Blockly injects registered CSS when the workspace is created.
*/
Blockly.Css.register(`
  .blocklyToolbox {
    /* Long lists (obo-blocks has 12 categories) scroll with a thin, soft grey bar (the design system's scrollbar-thin). */
    scrollbar-width: thin;
    scrollbar-color: color-mix(in oklab, var(--foreground) 20%, transparent) transparent;
  }
  .categoryBubble {
    margin: 0 auto 0.25rem;
    border-radius: 100%;
    /* Visible on the dark theme too, even for near-black categories. */
    border: 1px solid color-mix(in oklab, var(--foreground) 25%, transparent);
    width: 1.5rem;
    height: 1.5rem;
  }
  .blocklyToolboxCategory {
    height: initial;
    padding: 6px 2px;
    margin: 0 4px 2px;
    border-radius: 8px;
    cursor: pointer;
    user-select: none;
  }
  .blocklyToolboxCategory.blocklyToolboxSelected {
    background-color: var(--accent);
  }
  /* Blockly's own CSS turns the selected label white, which vanishes on the light theme's pale accent.
     Use the accent's own text colour (dark navy in light, white in dark), slightly bolder. */
  .blocklyToolboxCategory.blocklyToolboxSelected .blocklyToolboxCategoryLabel {
    color: var(--accent-foreground);
    font-weight: 600;
  }
  .blocklyTreeRowContentContainer {
    display: flex;
    flex-direction: column;
  }
  .blocklyToolboxCategoryLabel {
    margin: auto;
    text-align: center;
    font-size: 0.75rem;
    line-height: 1.15;
    color: var(--foreground);
    /* Long names wrap onto two lines instead of widening the column ("List Operations"). */
    white-space: normal;
    max-width: 5rem;
  }
  .blocklyTreeSeparator {
    border-bottom: 1px solid var(--border);
    margin: 4px 10px;
    width: auto;
  }
`);

export class OboCategory extends ContinuousCategory {
  /**
   * The plugin paints a selected row plain grey, which is unreadable on the dark theme.
   * Here selection only toggles Blockly's selected class; the CSS above gives it the
   * theme's accent colour.
   * @override
   */
  override setSelected(isSelected: boolean) {
    if (!this.rowDiv_ || !this.htmlDiv_) return;
    const selected = this.cssConfig_["selected"] ?? "blocklyToolboxSelected";
    if (isSelected) Blockly.utils.dom.addClass(this.rowDiv_, selected);
    else Blockly.utils.dom.removeClass(this.rowDiv_, selected);
    Blockly.utils.aria.setState(this.htmlDiv_, Blockly.utils.aria.State.SELECTED, isSelected);
  }
}
