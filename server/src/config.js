// All settings come from environment variables so no secret lives in the code.
import 'dotenv/config';

const env = process.env;
const num = (value, fallback) => (value === undefined || value === '' ? fallback : Number(value));

export const config = {
  port: num(env.PORT, 4000),
  nodeEnv: env.NODE_ENV || 'development',
  databaseUrl: env.DATABASE_URL,
  jwtSecret: env.JWT_SECRET,
  corsOrigins: (env.CORS_ORIGINS || 'http://localhost:5173').split(',').map((s) => s.trim()).filter(Boolean),
  // The spec says one delivery every 3 seconds or faster, so we cap it at 3000.
  ballIntervalMs: Math.min(num(env.BALL_INTERVAL_MS, 3000), 3000),
  oversPerInnings: num(env.OVERS_PER_INNINGS, 20),
  breakTicks: num(env.BREAK_TICKS, 5),
  bcryptRounds: num(env.BCRYPT_ROUNDS, 12),
  authRateLimit: num(env.AUTH_RATE_LIMIT, 30),
  aiProvider: env.AI_PROVIDER || (env.GROQ_API_KEY ? 'groq' : env.GEMINI_API_KEY ? 'gemini' : 'none'),
  groqApiKey: env.GROQ_API_KEY,
  groqModel: env.GROQ_MODEL || 'openai/gpt-oss-20b',
  geminiApiKey: env.GEMINI_API_KEY,
  geminiModel: env.GEMINI_MODEL,
  moderationFailMode: env.MODERATION_FAIL_MODE || 'rules', // 'rules' or 'closed'
  redisUrl: env.REDIS_URL,
};

export function assertConfig() {
  if (!config.databaseUrl) throw new Error('DATABASE_URL is required');
  if (!config.jwtSecret || config.jwtSecret.length < 32) {
    throw new Error('JWT_SECRET is required and must be at least 32 characters');
  }
  if (config.aiProvider === 'gemini' && !config.geminiModel) {
    throw new Error('GEMINI_MODEL is required when using Gemini');
  }
}
