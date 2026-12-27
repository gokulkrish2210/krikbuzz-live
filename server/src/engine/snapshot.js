// Everything the dashboard needs, read from the database.
import { prisma } from '../db.js';
import { config } from '../config.js';
import { buildScorecard } from './stats.js';
import { oversText, runRate } from './rules.js';
import { ballMessage } from '../realtime/serialize.js';

const cache = new Map();

export async function getSnapshot(matchId) {
  const match = await prisma.match.findUnique({ where: { id: matchId } });
  if (!match) return null;
  const key = `${match.lastSeq}:${match.currentCycleId}`;
  const hit = cache.get(matchId);
  // Commentary is added after the ball, so entries also expire after one second.
  if (hit && hit.key === key && Date.now() - hit.at < 1000) return hit.value;
  const value = buildSnapshot(matchId);
  cache.set(matchId, { key, at: Date.now(), value });
  value.catch(() => cache.delete(matchId));
  return value;
}

export const clearSnapshotCache = () => cache.clear();

function buildSnapshot(matchId) {
  return prisma.$transaction(async (tx) => {
    const match = await tx.match.findUnique({ where: { id: matchId } });
    if (!match) return null;
    const cycle = await tx.matchCycle.findUnique({
      where: { id: match.currentCycleId },
      include: { innings: { orderBy: { number: 'asc' }, include: { balls: { orderBy: { seq: 'asc' } } } } },
    });
    const players = await tx.player.findMany({ where: { matchId } });
    const names = new Map(players.map((p) => [p.id, p.name]));
    const nameOf = (id) => names.get(id);

    const card = (i) => ({
      id: i.id, number: i.number, battingTeam: i.battingTeam, bowlingTeam: i.bowlingTeam,
      runs: i.runs, wickets: i.wickets, legalBalls: i.legalBalls, overs: oversText(i.legalBalls),
      runRate: runRate(i.runs, i.legalBalls), completed: i.completed,
      ...buildScorecard(i.balls, nameOf),
    });
    const current = cycle.innings.find((i) => i.number === cycle.inningsNo);
    const previous = cycle.innings.find((i) => i.number < cycle.inningsNo);
    const innings = card(current);
    const person = (id) => innings.batters.find((b) => b.id === id)
      ?? { id, name: nameOf(id), runs: 0, balls: 0, fours: 0, sixes: 0, out: false };
    const live = !current.completed;

    const nextOver = current.oversStarted + 1;
    const predictionWindow = live && nextOver <= config.oversPerInnings
      ? { open: true, innings: current.number, over: nextOver }
      : { open: false };

    return {
      id: match.id, name: match.name, teamA: match.teamA, teamB: match.teamB,
      status: cycle.status, cycle: cycle.number, result: cycle.result,
      lastSeq: match.lastSeq, oversPerInnings: config.oversPerInnings, target: current.target,
      innings,
      previousInnings: previous ? card(previous) : null,
      batting: live ? [person(current.strikerId), person(current.nonStrikerId)] : [],
      strikerId: live ? current.strikerId : null,
      bowler: live
        ? innings.bowlers.find((b) => b.id === current.bowlerId)
          ?? { id: current.bowlerId, name: nameOf(current.bowlerId), overs: '0.0', runs: 0, wickets: 0, economy: 0 }
        : null,
      recentBalls: current.balls.slice(-30).reverse().map((b) => ({
        ...ballMessage(b), striker: nameOf(b.strikerId), bowlerName: nameOf(b.bowlerId),
      })),
      predictionWindow,
    };
  }, { isolationLevel: 'RepeatableRead' }); // one consistent picture, even while balls arrive
}

export async function lastCompletedOver(inningsId, legalBalls) {
  const over = Math.floor(legalBalls / 6);
  if (!over) return [];
  return prisma.ball.findMany({ where: { inningsId, over }, orderBy: { seq: 'asc' } });
}
