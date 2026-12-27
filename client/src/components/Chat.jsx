import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';

export default function Chat({ matchId, messages, token, onSent }) {
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const list = useRef(null);
  useEffect(() => { if (list.current) list.current.scrollTop = list.current.scrollHeight; }, [messages]);

  async function send(e) {
    e.preventDefault();
    if (!text.trim()) return;
    setSending(true);
    setError('');
    try {
      const data = await api(`/api/matches/${matchId}/chat`, { token, body: { text } });
      onSent(data.message);
      setText('');
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  }

  return (
    <section aria-labelledby="chat-title" className="card flex flex-col">
      <h2 id="chat-title" className="font-bold">Fan chat</h2>
      <ul ref={list} aria-live="polite" tabIndex={0} aria-label="Chat messages" className="my-2 h-64 space-y-2 overflow-y-auto text-sm">
        {messages === null && <li className="text-slate-400">Loading…</li>}
        {messages?.length === 0 && <li className="text-slate-400">No messages yet. Say hello!</li>}
        {/* React escapes text, so user input can never run as HTML. */}
        {messages?.map((m) => <li key={m.id} className="break-words"><strong className="text-green-400">{m.name}</strong> {m.text}</li>)}
      </ul>
      {token ? (
        <form onSubmit={send} className="flex gap-2">
          <label htmlFor="chat-text" className="sr-only">Message</label>
          <input id="chat-text" className="field" value={text} maxLength={280} placeholder="Say something…" onChange={(e) => setText(e.target.value)} />
          <button className="btn" disabled={sending}>Send</button>
        </form>
      ) : <p className="text-sm text-slate-300"><a href="#/login" className="text-green-400 underline">Log in</a> to join the chat.</p>}
      <p role="alert" className="mt-1 text-sm text-red-300">{error}</p>
    </section>
  );
}
