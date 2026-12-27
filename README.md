# Krikbuzz Live

## Live Demo

- Live Website: https://krikbuzz-live-eight-kappa.vercel.app/
- Backend API: https://krikbuzz-live-jobx.onrender.com
- GitHub: https://github.com/gokulkrish2210/krikbuzz-live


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

### Testing Status

Manually verified:
- Fan registration and login
- Admin simulation controls
- Live score updates
- Predictions and leaderboard
- Chat moderation and rate limiting
- WebSocket reconnection
- Offline scorecard
- Match-related AI questions

Automated testing is pending due to test database DNS connectivity.
Exact missed-ball replay verification is pending.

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

The application is deployed using free-tier cloud services.

### Backend - Render

- Runtime: Node.js 24
- Root directory: server
- Build command: npm ci
- Start command: npm start
- Database: Neon PostgreSQL
- AI provider: Groq

### Frontend - Vercel

- Framework: Vite
- Root directory: client
- Build command: npm run build
- Output directory: dist

### Environment Configuration

Server environment variables are configured securely in Render.
Frontend API and WebSocket URLs are configured in Vercel.
Sensitive credentials are excluded from GitHub.

### Known Limitations

- Free hosting may cause cold-start delays.
- Continuous simulation is not guaranteed during server inactivity.
- AI rate limits may trigger fallback commentary.
- Automated testing is pending due to test database connectivity.
- Continuous availability through January 31 is not guaranteed.



## Feature Status

| Feature | Status |
|---|---|
| Live cricket simulation | Implemented, manually verified |
| Fan and admin authentication | Implemented, manually verified |
| WebSocket live updates | Implemented, manually verified |
| Missed-ball replay | Implemented, exact replay verification pending |
| Over predictions | Implemented, manually verified |
| Leaderboard | Implemented, manually verified |
| Chat moderation | Implemented, manually verified |
| Chat rate limiting | Implemented, manually verified |
| AI commentary | Implemented, provider rate limits apply |
| Ask the match | Implemented, partially verified |
| Offline scorecard | Implemented, manually verified |
| Automated testing | Included, execution pending |

## AI Usage Log

| AI Tool | Purpose |
|---|---|
| Claude AI | Assisted with architecture, code generation and initial documentation |
| ChatGPT | Assisted with setup, debugging, deployment, manual testing guidance and documentation |
| Groq API | Runtime AI commentary, match question answering and chat moderation |

The application uses AI-assisted development. Manual feature testing
and deployment were performed by the project submitter.


## Demo Test Login

- Role: Fan
- Email: demo.fan@example.com
- Password: KrikbuzzDemo2026!

This account is provided for evaluator testing only.
Users can also register a new fan account.
Admin credentials are not published for security reasons.


### Additional Manual Verification

- WebSocket replay recovered sequences 8028 to 8033 in order without gaps or duplicates.
- Direct production WebSocket connection received live ball and commentary events.
- Production REST API returned newly generated deliveries.
- Frontend live scoreboard updates were manually verified.
- Prediction functionality was manually checked.
- Match-related Q&A and unrelated-question refusal were manually checked.

Remaining limitations:
- 50-client load testing has not been performed.
- Automated test execution is pending.
- Full network-disconnection replay testing is pending.
- AI provider rate limits can trigger template commentary.
- Free hosting cannot guarantee uninterrupted availability.


