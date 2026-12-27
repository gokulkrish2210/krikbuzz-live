# Krikbuzz Live

A live demo cricket match with a ball every 3 seconds, over predictions, fan chat and an "Ask the match" panel.

## Features
- JWT + bcrypt login, `fan` and `admin` roles
- Always-on simulator; every ball is saved before it is broadcast
- Native WebSocket with replay of missed balls, heartbeat and backoff
- Next-over predictions and live leaderboard
- Moderated, rate-limited chat
- AI commentary with a labelled fallback; grounded answers
- Mobile-first React dashboard, offline cached scorecard, voice input

## Stack
React, Vite, Tailwind CSS · Node, Express, ws · PostgreSQL, Prisma · Groq or Gemini · Vitest, Supertest

## Setup
Needs Node 20.19+ and PostgreSQL 14+.

```bash
cd server
npm install
cp .env.example .env      # fill in DATABASE_URL, JWT_SECRET, admin and AI values
npm run migrate           # create the tables
npm run seed              # demo match + admin
npm run dev               # http://localhost:4000

cd ../client
npm install
cp .env.example .env
npm run dev               # http://localhost:5173
```
The client also works locally with no `.env` file.

Generate a secret: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`

## Environment variables
See `.env.example`. Required: `DATABASE_URL`, `JWT_SECRET` (32+ characters). Production also needs `CORS_ORIGINS` (your frontend URL) on the server and `VITE_API_URL` (https) and `VITE_WS_URL` (wss) on the client.

## Migrations
`npm run migrate` runs `prisma migrate deploy`. The first migration is in `server/prisma/migrations`.

## Testing
Create an empty database, apply the migration to it, then run the tests. **The tests delete all data in it.**

```bash
cd server
DATABASE_URL=postgresql://USER:PASSWORD@localhost:5432/krikbuzz_test npm run migrate
TEST_DATABASE_URL=postgresql://USER:PASSWORD@localhost:5432/krikbuzz_test npm test
```
The test database name must contain `test`. AI providers are replaced by fakes in tests.

## API
Errors look like `{ "error": "message" }`. Protected routes need `Authorization: Bearer <token>`.

| Method and path | Auth | Body / query | Returns |
|---|---|---|---|
| GET `/api/health` | no | | `{ "status": "ok" }` |
| POST `/api/auth/signup` | no | email, password (8+), name | `{ token, user }` |
| POST `/api/auth/login` | no | email, password | `{ token, user }` |
| GET `/api/auth/me` | yes | | `{ user }` |
| GET `/api/matches` | no | | `{ matches }` |
| GET `/api/matches/:id` | no | | `{ match }` |
| GET `/api/matches/:id/balls?since=seq` | no | | `{ balls }` ascending |
| POST `/api/matches/:id/predictions` | fan | innings, over, bucket (`0-5`, `6-10`, `11+`) | 201; 409 if locked or duplicate |
| GET `/api/matches/:id/predictions/mine` | yes | | `{ predictions }` |
| GET `/api/matches/:id/leaderboard` | no | | `{ leaderboard }` |
| GET `/api/matches/:id/chat` | no | | `{ messages }` |
| POST `/api/matches/:id/chat` | yes | text (max 280) | 201; 422 blocked; 429 rate limited |
| POST `/api/matches/:id/ask` | no | question (max 200) | `{ answer, source }` |
| POST `/api/matches/:id/simulate` | admin | count (1-12), outcome | `{ results }` |

### WebSocket `/ws?matchId=demo&since=seq`
Messages: `ball` (with increasing `seq`), `commentary` (`forSeq`), `chat`, `leaderboard`, `refresh`, `ready` (replay finished). Send the text `ping` to get `pong`. Leave out `since` for live balls only.

## Deployment
**Costs money. Check current prices before creating anything.**

1. Push the repository to GitHub.
2. Render: New → Blueprint → select the repo (`render.yaml`). It creates an always-on Starter web service and a Basic-256mb PostgreSQL. Render's own article quoted about US$13/month for this pair (July 2026), plus storage at US$0.30/GB.
3. Set `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `GROQ_API_KEY`, `CORS_ORIGINS`.
4. Vercel: import the repo, root directory `client`, set `VITE_API_URL=https://<api-host>` and `VITE_WS_URL=wss://<api-host>`, deploy.
5. Put the Vercel URL into `CORS_ORIGINS` (no trailing slash) and redeploy the API.
6. Check `/api/health`, sign up, watch balls arrive.

Why not free tiers: Render's free web service sleeps after 15 idle minutes, which stops the simulator. A free serverless database has limited monthly compute, and this app writes to it around the clock.

**Storage:** at one ball per 3 seconds there are about 28,800 balls a day, roughly a million by 31 January. Give the database at least 1-2 GB and watch usage.

**AI limits:** that is also up to 28,800 commentary calls a day. Free AI plans will hit their limit, and the app then shows the labelled fallback.
