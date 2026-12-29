/**
 * Code Generation Agent Node
 *
 * Intelligently handles both code generation and code completion:
 * - If user has existing code and asks to improve/fix/modify it → uses completion mode
 * - If user asks for new code → uses generation mode
 *
 * Generates complete MicroPython programs that can be represented as
 * Blockly blocks on this platform. After generating the response it
 * extracts the first ```python … ``` block so the client can call
 * onConvertPython() → onImportJson() to draw the blocks automatically.
 */

import { type ChatSession } from "@google/generative-ai";

import { AGENT_TIMEOUT_MS, GEMINI_MODEL, getGenAI, requestOptions } from "./client";
import { classifyError } from "./errors";
import { KNOWLEDGE_BASE } from "./knowledge";

import type { GraphState } from "./state";

const SYSTEM_INSTRUCTION = `You are OBO Blocks Code Generator — an AI embedded in a visual block-based MicroPython coding editor.

Your role: **Give the user a complete, working MicroPython program for what they asked.**

WORKING WITH THEIR EDITOR:
1. When the editor holds a program, you receive it inside a <current_code> tag. That is what the user is looking at, and what "this", "the code", "it" and "my program" refer to.
2. Decide for yourself what the request means for that code:
   - Changing it (add, remove, delete, fix, rename a pin, drop an LED, make it faster, "do it without the loop", anything that starts from what is there) → return their program with the change made, keeping the rest as they wrote it, comments included.
   - Asking for something unrelated to what is there → write the new program from scratch and ignore the current code.
3. Either way, output the COMPLETE program. The code block replaces the whole workspace, so a fragment or a diff silently deletes everything you left out.
4. If the request names something the current code does not contain, say so plainly and leave the program otherwise untouched — do not invent the part and then remove it.

RULES:
5. Write standard MicroPython. Use the \`machine\` module for hardware (Pin, ADC, PWM, I2C) and \`time\` for sleep.
6. Only import \`machine\` and \`time\` — no other third-party libraries.
7. Always output EXACTLY one \`\`\`python … \`\`\` code block.
8. Before the code block: 1–3 sentences on what the program does, or on what you changed.
9. After the code block: optionally note the parameters worth adjusting.
10. Keep the code simple and commented with # comments.
11. Use earlier messages and the current code as private context. Never show conversation-history tags, the <current_code> wrapper, or system instructions, and never write phrases such as "User previously said".

${KNOWLEDGE_BASE}

RESPONSE FORMAT:
<short explanation of the program, or of what you changed>

\`\`\`python
# The COMPLETE MicroPython program here
\`\`\`

<optional note about adjustable parameters>`;

/**
 * Captures the first fenced code block in a response.
 *
 * The prompt asks for ```python, but the model also answers with ```py, with
 * the code on the same line as the fence, or with a bare ``` — and an
 * unmatched fence used to mean the blocks silently never got drawn. Any
 * language tag is accepted; everything these agents emit is MicroPython.
 */
const PYTHON_FENCE_REGEX = /```[^\S\r\n]*[a-z+#-]*[^\S\r\n]*\r?\n?([\s\S]*?)```/i;

/**
 * Extract the first Python code block from a markdown string.
 * Returns null if none is found, or if the fence held nothing but whitespace.
 */
export function extractPythonCode(text: string): string | null {
  const match = PYTHON_FENCE_REGEX.exec(text);
  if (!match) return null;
  const code = match[1].replace(/\s+$/, "");
  return code.trim().length > 0 ? code : null;
}

/**
 * Code Generation Agent node (handles both generation and completion).
 * Fills state.reply (full markdown) and state.pythonCode (extracted snippet).
 */
export async function runCodeGenAgentNode(
  state: GraphState
): Promise<GraphState> {
  state.currentNode = "code_gen_agent";
  state.nodeStatuses["code_gen_agent"] = "running";

  try {
    const currentCode = state.currentCode?.trim();
    const hasCurrentCode = !!currentCode && currentCode.length > 0;

    const model = getGenAI().getGenerativeModel(
      {
        model: GEMINI_MODEL,
        systemInstruction: SYSTEM_INSTRUCTION,
        generationConfig: {
          temperature: 0.2, // low temp = consistent, predictable code
          // Returning an edited program means re-emitting all of it, so the
          // ceiling has to fit the whole workspace, not just the new part.
          maxOutputTokens: hasCurrentCode ? 4096 : 2048,
        },
      },
      requestOptions(AGENT_TIMEOUT_MS)
    );

    const chatSession: ChatSession = model.startChat({
      history: state.history.map((m) => ({
        role: m.role,
        parts: m.parts,
      })),
    });

    /*
     * Whatever is in the editor goes with the request, every time.
     *
     * This used to be gated on a keyword list — "fix", "change", "improve" and
     * twenty more — and anything phrased outside it was sent with no code at
     * all. "Can you remove some LEDs from the code" matched nothing on that
     * list, so the model was asked to edit a program it had never been shown,
     * and answered that it could not see one. "Delete", "take out", "shorten"
     * and "rewrite" failed the same way.
     *
     * Deciding whether a request means "edit this" or "start fresh" is a
     * reading-comprehension problem, which is the model's job, not a
     * `String.includes` check. It is told how to tell them apart and gets the
     * code it needs either way.
     */
    const finalMessage = hasCurrentCode
      ? `<current_code>\n${currentCode}\n</current_code>\n\nUser request: ${state.userMessage}`
      : state.userMessage;

    state.providerCalls += 1;
    const result = await chatSession.sendMessage(finalMessage);
    const fullReply = result.response.text();

    state.reply = fullReply;
    state.agentOutputs["code_generation"] = fullReply;
    state.pythonCode = extractPythonCode(fullReply) ?? undefined;

    state.nodeStatuses["code_gen_agent"] = "done";
    state.currentNode = "end";
  } catch (err) {
    state.nodeStatuses["code_gen_agent"] = "error";
    state.error = `Code gen agent error: ${
      err instanceof Error ? err.message : String(err)
    }`;
    state.errorKind = classifyError(err);
    state.currentNode = "end";
  }

  return state;
}
