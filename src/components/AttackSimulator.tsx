import React, { useState } from "react";
import { Play, Loader2, ShieldAlert } from "lucide-react";
import { ATTACK_SCENARIOS } from "../lib/scenarios";
import type { AttackScenario } from "../types/forensics";

interface AttackSimulatorProps {
  onLaunchAttackAudio: (params: {
    audioBase64: string;
    mimeType: string;
    label: string;
    voiceName: string;
  }) => void;
}

const VOICES: AttackScenario["voiceName"][] = [
  "Charon",
  "Fenrir",
  "Kore",
  "Zephyr",
  "Puck",
];

export const AttackSimulator: React.FC<AttackSimulatorProps> = ({
  onLaunchAttackAudio,
}) => {
  const [selectedId, setSelectedId] = useState<string>(ATTACK_SCENARIOS[0].id);
  const [voiceName, setVoiceName] =
    useState<AttackScenario["voiceName"]>("Charon");
  const [deliveryStyle, setDeliveryStyle] = useState<string>(
    ATTACK_SCENARIOS[0].deliveryStyle
  );
  const [script, setScript] = useState<string>(ATTACK_SCENARIOS[0].script);
  const [isSynthesizing, setIsSynthesizing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSelectScenario = (scenario: AttackScenario) => {
    setSelectedId(scenario.id);
    setVoiceName(scenario.voiceName);
    setDeliveryStyle(scenario.deliveryStyle);
    setScript(scenario.script);
    setError(null);
  };

  const handleSynthesizeAndRun = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!script.trim() || isSynthesizing) return;

    setIsSynthesizing(true);
    setError(null);
    try {
      const res = await fetch("/api/synthesize-attack", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          script: script.trim(),
          voiceName,
          style: deliveryStyle.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to synthesize attack stream.");
      }
      const activeScenario = ATTACK_SCENARIOS.find((s) => s.id === selectedId);
      const label = activeScenario
        ? `${activeScenario.title} (${voiceName})`
        : `Custom Voice Clone (${voiceName})`;

      onLaunchAttackAudio({
        audioBase64: data.audioBase64,
        mimeType: data.mimeType || "audio/wav",
        label,
        voiceName,
      });
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to synthesize test attack audio."
      );
    } finally {
      setIsSynthesizing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Voice Cloning Attack Simulator
          </h1>
          <p className="text-sm text-slate-600 mt-1 max-w-2xl">
            Synthesize realistic neural-voice impersonation payloads and stream
            them directly into the live detection and quarantine pipeline to
            verify prevention rules.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Preset Scenarios */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
          <div className="px-5 py-3.5">
            <h2 className="text-sm font-semibold text-slate-900">
              Preset Threat Scenarios
            </h2>
          </div>
          {ATTACK_SCENARIOS.map((scenario) => {
            const active = selectedId === scenario.id;
            return (
              <button
                key={scenario.id}
                type="button"
                onClick={() => handleSelectScenario(scenario)}
                className={`w-full text-left px-5 py-4 transition-colors cursor-pointer ${
                  active ? "bg-slate-50" : "hover:bg-slate-50/60"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-slate-900">
                    {scenario.title}
                  </span>
                  {active && (
                    <span className="text-xs font-medium text-blue-600 shrink-0">
                      Selected
                    </span>
                  )}
                </div>
                <div className="mt-1 flex items-center gap-2 text-xs text-slate-500">
                  <span>{scenario.callerClaim}</span>
                  <span aria-hidden="true">·</span>
                  <span>{scenario.riskCategory}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">{scenario.voiceName}</span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Script & Voice Configuration */}
        <form
          onSubmit={handleSynthesizeAndRun}
          className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="voice-select"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Synthetic Voice Model
              </label>
              <select
                id="voice-select"
                value={voiceName}
                onChange={(e) =>
                  setVoiceName(e.target.value as AttackScenario["voiceName"])
                }
                className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
              >
                {VOICES.map((v) => (
                  <option key={v} value={v}>
                    {v} (Neural TTS)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="style-input"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Vocal Delivery Style
              </label>
              <input
                id="style-input"
                type="text"
                value={deliveryStyle}
                onChange={(e) => setDeliveryStyle(e.target.value)}
                maxLength={140}
                className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                placeholder="Urgent, authoritative executive tone"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="script-textarea"
                className="block text-xs font-medium text-slate-700"
              >
                Impersonation Speech Payload
              </label>
              <span className="text-xs font-mono tabular-nums text-slate-400">
                {script.length}/800
              </span>
            </div>
            <textarea
              id="script-textarea"
              rows={5}
              maxLength={800}
              value={script}
              onChange={(e) => setScript(e.target.value)}
              className="w-full p-3 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 leading-relaxed focus:outline-none focus:border-blue-600"
              placeholder="Enter text for the simulated cloned caller..."
            />
          </div>

          {error && (
            <div className="flex items-start gap-2.5 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-slate-100">
            <p className="text-xs text-slate-500">
              Generates 24 kHz WAV audio and routes it through Live Monitor
              protection.
            </p>
            <button
              type="submit"
              disabled={isSynthesizing || !script.trim()}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-400 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isSynthesizing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Synthesizing Audio...</span>
                </>
              ) : (
                <>
                  <Play className="w-4 h-4 fill-current" />
                  <span>Synthesize & Stream to Guard</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
