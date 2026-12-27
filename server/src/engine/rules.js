// Pure cricket rules: no database, no timers. Easy to test and to explain.

export const BOWLERS = [6, 7, 8, 9, 10]; // batting-order positions that bowl (0-based)

// Weighted random delivery. `random` can be replaced in tests.
export function randomOutcome(random = Math.random) {
  const table = [
    [30, { runs: 0 }], [33, { runs: 1 }], [9, { runs: 2 }], [1, { runs: 3 }],
    [11, { runs: 4 }], [5, { runs: 6 }], [5, { runs: 0, wicket: true }],
    [4, { runs: 0, extraType: 'wide' }], [2, { runs: 0, extraType: 'noball' }],
  ];
  let pick = random() * table.reduce((sum, [w]) => sum + w, 0);
  for (const [weight, outcome] of table) {
    pick -= weight;
    if (pick < 0) {
      const result = { ...outcome };
      if (result.wicket) result.wicketType = ['bowled', 'caught', 'lbw'][Math.floor(random() * 3)];
      return result;
    }
  }
  return { runs: 0 };
}

export function forcedOutcome(name) {
  return {
    dot: { runs: 0 }, single: { runs: 1 }, four: { runs: 4 }, six: { runs: 6 },
    wicket: { runs: 0, wicket: true, wicketType: 'bowled' },
    wide: { runs: 0, extraType: 'wide' }, noball: { runs: 0, extraType: 'noball' },
  }[name];
}

// Takes the innings state plus one outcome and returns the ball and the new state.
export function applyDelivery(innings, outcome, { overs }) {
  const extraType = outcome.extraType ?? null;
  const legal = extraType === null;          // wides and no-balls must be re-bowled
  const extras = extraType ? 1 : 0;
  const runsBat = extraType === 'wide' ? 0 : outcome.runs;
  const isWicket = legal && Boolean(outcome.wicket);

  const next = {
    runs: innings.runs + runsBat + extras,
    wickets: innings.wickets + (isWicket ? 1 : 0),
    legalBalls: innings.legalBalls + (legal ? 1 : 0),
    strikerId: innings.strikerId,
    nonStrikerId: innings.nonStrikerId,
    bowlerId: innings.bowlerId,
  };
  const over = Math.floor(innings.legalBalls / 6) + 1;
  next.oversStarted = over;

  const ball = {
    over, ballInOver: innings.legalBalls % 6 + (legal ? 1 : 0), legal, runsBat, extras, extraType,
    isWicket, wicketType: isWicket ? outcome.wicketType : null,
    strikerId: innings.strikerId, nonStrikerId: innings.nonStrikerId, bowlerId: innings.bowlerId,
  };
  const overComplete = legal && next.legalBalls % 6 === 0;
  const chased = innings.target != null && next.runs >= innings.target;
  next.completed = next.wickets >= 10 || next.legalBalls >= overs * 6 || chased;
  return { ball, next, overComplete, isWicket };
}

// Odd runs swap the batters; the end of an over swaps them again.
export function rotateStrike(striker, nonStriker, runsRun, overComplete) {
  let pair = [striker, nonStriker];
  if (runsRun % 2 === 1) pair = [pair[1], pair[0]];
  if (overComplete) pair = [pair[1], pair[0]];
  return pair;
}

export const bucketOf = (runs) => (runs <= 5 ? '0-5' : runs <= 10 ? '6-10' : '11+');
export const BUCKETS = ['0-5', '6-10', '11+'];

export function pointsFor(predicted, actualRuns) {
  const distance = Math.abs(BUCKETS.indexOf(predicted) - BUCKETS.indexOf(bucketOf(actualRuns)));
  return distance === 0 ? 10 : distance === 1 ? 3 : 0;
}

export const runRate = (runs, legalBalls) => (legalBalls ? Number(((runs * 6) / legalBalls).toFixed(2)) : 0);
export const oversText = (legalBalls) => `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
export const totalRuns = (ball) => ball.runsBat + ball.extras;
