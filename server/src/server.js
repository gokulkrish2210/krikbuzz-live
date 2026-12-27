// Entry point: HTTP + WebSocket + simulator in one always-on process.
import http from 'node:http';
import { assertConfig, config } from './config.js';
import { createApp } from './app.js';
import { prisma } from './db.js';
import { ensureMatch } from './engine/engine.js';
import { createRunner } from './engine/runner.js';
import { createHub } from './realtime/hub.js';
import { startBus, stopBus } from './realtime/bus.js';
import { seedAdmin } from './auth.js';

assertConfig();
await startBus();
await ensureMatch();
await seedAdmin({ email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD });

const server = http.createServer(createApp());
const hub = createHub(server);
const runner = createRunner();
server.listen(config.port, () => {
  console.log(`Krikbuzz API on port ${config.port} (AI provider: ${config.aiProvider})`);
  runner.start();
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, async () => {
    await runner.stop();
    hub.close();
    server.close();
    await stopBus();
    await prisma.$disconnect();
    process.exit(0);
  });
}
