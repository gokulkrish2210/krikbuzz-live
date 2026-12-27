import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { prisma } from '../db.js';
import { HttpError, parse } from '../errors.js';
import { requireAdmin, requireAuth } from '../auth.js';
import { getSnapshot, lastCompletedOver } from '../engine/snapshot.js';
import { lockMatch } from '../engine/engine.js';
import { BUCKETS } from '../engine/rules.js';
import { ballMessage } from '../realtime/serialize.js';
import { publish } from '../realtime/bus.js';
import { isAllowed } from '../ai/moderation.js';
import { answerQuestion, buildFacts } from '../ai/ask.js';
import { runTick } from '../engine/runner.js';
import { config } from '../config.js';

const stripControls = (s) => s.replace(/[\u0000-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g, ' ').trim();
const chatSchema = z.object({ text: z.string().max(280).transform(stripControls).pipe(z.string().min(1)) });
const askSchema = z.object({ question: z.string().trim().min(2).max(200) });
const predictionSchema = z.object({
  innings: z.number().int().min(1).max(2),
  over: z.number().int().min(1).max(50),
  bucket: z.enum(BUCKETS),
});
const simulateSchema = z.object({
  count: z.number().int().min(1).max(12).default(1),
  outcome: z.enum(['random', 'dot', 'single', 'four', 'six', 'wicket', 'wide', 'noball']).default('random'),
});

async function findMatch(id) {
  const match = await prisma.match.findUnique({ where: { id } });
  if (!match) throw new HttpError(404, 'Match not found');
  return match;
}

export async function getLeaderboard(matchId) {
  const rows = await prisma.predictionScore.groupBy({
    by: ['userId'], where: { matchId }, _sum: { points: true }, _count: { _all: true },
    orderBy: [{ _sum: { points: 'desc' } }, { userId: 'asc' }], take: 20,
  });
  const users = await prisma.user.findMany({ where: { id: { in: rows.map((r) => r.userId) } }, select: { id: true, name: true } });
  const names = new Map(users.map((u) => [u.id, u.name]));
  return rows.map((r, i) => ({
    rank: i + 1, userId: r.userId, name: names.get(r.userId), points: r._sum.points, predictions: r._count._all,
  }));
}

// Rolling window: count this user's attempts in the last 10 seconds.
async function takeChatSlot(userId) {
  await prisma.$transaction(async (tx) => {
    // Lock per user so parallel requests cannot all slip through.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${userId}))`;
    const since = new Date(Date.now() - 10000);
    await tx.chatAttempt.deleteMany({ where: { userId, createdAt: { lte: since } } });
    if ((await tx.chatAttempt.count({ where: { userId } })) >= 5) {
      throw new HttpError(429, 'Slow down: 5 messages per 10 seconds');
    }
    await tx.chatAttempt.create({ data: { userId, createdAt: new Date() } });
  });
}

const chatView = (m) => ({ id: m.id, text: m.text, userId: m.userId, name: m.user.name, createdAt: m.createdAt });

export function matchRoutes() {
  const router = Router();

  router.get('/', async (_req, res) => {
    const matches = await prisma.match.findMany({ orderBy: { id: 'asc' } });
    res.json({ matches: await Promise.all(matches.map((m) => getSnapshot(m.id))) });
  });

  router.get('/:id', async (req, res) => {
    const snapshot = await getSnapshot(req.params.id);
    if (!snapshot) throw new HttpError(404, 'Match not found');
    res.json({ match: snapshot });
  });

  // Returns EVERY ball after `since`. Read and written in pages so memory stays small.
  router.get('/:id/balls', async (req, res) => {
    const since = req.query.since ?? '0';
    if (!/^\d{1,9}$/.test(since)) throw new HttpError(400, 'since must be a non-negative integer');
    const match = await findMatch(req.params.id);
    res.type('application/json');
    res.write('{"balls":[');
    let cursor = Number(since);
    let first = true;
    while (cursor < match.lastSeq && !res.destroyed) {
      const page = await prisma.ball.findMany({
        where: { matchId: match.id, seq: { gt: cursor, lte: match.lastSeq } },
        orderBy: { seq: 'asc' }, take: 1000,
      });
      if (!page.length) break;
      const chunk = (first ? '' : ',') + page.map((b) => JSON.stringify(ballMessage(b))).join(',');
      first = false;
      cursor = page.at(-1).seq;
      if (!res.write(chunk)) {
        await new Promise((r) => { res.once('drain', r); res.once('close', r); });
      }
    }
    res.end(']}');
  });

  router.get('/:id/leaderboard', async (req, res) => {
    await findMatch(req.params.id);
    res.json({ leaderboard: await getLeaderboard(req.params.id) });
  });

  router.post('/:id/predictions', requireAuth, async (req, res) => {
    if (req.user.role !== 'FAN') throw new HttpError(403, 'Only fans can predict');
    const data = parse(predictionSchema, req.body);
    const matchId = req.params.id;
    await findMatch(matchId);
    try {
      const prediction = await prisma.$transaction(async (tx) => {
        await lockMatch(tx, matchId); // no ball can be bowled until we finish
        const match = await tx.match.findUnique({ where: { id: matchId } });
        const innings = await tx.innings.findUnique({
          where: { cycleId_number: { cycleId: match.currentCycleId, number: data.innings } },
        });
        if (!innings || innings.completed) throw new HttpError(409, 'That innings is not open for predictions');
        if (data.over <= innings.oversStarted) throw new HttpError(409, 'Predictions are locked: that over has started');
        if (data.over !== innings.oversStarted + 1 || data.over > config.oversPerInnings) {
          throw new HttpError(409, 'You can only predict the next over');
        }
        return tx.prediction.create({ data: { userId: req.user.id, inningsId: innings.id, over: data.over, bucket: data.bucket } });
      });
      res.status(201).json({ prediction: { id: prediction.id, innings: data.innings, over: data.over, bucket: data.bucket } });
    } catch (error) {
      if (error.code === 'P2002') throw new HttpError(409, 'You already predicted this over');
      throw error;
    }
  });

  // The logged-in fan's recent predictions (with points once scored).
  router.get('/:id/predictions/mine', requireAuth, async (req, res) => {
    const rows = await prisma.prediction.findMany({
      where: { userId: req.user.id }, orderBy: { id: 'desc' }, take: 10, include: { score: true },
    });
    res.json({
      predictions: rows.map((p) => ({
        inningsId: p.inningsId, over: p.over, bucket: p.bucket,
        points: p.score?.points ?? null, actualRuns: p.score?.actualRuns ?? null,
      })),
    });
  });

  router.get('/:id/chat', async (req, res) => {
    const messages = await prisma.chatMessage.findMany({
      where: { matchId: req.params.id }, orderBy: { id: 'desc' }, take: 50, include: { user: true },
    });
    res.json({ messages: messages.reverse().map(chatView) });
  });

  router.post('/:id/chat', requireAuth, async (req, res) => {
    const { text } = parse(chatSchema, req.body);
    await findMatch(req.params.id);
    await takeChatSlot(req.user.id);
    if (!(await isAllowed(text))) throw new HttpError(422, 'Message blocked by moderation');
    const saved = await prisma.chatMessage.create({
      data: { matchId: req.params.id, userId: req.user.id, text }, include: { user: true },
    });
    await publish(req.params.id, { type: 'chat', message: chatView(saved) });
    res.status(201).json({ message: chatView(saved) });
  });

  const askLimiter = rateLimit({ windowMs: 60000, limit: 20, message: { error: 'Too many questions, wait a minute' } });
  router.post('/:id/ask', askLimiter, async (req, res) => {
    const { question } = parse(askSchema, req.body);
    const snapshot = await getSnapshot(req.params.id);
    if (!snapshot) throw new HttpError(404, 'Match not found');
    const lastOver = await lastCompletedOver(snapshot.innings.id, snapshot.innings.legalBalls);
    res.json(await answerQuestion(question, buildFacts(snapshot, lastOver)));
  });

  router.post('/:id/simulate', requireAuth, requireAdmin, async (req, res) => {
    const { count, outcome } = parse(simulateSchema, req.body);
    await findMatch(req.params.id);
    const results = [];
    for (let i = 0; i < count; i += 1) {
      const result = await runTick(req.params.id, outcome);
      results.push(result.type === 'ball' ? { type: 'ball', seq: result.ball.seq } : { type: result.type });
    }
    res.json({ results });
  });

  return router;
}
