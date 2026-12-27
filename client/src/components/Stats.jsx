function Table({ caption, head, rows }) {
  return (
    <table className="w-full text-sm tabular-nums">
      <caption className="pb-1 text-left font-bold">{caption}</caption>
      <thead className="text-xs uppercase text-slate-400">
        <tr>{head.map((h, i) => <th key={h} scope="col" className={i ? 'text-right font-medium' : 'text-left font-medium'}>{h}</th>)}</tr>
      </thead>
      <tbody>
        {rows.map(({ key, cells }) => (
          <tr key={key} className="border-t border-[#22304f]">
            {cells.map((c, i) => <td key={head[i]} className={i ? 'py-1.5 text-right' : 'py-1.5'}>{c}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function Stats({ match }) {
  const { innings, strikerId, bowler } = match;
  return (
    <section aria-label="Batters and bowlers" className="card space-y-4">
      <Table caption="Batting" head={['Batter', 'R', 'B', '4s', '6s']}
        rows={match.batting.map((b) => ({ key: b.id, cells: [`${b.name}${b.id === strikerId ? ' *' : ''}`, b.runs, b.balls, b.fours, b.sixes] }))} />
      <p className="text-sm text-slate-300">Partnership: {innings.partnership.runs} ({innings.partnership.balls})</p>
      <Table caption="Bowling" head={['Bowler', 'O', 'R', 'W', 'Econ']}
        rows={(bowler ? [bowler] : innings.bowlers).map((b) => ({ key: b.id, cells: [b.name, b.overs, b.runs, b.wickets, b.economy.toFixed(1)] }))} />
      <details>
        <summary className="cursor-pointer text-sm text-green-400">Full innings scorecard</summary>
        <div className="mt-2 space-y-3">
          <Table caption="All batters" head={['Batter', 'R', 'B']}
            rows={innings.batters.map((b) => ({ key: b.id, cells: [`${b.name}${b.out ? ' (out)' : ''}`, b.runs, b.balls] }))} />
          <Table caption="All bowlers" head={['Bowler', 'O', 'R', 'W']}
            rows={innings.bowlers.map((b) => ({ key: b.id, cells: [b.name, b.overs, b.runs, b.wickets] }))} />
        </div>
      </details>
    </section>
  );
}
