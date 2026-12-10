import React, { useState, useEffect } from 'react';
import { initialBeds, initialBloodInventory } from '../data/mockDiagnosticData';
import { loadAmbulanceDispatches, fetchRemoteAmbulances, saveAmbulanceDispatches } from '../utils/ambulanceStorage';
import { initialDoctors } from '../data/mockDoctorData';
import {
  autoHandleDispatchesWithJarvis,
  autoOptimizeResourcesWithJarvis,
  loadJarvisLogs,
  JarvisLogEntry,
} from '../utils/jarvisEngine';
import { speakAsAura } from '../utils/auraVoice';
import { ActiveTab, AmbulanceDispatch } from '../types/aura';
import { BedDouble, Droplet, Bell, MapPin, Truck, Stethoscope, Clock, CheckCircle2, ChevronDown, ChevronUp, ArrowRight, Cpu, Volume2 } from 'lucide-react';

interface CommandCenterViewProps {
  isDark?: boolean;
  onNavigateToAmbulances?: () => void;
  onNavigateToDoctors?: () => void;
  onNavigateToTab?: (tab: ActiveTab) => void;
}

type WardKey = 'icu' | 'isolation' | 'trauma' | 'stepdown';

export const CommandCenterView: React.FC<CommandCenterViewProps> = ({
  isDark = false,
  onNavigateToAmbulances,
  onNavigateToDoctors,
  onNavigateToTab
}) => {
  const [fleet, setFleet] = useState<AmbulanceDispatch[]>([]);
  const [jarvisLogs, setJarvisLogs] = useState<JarvisLogEntry[]>(() => loadJarvisLogs());
  const [selectedWard, setSelectedWard] = useState<WardKey | null>(null);
  const [rightPanelTab, setRightPanelTab] = useState<'jarvis' | 'doctors'>('jarvis');
  const [actionToast, setActionToast] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState<string>(() =>
    new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  );

  // Compute autonomous beds & blood state via JARVIS on mount
  const [{ nextBeds: autoBeds, nextBlood: autoBlood }] = useState(() =>
    autoOptimizeResourcesWithJarvis(initialBeds, initialBloodInventory, [], loadAmbulanceDispatches())
  );

  useEffect(() => {
    const processFleet = (incoming: AmbulanceDispatch[]) => {
      const { updated, changed } = autoHandleDispatchesWithJarvis(incoming);
      setFleet(updated);
      if (changed) {
        saveAmbulanceDispatches(updated);
      }
      setJarvisLogs(loadJarvisLogs());
    };

    processFleet(loadAmbulanceDispatches());

    const syncRemote = async () => {
      const remote = await fetchRemoteAmbulances();
      if (remote) {
        processFleet(remote);
      }
    };
    syncRemote();

    const pollId = window.setInterval(syncRemote, 1500);
    const timeInterval = window.setInterval(() => {
      setCurrentTime(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    }, 30000);

    const onSync = () => processFleet(loadAmbulanceDispatches());
    const onLog = () => setJarvisLogs(loadJarvisLogs());

    window.addEventListener('aura_ambulance_sync', onSync);
    window.addEventListener('aura_jarvis_log', onLog);
    return () => {
      window.clearInterval(pollId);
      window.clearInterval(timeInterval);
      window.removeEventListener('aura_ambulance_sync', onSync);
      window.removeEventListener('aura_jarvis_log', onLog);
    };
  }, []);

  const showToast = (msg: string) => {
    setActionToast(msg);
    window.setTimeout(() => setActionToast(null), 3200);
  };

  const handleVoiceBriefing = () => {
    const emsSummary = closestAmbulance
      ? `One incoming ambulance, ${closestAmbulance.callSign}, arriving in ${closestAmbulance.etaMins} minutes for ${closestAmbulance.patientSummary.chiefComplaint}. Trauma Bay and ${closestAmbulance.requiredResources.assignedDoctorName || 'specialist lead'} are mobilized.`
      : 'No inbound ambulances at this moment. E M S radar is standing by.';
    const briefing = `AURA operational report. ${openBeds} of ${totalBeds} hospital beds are open. ${availableDocs} specialists are ready on shift, and ${totalOminus} units of O negative blood are in reserve. ${emsSummary}`;
    speakAsAura(briefing, { interrupt: true });
    showToast('AURA is delivering a live voice briefing.');
  };

  const totalBeds = autoBeds.length;
  const occupiedBeds = autoBeds.filter(b => b.status === 'Occupied').length;
  const openBeds = totalBeds - occupiedBeds;
  const occupancyRate = Math.round((occupiedBeds / totalBeds) * 100);

  const totalOminus = autoBlood.find(b => b.bloodType === 'O-')?.prbcUnits || 0;
  const inboundUnits = fleet.filter(u => u.status === 'Inbound to Hospital');
  const availableDocs = initialDoctors.filter(d => d.status === 'Available').length;
  const closestAmbulance = inboundUnits[0] || fleet[0];

  const handleTabRoute = (tab: ActiveTab) => {
    if (onNavigateToTab) {
      onNavigateToTab(tab);
    } else if (tab === 'ambulances' && onNavigateToAmbulances) {
      onNavigateToAmbulances();
    } else if (tab === 'doctors' && onNavigateToDoctors) {
      onNavigateToDoctors();
    }
  };

  const wards: { key: WardKey; name: string; open: number; total: number; note: string; beds: typeof autoBeds }[] = [
    {
      key: 'icu',
      name: 'ICU Floor',
      open: autoBeds.filter(b => b.ward.includes('ICU') && b.status === 'Available').length,
      total: autoBeds.filter(b => b.ward.includes('ICU')).length,
      note: 'AURA balanced · Ventilators ready',
      beds: autoBeds.filter(b => b.ward.includes('ICU')),
    },
    {
      key: 'isolation',
      name: 'Isolation Suites',
      open: autoBeds.filter(b => b.ward.includes('Isolation') && b.status === 'Available').length,
      total: autoBeds.filter(b => b.ward.includes('Isolation')).length,
      note: 'HEPA negative-pressure locked',
      beds: autoBeds.filter(b => b.ward.includes('Isolation')),
    },
    {
      key: 'trauma',
      name: 'Trauma & ED Bays',
      open: autoBeds.filter(b => (b.ward.includes('Trauma') || b.ward.includes('Emergency')) && b.status === 'Available').length,
      total: autoBeds.filter(b => b.ward.includes('Trauma') || b.ward.includes('Emergency')).length,
      note: closestAmbulance ? `Auto-mobilized for ${closestAmbulance.callSign}` : 'Auto-standby for EMS intake',
      beds: autoBeds.filter(b => b.ward.includes('Trauma') || b.ward.includes('Emergency')),
    },
    {
      key: 'stepdown',
      name: 'Step-Down & Telemetry',
      open: autoBeds.filter(b => !b.ward.includes('ICU') && !b.ward.includes('Isolation') && !b.ward.includes('Trauma') && !b.ward.includes('Emergency') && b.status === 'Available').length,
      total: autoBeds.filter(b => !b.ward.includes('ICU') && !b.ward.includes('Isolation') && !b.ward.includes('Trauma') && !b.ward.includes('Emergency')).length,
      note: 'Continuous telemetry active',
      beds: autoBeds.filter(b => !b.ward.includes('ICU') && !b.ward.includes('Isolation') && !b.ward.includes('Trauma') && !b.ward.includes('Emergency')),
    },
  ];

  const cardBg = isDark
    ? 'bg-[#0C1322]/85 backdrop-blur-md border-slate-800/80 shadow-lg shadow-black/20'
    : 'bg-white border-slate-200/90 shadow-sm shadow-slate-200/40';
  const subCardBg = isDark
    ? 'bg-[#080D17]/80 border-slate-800/75'
    : 'bg-slate-50/90 border-slate-200/80';
  const headingColor = isDark ? 'text-white' : 'text-slate-900';

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8">
      {/* Executive Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-mono uppercase tracking-wider text-teal-600 dark:text-teal-400 font-semibold mb-1">
            AURA Autonomous Hospital Core
          </p>
          <h1 className={`text-2xl sm:text-3xl font-bold tracking-tight ${headingColor}`}>
            Central Operations
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={handleVoiceBriefing}
            className="inline-flex items-center gap-2 text-xs font-semibold px-3.5 py-1.5 rounded-full bg-teal-500/15 hover:bg-teal-500/25 text-teal-600 dark:text-teal-300 border border-teal-500/30 cursor-pointer transition-colors"
          >
            <Volume2 className="w-3.5 h-3.5 text-teal-500" />
            <span>AURA Voice Briefing</span>
          </button>
          <span className="inline-flex items-center gap-2 text-xs font-medium px-3 py-1.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25">
            <Cpu className="w-3.5 h-3.5 animate-pulse" />
            Autopilot Active
          </span>
          <span className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl border text-xs font-mono ${
            isDark ? 'bg-[#0C1322]/85 border-slate-800/80 text-slate-300' : 'bg-white border-slate-200 text-slate-700 shadow-xs'
          }`}>
            <Clock className="w-3.5 h-3.5 text-teal-500" />
            <span className="tabular-nums font-semibold">{currentTime}</span>
          </span>
        </div>
      </div>

      {/* Feedback Toast */}
      {actionToast && (
        <div className={`p-4 rounded-2xl border text-sm flex items-center gap-2.5 ${
          isDark ? 'bg-teal-950/50 border-teal-500/40 text-teal-200' : 'bg-teal-50 border-teal-200 text-teal-900'
        }`}>
          <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
          <span>{actionToast}</span>
        </div>
      )}

      {/* Row 1: 4 Spacious KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
        <button
          type="button"
          onClick={() => handleTabRoute('resources')}
          className={`p-6 rounded-2xl border text-left transition-all cursor-pointer hover:border-teal-500/50 hover:-translate-y-0.5 ${cardBg}`}
        >
          <div className="flex items-center justify-between mb-4">
            <span className="text-sm font-medium text-slate-500 dark:text-slate-400">Open Beds</span>
            <span className="p-2.5 rounded-xl bg-teal-500/10 text-teal-600 dark:text-teal-400">
              <BedDouble className="w-5 h-5" />
            </span>
          </div>
          <div className={`text-3xl font-bold font-mono tabular-nums ${headingColor}`}>
            {openBeds} <span className="text-sm font-normal text-slate-400">/ {totalBeds}</span>
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-2">
            {occupancyRate}% occupied · Auto-balanced
          </div>
        </button>

        <button
          type="button"
          onClick={onNavigateToAmbulances}
          className={`p-6 rounded-2xl border text-left transition-all cursor-pointer hover:border-rose-500/50 hover:-translate-y-0.5 ${cardBg}`}
        >
          <div className="flex items-center justify-between mb-4">
            <span className="text-sm font-medium text-slate-500 dark:text-slate-400">Inbound Ambulances</span>
            <span className="p-2.5 rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400">
              <Truck className="w-5 h-5" />
            </span>
          </div>
          <div className="text-3xl font-bold font-mono tabular-nums text-rose-600 dark:text-rose-400">
            {inboundUnits.length}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-2 truncate">
            {closestAmbulance ? `Auto-staged: ${closestAmbulance.callSign} (${closestAmbulance.etaMins}m)` : 'Radar monitoring EMS corridor'}
          </div>
        </button>

        <button
          type="button"
          onClick={onNavigateToDoctors}
          className={`p-6 rounded-2xl border text-left transition-all cursor-pointer hover:border-sky-500/50 hover:-translate-y-0.5 ${cardBg}`}
        >
          <div className="flex items-center justify-between mb-4">
            <span className="text-sm font-medium text-slate-500 dark:text-slate-400">Doctors on Shift</span>
            <span className="p-2.5 rounded-xl bg-sky-500/10 text-sky-600 dark:text-sky-400">
              <Stethoscope className="w-5 h-5" />
            </span>
          </div>
          <div className="text-3xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
            {availableDocs} <span className="text-sm font-normal text-slate-400">/ {initialDoctors.length}</span>
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-2">
            Auto-matched to active cases
          </div>
        </button>

        <button
          type="button"
          onClick={() => handleTabRoute('resources')}
          className={`p-6 rounded-2xl border text-left transition-all cursor-pointer hover:border-amber-500/50 hover:-translate-y-0.5 ${cardBg}`}
        >
          <div className="flex items-center justify-between mb-4">
            <span className="text-sm font-medium text-slate-500 dark:text-slate-400">O- Blood Supply</span>
            <span className="p-2.5 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400">
              <Droplet className="w-5 h-5" />
            </span>
          </div>
          <div className="text-3xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400">
            {totalOminus} <span className="text-sm font-normal text-slate-400">Units</span>
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 mt-2">
            Reserves monitored automatically
          </div>
        </button>
      </div>

      {/* Row 2: Main 2-Column Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column (7 Cols): Autonomous EMS Mobilization + Ward Capacity */}
        <div className="lg:col-span-7 space-y-6">
          {/* Autonomous Inbound EMS Card */}
          {closestAmbulance ? (
            <div className={`p-6 rounded-2xl border space-y-4 ${
              isDark
                ? 'bg-gradient-to-br from-rose-950/35 via-[#0C1322]/90 to-[#0C1322] border-rose-500/35'
                : 'bg-gradient-to-br from-rose-50/90 to-white border-rose-200'
            }`}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 rounded-xl bg-rose-600 text-white">
                    <Truck className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2 text-xs font-mono font-semibold text-teal-600 dark:text-teal-400 uppercase">
                      <span className="h-2 w-2 rounded-full bg-teal-500 animate-ping" />
                      AURA Auto-Mobilized Bay
                    </div>
                    <h2 className={`text-lg font-bold ${headingColor}`}>
                      {closestAmbulance.callSign} · Arriving in {closestAmbulance.etaMins} mins
                    </h2>
                  </div>
                </div>

                {onNavigateToAmbulances && (
                  <button
                    onClick={onNavigateToAmbulances}
                    className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold rounded-xl transition-colors cursor-pointer"
                  >
                    Inspect Telemetry
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                <div className={`p-3.5 rounded-xl border ${subCardBg}`}>
                  <div className="text-xs text-slate-400 mb-0.5">Patient Scenario</div>
                  <div className={`font-semibold ${headingColor}`}>
                    {closestAmbulance.patientSummary.gender}, {closestAmbulance.patientSummary.age}y · {closestAmbulance.patientSummary.chiefComplaint}
                  </div>
                </div>
                <div className={`p-3.5 rounded-xl border ${subCardBg}`}>
                  <div className="text-xs text-slate-400 mb-0.5">Auto-Assigned Bay & Lead</div>
                  <div className="font-semibold text-teal-600 dark:text-teal-400">
                    {closestAmbulance.requiredResources.destinationBay} · {closestAmbulance.requiredResources.assignedDoctorName || 'Dr. Elena Rostova'}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className={`p-6 rounded-2xl border flex items-center justify-between gap-4 ${cardBg}`}>
              <div className="flex items-center gap-3.5">
                <div className="p-3 rounded-xl bg-teal-500/10 text-teal-600 dark:text-teal-400 shrink-0">
                  <Cpu className="w-5 h-5 animate-pulse" />
                </div>
                <div>
                  <h2 className={`text-sm font-bold ${headingColor}`}>AURA EMS Radar Standing By</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Continuously listening to the EMS corridor. Incoming ambulances will automatically mobilize bays, equipment, and specialists.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Clean Interactive Ward Capacity List */}
          <div className={`p-6 rounded-2xl border space-y-4 ${cardBg}`}>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <MapPin className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                <h2 className={`text-base font-bold ${headingColor}`}>Autonomous Ward Capacity</h2>
              </div>
              <button
                onClick={() => handleTabRoute('resources')}
                className="text-xs font-semibold text-teal-600 dark:text-teal-400 hover:underline flex items-center gap-1 cursor-pointer"
              >
                <span>View Matrix</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="space-y-2.5">
              {wards.map((ward) => {
                const isSelected = selectedWard === ward.key;
                const fillPct = ward.total > 0 ? Math.round(((ward.total - ward.open) / ward.total) * 100) : 0;

                return (
                  <div key={ward.key} className={`rounded-xl border transition-colors ${subCardBg}`}>
                    <button
                      type="button"
                      onClick={() => setSelectedWard(isSelected ? null : ward.key)}
                      className="w-full p-4 flex items-center justify-between gap-4 text-left cursor-pointer"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <span className={`text-sm font-semibold ${headingColor}`}>{ward.name}</span>
                          <span className="text-xs font-mono font-bold text-teal-600 dark:text-teal-400">
                            {ward.open} / {ward.total} Open
                          </span>
                        </div>
                        <div className="w-full bg-slate-200 dark:bg-slate-800 h-1.5 rounded-full overflow-hidden">
                          <div
                            className="bg-gradient-to-r from-teal-500 to-emerald-400 h-full rounded-full"
                            style={{ width: `${fillPct}%` }}
                          />
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">{ward.note}</div>
                      </div>
                      <span className="text-slate-400 shrink-0">
                        {isSelected ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                      </span>
                    </button>

                    {isSelected && (
                      <div className="px-4 pb-4 pt-1 grid grid-cols-1 sm:grid-cols-2 gap-2 border-t border-slate-200 dark:border-slate-800/70">
                        {ward.beds.map((b) => (
                          <div
                            key={b.id}
                            className={`p-2.5 rounded-lg border flex items-center justify-between text-xs ${
                              isDark ? 'bg-[#0C1322] border-slate-800' : 'bg-white border-slate-200'
                            }`}
                          >
                            <div>
                              <span className={`font-mono font-bold ${headingColor}`}>{b.id}</span>
                              <div className="text-[11px] text-slate-500 truncate max-w-[150px]">
                                {b.patientName || 'Ready for intake'}
                              </div>
                            </div>
                            <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                              b.status === 'Available'
                                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                : 'bg-slate-500/15 text-slate-500 dark:text-slate-400'
                            }`}>
                              {b.status}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right Column (5 Cols): JARVIS Autonomous Decisions Log & Specialists */}
        <div className="lg:col-span-5">
          <div className={`p-6 rounded-2xl border space-y-5 ${cardBg}`}>
            <div className="flex items-center justify-between gap-2">
              <div className={`flex items-center gap-1 p-1 rounded-xl border text-xs font-medium ${
                isDark ? 'bg-[#080D17] border-slate-800' : 'bg-slate-100 border-slate-200'
              }`}>
                <button
                  onClick={() => setRightPanelTab('jarvis')}
                  className={`px-3 py-1.5 rounded-lg cursor-pointer transition-all ${
                    rightPanelTab === 'jarvis'
                      ? isDark ? 'bg-teal-500 text-slate-950 font-bold' : 'bg-white text-teal-700 font-semibold shadow-xs'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  AURA Actions
                </button>
                <button
                  onClick={() => setRightPanelTab('doctors')}
                  className={`px-3 py-1.5 rounded-lg cursor-pointer transition-all ${
                    rightPanelTab === 'doctors'
                      ? isDark ? 'bg-teal-500 text-slate-950 font-bold' : 'bg-white text-teal-700 font-semibold shadow-xs'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  Doctors ({availableDocs} Ready)
                </button>
              </div>

              {rightPanelTab === 'doctors' && onNavigateToDoctors && (
                <button
                  onClick={onNavigateToDoctors}
                  className="text-xs font-semibold text-teal-600 dark:text-teal-400 hover:underline cursor-pointer"
                >
                  Full Roster &rarr;
                </button>
              )}
            </div>

            {rightPanelTab === 'jarvis' ? (
              <div className="space-y-2.5 text-sm">
                {jarvisLogs.slice(0, 6).map(log => (
                  <div key={log.id} className={`p-3.5 rounded-xl border flex items-start gap-3 ${subCardBg}`}>
                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold mt-0.5 shrink-0 ${
                      log.category === 'EMS'
                        ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                        : log.category === 'BEDS'
                          ? 'bg-teal-500/15 text-teal-600 dark:text-teal-400'
                          : log.category === 'BLOOD'
                            ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                            : 'bg-sky-500/15 text-sky-600 dark:text-sky-400'
                    }`}>
                      {log.category}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className={`text-xs leading-relaxed ${headingColor}`}>{log.message}</div>
                      <div className="text-[10px] font-mono text-slate-400 mt-1">Executed at {log.time}</div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="space-y-2.5 text-sm">
                {initialDoctors.slice(0, 5).map(doc => (
                  <div
                    key={doc.id}
                    className={`p-3.5 rounded-xl border flex items-center justify-between gap-3 ${subCardBg}`}
                  >
                    <div className="min-w-0">
                      <div className={`font-semibold truncate ${headingColor}`}>{doc.name}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate">{doc.specialty}</div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                        doc.status === 'Available'
                          ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
                          : doc.status === 'Assigned / In Bay'
                            ? 'bg-teal-500/10 text-teal-600 dark:text-teal-400 border-teal-500/20'
                            : 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-indigo-500/20'
                      }`}>
                        {doc.status}
                      </span>
                      <button
                        onClick={() => {
                          const msg = `Dispatching stat callback to ${doc.name} on ${doc.pager}.`;
                          speakAsAura(msg, { interrupt: true });
                          showToast(`AURA dispatched stat callback to ${doc.name} (${doc.pager}).`);
                        }}
                        title={`Page ${doc.name}`}
                        className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
                          isDark
                            ? 'bg-slate-900 border-slate-700 text-teal-400 hover:bg-teal-500/15'
                            : 'bg-white border-slate-200 text-teal-700 hover:bg-teal-50'
                        }`}
                      >
                        <Bell className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
