export default function Leaderboard({ rows, user }) {
  return (
    <section aria-labelledby="board-title" className="card">
      <h2 id="board-title" className="font-bold">Leaderboard</h2>
      {rows === null ? <p className="mt-2 text-sm text-slate-400">Loading…</p>
        : rows.length === 0 ? <p className="mt-2 text-sm text-slate-400">No points yet. Predict an over to get on the board.</p>
          : (
            <ol className="mt-2 space-y-1">
              {rows.map((r) => (
                <li key={r.userId} className={`flex justify-between rounded-lg px-2 py-1.5 text-sm ${r.userId === user?.id ? 'bg-green-500/20' : ''}`}>
                  <span className="truncate">{r.rank}. {r.name}</span>
                  <span className="font-bold tabular-nums">{r.points} pts</span>
                </li>
              ))}
            </ol>
          )}
    </section>
  );
}
