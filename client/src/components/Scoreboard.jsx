const label = (b) => (b.wicket ? 'W' : b.extraType === 'wide' ? 'Wd' : b.extraType === 'noball' ? 'Nb' : String(b.runs));
const colour = (b) => (b.wicket ? 'bg-red-500' : b.runs >= 4 ? 'bg-green-500 text-[#04210f]' : 'bg-[#22304f]');

export default function Scoreboard({ match, balls }) {
  const { innings, previousInnings } = match;
  const need = match.target ? Math.max(0, match.target - innings.runs) : null;
  return (
    <section aria-label="Live score" className="card bg-gradient-to-br from-[#14264a] to-[#0f2a2a]">
      <div className="flex items-center justify-between text-sm text-slate-300">
        <span>{match.name} · Match {match.cycle} · Innings {innings.number}</span>
        {match.status === 'LIVE' ? (
          <span className="flex items-center gap-1.5 rounded-full bg-red-500 px-2.5 py-0.5 text-xs font-bold text-white">
            <span className="size-1.5 animate-pulse rounded-full bg-white" />LIVE
          </span>
        ) : <span className="rounded-full bg-[#22304f] px-2.5 py-0.5 text-xs">Result</span>}
      </div>
      <h1 className="mt-3 text-lg font-bold">{innings.battingTeam} <span className="font-normal text-slate-400">v {innings.bowlingTeam}</span></h1>
      <p aria-live="polite" className="text-5xl font-black tabular-nums">
        {innings.runs}<span className="text-slate-400">/{innings.wickets}</span>
        <span className="ml-3 text-base font-medium text-slate-300">({innings.overs}/{match.oversPerInnings} ov)</span>
      </p>
      <p className="mt-1 text-sm text-green-400">
        CRR {innings.runRate.toFixed(2)}{need !== null && match.status === 'LIVE' && ` · Need ${need} to win`}
      </p>
      {previousInnings && <p className="text-sm text-slate-300">{previousInnings.battingTeam} {previousInnings.runs}/{previousInnings.wickets} ({previousInnings.overs})</p>}
      {match.result && <p className="mt-2 font-bold">{match.result}</p>}
      <div className="mt-3">
        <h2 className="text-xs uppercase text-slate-400">Last six balls</h2>
        {balls.length === 0 ? <p className="text-sm text-slate-400">Waiting for the first ball…</p> : (
          <ol className="mt-1 flex gap-2">
            {balls.slice(0, 6).reverse().map((b) => (
              <li key={b.seq} className={`grid size-9 place-items-center rounded-full text-sm font-bold ${colour(b)}`}>{label(b)}</li>
            ))}
          </ol>
        )}
      </div>
    </section>
  );
}
