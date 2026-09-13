"use client";

import { useEffect, useRef, useState } from "react";
import { LoaderCircle, MessageCircle, RefreshCw, Send, Sparkles, X } from "lucide-react";
import type { RideView } from "../types";
import { MAX_CHAT_LENGTH, type ChatFeed, type ChatRole, type ChatSuggestions } from "../chat";
import styles from "./chat.module.css";

class ChatError extends Error {
  constructor(message: string, public status: number, public retryAfter = 10) { super(message); }
}
async function request<T>(url: string, signal: AbortSignal, body?: unknown): Promise<T> {
  const response = await fetch(url, {
    method: body === undefined ? "GET" : "POST", cache: "no-store",
    signal: AbortSignal.any([signal, AbortSignal.timeout(18000)]),
    ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });
  const data = await response.json();
  if (!response.ok) throw new ChatError(data.message || "Chat is unavailable. Please try again.", response.status, Number(response.headers.get("Retry-After")) || 10);
  return data as T;
}

export default function RideChat({ ride, role }: { ride: RideView; role: ChatRole }) {
  // A different trip gets fresh state, including its draft and request identifiers.
  return ride.status === "accepted" ? <ChatPanel key={ride.id} ride={ride} role={role} /> : null;
}

function ChatPanel({ ride, role }: { ride: RideView; role: ChatRole }) {
  const [open, setOpen] = useState(false);
  const [feed, setFeed] = useState<ChatFeed | null>(null);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [pollError, setPollError] = useState("");
  const [showSuggestions, setShowSuggestions] = useState(true);
  const [suggestions, setSuggestions] = useState<ChatSuggestions | null>(null);
  const [suggestionError, setSuggestionError] = useState("");
  const [generating, setGenerating] = useState(false);
  const [revision, setRevision] = useState(0);
  const [closed, setClosed] = useState(false);
  const pending = useRef<{ id: string; text: string } | null>(null);
  const sendLock = useRef(false);
  const version = useRef(0);
  const lifetime = useRef<AbortController | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const url = `/api/rides/${ride.id}/chat`;
  const other = role === "partner" ? "Your rider" : ride.partnerName || "Your partner";
  const last = feed?.messages.at(-1);
  const latestId = last?.id;
  const active = !closed && feed?.active !== false;
  const ready = feed !== null;

  useEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!open || closed) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      if (sendLock.current) { timer = setTimeout(poll, 2000); return; }
      const current = ++version.current;
      try {
        const data = await request<ChatFeed>(url, controller.signal);
        if (!controller.signal.aborted && current === version.current) { setFeed(data); setPollError(""); if (!data.active) setClosed(true); }
      } catch (cause) {
        if (!controller.signal.aborted && current === version.current) {
          setPollError(cause instanceof ChatError ? cause.message : "Connection interrupted. Retrying chat…");
          if (cause instanceof ChatError && [401, 403, 404, 409].includes(cause.status)) setClosed(true);
        }
      } finally { if (!controller.signal.aborted) timer = setTimeout(poll, 2500); }
    }
    void poll();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [open, closed, url]);

  useEffect(() => {
    if (!open || !ready || !active || !showSuggestions) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function generate() {
      setGenerating(true); setSuggestionError(""); setSuggestions(null);
      try {
        const data = await request<ChatSuggestions>(`${url}/suggestions`, controller.signal, {});
        if (!controller.signal.aborted) setSuggestions(data);
      } catch (cause) {
        if (controller.signal.aborted) return;
        if (cause instanceof ChatError && cause.status === 429) {
          setSuggestionError("New suggestions will be ready in a moment…");
          timer = setTimeout(() => void generate(), Math.min(30, Math.max(1, cause.retryAfter)) * 1000);
        } else {
          setSuggestionError(cause instanceof ChatError ? cause.message : "Couldn’t load suggestions. Try refreshing.");
          if (cause instanceof ChatError && [401, 403, 404, 409].includes(cause.status)) setClosed(true);
        }
      } finally { if (!controller.signal.aborted) setGenerating(false); }
    }
    timer = setTimeout(() => void generate(), 400);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [open, ready, active, showSuggestions, latestId, revision, url]);

  useEffect(() => {
    const element = log.current;
    if (element && (element.scrollHeight - element.scrollTop - element.clientHeight < 160 || last?.role === role)) element.scrollTop = element.scrollHeight;
  }, [latestId, open, last?.role, role]);

  async function send() {
    const text = draft.trim();
    const controller = lifetime.current;
    if (!text || text.length > MAX_CHAT_LENGTH || sendLock.current || !active || !controller) return;
    sendLock.current = true; setSending(true); setError(""); ++version.current;
    pending.current = pending.current?.text === text ? pending.current : { id: crypto.randomUUID(), text };
    try {
      const data = await request<ChatFeed>(url, controller.signal, pending.current);
      if (!controller.signal.aborted) {
        ++version.current; setFeed(data); setDraft(""); pending.current = null; setPollError("");
        if (!data.active) setClosed(true);
        input.current?.focus();
      }
    } catch (cause) {
      if (!controller.signal.aborted) {
        setError(cause instanceof ChatError ? cause.message : "Message wasn’t confirmed. Try sending again; your draft is saved.");
        if (cause instanceof ChatError && [401, 403, 404, 409].includes(cause.status)) setClosed(true);
      }
    } finally { sendLock.current = false; if (!controller.signal.aborted) setSending(false); }
  }

  return <section className={styles.chat} aria-label="Active ride chat">
    <div className={styles.header}>
      <div className={styles.identity}><span className={styles.avatar}>{other.charAt(0).toUpperCase()}</span><div><strong>{other}</strong><small>{active ? "Active ride · Private chat" : "Chat closed"}</small></div></div>
      <button type="button" className={styles.toggle} aria-expanded={open} aria-controls={`ride-chat-${ride.id}`} onClick={() => setOpen(value => !value)}><MessageCircle size={15} />{open ? "Close chat" : `Chat with ${role === "partner" ? "rider" : "partner"}`}</button>
    </div>
    {open && <div id={`ride-chat-${ride.id}`}>
      <div className={styles.messages} role="log" aria-label="Ride messages" aria-live="polite" aria-relevant="additions" ref={log}>
        {!feed ? <p className={styles.empty}>Loading your conversation…</p> : !feed.messages.length ? <div className={styles.empty}><MessageCircle size={26} strokeWidth={1.3} /><strong>A smoother pickup starts here</strong><span>Say hello or choose a reply below.</span></div> : feed.messages.map(message => <div key={message.id} className={styles.messageRow} data-own={message.role === role}><div className={styles.bubble}><p dir="auto">{message.text}</p><time dateTime={message.createdAt}>{new Date(message.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</time></div></div>)}
      </div>
      {pollError && <p role="status" className={styles.error}>{pollError}</p>}
      {active && showSuggestions && <div className={styles.suggestions}>
        <div className={styles.suggestionHeading}><span><Sparkles size={13} />{suggestions?.source === "fallback" ? "QUICK REPLIES" : "AI SUGGESTIONS"}</span><button type="button" className={styles.iconButton} aria-label="Hide suggestions" onClick={() => setShowSuggestions(false)}><X size={14} /></button></div>
        {generating || !ready ? <p className={styles.generating} role="status"><LoaderCircle size={14} className={styles.spin} />Finding the right words…</p> : <>
          {suggestionError && <p className={styles.hint} role="status">{suggestionError}</p>}
          {suggestions?.source === "fallback" && <p className={styles.hint}>AI is unavailable right now. Try a quick reply.</p>}
          {suggestions?.suggestions.map(text => <button type="button" key={text} className={styles.suggestion} disabled={sending} onClick={() => { setDraft(text); setError(""); input.current?.focus(); }}>{text}</button>)}
        </>}
        <button type="button" className={styles.refresh} disabled={generating || !ready} onClick={() => { setSuggestions(null); setRevision(value => value + 1); }}><RefreshCw size={12} />Refresh suggestions</button>
      </div>}
      {active ? <form className={styles.composer} onSubmit={event => { event.preventDefault(); void send(); }}>
        {!showSuggestions && <button type="button" className={styles.showSuggestions} onClick={() => setShowSuggestions(true)}><Sparkles size={13} />Show AI suggestions</button>}
        <div className={styles.inputRow}><textarea ref={input} aria-label="Message" placeholder="Write a message…" rows={2} maxLength={MAX_CHAT_LENGTH} value={draft} disabled={sending} onChange={event => setDraft(event.target.value)} onKeyDown={event => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void send(); } }} /><button type="submit" className={styles.send} aria-label="Send message" disabled={!draft.trim() || sending || !ready}>{sending ? <LoaderCircle size={17} className={styles.spin} /> : <Send size={17} />}</button></div>
        {error && <p role="alert" className={styles.error}>{error}</p>}
        <div className={styles.composerHint}><span>Suggestions are drafts. Review before sending.</span><span>{draft.length}/{MAX_CHAT_LENGTH}</span></div>
      </form> : <p className={styles.closed}>Chat is closed. You can no longer send messages for this trip.</p>}
    </div>}
  </section>;
}
