/**
 * Request Sanitising
 *
 * Everything here guards the boundary between the chat panel and Gemini.
 * `history` arrives from the client and is handed straight to `startChat()`, so
 * one malformed entry becomes a provider 400 that the user reads as "something
 * went wrong", and an oversized one is a token bill for a turn nobody asked for.
 */

import type { ConversationMessage } from "./types";

/** A single message longer than this is not a prompt, it is a payload. */
export const MAX_MESSAGE_CHARS = 4000;

/** The editor's code is pasted into the prompt whole. */
export const MAX_CODE_CHARS = 20000;

/** Turns kept as context. The client sends the last 10; this is the ceiling. */
export const MAX_HISTORY_MESSAGES = 20;

/** Per-message cap inside the history, applied after the count cap. */
export const MAX_HISTORY_MESSAGE_CHARS = 8000;

/**
 * Keep only what Gemini will accept as history: alternating-capable turns that
 * carry a role it knows and some text to go with it. Anything else is dropped
 * rather than rejected — losing a junk entry costs the user nothing, while
 * failing the request costs them their answer.
 */
export function sanitiseHistory(history: unknown): ConversationMessage[] {
  if (!Array.isArray(history)) return [];

  const clean: ConversationMessage[] = [];

  for (const entry of history.slice(-MAX_HISTORY_MESSAGES)) {
    if (!entry || typeof entry !== "object") continue;

    const { role, parts } = entry as { role?: unknown; parts?: unknown };
    if (role !== "user" && role !== "model") continue;
    if (!Array.isArray(parts)) continue;

    const text = parts
      .map((part) =>
        part && typeof part === "object" && typeof (part as { text?: unknown }).text === "string"
          ? (part as { text: string }).text
          : ""
      )
      .join("")
      .slice(0, MAX_HISTORY_MESSAGE_CHARS);

    if (text.trim().length === 0) continue;

    clean.push({ role, parts: [{ text }] });
  }

  // Gemini rejects a history that opens on a model turn — which is exactly what
  // the count cap can leave behind when it slices mid-exchange.
  while (clean.length > 0 && clean[0].role === "model") clean.shift();

  return clean;
}

/** Clamp the editor's code to something that belongs in a prompt. */
export function sanitiseCurrentCode(currentCode: unknown): string | undefined {
  if (typeof currentCode !== "string") return undefined;
  const trimmed = currentCode.slice(0, MAX_CODE_CHARS);
  return trimmed.trim().length > 0 ? trimmed : undefined;
}

/** The only two modes the client may force; anything else routes automatically. */
export function sanitiseMode(mode: unknown): "agent" | "ask" | undefined {
  return mode === "agent" || mode === "ask" ? mode : undefined;
}
