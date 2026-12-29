import { type NextRequest, NextResponse } from "next/server";

import { runGraph } from "@/agent";
import { classifyError, userMessageFor } from "@/agent/errors";
import {
  MAX_MESSAGE_CHARS,
  sanitiseCurrentCode,
  sanitiseHistory,
  sanitiseMode,
} from "@/agent/history";

import type { ChatRequest, ChatResponse } from "@/agent";

/**
 * Two Gemini calls run in sequence (router, then an agent), each with its own
 * timeout. This is only the outer bound — the graph's own timeouts fire first
 * and turn into something readable.
 */
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  try {
    const body: ChatRequest = await req.json();

    const message = typeof body.message === "string" ? body.message.trim() : "";

    if (message.length === 0) {
      return NextResponse.json<ChatResponse>(
        { reply: "", error: "Message is required." },
        { status: 400 }
      );
    }

    if (message.length > MAX_MESSAGE_CHARS) {
      return NextResponse.json<ChatResponse>(
        { reply: "", error: "That message is too long. Try asking for one thing at a time." },
        { status: 413 }
      );
    }

    // Run the full agent graph: Router → QuestionAgent | CodeGenAgent
    // Pass mode to override automatic routing if the user selected one
    const finalState = await runGraph(
      message,
      sanitiseHistory(body.history),
      sanitiseCurrentCode(body.currentCode),
      sanitiseMode(body.mode)
    );

    if (finalState.error && !finalState.reply && !finalState.pythonCode) {
      // `finalState.error` names internals ("Router error: fetch failed"), so it
      // stays in the server log; the client only ever sees the sanitised text.
      console.error("[/api/chat] Graph failed:", finalState.error);
      return NextResponse.json<ChatResponse>(
        { reply: "", error: userMessageFor(finalState.errorKind) },
        { status: 500 }
      );
    }

    // Code came back despite a failure further along — worth logging, but the
    // user still gets their blocks, so it is not surfaced as an error.
    if (finalState.error) {
      console.warn("[/api/chat] Recovered after:", finalState.error);
    }

    const response: ChatResponse = {
      reply: finalState.reply ?? "No response generated.",
      agent: finalState.routedTo,
      pythonCode: finalState.pythonCode,
      // Mark as fallback if error occurred but code was generated anyway
      isFallback: !!finalState.error && !!finalState.pythonCode,
    };

    return NextResponse.json<ChatResponse>(response);
  } catch (err) {
    console.error("[/api/chat] Error:", err);
    return NextResponse.json<ChatResponse>(
      { reply: "", error: userMessageFor(classifyError(err)) },
      { status: 500 }
    );
  }
}
