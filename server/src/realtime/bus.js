// Tiny publish/subscribe. Without Redis it works inside one process.
// With REDIS_URL, every server instance receives every event.
import { EventEmitter } from 'node:events';
import Redis from 'ioredis';
import { config } from '../config.js';

const local = new EventEmitter();
let pub;
let sub;
const CHANNEL = 'krikbuzz:events';

export async function startBus() {
  if (!config.redisUrl) return;
  pub = new Redis(config.redisUrl);
  sub = new Redis(config.redisUrl);
  pub.on('error', (e) => console.error('redis', e.message));
  sub.on('error', (e) => console.error('redis', e.message));
  sub.on('message', (_c, raw) => local.emit('event', JSON.parse(raw)));
  await sub.subscribe(CHANNEL);
}

export async function publish(matchId, message) {
  const event = { matchId, message };
  if (pub) {
    try {
      await pub.publish(CHANNEL, JSON.stringify(event));
      return;
    } catch (e) {
      console.error('redis publish failed, delivering locally', e.message);
    }
  }
  local.emit('event', event);
}

export const onEvent = (handler) => local.on('event', handler);

export async function stopBus() {
  local.removeAllListeners();
  pub?.disconnect();
  sub?.disconnect();
  pub = sub = undefined;
}
