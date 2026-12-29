import { type ChatSession } from "@google/generative-ai";

import { AGENT_TIMEOUT_MS, GEMINI_MODEL, getGenAI, requestOptions } from "./client";

import type { ConversationMessage } from "./types";

/**
 * Fallback system instruction used only when calling chat() directly
 * (outside the graph). The graph agents each carry their own richer
 * system instructions that include the knowledge base.
 */
const SYSTEM_INSTRUCTION = `You are OBO Blocks Assistant — an AI helper embedded in a visual block-based MicroPython coding editor (Blockly). Help users understand the editor and write MicroPython code for embedded systems. Keep answers concise and helpful.`;

/**
 * Send a message to Gemini and get a text response.
 * Optionally pass conversation history for multi-turn context.
 */
export async function chat(
  message: string,
  history: ConversationMessage[] = []
): Promise<string> {
  const model = getGenAI().getGenerativeModel(
    {
      model: GEMINI_MODEL,
      systemInstruction: SYSTEM_INSTRUCTION,
    },
    requestOptions(AGENT_TIMEOUT_MS)
  );

  const chatSession: ChatSession = model.startChat({
    history: history.map((m) => ({
      role: m.role,
      parts: m.parts,
    })),
  });

  const result = await chatSession.sendMessage(message);
  const response = result.response;
  return response.text();
}
