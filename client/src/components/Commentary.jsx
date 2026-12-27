export default function Commentary({ balls }) {
  return (
    <section aria-labelledby="commentary-title" className="card">
      <h2 id="commentary-title" className="font-bold">Ball-by-ball commentary</h2>
      {balls.length === 0 && <p className="mt-2 text-sm text-slate-400">No deliveries yet in this innings.</p>}
      <ol className="mt-2 max-h-96 space-y-3 overflow-y-auto" tabIndex={0} aria-label="Commentary list">
        {balls.map((b) => (
          <li key={b.seq} className="flex gap-3 text-sm">
            <span className="w-10 shrink-0 font-bold text-green-400 tabular-nums">{b.over - 1}.{b.ball}</span>
            <div>
              <p>{b.commentary || <span className="text-slate-400">Writing commentary…</span>}</p>
              {b.commentarySource && (
                <span className="text-xs text-slate-400">{b.commentarySource === 'ai' ? '✦ AI commentary' : 'Auto summary (fallback)'}</span>
              )}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
