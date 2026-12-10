import React, { useState } from 'react';
import { Truck, BedDouble, Stethoscope, ArrowRight, X } from 'lucide-react';
import { ActiveTab } from '../types/aura';

interface SimpleGuideBannerProps {
  onNavigateTab: (tab: ActiveTab) => void;
  isDark?: boolean;
}

export const SimpleGuideBanner: React.FC<SimpleGuideBannerProps> = ({ onNavigateTab, isDark = false }) => {
  const [isOpen, setIsOpen] = useState<boolean>(false);

  return (
    <div className="w-full">
      {/* Sleek Minimal Trigger Banner */}
      {!isOpen ? (
        <div className={`px-4 py-3 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs transition-all ${
          isDark
            ? 'bg-[#0C1322]/75 border-slate-800/80 text-slate-300 hover:border-teal-500/30 shadow-md shadow-black/15'
            : 'bg-white border-slate-200/90 text-slate-700 hover:border-teal-300 shadow-xs'
        }`}>
          <div className="flex items-center gap-2.5">
            <span className="relative flex h-2.5 w-2.5 shrink-0">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-teal-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-teal-500" />
            </span>
            <span className="font-medium">
              Hospital Workflow: <span className="text-teal-600 dark:text-teal-400 font-semibold">Inbound Ambulances</span> &rarr; <span className="text-emerald-600 dark:text-emerald-400 font-semibold">Resource Staging</span> &rarr; <span className="text-sky-600 dark:text-sky-400 font-semibold">Specialist Allocation</span>
            </span>
          </div>
          <button
            onClick={() => setIsOpen(true)}
            className={`px-3.5 py-1.5 rounded-xl font-semibold text-xs cursor-pointer transition-all shrink-0 ${
              isDark
                ? 'bg-teal-500/15 text-teal-300 border border-teal-500/30 hover:bg-teal-500/25'
                : 'bg-teal-50 text-teal-700 border border-teal-200 hover:bg-teal-100'
            }`}
          >
            Quick Guide
          </button>
        </div>
      ) : (
        /* Expanded Clean Modal/Card */
        <div className={`p-5 rounded-2xl border space-y-4 transition-all ${
          isDark
            ? 'bg-[#0C1322]/95 border-teal-500/30 text-slate-200 shadow-xl shadow-black/30'
            : 'bg-white border-teal-200 text-slate-800 shadow-md'
        }`}>
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800/80 pb-3">
            <span className="font-bold text-sm text-slate-900 dark:text-white">
              How AuraHealth Works (3 Simple Steps)
            </span>
            <button
              onClick={() => setIsOpen(false)}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer transition-colors"
              title="Close guide"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            {/* Step 1 */}
            <div
              onClick={() => onNavigateTab('ambulances')}
              className={`p-4 rounded-xl border space-y-2 cursor-pointer transition-all hover:-translate-y-0.5 ${
                isDark
                  ? 'bg-[#080D17]/80 border-slate-800/80 hover:border-teal-500/50'
                  : 'bg-slate-50/90 border-slate-200/80 hover:border-teal-300'
              }`}
            >
              <div className="flex items-center justify-between text-[11px] font-semibold text-teal-600 dark:text-teal-400">
                <span>1. Ambulances Alert ER</span>
                <span className="p-1.5 rounded-lg bg-teal-500/10">
                  <Truck className="w-3.5 h-3.5" />
                </span>
              </div>
              <p className="text-slate-500 dark:text-slate-400 leading-relaxed text-[11px]">
                Paramedics stream live arrival ETAs and request blood or equipment before reaching the bay.
              </p>
              <span className="text-[11px] text-teal-600 dark:text-teal-400 font-semibold flex items-center gap-1">
                View Fleet <ArrowRight className="w-3 h-3" />
              </span>
            </div>

            {/* Step 2 */}
            <div
              onClick={() => onNavigateTab('resources')}
              className={`p-4 rounded-xl border space-y-2 cursor-pointer transition-all hover:-translate-y-0.5 ${
                isDark
                  ? 'bg-[#080D17]/80 border-slate-800/80 hover:border-emerald-500/50'
                  : 'bg-slate-50/90 border-slate-200/80 hover:border-emerald-300'
              }`}
            >
              <div className="flex items-center justify-between text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                <span>2. Prep Beds & Blood</span>
                <span className="p-1.5 rounded-lg bg-emerald-500/10">
                  <BedDouble className="w-3.5 h-3.5" />
                </span>
              </div>
              <p className="text-slate-500 dark:text-slate-400 leading-relaxed text-[11px]">
                Hospital reserves an ICU bed, stages blood units, and pre-powers resuscitation machines.
              </p>
              <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold flex items-center gap-1">
                View Resources <ArrowRight className="w-3 h-3" />
              </span>
            </div>

            {/* Step 3 */}
            <div
              onClick={() => onNavigateTab('doctors')}
              className={`p-4 rounded-xl border space-y-2 cursor-pointer transition-all hover:-translate-y-0.5 ${
                isDark
                  ? 'bg-[#080D17]/80 border-slate-800/80 hover:border-sky-500/50'
                  : 'bg-slate-50/90 border-slate-200/80 hover:border-sky-300'
              }`}
            >
              <div className="flex items-center justify-between text-[11px] font-semibold text-sky-600 dark:text-sky-400">
                <span>3. Assign Specialists</span>
                <span className="p-1.5 rounded-lg bg-sky-500/10">
                  <Stethoscope className="w-3.5 h-3.5" />
                </span>
              </div>
              <p className="text-slate-500 dark:text-slate-400 leading-relaxed text-[11px]">
                Surgeons and cardiologists are automatically matched to patients so care starts immediately.
              </p>
              <span className="text-[11px] text-sky-600 dark:text-sky-400 font-semibold flex items-center gap-1">
                View Doctors <ArrowRight className="w-3 h-3" />
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
