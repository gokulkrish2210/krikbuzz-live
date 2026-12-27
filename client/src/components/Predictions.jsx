import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api.js';

const BUCKETS = ['0-5', '6-10', '11+'];

export default function Predictions({ match, user, token }) {
  const [mine, setMine] = useState([]);
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const win = match.predictionWindow;
  const chosen = mine.find((p) => p.inningsId === match.innings.id && p.over === win.over);

  const load = useCallback(() => {
    if (!token) return setMine([]);
    api(`/api/matches/${match.id}/predictions/mine`, { token }).then((d) => setMine(d.predictions)).catch(() => {});
  }, [token, match.id]);
  useEffect(load, [load, win.over, match.innings.id]);
  useEffect(() => setMessage(''), [win.over, match.innings.id]);

  async function predict(bucket) {
    setSaving(true);
    try {
      await api(`/api/matches/${match.id}/predictions`, { token, body: { innings: win.innings, over: win.over, bucket } });
      setMessage(`Locked in ${bucket} runs.`);
      load();
    } catch (e) {
      setMessage(e.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section aria-labelledby="predict-title" className="card">
      <h2 id="predict-title" className="font-bold">Predict the next over</h2>
      {!user ? <p className="mt-2 text-sm text-slate-300"><a href="#/login" className="text-green-400 underline">Log in</a> to predict and score points.</p>
        : user.role !== 'fan' ? <p className="mt-2 text-sm text-slate-300">Admins cannot enter predictions.</p>
          : !win.open ? <p className="mt-2 text-sm text-slate-300">Predictions reopen shortly.</p>
            : (
              <>
                <p className="mt-1 text-sm text-slate-300">How many runs in over {win.over}? 10 points exact, 3 if adjacent.</p>
                <div role="group" aria-label={`Runs in over ${win.over}`} className="mt-3 grid grid-cols-3 gap-2">
                  {BUCKETS.map((b) => (
                    <button key={b} onClick={() => predict(b)} disabled={saving || Boolean(chosen)} aria-pressed={chosen?.bucket === b}
                      className="cursor-pointer rounded-xl border border-[#33456b] py-4 text-lg font-bold hover:border-green-400 disabled:cursor-default aria-pressed:border-green-400 aria-pressed:bg-green-500 aria-pressed:text-[#04210f]">
                      {b}
                    </button>
                  ))}
                </div>
              </>
            )}
      <p role="status" className="mt-2 text-sm text-green-400">{message}</p>
      {mine.length > 0 && (
        <ul className="mt-2 space-y-1 text-sm text-slate-300">
          {mine.slice(0, 4).map((p) => (
            <li key={`${p.inningsId}-${p.over}`}>
              Over {p.over}: {p.bucket} →{' '}
              {p.points !== null ? `${p.actualRuns} runs, +${p.points}` : p.inningsId === match.innings.id ? 'pending' : 'not played'}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
