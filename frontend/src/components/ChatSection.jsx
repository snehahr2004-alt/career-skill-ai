import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { AlertCircle, Bot, Loader2, Send, Trash2, User } from 'lucide-react';
import { toast } from 'sonner';
import { clearChatHistoryApi, sendChatMessageApi } from '../lib/api';

const SUGGESTED_QUESTIONS = [
  'Which career path should I focus on?',
  'What skills should I improve first?',
  'Which courses do you recommend?',
  'How should I prepare for interviews?',
];

export function ChatSection({ profile, profileId, initialHistory }) {
  const greeting = `Hi ${
    profile.name || 'there'
  }! I can help you explore your career recommendations, skill gaps, courses, jobs, and interview preparation.`;

  const [messages, setMessages] = useState(() => {
    const base = [{ role: 'assistant', message: greeting }];
    if (Array.isArray(initialHistory)) {
      for (const entry of initialHistory) {
        if (
          entry &&
          (entry.role === 'user' || entry.role === 'assistant') &&
          typeof entry.message === 'string'
        ) {
          base.push({ role: entry.role, message: entry.message });
        }
      }
    }
    return base;
  });
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [historyStatus, setHistoryStatus] = useState({ msg: '', isError: false });
  const listRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages]);

  const sendMessage = async (rawQuestion) => {
    const question = rawQuestion.trim();
    if (!question || sending) return;

    setErrorMsg('');
    setMessages((prev) => [...prev, { role: 'user', message: question }]);
    setInput('');
    setSending(true);

    try {
      const data = await sendChatMessageApi(profileId, question);
      setMessages((prev) => [...prev, { role: 'assistant', message: data.reply }]);
    } catch (error) {
      setErrorMsg(
        error instanceof Error
          ? error.message
          : 'Unable to connect to the chatbot. Please try again.'
      );
    } finally {
      setSending(false);
      inputRef.current?.focus();
    }
  };

  const handleClear = async () => {
    if (sending || clearing) return;
    if (!window.confirm('Clear all saved chat history for this profile?')) return;

    setClearing(true);
    setHistoryStatus({ msg: 'Clearing chat history…', isError: false });
    try {
      const data = await clearChatHistoryApi(profileId);
      setMessages([{ role: 'assistant', message: greeting }]);
      setHistoryStatus({ msg: data.message || 'Chat history cleared.', isError: false });
      toast.success(data.message || 'Chat history cleared.');
    } catch (error) {
      const msg =
        error instanceof Error
          ? error.message
          : 'Could not clear chat history. Please try again.';
      setHistoryStatus({ msg, isError: true });
      toast.error(msg);
    } finally {
      setClearing(false);
    }
  };

  return (
    <section
      id="career-chat"
      aria-labelledby="career-chat-heading"
      className="chat-section surface-card rounded-2xl p-6 space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <span className="font-mono-num text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--accent-text)]">
            AI advisor
          </span>
          <h2
            id="career-chat-heading"
            className="mt-1 font-display text-2xl font-bold text-[var(--ink)]"
          >
            Career Guidance Chatbot
          </h2>
          <p className="mt-0.5 text-sm text-[var(--ink-muted)]">
            Ask for guidance grounded in your profile and career analysis.
          </p>
        </div>

        <button
          type="button"
          disabled={sending || clearing}
          onClick={handleClear}
          className="btn-danger self-start sm:self-center"
        >
          <Trash2 className="h-3.5 w-3.5" />
          Clear Chat History
        </button>
      </div>

      {historyStatus.msg && (
        <p
          role="status"
          aria-live="polite"
          className={`text-xs ${
            historyStatus.isError ? 'text-[var(--danger)]' : 'text-[var(--ink-muted)]'
          }`}
        >
          {historyStatus.msg}
        </p>
      )}

      <div
        ref={listRef}
        role="log"
        aria-live="polite"
        className="max-h-[420px] min-h-[240px] overflow-y-auto space-y-3 rounded-xl border border-[var(--border)] bg-[var(--bg-subtle)] p-4"
      >
        {messages.map((entry, idx) => {
          const isUser = entry.role === 'user';
          return (
            <motion.div
              key={idx}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className={`flex items-start gap-2.5 ${isUser ? 'flex-row-reverse' : 'flex-row'}`}
            >
              <span
                aria-hidden="true"
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border ${
                  isUser
                    ? 'border-transparent bg-[var(--accent)] text-[var(--ink-on-accent)]'
                    : 'border-[var(--border)] bg-[var(--bg-surface)] text-[var(--accent)]'
                }`}
              >
                {isUser ? <User className="h-3.5 w-3.5" /> : <Bot className="h-3.5 w-3.5" />}
              </span>
              <div
                className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap ${
                  isUser
                    ? 'rounded-tr-sm bg-[var(--accent)] text-[var(--ink-on-accent)]'
                    : 'rounded-tl-sm border border-[var(--border)] bg-[var(--bg-surface)] text-[var(--ink-secondary)]'
                }`}
              >
                {entry.message}
              </div>
            </motion.div>
          );
        })}

        {sending && (
          <div className="flex items-center gap-2 text-xs text-[var(--ink-muted)] pl-9">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent)]" />
            Thinking…
          </div>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {SUGGESTED_QUESTIONS.map((q) => (
          <button
            key={q}
            type="button"
            disabled={sending}
            onClick={() => sendMessage(q)}
            className="rounded-full border border-[var(--border)] bg-[var(--bg-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--ink-secondary)] transition-colors hover:border-[var(--accent)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent-text)] disabled:opacity-50 cursor-pointer"
          >
            {q}
          </button>
        ))}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendMessage(input);
        }}
        className="flex flex-col sm:flex-row gap-2.5"
      >
        <input
          ref={inputRef}
          type="text"
          maxLength={1000}
          required
          disabled={sending || clearing}
          placeholder="Ask about careers, skills, courses, jobs…"
          aria-label="Your career question"
          className="control-input flex-1"
          value={input}
          onChange={(e) => setInput(e.target.value)}
        />
        <button
          type="submit"
          disabled={sending || clearing || !input.trim()}
          className="btn-primary px-5 shrink-0"
        >
          {sending ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Sending…
            </>
          ) : (
            <>
              <Send className="h-4 w-4" />
              Send
            </>
          )}
        </button>
      </form>

      {errorMsg && (
        <p role="alert" className="flex items-center gap-1.5 text-xs text-[var(--danger)]">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          {errorMsg}
        </p>
      )}
    </section>
  );
}
