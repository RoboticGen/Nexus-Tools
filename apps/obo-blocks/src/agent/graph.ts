/**
 * Agent Graph — State Machine Runner
 *
 * Defines the node transition table and executes the graph from an
 * initial state until it reaches the "end" node or encounters an error.
 *
 *   START
 *     │
 *     ▼
 *  [router]  ──► routedTo="question"          ──► [question_agent]  ──► END
 *            ──► routedTo="code_generation"   ──► [code_gen_agent]  ──► END
 *
 * Each node is a pure async function: (GraphState) => Promise<GraphState>.
 * Nodes mutate the state in place and set state.currentNode to the next node.
 *
 * Every node ends its own run: on success it names the next node, and on
 * failure it sets `state.error` and jumps straight to "end". So the loop below
 * never has to decide what to do with a half-finished state — it only has to
 * stop, and let the API read the final one.
 */

import { runCodeGenAgentNode } from "./code-gen-agent";
import { runQuestionAgentNode } from "./question-agent";
import { runRouterNode } from "./router";
import { createInitialState, type GraphState } from "./state";

import type { ConversationMessage } from "./types";

// ─── Node registry ─────────────────────────────────────────────────────────────

type NodeFn = (state: GraphState) => Promise<GraphState>;

const NODE_MAP: Record<string, NodeFn> = {
  router: runRouterNode,
  question_agent: runQuestionAgentNode,
  code_gen_agent: runCodeGenAgentNode,
};

// ─── Graph runner ──────────────────────────────────────────────────────────────

/**
 * Safety circuit-breaker. The real graph is two nodes deep (router → agent), so
 * reaching this means a node is handing control back in a cycle — a bug here,
 * not anything the user did.
 */
const MAX_STEPS = 10;

/**
 * Pause between nodes, to space out the Gemini calls.
 *
 * One turn fires the router and then an agent back to back, which on a
 * per-minute quota counts as two requests in the same instant. Spacing them
 * costs the user a second of waiting and keeps the turn from spending its
 * allowance all at once.
 *
 * Set AGENT_NODE_DELAY_MS to tune it; 0 disables the pause.
 */
const NODE_DELAY_MS = (() => {
  const configured = Number(process.env.AGENT_NODE_DELAY_MS);
  return Number.isFinite(configured) && configured >= 0 ? configured : 1000;
})();

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Run the full agent graph for a user message.
 *
 * @param userMessage  The raw message from the chat input.
 * @param history      Prior conversation turns (for multi-turn context).
 * @param currentCode  Current Python code in the editor.
 * @param preferredMode User's selected mode ("agent" or "ask") to override automatic routing.
 * @returns            The final graph state with .reply, .pythonCode, etc.
 */
export async function runGraph(
  userMessage: string,
  history: ConversationMessage[] = [],
  currentCode?: string,
  preferredMode?: "agent" | "ask"
): Promise<GraphState> {
  let state = createInitialState(userMessage, history, currentCode, preferredMode);
  let steps = 0;

  while (state.currentNode !== "end" && steps < MAX_STEPS) {
    const nodeFn = NODE_MAP[state.currentNode];

    // Only once a call has actually gone out. Pausing before the run's first
    // one would delay every reply without spacing anything — and in forced mode
    // the router answers from `preferredMode` without calling the provider.
    if (state.providerCalls > 0 && NODE_DELAY_MS > 0) {
      await sleep(NODE_DELAY_MS);
    }

    if (!nodeFn) {
      // Unknown node — this is a bug in the graph definition
      state.error = `Unknown node: "${state.currentNode}"`;
      state.errorKind = "internal";
      state.currentNode = "end";
      break;
    }

    state = await nodeFn(state);
    steps++;

    // A node that failed has already set currentNode to "end"; leave `reply`
    // unset. Promoting the failure to a reply would dress it up as agent
    // output, and the chat panel would label it with the agent that failed —
    // the API surfaces it as an error instead.
    if (state.error) break;
  }

  if (state.currentNode !== "end" && steps >= MAX_STEPS) {
    state.error = `Graph exceeded MAX_STEPS (${MAX_STEPS}) without reaching "end"`;
    state.errorKind = "internal";
    state.currentNode = "end";
  }

  return state;
}
