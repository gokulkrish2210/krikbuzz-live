import { useState } from 'react';
import { api } from '../lib/api.js';

export default function AdminPanel({ matchId, token }) {
  const [note, setNote] = useState('');
  const simulate = (outcome) =>
    api(`/api/matches/${matchId}/simulate`, { token, body: { outcome } })
      .then(() => setNote(`Simulated: ${outcome}`))
      .catch((e) => setNote(e.message));
  return (
    <section aria-labelledby="admin-title" className="card border-amber-400">
      <h2 id="admin-title" className="font-bold">Admin: force a delivery</h2>
      <div className="mt-2 flex flex-wrap gap-2">
        {['random', 'single', 'four', 'six', 'wicket', 'wide', 'noball'].map((o) => (
          <button key={o} onClick={() => simulate(o)} className="btn !py-1.5 text-sm capitalize">{o}</button>
        ))}
      </div>
      <p role="status" className="mt-2 text-sm text-slate-300">{note}</p>
    </section>
  );
}
