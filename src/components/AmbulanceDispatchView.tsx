import React, { useState, useEffect } from 'react';
import { AmbulanceDispatch } from '../types/aura';
import { AmbulanceTelemetry } from './AmbulanceTelemetry';
import {
  loadAmbulanceDispatches,
  saveAmbulanceDispatches,
  fetchRemoteAmbulances,
  postRemoteAmbulance,
  patchRemoteAmbulance,
  deleteRemoteAmbulance,
} from '../utils/ambulanceStorage';
import { initialDoctors } from '../data/mockDoctorData';
import { autoHandleDispatchesWithJarvis } from '../utils/jarvisEngine';
import { Truck, Clock, MapPin, Wrench, CheckCircle2, Radio, Droplet, Plus, Trash2, X, AlertTriangle, ShieldCheck, ArrowRight, Search, Cpu } from 'lucide-react';

interface AmbulanceDispatchViewProps {
  isDark?: boolean;
}

export const AmbulanceDispatchView: React.FC<AmbulanceDispatchViewProps> = ({ isDark = false }) => {
  const [fleet, setFleet] = useState<AmbulanceDispatch[]>([]);
  const [selectedUnitId, setSelectedUnitId] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [equipmentChecked, setEquipmentChecked] = useState<{ [key: string]: boolean }>({});
  const [acknowledgedNotice, setAcknowledgedNotice] = useState<string | null>(null);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState<boolean>(false);

  // New Dispatch Form State
  const [formData, setFormData] = useState({
    callSign: '',
    unitType: 'ALS (Advanced Life Support)' as AmbulanceDispatch['unitType'],
    status: 'Inbound to Hospital' as AmbulanceDispatch['status'],
    etaMins: 6,
    priorityCode: 'Code 3 (Emergent/Lights & Sirens)' as AmbulanceDispatch['priorityCode'],
    incidentLocation: '',
    patientAge: 45,
    patientGender: 'Male',
    chiefComplaint: '',
    patientNotes: '',
    destinationBay: 'Trauma Bay 1' as AmbulanceDispatch['requiredResources']['destinationBay'],
    assignedDoctorId: 'DOC-01',
    medicalEquipment: [] as string[],
    bloodUnitsOminus: 2,
    bloodUnitsFFP: 0,
    crewNotes: ''
  });

  // Load from real user storage on mount, sync across components, and poll /api/ambulances for live EMS updates
  useEffect(() => {
    const applyWithJarvis = (list: AmbulanceDispatch[]) => {
      const { updated, changed } = autoHandleDispatchesWithJarvis(list);
      setFleet(updated);
      if (changed) {
        saveAmbulanceDispatches(updated);
      }
      if (updated.length > 0 && !selectedUnitId) {
        setSelectedUnitId(updated[0].id);
      }
    };

    const loadData = () => {
      applyWithJarvis(loadAmbulanceDispatches());
    };
    loadData();

    const syncFromRemote = async () => {
      const remote = await fetchRemoteAmbulances();
      if (!remote) return;
      const { updated: jarvisProcessed } = autoHandleDispatchesWithJarvis(remote);
      setFleet((prev) => {
        const mergedMap = new Map<string, AmbulanceDispatch>();
        for (const item of jarvisProcessed) {
          mergedMap.set(item.id, item);
        }
        for (const item of prev) {
          if (!mergedMap.has(item.id)) {
            mergedMap.set(item.id, item);
          }
        }
        const merged = Array.from(mergedMap.values());
        if (JSON.stringify(merged) !== JSON.stringify(prev)) {
          saveAmbulanceDispatches(merged);
          return merged;
        }
        return prev;
      });
    };

    syncFromRemote();
    const intervalId = window.setInterval(syncFromRemote, 1500);

    window.addEventListener('aura_ambulance_sync', loadData);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('aura_ambulance_sync', loadData);
    };
  }, []);

  const selectedUnit = fleet.find(u => u.id === selectedUnitId) || fleet[0];

  const handleAcknowledge = (unitId: string) => {
    const updated = fleet.map(u => u.id === unitId ? { ...u, acknowledgedByED: true } : u);
    setFleet(updated);
    saveAmbulanceDispatches(updated);
    void patchRemoteAmbulance(unitId, { acknowledgedByED: true });
    setAcknowledgedNotice(`Inbound requirements for ${selectedUnit?.callSign || 'unit'} acknowledged. Bay prepped.`);
    setTimeout(() => setAcknowledgedNotice(null), 3500);
  };

  const handleToggleEquipment = (eqName: string) => {
    setEquipmentChecked(prev => ({
      ...prev,
      [eqName]: !prev[eqName]
    }));
  };

  const handleDeleteUnit = (id: string) => {
    const updated = fleet.filter(u => u.id !== id);
    setFleet(updated);
    saveAmbulanceDispatches(updated);
    void deleteRemoteAmbulance(id);
    if (selectedUnitId === id && updated.length > 0) {
      setSelectedUnitId(updated[0].id);
    }
    setAcknowledgedNotice(`Dispatch ${id} removed.`);
    setTimeout(() => setAcknowledgedNotice(null), 2500);
  };

  const handleClearAll = () => {
    setFleet([]);
    saveAmbulanceDispatches([]);
    void deleteRemoteAmbulance(undefined, true);
    setSelectedUnitId('');
    setAcknowledgedNotice("All ambulance dispatches cleared. Ready for real user intake.");
    setTimeout(() => setAcknowledgedNotice(null), 3000);
  };

  const handleUpdateUnitStatus = (id: string, newStatus: AmbulanceDispatch['status']) => {
    const updated = fleet.map(u => u.id === id ? { ...u, status: newStatus } : u);
    setFleet(updated);
    saveAmbulanceDispatches(updated);
    void patchRemoteAmbulance(id, { status: newStatus });
    setAcknowledgedNotice(`Status updated to ${newStatus}.`);
    setTimeout(() => setAcknowledgedNotice(null), 2500);
  };

  // Create real user dispatch
  const handleCreateDispatch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.callSign || !formData.chiefComplaint) return;

    const assignedDoc = initialDoctors.find(d => d.id === formData.assignedDoctorId);

    const bloodProductsList: AmbulanceDispatch['requiredResources']['bloodProducts'] = [];
    if (formData.bloodUnitsOminus > 0) {
      bloodProductsList.push({
        product: "O-Negative Uncrossed PRBC",
        quantity: formData.bloodUnitsOminus,
        status: "Pre-Warmed in Bay"
      });
    }
    if (formData.bloodUnitsFFP > 0) {
      bloodProductsList.push({
        product: "Liquid Plasma (FFP)",
        quantity: formData.bloodUnitsFFP,
        status: "Thawing in Blood Bank"
      });
    }

    const newDispatch: AmbulanceDispatch = {
      id: `DISP-${Date.now().toString().slice(-4)}`,
      callSign: formData.callSign,
      unitType: formData.unitType,
      status: formData.status,
      etaMins: Number(formData.etaMins),
      priorityCode: formData.priorityCode,
      incidentLocation: formData.incidentLocation || "Highway Transit Corridor",
      patientSummary: {
        age: Number(formData.patientAge),
        gender: formData.patientGender,
        chiefComplaint: formData.chiefComplaint,
        notes: formData.patientNotes
      },
      requiredResources: {
        destinationBay: formData.destinationBay,
        medicalEquipment: formData.medicalEquipment.length > 0 ? formData.medicalEquipment : ["Rapid Blood Infuser", "Hamilton-T1 Ventilator"],
        bloodProducts: bloodProductsList,
        hospitalTeamActivation: formData.priorityCode.includes('Code 3') ? 'Level 1 Trauma Surgical Alert' : 'Urgent Emergency Care Team',
        bedAssignedId: formData.destinationBay.replace(/\s+/g, '-').slice(0, 8),
        assignedDoctorId: assignedDoc?.id,
        assignedDoctorName: assignedDoc?.name
      },
      crewNotes: formData.crewNotes || "En route to hospital emergency bay. Direct corridor clear.",
      acknowledgedByED: false
    };

    const updated = [newDispatch, ...fleet];
    setFleet(updated);
    saveAmbulanceDispatches(updated);
    void postRemoteAmbulance(newDispatch);
    setSelectedUnitId(newDispatch.id);
    setIsCreateModalOpen(false);

    // Reset form
    setFormData({
      callSign: '',
      unitType: 'ALS (Advanced Life Support)',
      status: 'Inbound to Hospital',
      etaMins: 6,
      priorityCode: 'Code 3 (Emergent/Lights & Sirens)',
      incidentLocation: '',
      patientAge: 45,
      patientGender: 'Male',
      chiefComplaint: '',
      patientNotes: '',
      destinationBay: 'Trauma Bay 1',
      assignedDoctorId: 'DOC-01',
      medicalEquipment: [],
      bloodUnitsOminus: 2,
      bloodUnitsFFP: 0,
      crewNotes: ''
    });

    setAcknowledgedNotice(`New dispatch ${newDispatch.callSign} logged and queued.`);
    setTimeout(() => setAcknowledgedNotice(null), 3500);
  };

  const handleSimulateTest = () => {
    const sample: AmbulanceDispatch = {
      id: `SIM-${Date.now().toString().slice(-4)}`,
      callSign: `MEDIC-${Math.floor(20 + Math.random() * 70)}`,
      unitType: 'ALS (Advanced Life Support)',
      status: 'Inbound to Hospital',
      etaMins: 7,
      priorityCode: 'Code 3 (Emergent/Lights & Sirens)',
      incidentLocation: 'Highway 101 Northbound',
      patientSummary: {
        age: 48,
        gender: 'Female',
        chiefComplaint: 'Acute Respiratory Distress / Trauma',
        notes: 'O2 15L NRB, IV access secured, en route.',
      },
      requiredResources: {
        destinationBay: 'Trauma Bay 1',
        medicalEquipment: ['Hamilton-T1 Ventilator', 'Rapid Blood Infuser'],
        bloodProducts: [{ product: 'O-Negative Uncrossed PRBC', quantity: 2, status: 'Pre-Warmed in Bay' }],
        hospitalTeamActivation: 'Level 1 Trauma Surgical Alert',
        bedAssignedId: 'Trauma-B1',
        assignedDoctorId: 'DOC-01',
        assignedDoctorName: 'Dr. Elena Rostova',
      },
      crewNotes: 'Test inbound alert for live UI preview.',
      acknowledgedByED: false,
    };
    const updated = [sample, ...fleet];
    setFleet(updated);
    saveAmbulanceDispatches(updated);
    void postRemoteAmbulance(sample);
    setSelectedUnitId(sample.id);
    setAcknowledgedNotice(`Test alert ${sample.callSign} logged.`);
    setTimeout(() => setAcknowledgedNotice(null), 3000);
  };

  const filteredFleet = fleet.filter(u => {
    if (statusFilter === 'inbound' && u.status !== 'Inbound to Hospital') return false;
    if (statusFilter === 'active' && u.status === 'Available') return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        u.callSign.toLowerCase().includes(q) ||
        u.patientSummary.chiefComplaint.toLowerCase().includes(q) ||
        u.requiredResources.destinationBay.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const inboundCount = fleet.filter(u => u.status === 'Inbound to Hospital').length;

  const cardBg = isDark
    ? 'bg-[#0C1322]/85 backdrop-blur-md border-slate-800/80 shadow-lg shadow-black/20'
    : 'bg-white border-slate-200/90 shadow-sm shadow-slate-200/40';
  const subCardBg = isDark
    ? 'bg-[#080D17]/80 border-slate-800/75'
    : 'bg-slate-50/90 border-slate-200/80';
  const headingColor = isDark ? 'text-white' : 'text-slate-900';
  const mutedTextColor = isDark ? 'text-slate-400' : 'text-slate-600';

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8">
      {/* Clean Header Banner with Create Dispatch Action */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-teal-600 dark:text-teal-400 mb-1.5 font-semibold">
            <span>Pre-Hospital Transport</span>
            <span aria-hidden="true">·</span>
            <span>EMS Inbound Dispatch System</span>
          </div>
          <h1 className={`text-2xl font-bold tracking-tight ${headingColor} flex flex-wrap items-center gap-3`}>
            <span>Ambulance Dispatches</span>
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-0.5 rounded-full bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/25">
              <span className="h-1.5 w-1.5 rounded-full bg-rose-500 animate-pulse" />
              {inboundCount} Inbound
            </span>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-mono font-medium px-2.5 py-0.5 rounded-full bg-teal-500/10 text-teal-600 dark:text-teal-400 border border-teal-500/25">
              Live Sync
            </span>
          </h1>
        </div>

        <div className="flex items-center gap-2">
          {/* Quick Filter Tabs */}
          <div className={`flex items-center gap-1 p-1 rounded-xl border text-xs font-medium ${
            isDark ? 'bg-[#0C1322]/90 border-slate-800/80' : 'bg-slate-100 border-slate-200'
          }`}>
            <button
              onClick={() => setStatusFilter('all')}
              className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                statusFilter === 'all'
                  ? isDark ? 'bg-teal-500 text-slate-950 font-bold' : 'bg-white text-teal-700 font-semibold shadow-xs'
                  : mutedTextColor
              }`}
            >
              All ({fleet.length})
            </button>
            <button
              onClick={() => setStatusFilter('inbound')}
              className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                statusFilter === 'inbound'
                  ? isDark ? 'bg-teal-500 text-slate-950 font-bold' : 'bg-white text-teal-700 font-semibold shadow-xs'
                  : mutedTextColor
              }`}
            >
              Inbound ({inboundCount})
            </button>
          </div>

          {/* Clear All Dispatches if fleet exists */}
          {fleet.length > 0 && (
            <button
              onClick={handleClearAll}
              className={`px-3 py-2 rounded-xl text-xs font-medium border transition-colors cursor-pointer ${
                isDark ? 'border-slate-800 text-slate-400 hover:text-rose-400 hover:border-rose-900' : 'border-slate-200 text-slate-600 hover:text-rose-600'
              }`}
              title="Clear all dispatches to zero"
            >
              Clear All
            </button>
          )}

          {/* Real User Dispatch Creation Button */}
          <button
            onClick={() => setIsCreateModalOpen(true)}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-500 hover:to-emerald-500 text-white font-semibold text-xs rounded-xl transition-all cursor-pointer shadow-sm shadow-teal-600/20 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Dispatch</span>
          </button>
        </div>
      </div>

      {/* Global Notice */}
      {acknowledgedNotice && (
        <div className={`p-3.5 rounded-xl border text-xs flex items-center gap-2 ${
          isDark ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-300' : 'bg-emerald-50 border-emerald-200 text-emerald-800'
        }`}>
          <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
          <span>{acknowledgedNotice}</span>
        </div>
      )}

      {/* Main Grid: Ambulance Fleet List (5 Cols) + Selected Inbound Details (7 Cols) */}
      {fleet.length === 0 ? (
        <div className={`p-12 text-center rounded-2xl border space-y-4 ${cardBg}`}>
          <div className="p-3.5 rounded-2xl bg-teal-500/10 border border-teal-500/20 w-14 h-14 mx-auto flex items-center justify-center text-teal-600 dark:text-teal-400">
            <Cpu className="w-7 h-7 animate-pulse" />
          </div>
          <h3 className={`text-base font-bold ${headingColor}`}>AURA EMS Radar Standing By</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Monitoring incoming dispatches from the EMS portal. Any incoming ambulance will be automatically acknowledged, assigned a receiving doctor, and pre-staged in its target bay.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Ambulance Units Column (5 Cols) */}
          <div className="lg:col-span-5 space-y-3">
            {/* Search Filter */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Filter by call sign, complaint, or bay..."
                className={`w-full pl-9 pr-3 py-2 rounded-xl border text-xs transition-colors outline-none ${
                  isDark
                    ? 'bg-[#0C1322]/90 border-slate-800 text-slate-200 placeholder:text-slate-500 focus:border-teal-500/60'
                    : 'bg-white border-slate-200 text-slate-800 placeholder:text-slate-400 focus:border-teal-500'
                }`}
              />
            </div>
            {filteredFleet.map(unit => {
              const isSelected = unit.id === selectedUnitId;
              const isInbound = unit.status === 'Inbound to Hospital';
              const isAir = unit.unitType === 'Air MedEvac';

              return (
                <div
                  key={unit.id}
                  onClick={() => setSelectedUnitId(unit.id)}
                  className={`p-4 rounded-2xl border transition-all cursor-pointer space-y-2.5 ${
                    isSelected
                      ? isDark
                        ? 'bg-[#0E1729] border-teal-500/75 shadow-lg shadow-teal-950/30 ring-1 ring-teal-500/25'
                        : 'bg-teal-50/70 border-teal-500 shadow-sm'
                      : isDark
                        ? 'bg-[#0C1322]/75 border-slate-800/80 hover:border-slate-700'
                        : 'bg-white border-slate-200/90 hover:border-teal-300'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Truck className={`w-4 h-4 ${isAir ? 'text-indigo-400' : 'text-teal-600 dark:text-teal-400'}`} />
                      <span className={`text-sm font-bold ${headingColor}`}>
                        {unit.callSign}
                      </span>
                    </div>
                    {isInbound ? (
                      <span className="flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/25 tabular-nums">
                        ETA {unit.etaMins}m
                      </span>
                    ) : (
                      <span className="px-2.5 py-0.5 rounded-full text-xs text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800/80">
                        {unit.status}
                      </span>
                    )}
                  </div>

                  <div className={`text-xs ${mutedTextColor} line-clamp-1`}>
                    {unit.patientSummary.chiefComplaint}
                  </div>

                  <div className="flex items-center justify-between text-xs text-slate-500 border-t border-slate-100 dark:border-slate-800/70 pt-2">
                    <span className="truncate max-w-[200px]">
                      Dest: <strong className={headingColor}>{unit.requiredResources.destinationBay}</strong>
                    </span>
                    <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                      ✓ AURA Mobilized
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Selected Unit Inbound Requirements & Pre-Arrival Checklist (7 Cols) */}
          {selectedUnit && (
            <div className="lg:col-span-7 space-y-6">
              {/* Transit & Patient Information */}
              <AmbulanceTelemetry unit={selectedUnit} isDark={isDark} />

              {/* REQUIRED BY AMBULANCE UPON ARRIVAL */}
              <div className={`p-6 rounded-2xl border space-y-5 ${cardBg}`}>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800/80 pb-3">
                  <div className="flex items-center gap-2">
                    <Wrench className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                    <h3 className={`text-sm font-bold ${headingColor}`}>
                      Hospital Supplies & Team Demanded by {selectedUnit.callSign}
                    </h3>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="px-3 py-1 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-xs font-semibold border border-emerald-500/20">
                      ✓ AURA Mobilized & Staged
                    </span>

                    <button
                      onClick={() => handleDeleteUnit(selectedUnit.id)}
                      className="p-1.5 text-slate-400 hover:text-rose-500 rounded-lg border border-transparent hover:border-slate-700 transition-colors cursor-pointer"
                      title="Delete dispatch"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Status Switcher for Real Dispatch Workflow */}
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="text-slate-400 text-[11px] font-medium">Update Status:</span>
                  {(['Inbound to Hospital', 'Arrived In-Bay', 'Available'] as AmbulanceDispatch['status'][]).map(st => (
                    <button
                      key={st}
                      onClick={() => handleUpdateUnitStatus(selectedUnit.id, st)}
                      className={`px-3 py-1 rounded-lg text-xs font-medium cursor-pointer transition-all ${
                        selectedUnit.status === st
                          ? 'bg-teal-600 text-white font-semibold shadow-xs'
                          : isDark ? 'bg-[#080D17] border border-slate-800 text-slate-400 hover:text-slate-200' : 'bg-slate-100 text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>

                {/* Destination Bay & Clinical Team */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className={`p-3.5 rounded-xl border space-y-1 ${subCardBg}`}>
                    <span className="text-slate-400 text-[10px] uppercase font-bold block">Assigned Trauma Bay</span>
                    <div className="text-sm font-bold text-teal-600 dark:text-teal-400">
                      {selectedUnit.requiredResources.destinationBay}
                    </div>
                    <div className="text-[11px] text-slate-500">Bay ID: {selectedUnit.requiredResources.bedAssignedId}</div>
                  </div>

                  <div className={`p-3.5 rounded-xl border space-y-1 ${subCardBg}`}>
                    <span className="text-slate-400 text-[10px] uppercase font-bold block">Designated Receiving Doctor</span>
                    <div className="text-xs font-bold text-rose-600 dark:text-rose-400">
                      {selectedUnit.requiredResources.assignedDoctorName || "Trauma Surgeon on Duty"}
                    </div>
                    <div className="text-[11px] text-slate-500">Pre-assigned lead physician</div>
                  </div>
                </div>

                {/* Medical Equipment Demanded */}
                <div className="space-y-2">
                  <div className="text-xs text-slate-400 font-semibold uppercase">
                    Specialized Equipment (Auto-Staged by AURA):
                  </div>
                  <div className="space-y-1.5">
                    {selectedUnit.requiredResources.medicalEquipment.map((eq, idx) => {
                      const isChecked = equipmentChecked[eq] ?? true;
                      return (
                        <div
                          key={idx}
                          onClick={() => handleToggleEquipment(eq)}
                          className={`flex items-center justify-between p-2.5 rounded-xl border text-xs cursor-pointer transition-colors ${
                            isChecked
                              ? isDark ? 'bg-teal-950/30 border-teal-700/60 text-teal-200' : 'bg-teal-50 border-teal-200 text-teal-900'
                              : isDark ? 'bg-[#080D17]/80 border-slate-800 text-slate-300' : 'bg-slate-50 border-slate-200 text-slate-700'
                          }`}
                        >
                          <span className="flex items-center gap-2">
                            <CheckCircle2 className={`w-4 h-4 ${isChecked ? "text-emerald-500" : "text-slate-400"}`} />
                            <span>{eq}</span>
                          </span>
                          <span className={`text-[10px] font-semibold uppercase ${isChecked ? "text-emerald-500" : "text-amber-500"}`}>
                            {isChecked ? "Auto-Staged by AURA" : "Standby"}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Blood Products Demanded */}
                {selectedUnit.requiredResources.bloodProducts.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-xs text-slate-400 font-semibold uppercase flex items-center gap-1.5">
                      <Droplet className="w-3.5 h-3.5 text-rose-500" />
                      <span>Demanded Blood Products:</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {selectedUnit.requiredResources.bloodProducts.map((bp, idx) => (
                        <div key={idx} className={`p-3 rounded-xl border text-xs space-y-1 ${subCardBg}`}>
                          <div className="flex justify-between font-bold">
                            <span className={headingColor}>{bp.product}</span>
                            <span className="text-rose-600 dark:text-rose-400">{bp.quantity} Units</span>
                          </div>
                          <div className="text-[11px] text-amber-600 dark:text-amber-400">
                            Status: {bp.status}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* CREATE REAL DISPATCH MODAL */}
      {isCreateModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className={`w-full max-w-xl p-6 rounded-2xl border max-h-[90vh] overflow-y-auto space-y-5 ${
            isDark ? 'bg-[#0C1322] border-slate-700/80 text-slate-100 shadow-2xl shadow-black/50' : 'bg-white border-slate-200 text-slate-900 shadow-xl'
          }`}>
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-bold">Log New Ambulance Dispatch</h3>
                <p className="text-xs text-slate-400">Enter real dispatch data, patient scenario, and required hospital supplies.</p>
              </div>
              <button
                onClick={() => setIsCreateModalOpen(false)}
                className="p-1 rounded-md text-slate-400 hover:text-slate-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateDispatch} className="space-y-4 text-xs font-mono">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1">Ambulance Call Sign *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Medic-07, Rescue-2"
                    value={formData.callSign}
                    onChange={e => setFormData({ ...formData, callSign: e.target.value })}
                    className={`w-full p-2 rounded-lg border ${
                      isDark ? 'bg-slate-950 border-slate-700' : 'bg-slate-50 border-slate-300'
                    }`}
                  />
                </div>

                <div>
                  <label className="block text-slate-400 mb-1">Transport Unit Type</label>
                  <select
                    value={formData.unitType}
                    onChange={e => setFormData({ ...formData, unitType: e.target.value as any })}
                    className={`w-full p-2 rounded-lg border ${
                      isDark ? 'bg-slate-950 border-slate-700' : 'bg-slate-50 border-slate-300'
                    }`}
                  >
                    <option value="ALS (Advanced Life Support)">ALS (Advanced Life Support)</option>
                    <option value="BLS (Basic Life Support)">BLS (Basic Life Support)</option>
                    <option value="Critical Care Transport">Critical Care Transport</option>
                    <option value="Air MedEvac">Air MedEvac (Helicopter)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1">ETA (Minutes)</label>
                  <input
                    type="number"
                    min="1"
                    max="60"
                    value={formData.etaMins}
                    onChange={e => setFormData({ ...formData, etaMins: parseInt(e.target.value) || 5 })}
                    className={`w-full p-2 rounded-lg border ${
                      isDark ? 'bg-slate-950 border-slate-700' : 'bg-slate-50 border-slate-300'
                    }`}
                  />
                </div>

                <div>
                  <label className="block text-slate-400 mb-1">Priority Code</label>
                  <select
                    value={formData.priorityCode}
                    onChange={e => setFormData({ ...formData, priorityCode: e.target.value as any })}
                    className={`w-full p-2 rounded-lg border ${
                      isDark ? 'bg-slate-950 border-slate-700' : 'bg-slate-50 border-slate-300'
                    }`}
                  >
                    <option value="Code 3 (Emergent/Lights & Sirens)">Code 3 (Emergent/Lights & Sirens)</option>
                    <option value="Code 2 (Urgent)">Code 2 (Urgent)</option>
                    <option value="Code 1 (Routine)">Code 1 (Routine)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-400 mb-1">Destination Bay</label>
                  <select
                    value={formData.destinationBay}
                    onChange={e => setFormData({ ...formData, destinationBay: e.target.value as any })}
                    className={`w-full p-2 rounded-lg border ${
                      isDark ? 'bg-slate-950 border-slate-700' : 'bg-slate-50 border-slate-300'
                    }`}
                  >
                    <option value="Trauma Bay 1">Trauma Bay 1</option>
                    <option value="Resuscitation Bay 2">Resuscitation Bay 2</option>
                    <option value="Negative-Pressure Suite 201">Negative-Pressure Suite 201</option>
                    <option value="Cardiac Cath Lab">Cardiac Cath Lab</option>
                    <option value="Acute Bay 4">Acute Bay 4</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-slate-400 mb-1">Incident Location</label>
                <input
                  type="text"
                  placeholder="e.g. Highway 101 Mile 14, Downtown Metro Plaza"
                  value={formData.incidentLocation}
                  onChange={e => setFormData({ ...formData, incidentLocation: e.target.value })}
                  className={`w-full p-2 rounded-lg border ${
                    isDark ? 'bg-slate-950 border-slate-700' : 'bg-slate-50 border-slate-300'
                  }`}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-slate-400 mb-1">Patient Chief Complaint / Scenario *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Motor vehicle collision, chest pain, stroke symptoms"
                    value={formData.chiefComplaint}
                    onChange={e => setFormData({ ...formData, chiefComplaint: e.target.value })}
                    className={`w-full p-2 rounded-lg border ${
                      isDark ? 'bg-slate-950 border-slate-700' : 'bg-slate-50 border-slate-300'
                    }`}
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Age / Gender</label>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      min="1"
                      max="110"
                      value={formData.patientAge}
                      onChange={e => setFormData({ ...formData, patientAge: parseInt(e.target.value) || 40 })}
                      className={`w-16 p-2 rounded-lg border ${
                        isDark ? 'bg-slate-950 border-slate-700' : 'bg-slate-50 border-slate-300'
                      }`}
                    />
                    <select
                      value={formData.patientGender}
                      onChange={e => setFormData({ ...formData, patientGender: e.target.value })}
                      className={`flex-1 p-2 rounded-lg border ${
                        isDark ? 'bg-slate-950 border-slate-700' : 'bg-slate-50 border-slate-300'
                      }`}
                    >
                      <option value="Male">Male</option>
                      <option value="Female">Female</option>
                    </select>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-slate-400 mb-1">Assigned Receiving Specialist Doctor</label>
                <select
                  value={formData.assignedDoctorId}
                  onChange={e => setFormData({ ...formData, assignedDoctorId: e.target.value })}
                  className={`w-full p-2 rounded-lg border ${
                    isDark ? 'bg-slate-950 border-slate-700' : 'bg-slate-50 border-slate-300'
                  }`}
                >
                  {initialDoctors.map(d => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.specialty})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1">Pre-Arrive O- Blood (Units)</label>
                  <input
                    type="number"
                    min="0"
                    max="10"
                    value={formData.bloodUnitsOminus}
                    onChange={e => setFormData({ ...formData, bloodUnitsOminus: parseInt(e.target.value) || 0 })}
                    className={`w-full p-2 rounded-lg border ${
                      isDark ? 'bg-slate-950 border-slate-700' : 'bg-slate-50 border-slate-300'
                    }`}
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Pre-Arrive Plasma FFP (Units)</label>
                  <input
                    type="number"
                    min="0"
                    max="10"
                    value={formData.bloodUnitsFFP}
                    onChange={e => setFormData({ ...formData, bloodUnitsFFP: parseInt(e.target.value) || 0 })}
                    className={`w-full p-2 rounded-lg border ${
                      isDark ? 'bg-slate-950 border-slate-700' : 'bg-slate-50 border-slate-300'
                    }`}
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-400 mb-1">Paramedic Scene / Field Notes</label>
                <textarea
                  rows={2}
                  placeholder="e.g. IV access established, collar applied, ETA confirmed"
                  value={formData.patientNotes}
                  onChange={e => setFormData({ ...formData, patientNotes: e.target.value })}
                  className={`w-full p-2 rounded-lg border ${
                    isDark ? 'bg-slate-950 border-slate-700' : 'bg-slate-50 border-slate-300'
                  }`}
                />
              </div>

              <div className="flex justify-end gap-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsCreateModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-400 hover:text-slate-200 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-500 hover:to-emerald-500 text-white text-xs font-semibold rounded-xl cursor-pointer shadow-sm shadow-teal-600/20"
                >
                  Log & Dispatch Unit
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
