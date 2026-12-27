// Turns stored balls into a scorecard. Because everything is calculated from the
// balls table, the numbers are still right after a server restart.
import { oversText, runRate, totalRuns } from './rules.js';

export function buildScorecard(balls, nameOf) {
  const batters = new Map();
  const bowlers = new Map();
  const batter = (id) => {
    if (!batters.has(id)) batters.set(id, { id, name: nameOf(id), runs: 0, balls: 0, fours: 0, sixes: 0, out: false });
    return batters.get(id);
  };
  let partnership = { runs: 0, balls: 0 };

  for (const b of balls) {
    const s = batter(b.strikerId);
    batter(b.nonStrikerId);
    s.runs += b.runsBat;
    if (b.extraType !== 'wide') s.balls += 1;
    if (b.runsBat === 4) s.fours += 1;
    if (b.runsBat === 6) s.sixes += 1;

    if (!bowlers.has(b.bowlerId)) {
      bowlers.set(b.bowlerId, { id: b.bowlerId, name: nameOf(b.bowlerId), legalBalls: 0, runs: 0, wickets: 0 });
    }
    const bowler = bowlers.get(b.bowlerId);
    bowler.legalBalls += b.legal ? 1 : 0;
    bowler.runs += totalRuns(b);
    bowler.wickets += b.isWicket ? 1 : 0;

    partnership.runs += totalRuns(b);
    partnership.balls += b.extraType === 'wide' ? 0 : 1;
    if (b.isWicket) {
      s.out = true;
      partnership = { runs: 0, balls: 0 };
    }
  }

  return {
    batters: [...batters.values()],
    bowlers: [...bowlers.values()].map((b) => ({ ...b, overs: oversText(b.legalBalls), economy: runRate(b.runs, b.legalBalls) })),
    partnership,
  };
}
