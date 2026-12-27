// Creates the admin account from environment variables, and the demo match.
import { prisma } from '../src/db.js';
import { seedAdmin } from '../src/auth.js';
import { ensureMatch } from '../src/engine/engine.js';

await ensureMatch();
const admin = await seedAdmin({ email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD });
console.log(admin ? `Admin ready: ${admin.email}` : 'ADMIN_EMAIL/ADMIN_PASSWORD not set, no admin created');
await prisma.$disconnect();
