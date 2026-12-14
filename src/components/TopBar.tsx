import React from "react";
import { Mic, Square } from "lucide-react";
import type { NavView } from "../types/forensics";

interface TopBarProps {
  activeView: NavView;
  onSelectView: (view: NavView) => void;
  isMicActive: boolean;
  onToggleMic: () => void;
  incidentCount: number;
}

const NAV_ITEMS: { id: NavView; label: string }[] = [
  { id: "monitor", label: "Live Monitor" },
  { id: "simulator", label: "Attack Simulator" },
  { id: "rules", label: "Prevention Rules" },
  { id: "incidents", label: "Incident Log" },
];

export const TopBar: React.FC<TopBarProps> = ({
  activeView,
  onSelectView,
  isMicActive,
  onToggleMic,
  incidentCount,
}) => {
  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-slate-200">
      <div className="max-w-[1320px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
        <button
          type="button"
          onClick={() => onSelectView("monitor")}
          className="text-lg font-semibold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
        >
          VoxShield
        </button>

        <nav
          aria-label="Primary"
          className="hidden md:flex items-center gap-7 text-sm font-medium"
        >
          {NAV_ITEMS.map((item) => {
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectView(item.id)}
                className={`relative py-5 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
                  active
                    ? "text-slate-900"
                    : "text-slate-500 hover:text-slate-900"
                }`}
              >
                <span>
                  {item.label}
                  {item.id === "incidents" && incidentCount > 0
                    ? ` (${incidentCount})`
                    : ""}
                </span>
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute bottom-0 left-0 right-0 h-0.5 bg-slate-900"
                  />
                )}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onToggleMic}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
              isMicActive
                ? "bg-red-600 text-white hover:bg-red-700"
                : "bg-slate-900 text-white hover:bg-slate-800"
            }`}
          >
            {isMicActive ? (
              <>
                <Square className="w-3.5 h-3.5 fill-current" />
                <span>Stop Live Mic</span>
              </>
            ) : (
              <>
                <Mic className="w-3.5 h-3.5" />
                <span>Start Live Mic</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Mobile navigation strip */}
      <nav
        aria-label="Mobile navigation"
        className="flex md:hidden items-center gap-5 px-6 pb-2.5 overflow-x-auto text-xs font-medium border-t border-slate-100"
      >
        {NAV_ITEMS.map((item) => {
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectView(item.id)}
              className={`py-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? "text-slate-900 border-b-2 border-slate-900"
                  : "text-slate-500"
              }`}
            >
              {item.label}
              {item.id === "incidents" && incidentCount > 0
                ? ` (${incidentCount})`
                : ""}
            </button>
          );
        })}
      </nav>
    </header>
  );
};
