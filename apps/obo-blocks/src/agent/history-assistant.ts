/**
 * History Agent Node
 *
 * The answering agents receive `state.history` directly through Gemini's chat
 * session. This node is retained as a graph step for compatibility, but must
 * never create a user-facing history summary: those summaries previously
 * leaked internal tags and instructions into the child-facing chat.
 */

import type { GraphState } from "./state";

export async function runHistoryNode(state: GraphState): Promise<GraphState> {
  state.currentNode = "history_agent";
  state.nodeStatuses["history_agent"] = "running";

  // The complete, structured history is passed privately to the selected agent
  // in its `startChat` call. Do not turn it into prose for the user.
  state.agentOutputs["history_agent"] = "";
  state.nodeStatuses["history_agent"] = "done";
  state.currentNode = "router";

  return state;
}
