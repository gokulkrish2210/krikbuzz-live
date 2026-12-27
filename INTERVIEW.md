# Explain it in the interview

## The one-minute version
"A simulator saves one ball every 3 seconds in PostgreSQL, then pushes it to browsers over a WebSocket. If a browser disconnects, it says which ball it saw last and the server replays the rest. Fans predict the next over, chat and ask questions."

## Read the code in this order
1. `server/src/server.js`: starts everything.
2. `engine/rules.js`: cricket rules as plain functions.
3. `engine/engine.js`: one ball = one database transaction.
4. `engine/runner.js`: the timer and the single-leader lock.
5. `realtime/hub.js`: replay then live.
6. `routes/auth.js`, `auth.js`: login and roles.
7. `routes/matches.js`: predictions, chat, ask, admin.
8. `ai/`: commentary, moderation, grounded answers.
9. `client/src/lib/useLiveMatch.js`: reconnect logic.

## Words to know
- **Transaction:** several database steps that all succeed or all fail.
- **Row lock:** others wait until I finish with this row.
- **Advisory lock:** a named lock in PostgreSQL; only the holder runs the simulator.
- **JWT:** a signed pass. The server can check nobody edited it. It is not encrypted.
- **bcrypt:** a deliberately slow one-way password hash.
- **Idempotent / unique constraint:** doing it twice has no extra effect.
- **Backoff:** wait longer after each failed reconnect.

## Likely questions
**Why save before broadcasting?** A fan never sees a ball that replay cannot give back.
**How do you avoid gaps or duplicates?** Buffer while reading history, then compare `seq`.
**Why not Socket.IO?** The task asks for native WebSockets; I wrote replay and heartbeat myself.
**Two servers running?** Only the lock holder ticks. Redis shares events.
**Last-moment prediction?** Both sides lock the match row, so one goes first.
**Server restarts?** Score and `seq` are in the database.
**Can the AI lie?** In Ask, it only picks facts. Commentary is checked and replaced if suspicious.
**Why is a wide not a ball of the over?** It is re-bowled; only legal balls count for overs and run rate.
**What would you improve?** HttpOnly cookies, a load test, separate simulator worker, data retention.

## Check yourself before submitting
- Log in as a fan and predict; wait for the over to finish.
- Turn Wi-Fi off and on; balls should fill in.
- Log in as admin; force a wicket.
- Send six quick messages; the sixth is refused.
- Run `npm test` yourself.
- Be honest that you built this with AI help if asked, and check the challenge rules about it.
