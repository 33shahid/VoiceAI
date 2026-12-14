import React from "react";
import {
  CheckCircle2,
  AlertTriangle,
  ShieldX,
  Loader2,
  ShieldCheck,
} from "lucide-react";
import type {
  DspMetrics,
  GeminiForensicAnalysis,
  VerdictType,
} from "../types/forensics";

interface ForensicPanelProps {
  verdict: VerdictType;
  confidence: number;
  dspMetrics: DspMetrics;
  aiAnalysis: GeminiForensicAnalysis | null;
  isAnalyzingAi: boolean;
  aiError: string | null;
  latencyMs: number | null;
  onTriggerChallenge: () => void;
  onRetryAi?: () => void;
}

function getVerdictPresentation(verdict: VerdictType): {
  label: string;
  toneClass: string;
  barClass: string;
  icon: React.ReactNode;
} {
  switch (verdict) {
    case "SYNTHETIC_CLONE":
      return {
        label: "Synthetic Clone Detected",
        toneClass: "text-red-700",
        barClass: "bg-red-600",
        icon: <ShieldX className="w-4 h-4 text-red-600 shrink-0" />,
      };
    case "SUSPICIOUS":
      return {
        label: "Suspicious — Step-Up Required",
        toneClass: "text-amber-700",
        barClass: "bg-amber-500",
        icon: <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />,
      };
    case "AUTHENTIC_HUMAN":
      return {
        label: "Verified Human Speech",
        toneClass: "text-emerald-700",
        barClass: "bg-emerald-600",
        icon: <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />,
      };
    case "INSPECTING":
      return {
        label: "Inspecting Acoustic Stream",
        toneClass: "text-blue-700",
        barClass: "bg-blue-600",
        icon: <Loader2 className="w-4 h-4 text-blue-600 animate-spin shrink-0" />,
      };
    default:
      return {
        label: "Awaiting Audio Stream",
        toneClass: "text-slate-700",
        barClass: "bg-slate-400",
        icon: <ShieldCheck className="w-4 h-4 text-slate-400 shrink-0" />,
      };
  }
}

export const ForensicPanel: React.FC<ForensicPanelProps> = ({
  verdict,
  confidence,
  dspMetrics,
  aiAnalysis,
  isAnalyzingAi,
  aiError,
  latencyMs,
  onTriggerChallenge,
  onRetryAi,
}) => {
  const presentation = getVerdictPresentation(verdict);
  const clampedConfidence = Math.max(0, Math.min(100, Math.round(confidence)));

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between h-full">
      <div>
        <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-100">
          <div className="flex items-center gap-2 min-w-0">
            {presentation.icon}
            <h2 className={`text-sm font-semibold truncate ${presentation.toneClass}`}>
              {presentation.label}
            </h2>
          </div>
          <span className="font-mono tabular-nums text-sm font-semibold text-slate-900 shrink-0">
            {clampedConfidence}%
          </span>
        </div>

        {/* Confidence Meter */}
        <div className="mt-4">
          <div className="flex items-center justify-between text-xs text-slate-500 mb-1.5">
            <span>Clone Probability</span>
            <span className="font-mono tabular-nums">
              {latencyMs !== null ? `${latencyMs} ms AI latency` : "Real-time DSP"}
            </span>
          </div>
          <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
            <div
              className={`h-full transition-all duration-200 ${presentation.barClass}`}
              style={{ width: `${clampedConfidence}%` }}
            />
          </div>
        </div>

        {/* Acoustic Biometric Telemetry Table */}
        <div className="mt-5 pt-4 border-t border-slate-100">
          <h3 className="text-xs font-semibold text-slate-900 mb-3">
            Acoustic Biometric Telemetry
          </h3>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-1.5">
              <dt className="text-slate-500">HF Rolloff</dt>
              <dd className="font-mono tabular-nums text-slate-900 font-medium">
                {Math.round(dspMetrics.highFreqRolloffHz)} Hz
              </dd>
            </div>
            <div className="flex items-center justify-between border-b border-slate-100 pb-1.5">
              <dt className="text-slate-500">Pitch Jitter</dt>
              <dd className="font-mono tabular-nums text-slate-900 font-medium">
                {dspMetrics.pitchJitterPct.toFixed(2)}%
              </dd>
            </div>
            <div className="flex items-center justify-between border-b border-slate-100 pb-1.5">
              <dt className="text-slate-500">Zero-Floor</dt>
              <dd className="font-mono tabular-nums text-slate-900 font-medium">
                {(dspMetrics.zeroFloorRatio * 100).toFixed(1)}%
              </dd>
            </div>
            <div className="flex items-center justify-between border-b border-slate-100 pb-1.5">
              <dt className="text-slate-500">Spectral Flat.</dt>
              <dd className="font-mono tabular-nums text-slate-900 font-medium">
                {dspMetrics.spectralFlatness.toFixed(3)}
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-slate-500">HNR</dt>
              <dd className="font-mono tabular-nums text-slate-900 font-medium">
                {dspMetrics.hnrDb.toFixed(1)} dB
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-slate-500">Dynamic Range</dt>
              <dd className="font-mono tabular-nums text-slate-900 font-medium">
                {dspMetrics.dynamicRangeDb.toFixed(1)} dB
              </dd>
            </div>
          </dl>
        </div>

        {/* AI Forensic Verdict */}
        <div className="mt-5 pt-4 border-t border-slate-100">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-xs font-semibold text-slate-900">
              AI Forensic Breakdown
            </h3>
            {isAnalyzingAi && (
              <span className="text-xs text-blue-600 font-medium">
                Inspecting audio...
              </span>
            )}
          </div>

          {aiError && (
            <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-2.5 space-y-2">
              <p>{aiError}</p>
              {onRetryAi && (
                <button
                  type="button"
                  disabled={isAnalyzingAi}
                  onClick={onRetryAi}
                  className="px-2.5 py-1 text-xs font-medium text-red-800 bg-white border border-red-300 hover:bg-red-100 rounded-md transition-colors cursor-pointer"
                >
                  Retry AI Inspection
                </button>
              )}
            </div>
          )}

          {!aiError && !aiAnalysis && !isAnalyzingAi && (
            <p className="text-xs text-slate-500 leading-relaxed">
              Capture live microphone speech, upload an audio sample, or trigger
              a simulated attack to inspect neural vocoder artifacts and
              social-engineering risk.
            </p>
          )}

          {aiAnalysis && (
            <div className="space-y-2.5">
              <p className="text-xs text-slate-700 leading-relaxed">
                {aiAnalysis.summary}
              </p>
              {aiAnalysis.detectedArtifacts.length > 0 && (
                <ul className="space-y-1 text-xs text-slate-600">
                  {aiAnalysis.detectedArtifacts.slice(0, 3).map((item, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="text-slate-400 select-none">–</span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              )}
              {aiAnalysis.transcript && (
                <p className="text-xs text-slate-500 pt-1 italic line-clamp-2">
                  "{aiAnalysis.transcript}"
                </p>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between gap-3">
        <span className="text-xs text-slate-500">
          {aiAnalysis
            ? `Social Risk: ${aiAnalysis.socialEngineeringRisk}`
            : "Active Prevention Ready"}
        </span>
        <button
          type="button"
          onClick={onTriggerChallenge}
          className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          Liveness Challenge
        </button>
      </div>
    </div>
  );
};
