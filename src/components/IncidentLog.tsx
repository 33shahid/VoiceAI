import React, { useMemo, useState } from "react";
import { Download, Search, Trash2 } from "lucide-react";
import type { IncidentRecord } from "../types/forensics";

interface IncidentLogProps {
  incidents: IncidentRecord[];
  onClearIncidents: () => void;
}

type VerdictFilter = "ALL" | "SYNTHETIC_CLONE" | "SUSPICIOUS" | "AUTHENTIC_HUMAN";

export const IncidentLog: React.FC<IncidentLogProps> = ({
  incidents,
  onClearIncidents,
}) => {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<VerdictFilter>("ALL");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return incidents.filter((item) => {
      if (filter !== "ALL" && item.verdict !== filter) return false;
      if (!q) return true;
      return (
        item.sourceLabel.toLowerCase().includes(q) ||
        item.transcript.toLowerCase().includes(q) ||
        item.actionTaken.toLowerCase().includes(q)
      );
    });
  }, [incidents, filter, search]);

  const selectedIncident = useMemo(
    () => incidents.find((i) => i.id === selectedId) ?? filtered[0] ?? null,
    [incidents, filtered, selectedId]
  );

  const handleDownloadCsv = () => {
    const header = [
      "ID",
      "Timestamp",
      "Source",
      "Verdict",
      "CloneConfidencePct",
      "ActionTaken",
      "LatencyMs",
      "Transcript",
    ];
    const rows = filtered.map((r) => [
      r.id,
      r.timestamp,
      `"${r.sourceLabel.replace(/"/g, '""')}"`,
      r.verdict,
      String(r.cloneConfidence),
      r.actionTaken,
      String(r.latencyMs),
      `"${r.transcript.replace(/"/g, '""')}"`,
    ]);
    const csv = [header.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `voxshield-incidents-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Security Incident Log
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Audit trail of inspected voice streams, forensic artifacts, and
            automated quarantine actions.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={handleDownloadCsv}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download CSV</span>
          </button>
          <button
            type="button"
            disabled={incidents.length === 0}
            onClick={onClearIncidents}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-red-700 bg-white border border-slate-300 hover:bg-red-50 disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Clear Log</span>
          </button>
        </div>
      </div>

      {/* Filter & Search Toolbar */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit overflow-x-auto">
          {(
            [
              { id: "ALL", label: "All Events" },
              { id: "SYNTHETIC_CLONE", label: "Blocked Clones" },
              { id: "SUSPICIOUS", label: "Suspicious" },
              { id: "AUTHENTIC_HUMAN", label: "Verified Human" },
            ] as { id: VerdictFilter; label: string }[]
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filter === tab.id
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by source or transcript..."
            className="w-full h-9 pl-8 pr-3 text-xs bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <h2 className="text-sm font-semibold text-slate-900">
            No inspected voice streams logged yet
          </h2>
          <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
            Run a live microphone check, upload an audio sample, or synthesize an
            attack in the simulator to populate forensic audit records.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Table */}
          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50/70">
                    <th className="py-2.5 px-4">Time</th>
                    <th className="py-2.5 px-4">Source</th>
                    <th className="py-2.5 px-4">Verdict</th>
                    <th className="py-2.5 px-4 text-right">Confidence</th>
                    <th className="py-2.5 px-4 text-right">Latency</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filtered.map((item) => {
                    const isSelected = selectedIncident?.id === item.id;
                    const verdictColor =
                      item.verdict === "SYNTHETIC_CLONE"
                        ? "text-red-700 font-medium"
                        : item.verdict === "SUSPICIOUS"
                        ? "text-amber-700 font-medium"
                        : "text-emerald-700 font-medium";
                    return (
                      <tr
                        key={item.id}
                        onClick={() => setSelectedId(item.id)}
                        className={`h-10 cursor-pointer transition-colors ${
                          isSelected ? "bg-slate-50" : "hover:bg-slate-50/60"
                        }`}
                      >
                        <td className="py-2.5 px-4 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                          {new Date(item.timestamp).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                            second: "2-digit",
                          })}
                        </td>
                        <td className="py-2.5 px-4 text-slate-900 font-medium max-w-[220px] truncate">
                          {item.sourceLabel}
                        </td>
                        <td className={`py-2.5 px-4 whitespace-nowrap ${verdictColor}`}>
                          {item.verdict === "SYNTHETIC_CLONE"
                            ? "Blocked Clone"
                            : item.verdict === "SUSPICIOUS"
                            ? "Suspicious"
                            : "Verified Human"}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-900">
                          {item.cloneConfidence}%
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-500">
                          {item.latencyMs} ms
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Detail Inspector */}
          {selectedIncident && (
            <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div>
                <div className="text-xs text-slate-500">
                  {selectedIncident.sourceType} ·{" "}
                  {new Date(selectedIncident.timestamp).toLocaleString()}
                </div>
                <h2 className="text-sm font-semibold text-slate-900 mt-1">
                  {selectedIncident.sourceLabel}
                </h2>
              </div>

              <div className="pt-3 border-t border-slate-100 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-500">Action Enforced</span>
                  <span className="font-mono font-medium text-slate-900">
                    {selectedIncident.actionTaken}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">HF Rolloff</span>
                  <span className="font-mono tabular-nums text-slate-900">
                    {Math.round(selectedIncident.dspMetrics.highFreqRolloffHz)} Hz
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Zero-Floor Ratio</span>
                  <span className="font-mono tabular-nums text-slate-900">
                    {(selectedIncident.dspMetrics.zeroFloorRatio * 100).toFixed(1)}%
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Pitch Jitter</span>
                  <span className="font-mono tabular-nums text-slate-900">
                    {selectedIncident.dspMetrics.pitchJitterPct.toFixed(2)}%
                  </span>
                </div>
              </div>

              {selectedIncident.detectedArtifacts.length > 0 && (
                <div className="pt-3 border-t border-slate-100">
                  <h3 className="text-xs font-semibold text-slate-900 mb-1.5">
                    Forensic Findings
                  </h3>
                  <ul className="space-y-1 text-xs text-slate-600">
                    {selectedIncident.detectedArtifacts.map((a, i) => (
                      <li key={i}>– {a}</li>
                    ))}
                  </ul>
                </div>
              )}

              {selectedIncident.transcript && (
                <div className="pt-3 border-t border-slate-100">
                  <h3 className="text-xs font-semibold text-slate-900 mb-1">
                    Transcript
                  </h3>
                  <p className="text-xs text-slate-600 italic leading-relaxed">
                    "{selectedIncident.transcript}"
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
