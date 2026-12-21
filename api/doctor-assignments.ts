import type { IncomingMessage, ServerResponse } from 'http';
import { Redis } from '@upstash/redis';

interface VercelRequest extends IncomingMessage {
  body?: unknown;
  query?: Record<string, string | string[]>;
}

interface VercelResponse extends ServerResponse {
  status: (code: number) => VercelResponse;
  json: (data: unknown) => void;
  end: (cb?: () => void) => this;
}

export interface RemoteDoctorAssignment {
  id: string;
  badgeNumber: string;
  doctorId: string;
  doctorName: string;
  specialty?: string;
  patientId?: string;
  patientName?: string;
  caseLabel: string;
  urgency?: string;
  rationale?: string;
  assignedAt: string;
}

const REDIS_KEY = 'aura:doctor:assignments';

const getRedis = () =>
  new Redis({
    url: process.env.KV_REST_API_URL!,
    token: process.env.KV_REST_API_TOKEN!,
  });

const setCorsHeaders = (res: VercelResponse) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
};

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
  setCorsHeaders(res);

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  const redis = getRedis();

  try {
    if (req.method === 'GET') {
      const badgeParam = req.query?.badge;
      const badge = Array.isArray(badgeParam) ? badgeParam[0] : badgeParam;
      const all = (await redis.get<RemoteDoctorAssignment[]>(REDIS_KEY)) ?? [];
      const filtered = badge
        ? all.filter((a) => String(a.badgeNumber) === String(badge))
        : all;
      res.status(200).json({ assignments: filtered });
      return;
    }

    if (req.method === 'POST') {
      const body = await parseBody(req);
      const badgeNumber = String(body.badgeNumber || (body.doctorId === 'DOC-01' ? '800' : body.doctorId === 'DOC-02' ? '801' : '')).trim();
      if (!badgeNumber) {
        res.status(400).json({ error: 'Missing badgeNumber' });
        return;
      }

      const assignment: RemoteDoctorAssignment = {
        id: (typeof body.id === 'string' && body.id) || `ASN-${Date.now().toString().slice(-6)}`,
        badgeNumber,
        doctorId: String(body.doctorId || ''),
        doctorName: String(body.doctorName || ''),
        specialty: typeof body.specialty === 'string' ? body.specialty : undefined,
        patientId: typeof body.patientId === 'string' ? body.patientId : undefined,
        patientName: typeof body.patientName === 'string' ? body.patientName : undefined,
        caseLabel: String(body.caseLabel || body.patientName || 'Assigned Patient'),
        urgency: typeof body.urgency === 'string' ? body.urgency : 'Urgent',
        rationale: typeof body.rationale === 'string' ? body.rationale : undefined,
        assignedAt: new Date().toISOString(),
      };

      const existing = (await redis.get<RemoteDoctorAssignment[]>(REDIS_KEY)) ?? [];
      const updated = [assignment, ...existing.filter((a) => a.id !== assignment.id)].slice(0, 50);
      await redis.set(REDIS_KEY, updated);
      res.status(201).json({ ok: true, assignment });
      return;
    }

    if (req.method === 'DELETE') {
      const idParam = req.query?.id;
      const id = Array.isArray(idParam) ? idParam[0] : idParam;
      if (!id) {
        res.status(400).json({ error: 'Missing id query parameter' });
        return;
      }
      const existing = (await redis.get<RemoteDoctorAssignment[]>(REDIS_KEY)) ?? [];
      await redis.set(REDIS_KEY, existing.filter((a) => a.id !== id));
      res.status(200).json({ ok: true });
      return;
    }

    res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    console.error('Error in /api/doctor-assignments:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
}
