// One commentary line per ball, generated AFTER the ball was already broadcast.
import { prisma } from '../db.js';
import { publish } from '../realtime/bus.js';
import { llm } from './provider.js';

export function templateCommentary({ ball, striker, bowler }) {
  const who = `${bowler} to ${striker}`;
  if (ball.isWicket) return `${who}: OUT! ${striker} is ${ball.wicketType}.`;
  if (ball.extraType === 'wide') return `${who}: wide, one extra run.`;
  if (ball.extraType === 'noball') return `${who}: no-ball, ${ball.runsBat + ball.extras} added to the total.`;
  if (ball.runsBat === 6) return `${who}: SIX! Cleared the rope.`;
  if (ball.runsBat === 4) return `${who}: FOUR! Finds the boundary.`;
  if (ball.runsBat === 0) return `${who}: dot ball, no run.`;
  return `${who}: ${ball.runsBat} ${ball.runsBat === 1 ? 'run' : 'runs'} taken.`;
}

// Reject AI text that states anything we did not give it.
export function isFaithful(text, { ball, striker, bowler }, allNames) {
  if (!text || text.length > 180 || /[\n<>]|https?:/i.test(text)) return false;
  const lower = text.toLowerCase();
  // No digits or number words except the runs scored on this ball.
  const allowed = new Set([ball.runsBat, ball.runsBat + ball.extras]);
  if ((lower.match(/\d+/g) || []).some((n) => !allowed.has(Number(n)))) return false;
  if (/\b(two|three|five|seven|eight|nine|ten|twenty|thirty|forty|fifty|hundred|century|hat-?trick)\b/.test(lower)) return false;
  // No other player may be mentioned (checked by full name, first name and surname).
  const own = new Set(`${striker} ${bowler}`.toLowerCase().split(' '));
  const foreign = allNames.flatMap((n) => n.toLowerCase().split(' ')).filter((part) => !own.has(part));
  if (foreign.some((part) => new RegExp(`\\b${part}\\b`).test(lower))) return false;
  // Event words must match what really happened.
  if (!ball.isWicket && /\b(out|wicket|bowled him|caught|lbw|dismissed)\b/.test(lower)) return false;
  if (ball.runsBat !== 6 && /\bsix(er)?\b/.test(lower)) return false;
  if (ball.runsBat !== 4 && /\b(four|boundary)\b/.test(lower)) return false;
  return true;
}

export async function generateCommentary(event, allNames) {
  const facts = {
    bowler: event.bowler,
    batter: event.striker,
    runsOffBat: event.ball.runsBat,
    extraRuns: event.ball.extras,
    extraType: event.ball.extraType,
    wicket: event.ball.isWicket ? event.ball.wicketType : null,
  };
  try {
    const text = (await llm({
      system: 'Write ONE lively cricket commentary sentence under 25 words using only the JSON facts. '
        + 'Do not mention scores, statistics, other players, shot direction or field positions.',
      user: JSON.stringify(facts),
      timeoutMs: 4000,
    })).replace(/^"|"$/g, '');
    if (isFaithful(text, event, allNames)) return { text, source: 'ai' };
  } catch {
    // Provider down or not configured: fall through to the factual template.
  }
  return { text: templateCommentary(event), source: 'template' };
}

async function save(event, result) {
  await prisma.ball.update({
    where: { id: event.ball.id },
    data: { commentary: result.text, commentarySource: result.source },
  });
  await publish(event.ball.matchId, {
    type: 'commentary', forSeq: event.ball.seq, commentary: result.text, commentarySource: result.source,
  });
}

// A small background queue so a slow AI provider never delays the next ball.
const queue = [];
let running = 0;
let idleResolvers = [];

function pump() {
  while (running < 2 && queue.length) {
    const job = queue.shift();
    running += 1;
    job().catch((e) => console.error('commentary', e.message)).finally(() => { running -= 1; pump(); });
  }
  if (!running && !queue.length) idleResolvers.splice(0).forEach((r) => r());
}

export function enqueueCommentary(event, allNames) {
  // If the provider is far behind, use the template instead of growing the queue.
  if (queue.length >= 20) {
    queue.push(() => save(event, { text: templateCommentary(event), source: 'template' }));
  } else {
    queue.push(async () => save(event, await generateCommentary(event, allNames)));
  }
  pump();
}

export const commentaryIdle = () => (running || queue.length ? new Promise((r) => idleResolvers.push(r)) : Promise.resolve());
