// Runs ticks on a timer and publishes the results.
// Only ONE process may run the timer: it must hold a PostgreSQL advisory lock.
import pg from 'pg';
import { prisma } from '../db.js';
import { config } from '../config.js';
import { MATCH_ID, tick } from './engine.js';
import { forcedOutcome } from './rules.js';
import { publish } from '../realtime/bus.js';
import { ballMessage } from '../realtime/serialize.js';
import { enqueueCommentary } from '../ai/commentary.js';

const LOCK_KEY = 728291;

export async function runTick(matchId = MATCH_ID, outcome = 'random') {
  const result = await tick(matchId, outcome === 'random' ? null : forcedOutcome(outcome));
  if (result.type !== 'ball') {
    await publish(matchId, { type: 'refresh' });
    return result;
  }
  const { ball, names, score, scored } = result;
  // 1) broadcast the saved ball, 2) leaderboard, 3) AI commentary in the background.
  await publish(matchId, { ...ballMessage(ball), striker: names.striker, bowlerName: names.bowler, score });
  if (scored) await publish(matchId, { type: 'leaderboard' });
  const players = await prisma.player.findMany({ where: { matchId }, select: { name: true } });
  enqueueCommentary({ ball, striker: names.striker, bowler: names.bowler }, players.map((p) => p.name));
  return result;
}

export function createRunner({ intervalMs = config.ballIntervalMs, connectionString = config.databaseUrl } = {}) {
  let client = null;
  let timer = null;
  let stopped = false;

  async function becomeLeader() {
    const candidate = new pg.Client({ connectionString, keepAlive: true });
    candidate.on('error', () => { if (client === candidate) client = null; }); // lock is lost with the connection
    try {
      await candidate.connect();
      const { rows } = await candidate.query('SELECT pg_try_advisory_lock($1) AS ok', [LOCK_KEY]);
      if (rows[0].ok) { client = candidate; return true; }
    } catch (error) {
      console.error('leader election failed', error.message);
    }
    await candidate.end().catch(() => {});
    return false;
  }

  async function loop() {
    const started = Date.now();
    try {
      if (client) await client.query('SELECT 1'); // still connected, so still leader
      if (client || (await becomeLeader())) await runTick();
    } catch (error) {
      console.error('simulator tick failed, will retry', error.message);
    }
    if (!stopped) timer = setTimeout(loop, Math.max(100, intervalMs - (Date.now() - started)));
  }

  return {
    start() { stopped = false; loop(); },
    becomeLeader,
    isLeader: () => Boolean(client),
    async stop() {
      stopped = true;
      clearTimeout(timer);
      await client?.end().catch(() => {});
      client = null;
    },
  };
}
