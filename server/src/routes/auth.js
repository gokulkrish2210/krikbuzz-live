import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { prisma } from '../db.js';
import { config } from '../config.js';
import { HttpError, parse } from '../errors.js';
import { checkPassword, hashPassword, publicUser, requireAuth, signToken } from '../auth.js';

const email = z.string().trim().toLowerCase().max(254).pipe(z.email());
// bcrypt only reads the first 72 bytes, so longer passwords are rejected.
const password = z.string().min(8).refine((p) => Buffer.byteLength(p) <= 72, 'must be at most 72 bytes');
// zod drops unknown fields, so a "role" sent by the client is ignored.
const signupSchema = z.object({ email, password, name: z.string().trim().min(2).max(40) });
const loginSchema = z.object({ email, password: z.string().min(1).max(200) });

export function authRoutes() {
  const router = Router();
  const limiter = rateLimit({ windowMs: 60000, limit: config.authRateLimit, message: { error: 'Too many attempts, wait a minute' } });

  router.post('/signup', limiter, async (req, res) => {
    const data = parse(signupSchema, req.body);
    const passwordHash = await hashPassword(data.password);
    try {
      const user = await prisma.user.create({ data: { email: data.email, name: data.name, passwordHash, role: 'FAN' } });
      res.status(201).json({ token: signToken(user), user: publicUser(user) });
    } catch (error) {
      if (error.code === 'P2002') throw new HttpError(409, 'Email is already registered');
      throw error;
    }
  });

  router.post('/login', limiter, async (req, res) => {
    const data = parse(loginSchema, req.body);
    const user = await prisma.user.findUnique({ where: { email: data.email } });
    const ok = await checkPassword(data.password, user?.passwordHash);
    if (!user || !ok) throw new HttpError(401, 'Wrong email or password');
    res.json({ token: signToken(user), user: publicUser(user) });
  });

  router.get('/me', requireAuth, (req, res) => res.json({ user: publicUser(req.user) }));
  return router;
}
