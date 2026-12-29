/**
 * Shared Gemini client (server-only)
 *
 * One `GoogleGenerativeAI` instance for the whole process: every node used to
 * build its own per request, which re-ran key validation and threw away any
 * connection the SDK was holding.
 *
 * Also the single place where the request timeout is set. Without one, a stalled
 * provider call keeps the route open until the platform kills it, and the user
 * watches "Thinking..." until the fetch gives out.
 */

import { GoogleGenerativeAI, type RequestOptions } from "@google/generative-ai";

/** The model every node talks to. */
export const GEMINI_MODEL = "gemini-2.5-flash";

/** Routing is one short JSON answer — it should never take this long. */
export const ROUTER_TIMEOUT_MS = 10_000;

/** Answering and code generation: a long program is the worst case. */
export const AGENT_TIMEOUT_MS = 30_000;

let genAI: GoogleGenerativeAI | null = null;

/**
 * The shared client.
 * @throws if GEMINI_API_KEY is missing — nodes classify that as "internal".
 */
export function getGenAI(): GoogleGenerativeAI {
  if (!genAI) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error("GEMINI_API_KEY is not set. Add it to your .env.local file.");
    }
    genAI = new GoogleGenerativeAI(apiKey);
  }
  return genAI;
}

/** Request options for a call that must finish within `timeoutMs`. */
export function requestOptions(timeoutMs: number): RequestOptions {
  return { timeout: timeoutMs };
}
