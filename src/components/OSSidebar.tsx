import React from 'react';
import { ActiveTab } from '../types/aura';
import {
  LayoutDashboard,
  Truck,
  BedDouble,
  Stethoscope,
  Cpu,
  FileText,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';

interface OSSidebarProps {
  activeTab: ActiveTab;
  setActiveTab: (tab: ActiveTab) => void;
  isDark: boolean;
  collapsed: boolean;
  onToggleCollapse: () => void;
}

const OS_MODULES: {
  id: ActiveTab;
  label: string;
  subtitle: string;
  icon: React.ReactNode;
}[] = [
  {
    id: 'command_center',
    label: 'AURA HUD',
    subtitle: 'Core & Telemetry',
    icon: <LayoutDashboard className="w-4 h-4 shrink-0" />,
  },
  {
    id: 'ambulances',
    label: 'EMS Ambulances',
    subtitle: 'Live Dispatch',
    icon: <Truck className="w-4 h-4 shrink-0" />,
  },
  {
    id: 'resources',
    label: 'Resources & Beds',
    subtitle: 'ICU & Blood Bank',
    icon: <BedDouble className="w-4 h-4 shrink-0" />,
  },
  {
    id: 'doctors',
    label: 'Doctor Allocation',
    subtitle: 'Staffing & Shifts',
    icon: <Stethoscope className="w-4 h-4 shrink-0" />,
  },
  {
    id: 'aura',
    label: 'AURA Console',
    subtitle: 'Voice & Transcript',
    icon: <Cpu className="w-4 h-4 shrink-0" />,
  },
  {
    id: 'specs',
    label: 'System Specs',
    subtitle: 'OS Architecture',
    icon: <FileText className="w-4 h-4 shrink-0" />,
  },
];

export const OSSidebar: React.FC<OSSidebarProps> = ({
  activeTab,
  setActiveTab,
  isDark,
  collapsed,
  onToggleCollapse,
}) => {
  return (
    <>
      {/* Desktop OS Left Column */}
      <aside
        className={`hidden md:flex flex-col justify-between shrink-0 border-r transition-all duration-200 select-none ${
          collapsed ? 'w-[72px]' : 'w-60'
        } ${
          isDark
            ? 'bg-[#0B0B0D]/90 border-[#F5A623]/15 text-[#F4F1EA]'
            : 'bg-[#EFECE4]/90 border-amber-900/15 text-[#141418]'
        }`}
      >
        <div className="p-3 space-y-4">
          {/* OS Dock Header */}
          <div className="flex items-center justify-between px-1.5 pt-1">
            {!collapsed && (
              <span className="text-[10px] font-mono uppercase tracking-[0.2em] text-[#D4A373]/75 font-semibold">
                OS Modules
              </span>
            )}
            <button
              type="button"
              onClick={onToggleCollapse}
              title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
                isDark
                  ? 'border-[#F5A623]/15 text-[#D4A373] hover:text-[#F5A623] hover:border-[#F5A623]/40'
                  : 'border-amber-900/15 text-stone-600 hover:text-stone-900'
              } ${collapsed ? 'mx-auto' : ''}`}
            >
              {collapsed ? <PanelLeftOpen className="w-3.5 h-3.5" /> : <PanelLeftClose className="w-3.5 h-3.5" />}
            </button>
          </div>

          {/* Module List */}
          <nav className="space-y-1.5">
            {OS_MODULES.map((mod) => {
              const isActive = activeTab === mod.id;
              return (
                <button
                  key={mod.id}
                  type="button"
                  onClick={() => setActiveTab(mod.id)}
                  title={collapsed ? mod.label : undefined}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                    isActive
                      ? isDark
                        ? 'bg-[#F5A623]/14 border-[#F5A623]/50 text-[#F5A623] shadow-[0_0_16px_rgba(245,166,35,0.12)]'
                        : 'bg-white border-amber-600/35 text-amber-800 shadow-xs'
                      : isDark
                        ? 'border-transparent text-[#D4A373]/80 hover:text-[#F4F1EA] hover:bg-white/[0.04]'
                        : 'border-transparent text-stone-600 hover:text-stone-900 hover:bg-white/60'
                  } ${collapsed ? 'justify-center px-2' : ''}`}
                >
                  <span className={isActive ? 'text-[#F5A623]' : 'opacity-80'}>{mod.icon}</span>
                  {!collapsed && (
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold truncate">{mod.label}</div>
                      <div className="text-[10px] font-mono opacity-65 truncate">{mod.subtitle}</div>
                    </div>
                  )}
                  {!collapsed && isActive && (
                    <span className="h-1.5 w-1.5 rounded-full bg-[#F5A623] shrink-0" />
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom OS Kernel Status */}
        <div className="p-3 border-t border-[#F5A623]/10">
          {collapsed ? (
            <div className="flex justify-center py-1" title="AURA OS Online">
              <span className="h-2 w-2 rounded-full bg-[#F5A623] animate-pulse" />
            </div>
          ) : (
            <div
              className={`p-3 rounded-xl border font-mono text-[10px] space-y-1 ${
                isDark
                  ? 'bg-[#141418]/80 border-[#F5A623]/15 text-[#D4A373]/80'
                  : 'bg-white/70 border-amber-900/15 text-stone-600'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[#F5A623] font-semibold">AURA_OS v4.0</span>
                <span className="inline-flex items-center gap-1 text-emerald-400">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  LIVE
                </span>
              </div>
              <div className="opacity-70">AUTONOMOUS KERNEL</div>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile OS Dock Strip */}
      <div
        className={`md:hidden flex items-center gap-1.5 px-3 py-2 overflow-x-auto scrollbar-none border-b ${
          isDark ? 'bg-[#0B0B0D]/95 border-[#F5A623]/15' : 'bg-[#EFECE4]/95 border-amber-900/15'
        }`}
      >
        {OS_MODULES.map((mod) => {
          const isActive = activeTab === mod.id;
          return (
            <button
              key={mod.id}
              type="button"
              onClick={() => setActiveTab(mod.id)}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-mono whitespace-nowrap border cursor-pointer transition-all ${
                isActive
                  ? 'bg-[#F5A623] text-[#0E0E10] border-[#F5A623] font-bold'
                  : isDark
                    ? 'bg-[#141418] border-[#F5A623]/15 text-[#D4A373]'
                    : 'bg-white border-amber-900/15 text-stone-700'
              }`}
            >
              {mod.icon}
              <span>{mod.label}</span>
            </button>
          );
        })}
      </div>
    </>
  );
};
