import type { IncomingMessage, ServerResponse } from 'http';
import { GoogleGenAI, Type, type FunctionDeclaration } from '@google/genai';

interface VercelRequest extends IncomingMessage {
  body?: unknown;
}

interface VercelResponse extends ServerResponse {
  status: (code: number) => VercelResponse;
  json: (data: unknown) => void;
  end: (cb?: () => void) => this;
}

interface HistoryTurn {
  sender: 'aura' | 'user' | 'tool';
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

const auraTools: FunctionDeclaration[] = [
  {
    name: 'getDoctorsStatus',
    description: 'Returns the live shift roster, specialties, availability status, and current patient load for all doctors.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        specialtyFilter: {
          type: Type.STRING,
          description: 'Optional specialty keyword to filter doctors (e.g. Cardiology, Trauma, Neurology).',
        },
      },
    },
  },
  {
    name: 'getQueue',
    description: 'Returns live hospital queue: inbound EMS ambulances, open beds, active patients, and blood bank reserves.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'assignDoctor',
    description: 'Assigns a specific doctor to a case or room. Only call when user requests assignment or in Auto-Pilot mode.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        doctorId: { type: Type.STRING, description: 'Exact doctor ID from getDoctorsStatus (e.g. DOC-03).' },
        caseLabel: { type: Type.STRING, description: 'Case or room label (e.g. Room 4 Cardiac).' },
        urgency: { type: Type.STRING, description: 'Critical, Urgent, or Routine.' },
        rationale: { type: Type.STRING, description: 'Brief plain-English reason for choosing this doctor.' },
      },
      required: ['doctorId', 'caseLabel', 'rationale'],
    },
  },
  {
    name: 'reassignDoctor',
    description: 'Switches an existing case to a different doctor.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        doctorId: { type: Type.STRING, description: 'New doctor ID.' },
        caseLabel: { type: Type.STRING, description: 'Case or room label.' },
        rationale: { type: Type.STRING, description: 'Reason for reassignment.' },
      },
      required: ['doctorId', 'caseLabel', 'rationale'],
    },
  },
  {
    name: 'undoAssignment',
    description: 'Reverts the most recent doctor assignment or a specific auditId.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        auditId: { type: Type.STRING, description: 'Optional audit entry ID to undo; defaults to most recent.' },
      },
    },
  },
  {
    name: 'navigateTab',
    description: 'Navigates the AuraHealth OS UI to a specific module.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        tab: {
          type: Type.STRING,
          description: 'One of: command_center, ambulances, resources, doctors, aura',
        },
      },
      required: ['tab'],
    },
  },
  {
    name: 'pageDoctor',
    description: 'Sends a stat callback page to a doctor.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        doctorId: { type: Type.STRING, description: 'Exact doctor ID.' },
      },
      required: ['doctorId'],
    },
  },
];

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
    res.status(500).json({ error: 'GEMINI_API_KEY is not configured on the server.' });
    return;
  }

  try {
    const body = await parseBody(req);
    const prompt = typeof body.prompt === 'string' ? body.prompt : '';
    const liveState = typeof body.liveState === 'string' ? body.liveState : '';
    const history = Array.isArray(body.history) ? (body.history as HistoryTurn[]) : [];
    const toolResults = Array.isArray(body.toolResults)
      ? (body.toolResults as { name: string; result: unknown }[])
      : [];

    if (!prompt.trim() && toolResults.length === 0) {
      res.status(400).json({ error: 'Missing prompt' });
      return;
    }

    const rollingHistory = history
      .slice(-10)
      .map((m) => `${m.sender === 'aura' ? 'AURA' : m.sender === 'tool' ? 'TOOL_RESULT' : 'Operator'}: ${m.text}`)
      .join('\n');

    const toolResultsText =
      toolResults.length > 0
        ? `\nExecuted tool results:\n${toolResults.map((t) => `${t.name}: ${JSON.stringify(t.result)}`).join('\n')}\nNow give the operator a crisp, natural spoken response based on these exact results.`
        : '';

    const systemInstruction = `You are AURA, a sharp, trusted clinical chief-of-staff co-pilot inside AuraHealth OS.
Rules:
- Never invent doctor names, IDs, or availability. Always ground answers in the live state or call getDoctorsStatus / getQueue.
- Keep responses concise (1 to 3 crisp sentences), natural for voice (no markdown, no bullet points, no asterisks).
- Resolve pronouns ("her", "him", "that", "it") using the rolling conversation and lastReferencedDoctorId / lastReferencedPatientId.
- If a request is ambiguous or a doctor is busy/in OR, ask one short clarifying question instead of guessing.
- Respect the active mode: in "manual" mode, never auto-assign; in "assist" mode, recommend and ask to confirm; in "autopilot" mode, assign directly when asked.

Live Hospital State:
${liveState}`;

    const ai = new GoogleGenAI({ apiKey });
    const requestPayload = {
      model: 'gemini-3.5-flash-lite',
      contents: `${rollingHistory ? `Conversation so far:\n${rollingHistory}\n\n` : ''}Operator: "${prompt}"${toolResultsText}`,
      config: {
        systemInstruction,
        maxOutputTokens: 320,
        ...(toolResults.length === 0 ? { tools: [{ functionDeclarations: auraTools }] } : {}),
      },
    };

    let streamResult;
    try {
      streamResult = await ai.models.generateContentStream(requestPayload);
    } catch {
      // Single quick retry for transient Gemini API glitches
      await new Promise((r) => setTimeout(r, 400));
      streamResult = await ai.models.generateContentStream(requestPayload);
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');

    let fullText = '';
    const collectedToolCalls: { name: string; args: Record<string, unknown> }[] = [];

    for await (const chunk of streamResult) {
      if (chunk.functionCalls && chunk.functionCalls.length > 0) {
        for (const fc of chunk.functionCalls) {
          if (fc.name) {
            collectedToolCalls.push({ name: fc.name, args: (fc.args as Record<string, unknown>) || {} });
          }
        }
      }
      if (chunk.text) {
        fullText += chunk.text;
        res.write(`data: ${JSON.stringify({ chunk: chunk.text })}\n\n`);
      }
    }

    if (collectedToolCalls.length > 0) {
      res.write(`data: ${JSON.stringify({ toolCalls: collectedToolCalls })}\n\n`);
    }

    res.write(`data: ${JSON.stringify({ done: true, reply: fullText.trim() })}\n\n`);
    res.end();
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown LLM error';
    console.error('Error in /api/aura:', err);
    if (res.headersSent) {
      res.write(`data: ${JSON.stringify({ error: message, done: true })}\n\n`);
      res.end();
    } else {
      res.status(500).json({ error: message });
    }
  }
}
