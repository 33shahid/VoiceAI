import React from "react";
import { RotateCcw } from "lucide-react";
import { DEFAULT_POLICY } from "../lib/scenarios";
import type { PreventionPolicy } from "../types/forensics";

interface PreventionRulesProps {
  policy: PreventionPolicy;
  onChangePolicy: (next: PreventionPolicy) => void;
}

export const PreventionRules: React.FC<PreventionRulesProps> = ({
  policy,
  onChangePolicy,
}) => {
  const updateField = <K extends keyof PreventionPolicy>(
    key: K,
    value: PreventionPolicy[K]
  ) => {
    onChangePolicy({ ...policy, [key]: value });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Active Prevention Policies
          </h1>
          <p className="text-sm text-slate-600 mt-1 max-w-2xl">
            Configure real-time thresholds and automated call-control actions
            enforced whenever synthetic speech artifacts are detected.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onChangePolicy(DEFAULT_POLICY)}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Reset Defaults</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Threshold Configuration */}
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Detection Risk Thresholds
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Calibrate sensitivity between frictionless caller experience and
              strict deepfake blocking.
            </p>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <label
                htmlFor="block-threshold"
                className="font-medium text-slate-800"
              >
                Auto-Block & Quarantine Threshold
              </label>
              <span className="font-mono tabular-nums font-semibold text-red-700">
                {policy.blockThreshold}%
              </span>
            </div>
            <input
              id="block-threshold"
              type="range"
              min={50}
              max={95}
              step={1}
              value={policy.blockThreshold}
              onChange={(e) => {
                const nextBlock = Number(e.target.value);
                onChangePolicy({
                  ...policy,
                  blockThreshold: nextBlock,
                  challengeThreshold: Math.min(
                    policy.challengeThreshold,
                    nextBlock - 10
                  ),
                });
              }}
              className="w-full accent-slate-900 cursor-pointer"
            />
            <p className="text-xs text-slate-500">
              Streams scoring at or above {policy.blockThreshold}% synthetic
              confidence are immediately quarantined.
            </p>
          </div>

          <div className="space-y-2 pt-4 border-t border-slate-100">
            <div className="flex items-center justify-between text-xs">
              <label
                htmlFor="challenge-threshold"
                className="font-medium text-slate-800"
              >
                Step-Up Challenge Threshold
              </label>
              <span className="font-mono tabular-nums font-semibold text-amber-700">
                {policy.challengeThreshold}%
              </span>
            </div>
            <input
              id="challenge-threshold"
              type="range"
              min={25}
              max={Math.max(30, policy.blockThreshold - 10)}
              step={1}
              value={policy.challengeThreshold}
              onChange={(e) =>
                updateField("challengeThreshold", Number(e.target.value))
              }
              className="w-full accent-slate-900 cursor-pointer"
            />
            <p className="text-xs text-slate-500">
              Scores between {policy.challengeThreshold}% and{" "}
              {policy.blockThreshold - 1}% flag the caller as suspicious and
              require spoken phrase verification.
            </p>
          </div>
        </div>

        {/* Mitigation Controls */}
        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
          <div className="p-6 pb-4">
            <h2 className="text-sm font-semibold text-slate-900">
              Automated Enforcement Actions
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Controls executed in browser Web Audio and call signaling state.
            </p>
          </div>

          <label className="flex items-start justify-between gap-4 p-5 cursor-pointer hover:bg-slate-50/60">
            <div>
              <div className="text-sm font-medium text-slate-900">
                Auto-Mute Audio Output on Quarantine
              </div>
              <div className="text-xs text-slate-500 mt-0.5">
                Immediately ramps Web Audio output gain to zero when a synthetic
                clone is confirmed.
              </div>
            </div>
            <input
              type="checkbox"
              checked={policy.autoQuarantineMute}
              onChange={(e) =>
                updateField("autoQuarantineMute", e.target.checked)
              }
              className="mt-1 h-4 w-4 accent-slate-900 rounded cursor-pointer"
            />
          </label>

          <label className="flex items-start justify-between gap-4 p-5 cursor-pointer hover:bg-slate-50/60">
            <div>
              <div className="text-sm font-medium text-slate-900">
                Terminate Untrusted SIP / RTP Session
              </div>
              <div className="text-xs text-slate-500 mt-0.5">
                Logs automated session drop metadata and locks playback until
                explicitly overridden by an analyst.
              </div>
            </div>
            <input
              type="checkbox"
              checked={policy.autoDropUntrustedSip}
              onChange={(e) =>
                updateField("autoDropUntrustedSip", e.target.checked)
              }
              className="mt-1 h-4 w-4 accent-slate-900 rounded cursor-pointer"
            />
          </label>

          <label className="flex items-start justify-between gap-4 p-5 cursor-pointer hover:bg-slate-50/60">
            <div>
              <div className="text-sm font-medium text-slate-900">
                Step-Up Liveness on High-Risk Social Intent
              </div>
              <div className="text-xs text-slate-500 mt-0.5">
                Escalate calls mentioning wire transfers, MFA codes, or urgent
                secrecy even if acoustic score is borderline.
              </div>
            </div>
            <input
              type="checkbox"
              checked={policy.requireStepUpOnWireTransfer}
              onChange={(e) =>
                updateField("requireStepUpOnWireTransfer", e.target.checked)
              }
              className="mt-1 h-4 w-4 accent-slate-900 rounded cursor-pointer"
            />
          </label>
        </div>
      </div>
    </div>
  );
};
