/**
 * Graph State Machine — State Definitions
 *
 * Each run through the graph creates a fresh GraphState and mutates it
 * as it passes through nodes: Router → QuestionAgent | CodeGenAgent.
 *
 * History is not a node. Each answering agent receives `history` directly in
 * its Gemini chat session, so there is nothing to summarise on the way in.
 */

import type { AgentErrorKind } from "./errors";
import type { ConversationMessage } from "./types";

// ─── Node identifiers ─────────────────────────────────────────────────────────

export type NodeId = "router" | "question_agent" | "code_gen_agent" | "end";

// ─── Agent that was selected by the router ────────────────────────────────────

export type RoutedAgent = "question" | "code_generation";

// ─── Per-node execution status ────────────────────────────────────────────────

export type NodeStatus = "pending" | "running" | "done" | "error";

// ─── All agent names ─────────────────────────────────

export type AgentName = RoutedAgent;

// ─── The shared state object that flows through every node ───────────────────

export interface GraphState {
  /** The original user message */
  userMessage: string;

  /** Conversation history passed in from the client */
  history: ConversationMessage[];

  /** Current Python code from the editor (for code completion) */
  currentCode?: string;

  /** User's preferred mode (overrides automatic routing) */
  preferredMode?: "agent" | "ask";

  /** Which node is currently executing */
  currentNode: NodeId;

  /** Execution status per node */
  nodeStatuses: Partial<Record<NodeId, NodeStatus>>;

  /** Router output — which agent to invoke */
  routedTo?: RoutedAgent;

  /**
   * How many Gemini calls this run has made. The graph spaces out the calls to
   * stay inside the per-minute quota, and reads this to know whether there is
   * anything to space from: a router that honoured `preferredMode` answered
   * without asking the provider, so the next node is the run's first call.
   */
  providerCalls: number;

  /** Final text reply shown in the chat bubble */
  reply?: string;

  /** Store each agents' outputs */
  agentOutputs: Record<AgentName, string>;

  /**
   * Raw Python code extracted from the code-gen agent's response.
   * If present the client will call onConvertPython() → onImportJson()
   * to draw the code as Blockly blocks.
   */
  pythonCode?: string;

  /**
   * Detailed failure text for the server log. Names internals, so it is never
   * sent to the client — see `errorKind` for what the user is told.
   */
  error?: string;

  /** Sanitised classification of `error`, used to pick a user-facing message. */
  errorKind?: AgentErrorKind;
}

// ─── Factory ──────────────────────────────────────────────────────────────────

export function createInitialState(
  userMessage: string,
  history: ConversationMessage[] = [],
  currentCode?: string,
  preferredMode?: "agent" | "ask"
): GraphState {
  return {
    userMessage,
    history,
    currentCode,
    preferredMode,
    currentNode: "router",
    nodeStatuses: { router: "pending" },
    providerCalls: 0,
    agentOutputs: {
      question: "",
      code_generation: ""
    }
  };
}
