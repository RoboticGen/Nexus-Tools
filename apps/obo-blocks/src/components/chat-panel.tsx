"use client";

import { isValidElement, useState, useRef, useCallback, useEffect, type ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import createModeImage from "../../assets/create.png";
import askModeImage from "../../assets/ask.png";

import { useChatAnchor, AVATAR_SIZE } from "@/hooks/use-chat-anchor";
import { useVersionHistory } from "@/hooks/use-version-history";

import { ChatAvatar, type AvatarMood } from "./chat-avatar";

import type { ConversationMessage } from "@/agent/types";

import "./chat-panel.css";

interface ChatMessage {
  id: number;
  text: string;
  sender: "user" | "bot";
  timestamp: Date;
  isJson?: boolean;
  /** Set on the bot message that owns a generated code version. */
  versionId?: number;
  /** True once the owned version has been undone. */
  discarded?: boolean;
  /** True when the message sits after the active version, so it is out of the agent's context. */
  orphaned?: boolean;
  /** Locally generated note (restore/undo); never counted as conversation. */
  isSystemNote?: boolean;
  notice?: "success" | "warning" | "info";
  userMessageId?: number; // Link to the user message that prompted this response
}

/*
 * User-facing failure text. Anything technical — node names, exception
 * messages, converter output — goes to console.error instead, so the panel
 * never reads like a stack trace.
 */
const FALLBACK_ERROR = "Something went wrong while I was working on that. Please try again.";
const BLOCKS_ERROR =
  "I wrote the code, but couldn't turn it into blocks. Try rephrasing what you'd like to build.";
const OFFLINE_ERROR = "I couldn't reach the assistant. Check your connection and try again.";

interface ChatPanelProps {
  onImportJson?: (jsonString: string) => boolean;
  /** Applies a previously generated workspace JSON (same effect as import, different notification). */
  onRestoreJson?: (jsonString: string) => boolean;
  /** Reads the workspace as it stands right now, used as a version's parent snapshot. */
  onGetWorkspaceJson?: () => string | null;
  onConvertPython?: (pythonCode: string) => Promise<string | null>;
  currentCode?: string;
}

// Keep the original kid-friendly syntax colours while recognising the common
// Python constructs the agent includes in its responses.
const PYTHON_TOKEN = /(#.*$)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|\b(\d+(?:\.\d+)?)\b|\b(for|in|if|else|elif|while|break|continue|pass|try|except|finally|raise|assert|match|case)\b|\b(def|return|lambda|yield)\b|\b(True|False|None|and|or|not|is)\b|\b(import|from|as|class|with|global|nonlocal|del)\b|\b(print|input)\b|\b(time|sleep)\b|\b([A-Za-z_]\w*)(?=\s*\()|([\[\]{}])|((?:==|!=|<=|>=|\/\/|\*\*|[+\-*\/%=<>]))|\b([A-Za-z_]\w*)\b/gm;

function highlightPython(source: string): ReactNode[] {
  const tokens: ReactNode[] = [];
  let cursor = 0;

  for (const match of source.matchAll(PYTHON_TOKEN)) {
    const index = match.index ?? 0;
    if (index > cursor) tokens.push(source.slice(cursor, index));

    const className = match[1]
      ? "python-comment"
      : match[2]
        ? "python-string"
        : match[3]
          ? "python-number"
          : match[4]
            ? "python-control"
            : match[5]
              ? "python-keyword"
              : match[6]
                ? "python-logic"
                : match[7]
                  ? "python-import"
                  : match[8]
                    ? "python-input-output"
                    : match[9]
                      ? "python-time"
                      : match[10]
                        ? "python-builtin"
                        : match[11]
                          ? "python-list"
                          : match[12]
                            ? "python-operator"
                            : "python-variable";
    tokens.push(<span className={className} key={`${index}-${match[0]}`}>{match[0]}</span>);
    cursor = index + match[0].length;
  }

  if (cursor < source.length) tokens.push(source.slice(cursor));
  return tokens;
}

function MarkdownCodeCard({ children }: { children?: ReactNode }) {
  const [copied, setCopied] = useState(false);
  const codeElement = isValidElement<{ children?: ReactNode; className?: string }>(children)
    ? children
    : null;
  const source = String(codeElement?.props.children ?? children ?? "").replace(/\n$/, "");
  const language = codeElement?.props.className?.replace("language-", "").toLowerCase() ?? "";
  // Agent-generated snippets are Python by default, even when a response
  // omits the optional Markdown language label.
  const isPython = !language || language === "python" || language === "py";

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(source);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch (error) {
      console.error("Unable to copy code:", error);
    }
  };

  return (
    <section className="chat-code-card" aria-label={isPython ? "Python code" : "Code example"}>
      <div className="chat-code-card-header">
        <span><i className="fa fa-code" aria-hidden="true" /> {isPython ? "Python Code" : "Code"}</span>
        <button className="chat-code-copy-btn" onClick={handleCopy} type="button">
          <i className={`fa ${copied ? "fa-check" : "fa-copy"}`} aria-hidden="true" />
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre><code className={isPython ? "language-python" : undefined}>{isPython ? highlightPython(source) : source}</code></pre>
    </section>
  );
}

export function ChatPanel({
  onImportJson,
  onRestoreJson,
  onGetWorkspaceJson,
  onConvertPython,
  currentCode,
}: ChatPanelProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 0,
      text: "Hi! How can I help you with your blocks?",
      sender: "bot",
      timestamp: new Date(),
    },
  ]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [conversationHistory, setConversationHistory] = useState<ConversationMessage[]>([]);
  const [isClosing, setIsClosing] = useState(false);
  const [size, setSize] = useState({ width: 350, height: 460 });
  const [isResizing, setIsResizing] = useState(false);
  const [selectedMode, setSelectedMode] = useState<"agent" | "ask">("agent");
  const [isModePickerOpen, setIsModePickerOpen] = useState(false);
  const modeControlRef = useRef<HTMLDivElement>(null);
  const [reaction, setReaction] = useState<AvatarMood | null>(null);
  const resizeStartRef = useRef({ x: 0, y: 0, width: 0, height: 0 });
  const reactionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const { activeVersionId, pushVersion, getVersion, restoreVersion, discardVersion } =
    useVersionHistory();

  // The avatar is the anchor; the panel's position is derived from it.
  const { avatarPos, isDragging, startDrag, placement, ready } = useChatAnchor(
    size.width,
    size.height
  );

  const chatRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to bottom on new messages
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  useEffect(
    () => () => {
      if (reactionTimerRef.current) clearTimeout(reactionTimerRef.current);
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    },
    []
  );

  /** Play a one-off reaction pose, then settle back to the live state. */
  const react = useCallback((mood: AvatarMood, holdMs = 2200) => {
    if (reactionTimerRef.current) clearTimeout(reactionTimerRef.current);
    setReaction(mood);
    reactionTimerRef.current = setTimeout(() => setReaction(null), holdMs);
  }, []);

  /*
   * Dismiss the mode popup on a press outside it, or on Escape.
   *
   * `pointerdown` rather than `click`: the panel's header starts a drag on
   * pointerdown, so waiting for a click would leave the popup open over a panel
   * the user is already moving. Capture phase, for the same reason — a child
   * that stops propagation cannot strand it open.
   *
   * The trigger is inside the ref, so its own press is ignored here and left to
   * the button's onClick, which toggles. Handling it twice would reopen it.
   */
  useEffect(() => {
    if (!isModePickerOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (target && modeControlRef.current?.contains(target)) return;
      setIsModePickerOpen(false);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsModePickerOpen(false);
    };

    document.addEventListener("pointerdown", handlePointerDown, true);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown, true);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isModePickerOpen]);

  // A momentary reaction wins; otherwise the pose tracks what is happening now.
  const mood: AvatarMood =
    reaction ?? (isLoading ? "thinking" : input.trim() ? "typing" : "idle");

  /** Unfold and fold the panel, letting the closing animation finish first. */
  const togglePanel = useCallback(() => {
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    if (isOpen) {
      setIsClosing(true);
      closeTimerRef.current = setTimeout(() => {
        setIsOpen(false);
        setIsClosing(false);
      }, 190);
    } else {
      setIsClosing(false);
      setIsOpen(true);
    }
  }, [isOpen]);

  const handleAvatarPointerDown = useCallback(
    (e: React.PointerEvent) => startDrag(e, togglePanel),
    [startDrag, togglePanel]
  );

  // ── Resize handlers ────────────────────────────────────────────────────────
  const MIN_W = 280;
  const MIN_H = 300;
  const MAX_W = 700;
  const MAX_H = 800;

  const handleResizeMouseDown = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setIsResizing(true);
      resizeStartRef.current = {
        x: e.clientX,
        y: e.clientY,
        width: size.width,
        height: size.height,
      };
    },
    [size]
  );

  useEffect(() => {
    if (!isResizing) return;

    const handleMouseMove = (e: MouseEvent) => {
      const { x, y, width, height } = resizeStartRef.current;
      const newW = Math.max(MIN_W, Math.min(MAX_W, width + (e.clientX - x)));
      const newH = Math.max(MIN_H, Math.min(MAX_H, height + (e.clientY - y)));
      setSize({ width: newW, height: newH });
    };

    const handleMouseUp = () => setIsResizing(false);

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    };
  }, [isResizing]);

  const handleSend = useCallback(async () => {
    const trimmed = input.trim();
    if (!trimmed) return;

    // Snapshot the state this turn branches off from. Whatever the agent
    // produces stays applied unless the user undoes it, so these are only
    // needed to make the new version undoable later.
    const parentJson = onGetWorkspaceJson?.() ?? null;
    const parentHistory = conversationHistory;

    const userMessage: ChatMessage = {
      id: Date.now(),
      text: trimmed,
      sender: "user",
      timestamp: new Date(),
    };

    setMessages((prev) => [...prev, userMessage]);
    setInput("");

    // Check if the message looks like JSON and auto-import
    const looksLikeJson = trimmed.startsWith("{") && trimmed.endsWith("}");
    if (looksLikeJson && onImportJson) {
      const success = onImportJson(trimmed);
      setTimeout(() => {
        const botMessage: ChatMessage = {
          id: Date.now() + 1,
          text: success
            ? "✓ JSON detected and imported to workspace successfully!"
            : "That doesn't look like a workspace I can open. Please check the file and try again.",
          sender: "bot",
          timestamp: new Date(),
          isSystemNote: !success,
          notice: success ? undefined : "warning",
        };
        setMessages((prev) => [...prev, botMessage]);
      }, 400);
      return;
    }

    // ── Send through the agent graph ─────────────────────────────────────────
    setIsLoading(true);
    const thinkingId = Date.now() + 1;
    setMessages((prev) => [
      ...prev,
      { id: thinkingId, text: "Thinking...", sender: "bot", timestamp: new Date() },
    ]);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: trimmed, history: conversationHistory.slice(-10), currentCode, mode: selectedMode }),
      });
      const data = await res.json();

      // Remove thinking bubble
      setMessages((prev) => prev.filter((m) => m.id !== thinkingId));

      if (data.error && !data.reply) {
        // The server already sanitised this; show it as the assistant speaking,
        // with no agent label attached — a failure is not an agent's output.
        console.error("[chat] /api/chat returned an error:", data);
        setMessages((prev) => [
          ...prev,
          {
            id: Date.now() + 2,
            text: data.error || FALLBACK_ERROR,
            sender: "bot",
            timestamp: new Date(),
            isSystemNote: true,
          },
        ]);
        react("reject", 1600);
        return;
      }

      const reply: string = data.reply || "No response generated.";
      const agentKind: string | undefined = data.agent; // "question" | "code_generation"

      // Show the text reply with a subtle agent label
      // const agentLabel =
      //   agentKind === "code_generation"
      //     ? "🛠️ Code Generation Agent"
      //     : agentKind === "code_completion"
      //     ? "🔧 Code Completion Agent"
      //     : agentKind === "question"
      //     ? "💡 Question Agent"
      //     : undefined;

      // The server only ever reports "question" or "code_generation"; this is
      // what decides whether the reply also becomes blocks.
      const isCodeGeneration = agentKind === "code_generation";

      if (isCodeGeneration && !data.pythonCode) {
        // The reply still reads fine on its own, so the panel says nothing —
        // but a code-gen turn that carried no code block is worth a log line.
        console.warn("[chat] Code generation returned no extractable Python block");
      }

      setMessages((prev) => [
        ...prev,
        {
          id: Date.now() + 2,
          text: reply,
          sender: "bot",
          timestamp: new Date(),
          userMessageId: userMessage.id,
        },
      ]);

      // This exchange joins the context immediately, for questions and code
      // generation alike. A code version snapshots it so restoring that version
      // later can rewind the context to exactly this point.
      const historyAfter: ConversationMessage[] = [
        ...parentHistory,
        { role: "user", parts: [{ text: trimmed }] },
        { role: "model", parts: [{ text: reply }] },
      ];
      setConversationHistory(historyAfter);

      // ── Code generation: auto-convert Python → blocks ──────
      if (isCodeGeneration && data.pythonCode && onConvertPython) {
        const convertingId = Date.now() + 3;
        setMessages((prev) => [
          ...prev,
          {
            id: convertingId,
            text: "Converting generated code to blocks...",
            sender: "bot",
            timestamp: new Date(),
          },
        ]);

        try {
          const jsonResult = await onConvertPython(data.pythonCode);

          setMessages((prev) => prev.filter((m) => m.id !== convertingId));

          if (jsonResult) {
            // The converter reports a failure as JSON carrying an `error`
            // field, and a workspace as JSON without one. A body that is not
            // JSON at all is a failure too: JSON.parse used to throw straight
            // past the message that tells the user, so the turn ended with the
            // "Converting..." bubble gone and nothing in its place.
            let converterError: string | null = null;
            let workspaceJson: string | null = null;

            try {
              const parsed: unknown = JSON.parse(jsonResult);
              if (parsed && typeof parsed === "object" && "error" in parsed) {
                converterError = String((parsed as { error: unknown }).error);
              } else if (!onImportJson) {
                // No importer wired up — the blocks have nowhere to go.
                converterError = "onImportJson is not available";
              } else {
                workspaceJson = jsonResult;
              }
            } catch {
              converterError = "converter returned a body that is not JSON";
            }

            if (workspaceJson && onImportJson) {
              const success = onImportJson(workspaceJson);
              const versionId = success
                ? pushVersion({
                    id: Date.now() + 5,
                    label: trimmed,
                    json: workspaceJson,
                    parentJson,
                    history: historyAfter,
                    parentHistory,
                  }).id
                : undefined;

              if (!success) {
                console.error("[chat] Importing the converted workspace failed");
              }

              setMessages((prev) => [
                ...prev,
                {
                  id: Date.now() + 4,
                  text: success
                    ? "✓ Code imported as blocks in your workspace!"
                    : BLOCKS_ERROR,
                  sender: "bot",
                  timestamp: new Date(),
                  versionId,
                  isSystemNote: !success,
                  notice: success ? undefined : "warning",
                },
              ]);
              react(success ? "result" : "reject", success ? 2200 : 1600);
            } else {
              console.error("[chat] Python → blocks conversion error:", converterError);
              setMessages((prev) => [
                ...prev,
                {
                  id: Date.now() + 4,
                  text: BLOCKS_ERROR,
                  sender: "bot",
                  timestamp: new Date(),
                  isSystemNote: true,
                },
              ]);
              react("reject", 1600);
            }
          } else {
            console.error("[chat] Python → blocks conversion returned no result");
            setMessages((prev) => [
              ...prev,
              {
                id: Date.now() + 4,
                text: BLOCKS_ERROR,
                sender: "bot",
                timestamp: new Date(),
                isSystemNote: true,
              },
            ]);
            react("reject", 1600);
          }
        } catch (convErr) {
          console.error("[chat] Python → blocks conversion failed:", convErr);
          setMessages((prev) => prev.filter((m) => m.id !== convertingId));
          setMessages((prev) => [
            ...prev,
            {
              id: Date.now() + 4,
              text: BLOCKS_ERROR,
              sender: "bot",
              timestamp: new Date(),
              isSystemNote: true,
            },
          ]);
          react("reject", 1600);
        }
      }
    } catch (err) {
      console.error("[chat] Request to /api/chat failed:", err);
      setMessages((prev) => prev.filter((m) => m.id !== thinkingId));
      setMessages((prev) => [
        ...prev,
        {
          id: Date.now() + 2,
          text: OFFLINE_ERROR,
          sender: "bot",
          timestamp: new Date(),
          isSystemNote: true,
        },
      ]);
      react("reject", 1600);
    } finally {
      setIsLoading(false);
    }
  }, [
    input,
    conversationHistory,
    currentCode,
    selectedMode,
    onImportJson,
    onConvertPython,
    onGetWorkspaceJson,
    pushVersion,
    react,
  ]);

  /** Appends a locally generated note that never enters the agent's context. */
  const appendNote = useCallback((text: string, notice: ChatMessage["notice"] = "info") => {
    setMessages((prev) => [
      ...prev,
      { id: Date.now(), text, sender: "bot", timestamp: new Date(), isSystemNote: true, notice },
    ]);
  }, []);

  /**
   * Flags every real message after `versionId`'s message as out of context.
   * Messages added afterwards start fresh, so jumping forward to a newer
   * version simply re-runs this and clears the flags it no longer needs.
   */
  const markContextUpTo = useCallback((versionId: number, includeOwner = false) => {
    setMessages((prev) => {
      const targetIndex = prev.findIndex((m) => m.versionId === versionId);
      if (targetIndex < 0) return prev;
      return prev.map((m, i) => {
        if (m.isSystemNote) return m;
        const orphaned = includeOwner ? i >= targetIndex : i > targetIndex;
        return m.orphaned === orphaned ? m : { ...m, orphaned };
      });
    });
  }, []);

  /** Make an earlier generation current again: workspace, context and all. */
  const handleRestoreVersion = useCallback(
    (versionId: number) => {
      const version = getVersion(versionId);
      if (!version) return;

      // Only move the pointer once the blocks are actually back, so a failed
      // load can't leave the panel claiming a version it never applied.
      const applied = (onRestoreJson ?? onImportJson)?.(version.json) ?? false;
      if (!applied) {
        appendNote("Could not restore that version — the workspace was left unchanged.", "warning");
        return;
      }

      restoreVersion(versionId);
      setConversationHistory(version.history);
      markContextUpTo(versionId);
      react("accept");
      appendNote(
        `Restored the blocks from **${version.timestamp.toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        })}** ("${version.label}"). Anything after it is out of context — we'll continue from here.`
      );
    },
    [getVersion, restoreVersion, onRestoreJson, onImportJson, markContextUpTo, appendNote, react]
  );

  /** Throw the current generation away and fall back to what preceded it. */
  const handleDiscardVersion = useCallback(
    (versionId: number) => {
      const version = getVersion(versionId);
      if (!version) return;

      // An empty parent means the workspace had no blocks before this version;
      // loading "{}" is what clears it back to that state.
      const applied = (onRestoreJson ?? onImportJson)?.(version.parentJson ?? "{}") ?? false;
      if (!applied) {
        appendNote("Could not revert those blocks — the workspace was left unchanged.", "warning");
        return;
      }

      setConversationHistory(version.parentHistory);
      markContextUpTo(versionId, true);
      discardVersion(versionId);
      react("reject");
      setMessages((prev) =>
        prev.map((m) => (m.versionId === versionId ? { ...m, discarded: true } : m))
      );
      appendNote("Reverted to the blocks from before that request.");
    },
    [getVersion, discardVersion, onRestoreJson, onImportJson, markContextUpTo, appendNote, react]
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === "Enter") {
        e.preventDefault();
        handleSend();
      }
    },
    [handleSend]
  );

  // Nothing is placeable until the viewport has been measured on the client.
  if (!ready) return null;

  return (
    <>
      <ChatAvatar
        mood={mood}
        isOpen={isOpen}
        isDragging={isDragging}
        size={AVATAR_SIZE}
        x={avatarPos.x}
        y={avatarPos.y}
        onPointerDown={handleAvatarPointerDown}
      />

      {(isOpen || isClosing) && (
    <div
      className={`chat-panel ${isClosing ? "is-folding" : "is-unfolding"} open-${placement.side} open-${placement.vertical}`}
      ref={chatRef}
      style={{
        left: `${placement.x}px`,
        top: `${placement.y}px`,
        width: `${size.width}px`,
        height: `${size.height}px`,
        // Aimed at the avatar, so the panel appears to unfold out of it.
        transformOrigin: `${placement.originX}px ${placement.originY}px`,
        cursor: isDragging ? "grabbing" : "default",
      }}
    >
      {/* Dragging the header moves the avatar, so the pair travels together */}
      <div
        className="chat-header"
        ref={headerRef}
        onPointerDown={startDrag}
        style={{ cursor: isDragging ? "grabbing" : "grab" }}
      >
        <div className="chat-header-left">
          <i className="fa fa-comment" aria-hidden="true" />
          <span className="chat-title">Obo Junior</span>
        </div>
        <button
          className="chat-close-btn"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            togglePanel();
          }}
          title="Close Chat"
          aria-label="Close chat"
        >
          <span className="chat-close-cross" aria-hidden="true">×</span>
        </button>
      </div>

      {/* Messages area */}
      <div className="chat-messages">
        {messages.map((msg) => {
          const version = msg.versionId !== undefined ? getVersion(msg.versionId) : null;
          const isActiveVersion = version !== null && version.id === activeVersionId;

          return (
          <div
            key={msg.id}
            className={`chat-entry${msg.orphaned ? " chat-entry-orphaned" : ""}`}
          >
            <div
              className={`chat-message ${msg.sender === "user" ? "chat-message-user" : "chat-message-bot"}`}
            >
              <div className="chat-bubble">
                {msg.sender === "bot" ? (
                  <div className={msg.notice ? `chat-notice chat-notice-${msg.notice}` : undefined}>
                    {msg.notice && (
                      <i
                        className={`fa ${msg.notice === "success" ? "fa-check" : msg.notice === "warning" ? "fa-exclamation-triangle" : "fa-info-circle"}`}
                        aria-hidden="true"
                      />
                    )}
                    <div className="chat-markdown">
                      <ReactMarkdown components={{ pre: MarkdownCodeCard }}>{msg.text}</ReactMarkdown>
                    </div>
                  </div>
                ) : (
                  <p style={{ whiteSpace: 'pre-wrap' }}>{msg.text}</p>
                )}
                <span className="chat-time">
                  {msg.timestamp.toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
              </div>
            </div>
            {msg.discarded && !version && (
              <div className="chat-version-actions">
                <span className="version-badge version-badge-discarded">↶ Reverted</span>
              </div>
            )}
            {version && (
              <div className="chat-version-actions">
                {isActiveVersion ? (
                  <>
                    <span className="version-badge">✓ In your workspace</span>
                    <button
                      className="reject-btn"
                      onClick={() => handleDiscardVersion(version.id)}
                      title="Undo these blocks and go back to what came before"
                    >
                      ✕ Undo
                    </button>
                  </>
                ) : (
                  <button
                    className="restore-btn"
                    onClick={() => handleRestoreVersion(version.id)}
                    title="Put these blocks back in the workspace and continue from here"
                  >
                    ↺ Use this version
                  </button>
                )}
              </div>
            )}
          </div>
          );
        })}
        <div ref={messagesEndRef} />
      </div>

      {/* Input area */}
      <div className="chat-input-area">
        <div className="chat-mode-control" ref={modeControlRef}>
          <button
            type="button"
            className={`chat-mode-trigger chat-mode-trigger-${selectedMode}`}
            onClick={() => setIsModePickerOpen((open) => !open)}
            aria-expanded={isModePickerOpen}
            aria-haspopup="dialog"
          >
            <i
              className={`fa ${selectedMode === "agent" ? "fa-magic" : "fa-question-circle"} chat-mode-trigger-mark`}
              aria-hidden="true"
            />
            {selectedMode === "agent" ? "Create" : "Ask"}
            <i className="fa fa-chevron-up chat-mode-trigger-chevron" aria-hidden="true" />
          </button>
          {isModePickerOpen && (
            <div className="chat-mode-popup" role="dialog" aria-label="Choose an option">
              <p className="chat-mode-popup-title">Choose an option</p>
              <div className="chat-mode-options">
                <button
                  type="button"
                  className={`chat-mode-choice chat-mode-choice-create${selectedMode === "agent" ? " is-selected" : ""}`}
                  aria-pressed={selectedMode === "agent"}
                  onClick={() => {
                    setSelectedMode("agent");
                    setIsModePickerOpen(false);
                  }}
                >
                  <img className="chat-mode-choice-image" src={createModeImage.src} alt="" aria-hidden="true" />
                  <span><strong>Create</strong><small>Let me create code for you.</small></span>
                </button>
                <button
                  type="button"
                  className={`chat-mode-choice chat-mode-choice-ask${selectedMode === "ask" ? " is-selected" : ""}`}
                  aria-pressed={selectedMode === "ask"}
                  onClick={() => {
                    setSelectedMode("ask");
                    setIsModePickerOpen(false);
                  }}
                >
                  <img className="chat-mode-choice-image" src={askModeImage.src} alt="" aria-hidden="true" />
                  <span><strong>Ask</strong><small>Ask a question about coding.</small></span>
                </button>
              </div>
            </div>
          )}
        </div>
        <div className="chat-input-shell">
          <span className="chat-input-sparkle" aria-hidden="true">✦</span>
          <textarea
            className="chat-input"
            placeholder="What shall we build today?"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            rows={1}
            wrap="off"
          />
        </div>
        <button
          className="chat-send-btn"
          onClick={handleSend}
          disabled={!input.trim() || isLoading}
          title="Send"
          aria-label="Send message"
        >
          {isLoading ? (
            <i className="fa fa-spinner fa-spin" />
          ) : (
            <>Send <i className="fa fa-paper-plane" aria-hidden="true" /></>
          )}
        </button>
      </div>

      {/* Resize handle (bottom-right corner) */}
      <div
        className="chat-resize-handle"
        onMouseDown={handleResizeMouseDown}
      />
    </div>
      )}
    </>
  );
}
