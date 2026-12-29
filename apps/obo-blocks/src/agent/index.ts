// Low-level Gemini wrapper (used internally by agent nodes)
export { chat } from "./gemini";

// Graph runner — the main entry point for the chat API route
export { runGraph } from "./graph";

// Request sanitising, applied by the API route before the graph runs
export {
  sanitiseHistory,
  sanitiseCurrentCode,
  sanitiseMode,
  MAX_MESSAGE_CHARS,
  MAX_CODE_CHARS,
  MAX_HISTORY_MESSAGES,
} from "./history";

// State types
export type { GraphState, RoutedAgent, NodeId, NodeStatus } from "./state";

// API types
export type {
  ChatRequest,
  ChatResponse,
  ConversationMessage,
  MessageRole,
  AgentKind,
} from "./types";
