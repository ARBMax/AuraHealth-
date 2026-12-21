import React, { useState } from 'react';
import { BedUnit, Doctor } from '../types/aura';
import { executeDoctorAssignment, loadLiveDoctors } from '../utils/doctorAssignmentEngine';
import { loadLiveBeds, saveLiveBeds } from '../utils/resourceStore';
import { X, UserPlus, BedDouble, Stethoscope } from 'lucide-react';

interface AddPatientModalProps {
  isOpen: boolean;
  onClose: () => void;
  onPatientAdded: (summary: string) => void;
  isDark?: boolean;
}

const ADDED_PATIENTS_KEY = 'aura_added_patients_v1';

export interface AddedPatientRecord {
  id: string;
  name: string;
  age: number;
  gender: string;
  complaint: string;
  urgency: 'Critical' | 'Urgent' | 'Routine';
  bedId?: string;
  doctorId?: string;
  doctorName?: string;
  createdAt: string;
}

export const loadAddedPatients = (): AddedPatientRecord[] => {
  try {
    const raw = localStorage.getItem(ADDED_PATIENTS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore
  }
  return [];
};

export const saveAddedPatient = (record: AddedPatientRecord) => {
  const existing = loadAddedPatients();
  try {
    localStorage.setItem(ADDED_PATIENTS_KEY, JSON.stringify([record, ...existing]));
    window.dispatchEvent(new Event('aura_patients_update'));
  } catch {
    // ignore
  }
};

export const AddPatientModal: React.FC<AddPatientModalProps> = ({
  isOpen,
  onClose,
  onPatientAdded,
  isDark = true,
}) => {
  const [name, setName] = useState('');
  const [age, setAge] = useState('42');
  const [gender, setGender] = useState('Male');
  const [complaint, setComplaint] = useState('');
  const [urgency, setUrgency] = useState<'Critical' | 'Urgent' | 'Routine'>('Urgent');
  const [selectedBedId, setSelectedBedId] = useState('');
  const [selectedDoctorId, setSelectedDoctorId] = useState('');

  if (!isOpen) return null;

  const availableBeds: BedUnit[] = loadLiveBeds().filter((b) => b.status === 'Available');
  const doctors: Doctor[] = loadLiveDoctors().filter(
    (d) => d.status !== 'In Procedure / OR' && d.currentPatientIds.length < d.maxPatientLoad
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    const cleanComplaint = complaint.trim();
    if (!cleanName || !cleanComplaint) return;

    const patientId = `PAT-${Date.now().toString().slice(-4)}`;
    const chosenDoc = doctors.find((d) => d.id === selectedDoctorId);
    const caseLabel = selectedBedId
      ? `${selectedBedId} · ${cleanName} (${cleanComplaint})`
      : `${cleanName} (${cleanComplaint})`;

    // 1. Update selected bed in shared live store
    if (selectedBedId) {
      const allBeds = loadLiveBeds();
      const updatedBeds = allBeds.map((b) =>
        b.id === selectedBedId
          ? {
              ...b,
              status: 'Occupied' as const,
              patientId,
              patientName: chosenDoc ? `${cleanName} · ${chosenDoc.name}` : cleanName,
            }
          : b
      );
      saveLiveBeds(updatedBeds);
    }

    // 2. Assign doctor (also syncs to /api/doctor-assignments for AuraHealth-doctor badges #800/#801)
    if (chosenDoc) {
      executeDoctorAssignment({
        doctorId: chosenDoc.id,
        caseLabel,
        urgency,
        trigger: 'Manual',
        status: 'AUTO-ASSIGNED',
        rationale: `Manually admitted patient (${urgency}) — assigned to ${chosenDoc.name}.`,
      });
    }

    // 3. Persist patient record & notify HUD
    saveAddedPatient({
      id: patientId,
      name: cleanName,
      age: Number(age) || 0,
      gender,
      complaint: cleanComplaint,
      urgency,
      bedId: selectedBedId || undefined,
      doctorId: chosenDoc?.id,
      doctorName: chosenDoc?.name,
      createdAt: new Date().toISOString(),
    });

    const summary = `Added ${cleanName}${selectedBedId ? ` to ${selectedBedId}` : ''}${chosenDoc ? ` · Assigned ${chosenDoc.name}` : ''}.`;
    onPatientAdded(summary);
    setName('');
    setComplaint('');
    setSelectedBedId('');
    setSelectedDoctorId('');
    onClose();
  };

  const inputCls = isDark
    ? 'w-full px-3 py-2 rounded-xl border border-[#F5A623]/20 bg-[#0E0E10] text-[#F4F1EA] text-xs outline-none focus:border-[#F5A623]/70'
    : 'w-full px-3 py-2 rounded-xl border border-amber-900/20 bg-white text-stone-900 text-xs outline-none focus:border-amber-600';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div
        className={`w-full max-w-md rounded-2xl border p-5 shadow-2xl ${
          isDark
            ? 'bg-[#141418] border-[#F5A623]/30 text-[#F4F1EA]'
            : 'bg-white border-amber-900/20 text-stone-900'
        }`}
      >
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2 text-[#F5A623] font-mono text-xs font-semibold uppercase tracking-wider">
            <UserPlus className="w-4 h-4" />
            <span>Admit New Patient</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-[#D4A373] hover:text-[#F4F1EA] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="block text-[10px] font-mono uppercase tracking-wider text-[#D4A373] mb-1">
              Patient Name *
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Jordan Lee"
              className={inputCls}
            />
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="block text-[10px] font-mono uppercase tracking-wider text-[#D4A373] mb-1">
                Age
              </label>
              <input
                type="number"
                min="0"
                max="120"
                value={age}
                onChange={(e) => setAge(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label className="block text-[10px] font-mono uppercase tracking-wider text-[#D4A373] mb-1">
                Gender
              </label>
              <select value={gender} onChange={(e) => setGender(e.target.value)} className={inputCls}>
                <option value="Male">Male</option>
                <option value="Female">Female</option>
                <option value="Other">Other</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-mono uppercase tracking-wider text-[#D4A373] mb-1">
                Urgency
              </label>
              <select
                value={urgency}
                onChange={(e) => setUrgency(e.target.value as 'Critical' | 'Urgent' | 'Routine')}
                className={inputCls}
              >
                <option value="Critical">Critical</option>
                <option value="Urgent">Urgent</option>
                <option value="Routine">Routine</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[10px] font-mono uppercase tracking-wider text-[#D4A373] mb-1">
              Chief Complaint *
            </label>
            <input
              type="text"
              required
              value={complaint}
              onChange={(e) => setComplaint(e.target.value)}
              placeholder="e.g. Chest pain, shortness of breath"
              className={inputCls}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <label className="flex items-center gap-1 text-[10px] font-mono uppercase tracking-wider text-[#D4A373] mb-1">
                <BedDouble className="w-3 h-3 text-[#F5A623]" />
                Assign Bed (Optional)
              </label>
              <select value={selectedBedId} onChange={(e) => setSelectedBedId(e.target.value)} className={inputCls}>
                <option value="">— No bed yet —</option>
                {availableBeds.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.id} ({b.ward})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="flex items-center gap-1 text-[10px] font-mono uppercase tracking-wider text-[#D4A373] mb-1">
                <Stethoscope className="w-3 h-3 text-[#F5A623]" />
                Assign Doctor (Optional)
              </label>
              <select
                value={selectedDoctorId}
                onChange={(e) => setSelectedDoctorId(e.target.value)}
                className={inputCls}
              >
                <option value="">— Unassigned —</option>
                {doctors.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.currentPatientIds.length}/{d.maxPatientLoad})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl border border-[#F5A623]/20 text-xs font-mono text-[#D4A373] hover:text-[#F4F1EA] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#F5A623] to-[#D4A373] text-[#0E0E10] text-xs font-bold hover:brightness-110 cursor-pointer"
            >
              Add Patient
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
