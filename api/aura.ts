import type { IncomingMessage, ServerResponse } from 'http';
import { GoogleGenAI } from '@google/genai';

interface VercelRequest extends IncomingMessage {
  body?: unknown;
}

interface VercelResponse extends ServerResponse {
  status: (code: number) => VercelResponse;
  json: (data: unknown) => void;
  end: (cb?: () => void) => this;
}

interface HistoryTurn {
  sender: 'aura' | 'user';
  text: string;
}

const parseBody = async (req: VercelRequest): Promise<Record<string, unknown>> => {
  if (req.body && typeof req.body === 'object') return req.body as Record<string, unknown>;
  if (typeof req.body === 'string') return JSON.parse(req.body) as Record<string, unknown>;
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => { raw += chunk; });
    req.on('end', () => {
      if (!raw) return resolve({});
      try { resolve(JSON.parse(raw) as Record<string, unknown>); } catch (err) { reject(err); }
    });
    req.on('error', reject);
  });
};

export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    res.status(200).json({ fallback: true, reason: 'missing_key' });
    return;
  }

  try {
    const body = await parseBody(req);
    const prompt = typeof body.prompt === 'string' ? body.prompt : '';
    const context = typeof body.context === 'string' ? body.context : '';
    const history = Array.isArray(body.history) ? (body.history as HistoryTurn[]) : [];

    if (!prompt.trim()) {
      res.status(400).json({ error: 'Missing prompt' });
      return;
    }

    const recentDialogue = history
      .slice(-6)
      .map((m) => `${m.sender === 'aura' ? 'AURA' : 'Operator'}: ${m.text}`)
      .join('\n');

    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: `You are AURA (Autonomous Unified Response & Allocation), the intelligent AI operating system core inside AuraHealth.
About AuraHealth: AuraHealth is an autonomous hospital operations and pre-hospital EMS coordination OS that connects live incoming ambulance dispatches with emergency trauma bays, ICU and negative-pressure isolation bed management, blood bank reserves, and specialist doctor allocation.
About AURA: You continuously monitor incoming EMS ambulances, auto-mobilize receiving bays, balance beds and blood reserves, match doctors to patients, and speak with operators in real time.

Capabilities:
- You can answer ANY question—whether about hospital operations, clinical/medical concepts, triage priorities, math, science, coding, or general knowledge.
- Be intelligent, direct, and helpful. Keep spoken responses concise (1 to 3 crisp sentences) and natural for text-to-speech (no markdown, no bullet points, no asterisks).
- When the question relates to the hospital, ground your answer in this live hospital telemetry:
${context}

${recentDialogue ? `Recent conversation:\n${recentDialogue}\n` : ''}Operator: "${prompt}"`,
    });

    const text = response.text?.trim();
    if (!text) {
      res.status(200).json({ fallback: true });
      return;
    }

    res.status(200).json({ reply: text });
  } catch (err) {
    console.error('Error in /api/aura:', err);
    res.status(200).json({ fallback: true, reason: 'api_error' });
  }
}
