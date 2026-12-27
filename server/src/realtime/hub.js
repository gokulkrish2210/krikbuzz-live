// WebSocket server with "replay first, then live".
//
// The race we must avoid: a new ball arrives while we are still reading history.
// Fix: register the client FIRST and buffer live balls, then read the database,
// then flush the buffer. `lastSeq` removes duplicates, and a jump in seq (a gap)
// makes us read the database again.
import { WebSocketServer, WebSocket } from 'ws';
import { prisma } from '../db.js';
import { onEvent } from './bus.js';
import { ballMessage } from './serialize.js';

const PAGE = 500;
const MAX_BUFFERED_BYTES = 4 * 1024 * 1024;

export function createHub(server, { heartbeatMs = 25000 } = {}) {
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 1024 });
  const rooms = new Map(); // matchId -> Set of clients

  const send = (client, message) => {
    if (client.ws.readyState !== WebSocket.OPEN) return;
    // A client that cannot keep up is closed; it reconnects and replays.
    if (client.ws.bufferedAmount > MAX_BUFFERED_BYTES) return client.ws.terminate();
    client.ws.send(typeof message === 'string' ? message : JSON.stringify(message));
  };
  const sendAsync = (client, message) =>
    new Promise((resolve) => {
      if (client.ws.readyState !== WebSocket.OPEN) return resolve();
      client.ws.send(JSON.stringify(message), () => resolve());
    });

  async function replay(client) {
    client.syncing = true;
    try {
      for (;;) {
        const balls = await prisma.ball.findMany({
          where: { matchId: client.matchId, seq: { gt: client.lastSeq } },
          orderBy: { seq: 'asc' },
          take: PAGE,
        });
        for (const b of balls) {
          await sendAsync(client, ballMessage(b));
          client.lastSeq = b.seq;
        }
        if (balls.length < PAGE || client.ws.readyState !== WebSocket.OPEN) break;
      }
      // Flush what arrived while we were reading, oldest first.
      const queued = client.buffer.splice(0).sort((a, b) => (a.seq ?? Infinity) - (b.seq ?? Infinity));
      client.syncing = false;
      send(client, { type: 'ready', lastSeq: client.lastSeq });
      for (const message of queued) deliver(client, message);
    } catch (error) {
      console.error('replay failed', error.message);
      client.ws.close(1011, 'replay failed');
    }
  }

  function deliver(client, message, encoded) {
    if (client.syncing) return void client.buffer.push(message);
    if (message.type === 'ball') {
      if (message.seq <= client.lastSeq) return;            // duplicate
      if (message.seq > client.lastSeq + 1) return void replay(client); // gap
      client.lastSeq = message.seq;
    }
    send(client, encoded ?? message);
  }

  onEvent(({ matchId, message }) => {
    const encoded = JSON.stringify(message); // encode once for everybody
    for (const client of rooms.get(matchId) ?? []) deliver(client, message, encoded);
  });

  wss.on('connection', async (ws, request) => {
    const url = new URL(request.url, 'http://localhost');
    const matchId = url.searchParams.get('matchId') || 'demo';
    const since = url.searchParams.get('since');
    ws.on('error', () => {});

    if (since !== null && !/^\d{1,9}$/.test(since)) return ws.close(1008, 'bad since');

    const client = { ws, matchId, syncing: true, buffer: [], lastSeq: 0 };
    ws.isAlive = true;
    ws.on('pong', () => { ws.isAlive = true; });
    // Application-level ping so browsers (which hide protocol pings) can detect dead links.
    ws.on('message', (data) => { if (data.toString() === 'ping') send(client, { type: 'pong' }); });

    if (!rooms.has(matchId)) rooms.set(matchId, new Set());
    rooms.get(matchId).add(client); // register BEFORE reading history
    ws.on('close', () => rooms.get(matchId)?.delete(client));

    try {
      const match = await prisma.match.findUnique({ where: { id: matchId } });
      if (!match) return ws.close(1008, 'unknown match');
      // No `since`: start from now. A `since` from the future (e.g. database reset) is clamped.
      client.lastSeq = since === null ? match.lastSeq : Math.min(Number(since), match.lastSeq);
      await replay(client);
    } catch (error) {
      console.error('connection failed', error.message);
      ws.close(1011, 'server error');
    }
  });

  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.isAlive) { ws.terminate(); continue; }
      ws.isAlive = false;
      ws.ping();
    }
  }, heartbeatMs);

  return {
    close() {
      clearInterval(heartbeat);
      for (const ws of wss.clients) ws.terminate();
      wss.close();
    },
  };
}
