import { describe, expect, it } from 'vitest';
import { applyDelivery, oversText, pointsFor, rotateStrike, runRate, bucketOf } from '../src/engine/rules.js';
import { buildScorecard } from '../src/engine/stats.js';

const start = { runs: 0, wickets: 0, legalBalls: 0, strikerId: 1, nonStrikerId: 2, bowlerId: 7, target: null };
const play = (innings, outcome) => applyDelivery(innings, outcome, { overs: 20 });

describe('legal and illegal deliveries', () => {
  it('a legal delivery counts towards the over', () => {
    const { ball, next } = play(start, { runs: 2 });
    expect([ball.legal, next.legalBalls, next.runs]).toEqual([true, 1, 2]);
  });
  it('a wide adds a run but not a ball', () => {
    const { ball, next } = play(start, { runs: 0, extraType: 'wide' });
    expect([ball.legal, next.legalBalls, next.runs]).toEqual([false, 0, 1]);
  });
  it('a no-ball adds the extra plus runs off the bat and cannot take a wicket', () => {
    const { next, isWicket } = play(start, { runs: 4, extraType: 'noball', wicket: true });
    expect([next.legalBalls, next.runs, isWicket]).toEqual([0, 5, false]);
  });
  it('completes the over on the sixth LEGAL ball', () => {
    expect(play({ ...start, legalBalls: 5 }, { runs: 0, extraType: 'wide' }).overComplete).toBe(false);
    expect(play({ ...start, legalBalls: 5 }, { runs: 0 }).overComplete).toBe(true);
  });
  it('ends the innings on all out, overs finished, or target reached', () => {
    expect(play({ ...start, wickets: 9 }, { runs: 0, wicket: true }).next.completed).toBe(true);
    expect(play({ ...start, legalBalls: 119 }, { runs: 0 }).next.completed).toBe(true);
    expect(play({ ...start, runs: 9, target: 10 }, { runs: 1 }).next.completed).toBe(true);
  });
});

describe('scoreboard calculations', () => {
  it('uses legal balls for overs and run rate', () => {
    expect(oversText(14)).toBe('2.2');
    expect(runRate(21, 14)).toBe(9);
    expect(runRate(1, 0)).toBe(0);
  });
  it('rotates strike', () => {
    expect(rotateStrike(1, 2, 1, false)).toEqual([2, 1]);
    expect(rotateStrike(1, 2, 0, true)).toEqual([2, 1]);
    expect(rotateStrike(1, 2, 1, true)).toEqual([1, 2]);
  });
  it('tracks batters, bowlers and partnership', () => {
    const base = { strikerId: 1, nonStrikerId: 2, bowlerId: 7, extras: 0, extraType: null, legal: true, isWicket: false };
    const card = buildScorecard([
      { ...base, runsBat: 4 },
      { ...base, runsBat: 0, extras: 1, extraType: 'wide', legal: false },
      { ...base, runsBat: 6 },
      { ...base, runsBat: 0, isWicket: true },
      { ...base, runsBat: 1, strikerId: 3 },
    ], (id) => `P${id}`);
    expect(card.batters[0]).toMatchObject({ runs: 10, balls: 3, fours: 1, sixes: 1, out: true });
    expect(card.bowlers[0]).toMatchObject({ runs: 12, wickets: 1, overs: '0.4' });
    expect(card.partnership).toEqual({ runs: 1, balls: 1 });
  });
});

describe('prediction scoring', () => {
  it('gives 10, 3 or 0 points', () => {
    expect([bucketOf(5), bucketOf(6), bucketOf(10), bucketOf(11)]).toEqual(['0-5', '6-10', '6-10', '11+']);
    expect(pointsFor('6-10', 8)).toBe(10);
    expect(pointsFor('0-5', 8)).toBe(3);
    expect(pointsFor('11+', 8)).toBe(3);
    expect(pointsFor('0-5', 14)).toBe(0);
  });
});
