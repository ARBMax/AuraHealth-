import type { IncomingMessage, ServerResponse } from 'http';
import { Redis } from '@upstash/redis';
import type { AmbulanceDispatch } from '../src/types/aura';

interface VercelRequest extends IncomingMessage {
  body?: unknown;
  query?: Record<string, string | string[]>;
}

interface VercelResponse extends ServerResponse {
  status: (code: number) => VercelResponse;
  json: (data: unknown) => void;
  end: (cb?: () => void) => this;
}

const REDIS_KEY = 'aura:ambulance:dispatches';

const getRedis = () =>
  new Redis({
    url: process.env.KV_REST_API_URL!,
    token: process.env.KV_REST_API_TOKEN!,
  });

const setCorsHeaders = (res: VercelResponse) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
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

const normalizeDispatch = (payload: Record<string, unknown>): AmbulanceDispatch => {
  const patientSummaryRaw = (payload.patientSummary as Record<string, unknown>) || {};
  const requiredResourcesRaw = (payload.requiredResources as Record<string, unknown>) || {};
  const priorityCode = (payload.priorityCode as AmbulanceDispatch['priorityCode']) || 'Code 3 (Emergent/Lights & Sirens)';
  const destinationBay =
    (requiredResourcesRaw.destinationBay as AmbulanceDispatch['requiredResources']['destinationBay']) ||
    (payload.destinationBay as AmbulanceDispatch['requiredResources']['destinationBay']) ||
    'Trauma Bay 1';

  return {
    id: (typeof payload.id === 'string' && payload.id) || `EMS-${Date.now().toString().slice(-4)}`,
    callSign: (typeof payload.callSign === 'string' && payload.callSign) || (typeof payload.unit === 'string' && payload.unit) || `MEDIC-${Math.floor(10 + Math.random() * 89)}`,
    unitType: (payload.unitType as AmbulanceDispatch['unitType']) || 'ALS (Advanced Life Support)',
    status: (payload.status as AmbulanceDispatch['status']) || 'Inbound to Hospital',
    etaMins: Number(payload.etaMins ?? payload.eta ?? 8),
    priorityCode,
    incidentLocation: (typeof payload.incidentLocation === 'string' && payload.incidentLocation) || (typeof payload.location === 'string' && payload.location) || 'EMS Transit Corridor',
    patientSummary: {
      age: Number(patientSummaryRaw.age ?? payload.patientAge ?? 45),
      gender: (typeof patientSummaryRaw.gender === 'string' && patientSummaryRaw.gender) || (typeof payload.patientGender === 'string' && payload.patientGender) || 'Unknown',
      chiefComplaint: (typeof patientSummaryRaw.chiefComplaint === 'string' && patientSummaryRaw.chiefComplaint) || (typeof payload.chiefComplaint === 'string' && payload.chiefComplaint) || 'Incoming EMS Trauma / Medical Alert',
      notes: (typeof patientSummaryRaw.notes === 'string' && patientSummaryRaw.notes) || (typeof payload.patientNotes === 'string' && payload.patientNotes) || '',
    },
    requiredResources: {
      destinationBay,
      medicalEquipment: Array.isArray(requiredResourcesRaw.medicalEquipment) ? (requiredResourcesRaw.medicalEquipment as string[]) : ['Rapid Blood Infuser', 'Hamilton-T1 Ventilator'],
      bloodProducts: Array.isArray(requiredResourcesRaw.bloodProducts) ? (requiredResourcesRaw.bloodProducts as AmbulanceDispatch['requiredResources']['bloodProducts']) : [],
      hospitalTeamActivation: (typeof requiredResourcesRaw.hospitalTeamActivation === 'string' && requiredResourcesRaw.hospitalTeamActivation) || (priorityCode.includes('Code 3') ? 'Level 1 Trauma Surgical Alert' : 'Urgent Emergency Care Team'),
      bedAssignedId: (typeof requiredResourcesRaw.bedAssignedId === 'string' && requiredResourcesRaw.bedAssignedId) || destinationBay.replace(/\s+/g, '-').slice(0, 8),
      assignedDoctorId: typeof requiredResourcesRaw.assignedDoctorId === 'string' ? requiredResourcesRaw.assignedDoctorId : undefined,
      assignedDoctorName: typeof requiredResourcesRaw.assignedDoctorName === 'string' ? requiredResourcesRaw.assignedDoctorName : undefined,
    },
    crewNotes: (typeof payload.crewNotes === 'string' && payload.crewNotes) || 'Reported via AuraHealth EMS portal. En route to emergency bay.',
    acknowledgedByED: Boolean(payload.acknowledgedByED ?? false),
  };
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
      const dispatches = await redis.get<AmbulanceDispatch[]>(REDIS_KEY);
      res.status(200).json({ dispatches: dispatches ?? [] });
      return;
    }

    if (req.method === 'POST') {
      const body = await parseBody(req);
      const dispatch = normalizeDispatch(body);
      const existing = (await redis.get<AmbulanceDispatch[]>(REDIS_KEY)) ?? [];
      const idx = existing.findIndex((d) => d.id === dispatch.id);
      if (idx >= 0) existing[idx] = dispatch;
      else existing.unshift(dispatch);
      await redis.set(REDIS_KEY, existing);
      res.status(201).json({ ok: true, dispatch });
      return;
    }

    if (req.method === 'PATCH') {
      const body = await parseBody(req);
      const id = typeof body.id === 'string' ? body.id : '';
      if (!id) { res.status(400).json({ error: 'Missing dispatch id' }); return; }
      const existing = (await redis.get<AmbulanceDispatch[]>(REDIS_KEY)) ?? [];
      const idx = existing.findIndex((d) => d.id === id);
      if (idx === -1) { res.status(404).json({ error: 'Dispatch not found' }); return; }
      existing[idx] = {
        ...existing[idx],
        ...(typeof body.status === 'string' ? { status: body.status as AmbulanceDispatch['status'] } : {}),
        ...(typeof body.acknowledgedByED === 'boolean' ? { acknowledgedByED: body.acknowledgedByED } : {}),
      };
      await redis.set(REDIS_KEY, existing);
      res.status(200).json({ ok: true, dispatch: existing[idx] });
      return;
    }

    if (req.method === 'DELETE') {
      const idParam = req.query?.id;
      const id = Array.isArray(idParam) ? idParam[0] : idParam;
      const clearAll = req.query?.all === 'true';
      if (clearAll) {
        await redis.del(REDIS_KEY);
        res.status(200).json({ ok: true });
        return;
      }
      if (!id) { res.status(400).json({ error: 'Missing id query parameter' }); return; }
      const existing = (await redis.get<AmbulanceDispatch[]>(REDIS_KEY)) ?? [];
      await redis.set(REDIS_KEY, existing.filter((d) => d.id !== id));
      res.status(200).json({ ok: true });
      return;
    }

    res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    console.error('Error in /api/ambulances:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
}
