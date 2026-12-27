import http from 'node:http';
import request from 'supertest';
import { WebSocket } from 'ws';
import { createApp } from '../src/app.js';
import { prisma } from '../src/db.js';
import { seedAdmin } from '../src/auth.js';
import { ensureMatch } from '../src/engine/engine.js';
import { createHub } from '../src/realtime/hub.js';
import { commentaryIdle } from '../src/ai/commentary.js';
import { clearSnapshotCache } from '../src/engine/snapshot.js';

export async function resetDb() {
  if (!process.env.DATABASE_URL.includes('test')) throw new Error('Refusing to wipe a non-test database');
  await commentaryIdle();
  await prisma.$executeRawUnsafe('TRUNCATE "User","Match","MatchCycle","Innings","Player","Ball","Prediction","PredictionScore","ChatMessage","ChatAttempt" RESTART IDENTITY CASCADE');
  await ensureMatch();
  clearSnapshotCache();
}

export const app = createApp();
export const api = () => request(app);
let counter = 0;

export async function newFan(name = 'Test Fan') {
  counter += 1;
  const res = await api().post('/api/auth/signup').send({ email: `fan${counter}_${Date.now()}@test.dev`, password: 'password123', name });
  return { token: res.body.token, user: res.body.user, auth: { Authorization: `Bearer ${res.body.token}` } };
}

export async function newAdmin() {
  await seedAdmin({ email: 'admin@test.dev', password: 'a-long-admin-password' });
  const res = await api().post('/api/auth/login').send({ email: 'admin@test.dev', password: 'a-long-admin-password' });
  return { auth: { Authorization: `Bearer ${res.body.token}` }, user: res.body.user };
}

export async function startServer() {
  const server = http.createServer(app);
  const hub = createHub(server);
  await new Promise((r) => server.listen(0, r));
  const url = `ws://127.0.0.1:${server.address().port}/ws`;
  return { url, stop: async () => { hub.close(); await new Promise((r) => server.close(r)); } };
}

// Opens a socket and records every message.
export function connect(url) {
  const ws = new WebSocket(url);
  const messages = [];
  const waiters = [];
  ws.on('message', (data) => {
    const message = { ...JSON.parse(data), receivedAt: Date.now() };
    messages.push(message);
    waiters.forEach((w) => w());
  });
  const until = (predicate) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout waiting for socket messages')), 10000);
    const check = () => { if (predicate(messages)) { clearTimeout(timer); resolve(messages); } };
    waiters.push(check);
    check();
  });
  return {
    ws, messages, until,
    balls: () => messages.filter((m) => m.type === 'ball'),
    ready: () => until((m) => m.some((x) => x.type === 'ready')),
  };
}
