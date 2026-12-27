// One function, `llm()`, that talks to Groq or Gemini. Tests replace it with a fake.
import { config } from '../config.js';

async function post(url, headers, body, timeoutMs) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw Object.assign(new Error(`AI provider returned ${res.status}`), { status: res.status });
  return res.json();
}

async function callProvider({ system, user, timeoutMs = 5000 }) {
  if (config.aiProvider === 'groq' && config.groqApiKey) {
    const data = await post(
      'https://api.groq.com/openai/v1/chat/completions',
      { authorization: `Bearer ${config.groqApiKey}` },
      {
        model: config.groqModel,
        temperature: 0.2,
        max_completion_tokens: 600,
        ...(config.groqModel.includes('gpt-oss') && { reasoning_effort: 'low' }),
        messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
      },
      timeoutMs,
    );
    return data.choices?.[0]?.message?.content?.trim() || '';
  }
  if (config.aiProvider === 'gemini' && config.geminiApiKey) {
    const data = await post(
      `https://generativelanguage.googleapis.com/v1beta/models/${config.geminiModel}:generateContent`,
      { 'x-goog-api-key': config.geminiApiKey },
      {
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: user }] }],
        generationConfig: { temperature: 0.2 },
      },
      timeoutMs,
    );
    return data.candidates?.[0]?.content?.parts?.map((p) => p.text).join('').trim() || '';
  }
  throw new Error('No AI provider configured');
}

let implementation = callProvider;
let pausedUntil = 0; // after a rate-limit (429) we stop calling for a while

export async function llm(request) {
  if (Date.now() < pausedUntil) throw new Error('AI provider cooling down');
  try {
    const text = await implementation(request);
    if (!text) throw new Error('Empty AI response');
    return text;
  } catch (error) {
    if (error.status === 429) pausedUntil = Date.now() + 30000;
    throw error;
  }
}

export function setLlm(fake) {
  implementation = fake || callProvider;
  pausedUntil = 0;
}
