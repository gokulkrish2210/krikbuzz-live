// Password hashing, JWT creation and the "who is calling?" middleware.
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { prisma } from './db.js';
import { config } from './config.js';
import { HttpError } from './errors.js';

export const publicUser = (u) => ({ id: u.id, email: u.email, name: u.name, role: u.role.toLowerCase() });

export const signToken = (user) =>
  jwt.sign({ sub: user.id }, config.jwtSecret, { algorithm: 'HS256', expiresIn: '7d' });

export const hashPassword = (password) => bcrypt.hash(password, config.bcryptRounds);

// Comparing against a dummy hash makes "unknown email" take as long as "wrong password".
const dummyHash = bcrypt.hashSync('not-a-real-password', config.bcryptRounds);
export const checkPassword = (password, hash) => bcrypt.compare(password, hash || dummyHash);

export async function requireAuth(req, _res, next) {
  const [scheme, token] = (req.headers.authorization || '').split(' ');
  if (scheme !== 'Bearer' || !token) throw new HttpError(401, 'Login required');
  let payload;
  try {
    payload = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] });
  } catch {
    throw new HttpError(401, 'Invalid or expired token');
  }
  // The role is read from the database, never trusted from the request or token.
  const user = await prisma.user.findUnique({ where: { id: payload.sub } });
  if (!user) throw new HttpError(401, 'Account no longer exists');
  req.user = user;
  next();
}

export function requireAdmin(req, _res, next) {
  if (req.user.role !== 'ADMIN') throw new HttpError(403, 'Admin only');
  next();
}

export async function seedAdmin({ email, password, name = 'Match Admin' }) {
  if (!email || !password) return null;
  if (password.length < 12) throw new Error('ADMIN_PASSWORD must be at least 12 characters');
  const data = { name, role: 'ADMIN', passwordHash: await hashPassword(password) };
  const address = email.trim().toLowerCase();
  return prisma.user.upsert({ where: { email: address }, update: data, create: { email: address, ...data } });
}
