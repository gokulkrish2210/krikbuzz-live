# Architecture

```mermaid
flowchart LR
  B[React app on Vercel] -- HTTPS REST --> A[Express API]
  B <-- WSS --> H[WebSocket hub]
  subgraph Node process
    A
    H
    S[Simulator: one leader]
    C[Commentary queue]
    Bus[Event bus, optional Redis]
  end
  S --> DB[(PostgreSQL)]
  A --> DB
  H --> DB
  S --> Bus --> H
  S --> C --> AI[Groq / Gemini]
  C --> DB
  C --> Bus
  A --> AI
```

## Database
```mermaid
erDiagram
  Match ||--o{ MatchCycle : has
  MatchCycle ||--|{ Innings : has
  Innings ||--o{ Ball : has
  Match ||--o{ Player : has
  Match ||--o{ Ball : numbers
  User ||--o{ Prediction : makes
  Prediction ||--o| PredictionScore : earns
  User ||--o{ ChatMessage : sends
  User ||--o{ ChatAttempt : rate_limit
```
Key constraints: `Ball(matchId, seq)` unique; `Prediction(userId, inningsId, over)` unique; `PredictionScore.predictionId` unique. An innings belongs to one cycle, so `inningsId` also identifies the match cycle. Indexes cover `(matchId, seq)` and `(inningsId, seq)`.

## Ball processing
```mermaid
sequenceDiagram
  participant S as Simulator
  participant DB
  participant H as Hub
  participant AI
  S->>DB: BEGIN, lock Match row
  S->>DB: lastSeq + 1, insert Ball, update Innings
  S->>DB: score predictions if over finished
  S->>DB: COMMIT
  S->>H: publish ball
  H->>H: send to all subscribers
  S-->>AI: queue commentary (not awaited)
  AI-->>DB: save line
  DB-->>H: publish commentary
```
Because the counter and the insert share a transaction, a failure rolls both back: no gaps, no reuse, also after restarts.

## WebSocket replay
1. Register the client first, in "syncing" mode: live events go to a buffer.
2. Read balls with `seq > since` in pages of 500 and send them.
3. Flush the buffer, skipping any `seq` already sent.
4. Live: ignore `seq <= lastSeq`; if `seq > lastSeq + 1`, read the gap from the database.

The server pings every 25 s. The browser pings every 20 s and reconnects after 45 s of silence, waiting 1, 2, 4 … 30 s. The last `seq` is stored in localStorage. After an absence of more than 2,000 balls the web client replays only the latest 2,000 (the REST endpoint and the server replay still return everything requested).

## Prediction locking
The simulator and the prediction request both lock the same `Match` row (`SELECT … FOR UPDATE`), so they cannot run at once. An over has started once any delivery in it exists, including a wide. Only `oversStarted + 1` is accepted. The unique constraint stops duplicates. Scoring happens in the transaction of the ball that ends the over. An over cut short by the end of an innings is scored on the runs made; a prediction for an over that never starts is not scored.

## AI grounding and guardrails
- **Ask:** code calculates the facts. Common questions are answered directly. For other wording the model only returns fact keys; the server writes the answer from those facts. Model text is never shown.
- **Commentary:** the model sees only this delivery. Output is rejected if it has other numbers, other players, or event words that did not happen. This is a filter, not a proof: a vague but wrong description could pass.
- **Moderation:** local rules, then the model, which treats the message as data. On provider failure, `rules` mode relies on local rules (weaker, mostly English); `closed` mode returns 503.

## Security
bcrypt (cost 12); JWT HS256 with fixed algorithm; role read from the database; signup cannot set a role; zod validation; 10 kb body limit; helmet headers; CORS allow-list; rate limits on auth, ask and chat; React escapes all text; CSP on the frontend; secrets only in environment variables. The token is kept in localStorage, so an XSS bug would expose it; HttpOnly cookies with CSRF protection would be the stronger choice.

## Scaling to 100,000 concurrent fans (design, not built or load-tested)
- Separate the services: one simulator worker, many stateless API nodes, many WebSocket gateways.
- About 10,000-20,000 sockets per gateway, so roughly 5-10 gateways behind a load balancer.
- Redis pub/sub (supported now) or NATS to fan out each ball; consider Redis Streams for durable replay.
- Keep the last few hundred balls and the current snapshot in Redis, so reconnect storms do not hit PostgreSQL.
- Cache public GETs at a CDN; add read replicas and connection pooling.
- Partition `Ball` by time and archive old cycles.
- Put leaderboard totals in a Redis sorted set; move AI and moderation to a queue with budgets.

## Limitations and tradeoffs
- Load testing and internet latency measurements have not been independently verified.
- One process is simplest, but it is a single point of failure.
- Without Redis, run exactly one instance. With Redis several instances work and one holds the simulator lock; that path has no automated test.
- Rate limits for auth and ask are per instance.
- The leaderboard shows the top 20 and covers all time.
- Cricket rules are simplified: no byes, run-outs, free hits, super overs or bowler limits beyond the rotation.
- Balls are never deleted, so storage keeps growing.
- Not built: innings summary, PWA install, push notifications.

