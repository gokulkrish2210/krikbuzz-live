import { useState } from 'react';
import { api } from '../lib/api.js';

const EXAMPLES = ['Who is the top scorer?', 'What is the current run rate?', 'What happened in the last over?'];
const Speech = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);

export default function AskPanel({ matchId }) {
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function ask(q) {
    if (q.trim().length < 2) return;
    setQuestion(q); setLoading(true); setError(''); setAnswer('');
    try {
      setAnswer((await api(`/api/matches/${matchId}/ask`, { body: { question: q } })).answer);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  function listen() {
    const recognition = new Speech();
    recognition.lang = 'en-IN';
    recognition.onresult = (e) => ask(e.results[0][0].transcript);
    recognition.onerror = () => setError('Voice input did not work. Please type your question.');
    recognition.start();
  }

  return (
    <section aria-labelledby="ask-title" className="card">
      <h2 id="ask-title" className="font-bold">✦ Ask the match</h2>
      <div className="mt-2 flex flex-wrap gap-2">
        {EXAMPLES.map((q) => <button key={q} onClick={() => ask(q)} className="cursor-pointer rounded-full border border-[#33456b] px-3 py-1 text-xs hover:border-green-400">{q}</button>)}
      </div>
      <form onSubmit={(e) => { e.preventDefault(); ask(question); }} className="mt-3 flex gap-2">
        <label htmlFor="question" className="sr-only">Your question about the match</label>
        <input id="question" className="field" value={question} maxLength={200} placeholder="Ask about this match" onChange={(e) => setQuestion(e.target.value)} />
        {Speech && <button type="button" onClick={listen} aria-label="Ask by voice" className="cursor-pointer rounded-xl border border-[#33456b] px-3">🎤</button>}
        <button className="btn" disabled={loading}>Ask</button>
      </form>
      <p role="status" className="mt-3 text-sm">{loading ? 'Checking the scorebook…' : answer}</p>
      <p role="alert" className="text-sm text-red-300">{error}</p>
    </section>
  );
}
