import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { connect, resetDb, startServer } from './helpers.js';
import { prisma } from '../src/db.js';
import { runTick } from '../src/engine/runner.js';
import { setLlm } from '../src/ai/provider.js';
import { commentaryIdle } from '../src/ai/commentary.js';

let server;
beforeAll(async () => { server = await startServer(); });
beforeEach(async () => { setLlm(null); await resetDb(); });
afterAll(async () => { await commentaryIdle(); await server.stop(); await prisma.$disconnect(); });

const seqs = (client) => client.balls().map((b) => b.seq);
const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

describe('websocket replay', () => {
  it('replays missed balls then continues live with no gaps or duplicates', async () => {
    for (let i = 0; i < 10; i += 1) await runTick('demo', 'single');
    const client = connect(`${server.url}?matchId=demo&since=4`);
    // Bowl while the replay is still running: this is the race we protect against.
    for (let i = 0; i < 8; i += 1) await runTick('demo', 'single');
    await client.until(() => client.balls().length >= 14);
    await new Promise((r) => setTimeout(r, 200));
    expect(seqs(client)).toEqual(range(5, 18));
    client.ws.close();
  });

  it('a reconnect receives exactly what it missed', async () => {
    const first = connect(`${server.url}?matchId=demo&since=0`);
    await first.ready();
    await runTick('demo', 'dot');
    await first.until(() => first.balls().length === 1);
    first.ws.close();
    for (let i = 0; i < 3; i += 1) await runTick('demo', 'dot');
    const second = connect(`${server.url}?matchId=demo&since=1`);
    await second.ready();
    expect(seqs(second)).toEqual([2, 3, 4]);
    second.ws.close();
  });

  it('a slow AI provider does not delay the ball, and commentary arrives separately', async () => {
    let release;
    setLlm(() => new Promise((r) => { release = r; }));
    const client = connect(`${server.url}?matchId=demo`);
    await client.ready();
    await runTick('demo', 'dot');
    await client.until(() => client.balls().length === 1);
    expect(client.messages.some((m) => m.type === 'commentary')).toBe(false);
    await new Promise((r) => setTimeout(r, 50));
    release('A tidy dot ball.');
    await client.until((m) => m.some((x) => x.type === 'commentary' && x.forSeq === 1));
    client.ws.close();
  });

  it('serves 50 concurrent clients in under one second', async () => {
    const clients = Array.from({ length: 50 }, () => connect(`${server.url}?matchId=demo`));
    await Promise.all(clients.map((c) => c.ready()));
    const sent = Date.now(); // before saving, so this includes the database write
    await runTick('demo', 'six');
    await Promise.all(clients.map((c) => c.until(() => c.balls().length === 1)));
    const slowest = Math.max(...clients.map((c) => c.balls()[0].receivedAt - sent));
    console.log(`slowest of 50 clients: ${slowest} ms`);
    expect(slowest).toBeLessThan(1000);
    clients.forEach((c) => c.ws.close());
  });
});
