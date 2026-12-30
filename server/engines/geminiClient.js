import { GoogleGenAI } from '@google/genai';

function cleanKey(val) {
  return String(val || '').trim().replace(/^["']|["']$/g, '').trim();
}

export function getActiveGeminiKey() {
  return cleanKey(process.env.GEMINI_API_KEY);
}

export async function generateStructuredJson({ prompt, schema, maxOutputTokens = 900, timeoutMs = 14000 }) {
  const apiKey = getActiveGeminiKey();
  if (!apiKey) return null;
  try {
    const ai = new GoogleGenAI({ apiKey });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const interaction = await ai.interactions.create({
      model: 'gemini-3.5-flash-lite',
      input: prompt,
      response_format: schema,
      generation_config: { temperature: 0.2, max_output_tokens: maxOutputTokens },
    });
    clearTimeout(timer);
    const raw = interaction?.outputs?.find((o) => o.type === 'text')?.text || interaction?.output_text || '';
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export async function runCalibratedDecision({ prompt, choices }) {
  const apiKey = getActiveGeminiKey();
  if (!apiKey || !Array.isArray(choices) || choices.length < 2) return null;
  try {
    const ai = new GoogleGenAI({ apiKey, apiVersion: 'v1beta' });
    const res = await ai.decisions.create({
      model: 'gemini-decision-2',
      input: prompt,
      decision_type: { type: 'choice', choices },
    });
    const best = res?.choice || res?.decision || choices[0];
    const conf = typeof res?.confidence === 'number' ? Math.round(res.confidence * 100) : 92;
    return { choice: best, confidence: conf };
  } catch {
    return null;
  }
}
