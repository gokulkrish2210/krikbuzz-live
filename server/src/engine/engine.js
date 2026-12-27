// The match engine. Each "tick" bowls one delivery inside ONE database transaction:
// lock match -> take next seq -> save ball -> update innings -> score predictions.
// Only after the transaction commits do we broadcast.
import { prisma } from '../db.js';
import { config } from '../config.js';
import { TEAMS } from './teams.js';
import { BOWLERS, applyDelivery, randomOutcome, rotateStrike, pointsFor, totalRuns, runRate } from './rules.js';

export const MATCH_ID = 'demo';

// A row lock: the ticker and prediction requests take turns on the same match.
export const lockMatch = (tx, matchId) => tx.$queryRaw`SELECT id FROM "Match" WHERE id = ${matchId} FOR UPDATE`;

export async function ensureMatch(matchId = MATCH_ID) {
  const [a, b] = TEAMS;
  await prisma.match.createMany({
    data: [{ id: matchId, name: 'Krikbuzz Demo T20', teamA: a.name, teamB: b.name }],
    skipDuplicates: true,
  });
  await prisma.player.createMany({
    data: TEAMS.flatMap((t) => t.players.map((name, order) => ({ matchId, team: t.name, name, order }))),
    skipDuplicates: true,
  });
  await prisma.$transaction(async (tx) => {
    await lockMatch(tx, matchId);
    const match = await tx.match.findUnique({ where: { id: matchId } });
    if (!match.currentCycleId) await startCycle(tx, match);
  });
}

async function createInnings(tx, match, cycleId, number, battingTeam, target = null) {
  const bowlingTeam = battingTeam === match.teamA ? match.teamB : match.teamA;
  const [batting, bowling] = await Promise.all(
    [battingTeam, bowlingTeam].map((team) =>
      tx.player.findMany({ where: { matchId: match.id, team }, orderBy: { order: 'asc' } })),
  );
  return tx.innings.create({
    data: {
      cycleId, number, battingTeam, bowlingTeam, target,
      strikerId: batting[0].id, nonStrikerId: batting[1].id, bowlerId: bowling[BOWLERS[0]].id,
    },
  });
}

async function startCycle(tx, match) {
  const last = await tx.matchCycle.findFirst({ where: { matchId: match.id }, orderBy: { number: 'desc' } });
  const number = (last?.number ?? 0) + 1;
  const cycle = await tx.matchCycle.create({ data: { matchId: match.id, number, breakTicks: config.breakTicks } });
  await createInnings(tx, match, cycle.id, 1, number % 2 ? match.teamA : match.teamB);
  await tx.match.update({ where: { id: match.id }, data: { currentCycleId: cycle.id } });
}

function resultText(first, second) {
  if (second.runs >= second.target) return `${second.battingTeam} won by ${10 - second.wickets} wickets`;
  if (second.runs === first.runs) return 'Match tied';
  return `${first.battingTeam} won by ${first.runs - second.runs} runs`;
}

async function scoreOver(tx, matchId, inningsId, over) {
  const balls = await tx.ball.findMany({ where: { inningsId, over } });
  const actualRuns = balls.reduce((sum, b) => sum + totalRuns(b), 0);
  const predictions = await tx.prediction.findMany({ where: { inningsId, over } });
  if (!predictions.length) return false;
  await tx.predictionScore.createMany({
    data: predictions.map((p) => ({
      predictionId: p.id, userId: p.userId, matchId, actualRuns, points: pointsFor(p.bucket, actualRuns),
    })),
    skipDuplicates: true, // predictionId is unique, so double scoring is impossible
  });
  return true;
}

// Bowl one delivery (or wait out an innings/match break).
export async function tick(matchId = MATCH_ID, forced = null) {
  return prisma.$transaction(async (tx) => {
    await lockMatch(tx, matchId);
    const match = await tx.match.findUnique({ where: { id: matchId } });
    const cycle = await tx.matchCycle.findUnique({ where: { id: match.currentCycleId } });

    if (cycle.breakTicks > 0 && !forced) {
      await tx.matchCycle.update({ where: { id: cycle.id }, data: { breakTicks: { decrement: 1 } } });
      return { type: 'break' };
    }
    if (cycle.status === 'COMPLETED') {
      await startCycle(tx, match);
      return { type: 'new_cycle' };
    }

    const innings = await tx.innings.findUnique({
      where: { cycleId_number: { cycleId: cycle.id, number: cycle.inningsNo } },
    });
    const outcome = forced || randomOutcome();
    const { ball, next, overComplete, isWicket } = applyDelivery(innings, outcome, { overs: config.oversPerInnings });

    // Who faces the next ball?
    const batting = await tx.player.findMany({ where: { matchId, team: innings.battingTeam }, orderBy: { order: 'asc' } });
    const bowling = await tx.player.findMany({ where: { matchId, team: innings.bowlingTeam }, orderBy: { order: 'asc' } });
    const newBatter = isWicket && next.wickets < 10 ? batting[next.wickets + 1].id : null;
    const striker = newBatter ?? innings.strikerId;
    const [strikerId, nonStrikerId] = rotateStrike(striker, innings.nonStrikerId, ball.runsBat, overComplete);
    const bowlerId = overComplete
      ? bowling[BOWLERS[(next.legalBalls / 6) % BOWLERS.length]].id
      : innings.bowlerId;

    // Sequence number: incremented in the same transaction as the insert, so no gaps.
    const { lastSeq } = await tx.match.update({ where: { id: matchId }, data: { lastSeq: { increment: 1 } } });
    const saved = await tx.ball.create({ data: { ...ball, seq: lastSeq, matchId, inningsId: innings.id } });
    await tx.innings.update({ where: { id: innings.id }, data: { ...next, strikerId, nonStrikerId, bowlerId } });

    let scored = false;
    if (overComplete || next.completed) scored = await scoreOver(tx, matchId, innings.id, ball.over);

    if (next.completed) {
      if (innings.number === 1) {
        await createInnings(tx, match, cycle.id, 2, innings.bowlingTeam, next.runs + 1);
        await tx.matchCycle.update({ where: { id: cycle.id }, data: { inningsNo: 2, breakTicks: config.breakTicks } });
      } else {
        const first = await tx.innings.findUnique({ where: { cycleId_number: { cycleId: cycle.id, number: 1 } } });
        const result = resultText(first, { ...innings, ...next });
        await tx.matchCycle.update({
          where: { id: cycle.id },
          data: { status: 'COMPLETED', result, endedAt: new Date(), breakTicks: config.breakTicks },
        });
      }
    }

    const byId = new Map([...batting, ...bowling].map((p) => [p.id, p.name]));
    return {
      type: 'ball',
      scored,
      ball: saved,
      names: { striker: byId.get(saved.strikerId), bowler: byId.get(saved.bowlerId) },
      score: {
        team: innings.battingTeam, innings: innings.number, runs: next.runs, wickets: next.wickets,
        legalBalls: next.legalBalls, runRate: runRate(next.runs, next.legalBalls),
      },
    };
  }, { timeout: 10000, maxWait: 10000 });
}
