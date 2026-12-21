import React, { useState, useEffect } from 'react';
import { ActiveTab } from './types/aura';
import { Navbar } from './components/Navbar';
import { OSSidebar } from './components/OSSidebar';
import { SystemArchitectureView } from './components/SystemArchitectureView';
import { PatientOperationsView } from './components/PatientOperationsView';
import { CommandCenterView } from './components/CommandCenterView';
import { AmbulanceDispatchView } from './components/AmbulanceDispatchView';
import { DoctorAllocationView } from './components/DoctorAllocationView';
import { AuraAssistantView } from './components/AuraAssistantView';
import { systemArchitectureData } from './data/systemSpecs';
import { initAuraVoiceUnlock, setAuraUtteranceHandler, speakAsAura } from './utils/auraVoice';
import { handleUserMessageForAura } from './utils/auraBrain';
import { fetchRemoteAmbulances, loadAmbulanceDispatches, saveAmbulanceDispatches } from './utils/ambulanceStorage';
import { autoHandleDispatchesWithJarvis } from './utils/jarvisEngine';

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('command_center');
  const [copied, setCopied] = useState<boolean>(false);
  const [isDark, setIsDark] = useState<boolean>(true);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(false);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
  }, [isDark]);

  useEffect(() => {
    const cleanup = initAuraVoiceUnlock();
    setAuraUtteranceHandler((spokenText) => {
      void handleUserMessageForAura(spokenText, {
        setActiveTab,
        setIsDark,
      });
    });

    speakAsAura(
      'AURA core online. I have balanced ICU and isolation beds, matched all on-duty specialists, and I am monitoring the E M S corridor.'
    );

    // Persistent global AURA EMS monitor so AURA keeps acting & speaking across all tabs
    const runGlobalMonitor = async () => {
      const remote = await fetchRemoteAmbulances();
      const source = remote ?? loadAmbulanceDispatches();
      const { updated, changed } = autoHandleDispatchesWithJarvis(source);
      if (changed) {
        saveAmbulanceDispatches(updated);
      } else if (remote && JSON.stringify(remote) !== JSON.stringify(loadAmbulanceDispatches())) {
        saveAmbulanceDispatches(remote);
      }
    };

    void runGlobalMonitor();
    const pollId = window.setInterval(() => void runGlobalMonitor(), 1500);

    return () => {
      cleanup();
      window.clearInterval(pollId);
    };
  }, []);

  // Compile clinical system architecture specifications in Markdown
  const handleCopyAll = () => {
    let md = `# ${systemArchitectureData.fullTitle}\n`;
    md += `**System:** ${systemArchitectureData.systemName} (${systemArchitectureData.version})\n`;
    md += `**Classification:** ${systemArchitectureData.classification}\n`;
    md += `**Regulatory Scope:** ${systemArchitectureData.regulatoryScope}\n\n`;

    md += `## 1. Executive System Overview\n${systemArchitectureData.executiveOverview}\n\n`;

    md += `## 2. Clinical Problem Statement & Hospital Failure Modes\n`;
    md += `${systemArchitectureData.problemStatement.clinicalContext}\n\n`;
    systemArchitectureData.problemStatement.operationalFailureModes.forEach((fm, i) => {
      md += `### Failure Mode ${i + 1}: ${fm.mode}\n${fm.description}\n\n`;
    });

    md += `## 3. End-to-End System Architecture & Ingestion Pipeline\n`;
    md += `${systemArchitectureData.systemArchitecture.overview}\n\n`;
    systemArchitectureData.systemArchitecture.dataFlowStages.forEach(s => {
      md += `### Stage ${s.step}: ${s.name}\n`;
      md += `- **Protocol:** ${s.protocol}\n`;
      md += `- **Computational Latency:** ${s.latency}\n`;
      md += `- **Description:** ${s.description}\n\n`;
    });

    md += `## 4. Core Features & Algorithmic Formulations\n\n`;
    systemArchitectureData.coreFeatures.forEach((cat, i) => {
      md += `### ${i + 1}. ${cat.category}\n\n`;
      cat.modules.forEach(m => {
        md += `#### ${m.name}\n`;
        md += `- **Algorithmic Formulation:** ${m.algorithms}\n`;
        md += `- **Implementation Specifications:** ${m.specifications}\n\n`;
      });
    });

    md += `## 5. Production Tech Stack & Hardware Specs\n\n`;
    systemArchitectureData.suggestedTechStack.forEach(t => {
      md += `### ${t.tier}\n`;
      t.components.forEach(c => {
        md += `- **${c.name}**: ${c.purpose}\n`;
      });
      md += `\n`;
    });

    md += `## 6. Quantified Clinical & Operational Outcomes\n\n`;
    systemArchitectureData.keyBenefits.forEach(b => {
      md += `### ${b.domain}\n`;
      md += `- **Metric:** ${b.metric}\n`;
      md += `- **Clinical Context:** ${b.detail}\n\n`;
    });

    md += `## 7. Enterprise Clinical Deployment Roadmap\n\n`;
    systemArchitectureData.deploymentRoadmap.forEach(r => {
      md += `- **${r.phase}:** ${r.deliverables}\n`;
    });
    md += `\n`;

    navigator.clipboard.writeText(md);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className={`min-h-screen flex flex-col transition-colors duration-300 ${
      isDark ? 'aura-hud-dark text-[#F4F1EA]' : 'aura-hud-light text-[#141418]'
    }`}>
      {/* Enterprise Top Navigation Bar */}
      <Navbar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        onCopyAll={handleCopyAll}
        onPrint={handlePrint}
        copied={copied}
        isDark={isDark}
        toggleTheme={() => setIsDark(!isDark)}
      />

      {/* OS Shell: Left Module Column + Main Operational Viewport */}
      <div className="flex-1 flex flex-col md:flex-row min-h-0">
        <OSSidebar
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          isDark={isDark}
          collapsed={sidebarCollapsed}
          onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        />

        <main className="flex-1 min-w-0 pb-12 overflow-y-auto">
          <div key={activeTab} className="aura-view-enter">
          {activeTab === 'command_center' && (
          <CommandCenterView 
            isDark={isDark} 
            onNavigateToAmbulances={() => setActiveTab('ambulances')}
            onNavigateToDoctors={() => setActiveTab('doctors')}
            onNavigateToTab={(tab) => setActiveTab(tab)}
          />
        )}
        {activeTab === 'ambulances' && (
          <AmbulanceDispatchView isDark={isDark} />
        )}
        {activeTab === 'resources' && (
          <PatientOperationsView 
            isDark={isDark} 
            activeSubTab="resources" 
            onSubTabChange={(tab) => setActiveTab(tab as ActiveTab)} 
          />
        )}
        {activeTab === 'doctors' && (
          <DoctorAllocationView isDark={isDark} />
        )}
        {activeTab === 'aura' && (
          <AuraAssistantView
            isDark={isDark}
            onNavigateToTab={(tab) => setActiveTab(tab)}
            onToggleDark={(dark) => setIsDark(dark)}
          />
        )}

          {activeTab === 'specs' && (
            <SystemArchitectureView isDark={isDark} />
          )}
          </div>
        </main>
      </div>

      {/* Production Clinical Footer */}
      <footer className={`border-t px-6 py-5 text-xs font-mono transition-colors ${
        isDark ? 'bg-[#0E0E10]/90 border-[#F5A623]/15 text-[#D4A373]/70' : 'bg-[#F4F1EA]/90 border-amber-900/15 text-stone-600'
      }`}>
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-[#F5A623]" />
            <span className={`font-semibold ${isDark ? 'text-[#F4F1EA]' : 'text-stone-900'}`}>AuraHealth OS</span>
            <span aria-hidden="true">·</span>
            <span>Autonomous Clinical HUD</span>
            <span aria-hidden="true">·</span>
            <span className="text-[#F5A623]">v4.0</span>
          </div>
          <div className="flex items-center gap-3 text-[11px]">
            <span>EMS Telematics</span>
            <span className="opacity-40">/</span>
            <span>MILP Bed Matrix</span>
            <span className="opacity-40">/</span>
            <span>Physician Allocation</span>
            <span className="opacity-40">/</span>
            <span>Blood Reserves</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
