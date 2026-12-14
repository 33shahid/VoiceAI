import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Upload,
  Play,
  Square,
  Zap,
  ShieldCheck,
  Loader2,
} from "lucide-react";
import { TopBar } from "./components/TopBar";
import { AcousticCanvas } from "./components/AcousticCanvas";
import { ForensicPanel } from "./components/ForensicPanel";
import { AttackSimulator } from "./components/AttackSimulator";
import { PreventionRules } from "./components/PreventionRules";
import { IncidentLog } from "./components/IncidentLog";
import { LivenessChallengeModal } from "./components/LivenessChallengeModal";
import {
  analyzeAudioBufferDsp,
  arrayBufferToBase64,
  base64ToArrayBuffer,
  computeLiveFrameMetrics,
  encodeFloat32ToWavBase64,
} from "./lib/audioForensics";
import { ATTACK_SCENARIOS, DEFAULT_POLICY } from "./lib/scenarios";
import type {
  DspMetrics,
  GeminiForensicAnalysis,
  IncidentRecord,
  NavView,
  PreventionAction,
  PreventionPolicy,
  StreamSourceType,
  VerdictType,
} from "./types/forensics";

const INITIAL_DSP: DspMetrics = {
  spectralFlatness: 0,
  highFreqRolloffHz: 0,
  pitchJitterPct: 0,
  zeroFloorRatio: 0,
  hnrDb: 0,
  dynamicRangeDb: 0,
  sampleRateHz: 48000,
  durationSec: 0,
  dspRiskScore: 0,
};

const POLICY_STORAGE_KEY = "voxshield.policy.v1";
const INCIDENTS_STORAGE_KEY = "voxshield.incidents.v1";

function loadStoredPolicy(): PreventionPolicy {
  try {
    const raw = localStorage.getItem(POLICY_STORAGE_KEY);
    if (!raw) return DEFAULT_POLICY;
    return { ...DEFAULT_POLICY, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_POLICY;
  }
}

function loadStoredIncidents(): IncidentRecord[] {
  try {
    const raw = localStorage.getItem(INCIDENTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export default function App() {
  const [activeView, setActiveView] = useState<NavView>("monitor");
  const [policy, setPolicy] = useState<PreventionPolicy>(loadStoredPolicy);
  const [incidents, setIncidents] = useState<IncidentRecord[]>(
    loadStoredIncidents
  );

  // Live audio / stream state
  const [isMicActive, setIsMicActive] = useState(false);
  const [isPlayingClip, setIsPlayingClip] = useState(false);
  const [sourceLabel, setSourceLabel] = useState("No Active Audio Source");
  const [sampleRateHz, setSampleRateHz] = useState(48000);
  const [verdict, setVerdict] = useState<VerdictType>("IDLE");
  const [confidence, setConfidence] = useState(0);
  const [dspMetrics, setDspMetrics] = useState<DspMetrics>(INITIAL_DSP);
  const [aiAnalysis, setAiAnalysis] = useState<GeminiForensicAnalysis | null>(
    null
  );
  const [isAnalyzingAi, setIsAnalyzingAi] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [quarantined, setQuarantined] = useState(false);
  const [isQuickDemoLoading, setIsQuickDemoLoading] = useState(false);
  const [isChallengeOpen, setIsChallengeOpen] = useState(false);

  // Web Audio refs
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);
  const bufferSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const micSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const micProcessorRef = useRef<ScriptProcessorNode | null>(null);
  const dspTimerRef = useRef<number | null>(null);
  const pitchHistoryRef = useRef<number[]>([]);
  const micPcmWindowRef = useRef<Float32Array[]>([]);
  const micLastAnalyzeTsRef = useRef<number>(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lastClipRef = useRef<{
    arrayBuffer: ArrayBuffer;
    mimeType: string;
    label: string;
    sourceType: StreamSourceType;
  } | null>(null);

  // Persist policy & incidents
  useEffect(() => {
    try {
      localStorage.setItem(POLICY_STORAGE_KEY, JSON.stringify(policy));
    } catch {
      // Ignore storage quota errors
    }
  }, [policy]);

  useEffect(() => {
    try {
      localStorage.setItem(INCIDENTS_STORAGE_KEY, JSON.stringify(incidents));
    } catch {
      // Ignore storage quota errors
    }
  }, [incidents]);

  const ensureAudioContext = useCallback(() => {
    if (!audioCtxRef.current || audioCtxRef.current.state === "closed") {
      audioCtxRef.current = new AudioContext();
    }
    if (audioCtxRef.current.state === "suspended") {
      audioCtxRef.current.resume().catch(() => undefined);
    }
    if (!analyserRef.current) {
      const analyser = audioCtxRef.current.createAnalyser();
      analyser.fftSize = 2048;
      analyser.smoothingTimeConstant = 0.72;
      analyserRef.current = analyser;
    }
    if (!gainNodeRef.current) {
      const gain = audioCtxRef.current.createGain();
      gain.gain.value = 1;
      gain.connect(audioCtxRef.current.destination);
      gainNodeRef.current = gain;
    }
    setSampleRateHz(audioCtxRef.current.sampleRate);
    return {
      ctx: audioCtxRef.current,
      analyser: analyserRef.current,
      gain: gainNodeRef.current,
    };
  }, []);

  const stopAllStreams = useCallback(() => {
    if (dspTimerRef.current) {
      window.clearInterval(dspTimerRef.current);
      dspTimerRef.current = null;
    }
    if (bufferSourceRef.current) {
      try {
        bufferSourceRef.current.stop();
        bufferSourceRef.current.disconnect();
      } catch {
        // Already stopped
      }
      bufferSourceRef.current = null;
    }
    if (micProcessorRef.current) {
      micProcessorRef.current.disconnect();
      micProcessorRef.current = null;
    }
    if (micSourceRef.current) {
      micSourceRef.current.disconnect();
      micSourceRef.current = null;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
    setIsMicActive(false);
    setIsPlayingClip(false);
  }, []);

  useEffect(() => {
    return () => {
      stopAllStreams();
      if (audioCtxRef.current && audioCtxRef.current.state !== "closed") {
        audioCtxRef.current.close().catch(() => undefined);
      }
    };
  }, [stopAllStreams]);

  const evaluatePreventionPolicy = useCallback(
    (
      analysis: GeminiForensicAnalysis,
      metrics: DspMetrics,
      label: string,
      sourceType: StreamSourceType,
      measuredLatency: number
    ) => {
      const score = analysis.cloneConfidence;
      const highRiskIntent =
        policy.requireStepUpOnWireTransfer &&
        analysis.socialEngineeringRisk === "HIGH";

      let effectiveVerdict: "SYNTHETIC_CLONE" | "SUSPICIOUS" | "AUTHENTIC_HUMAN" =
        analysis.verdict;
      let action: PreventionAction = "ALLOW";
      let shouldQuarantine = false;

      if (score >= policy.blockThreshold || analysis.verdict === "SYNTHETIC_CLONE") {
        effectiveVerdict = "SYNTHETIC_CLONE";
        action = "BLOCK_AND_QUARANTINE";
        shouldQuarantine = policy.autoQuarantineMute;
      } else if (score >= policy.challengeThreshold || highRiskIntent) {
        effectiveVerdict = "SUSPICIOUS";
        action = "STEP_UP_CHALLENGE";
      } else {
        effectiveVerdict = "AUTHENTIC_HUMAN";
        action = "ALLOW";
      }

      setVerdict(effectiveVerdict);
      setConfidence(score);

      if (shouldQuarantine) {
        setQuarantined(true);
        if (gainNodeRef.current && audioCtxRef.current) {
          gainNodeRef.current.gain.setTargetAtTime(
            0,
            audioCtxRef.current.currentTime,
            0.02
          );
        }
      }

      const record: IncidentRecord = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        timestamp: new Date().toISOString(),
        sourceLabel: label,
        sourceType,
        verdict: effectiveVerdict,
        cloneConfidence: score,
        actionTaken: action,
        quarantined: shouldQuarantine,
        latencyMs: measuredLatency,
        transcript: analysis.transcript,
        detectedArtifacts: analysis.detectedArtifacts,
        dspMetrics: metrics,
      };

      setIncidents((prev) => [record, ...prev].slice(0, 50));
    },
    [policy]
  );

  const lastAnalysisPayloadRef = useRef<{
    audioBase64: string;
    mimeType: string;
    metrics: DspMetrics;
    label: string;
    sourceType: StreamSourceType;
  } | null>(null);

  const runAiForensicInspection = useCallback(
    async (params: {
      audioBase64: string;
      mimeType: string;
      metrics: DspMetrics;
      label: string;
      sourceType: StreamSourceType;
    }) => {
      lastAnalysisPayloadRef.current = params;
      setIsAnalyzingAi(true);
      setAiError(null);
      try {
        const res = await fetch("/api/analyze-audio", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            audioBase64: params.audioBase64,
            mimeType: params.mimeType,
            dspMetrics: params.metrics,
            sourceLabel: params.label,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "Forensic audio analysis failed.");
        }
        const analysis = data.analysis as GeminiForensicAnalysis;
        const measuredLatency = Number(data.latencyMs ?? 0);
        setAiAnalysis(analysis);
        setLatencyMs(measuredLatency);
        evaluatePreventionPolicy(
          analysis,
          params.metrics,
          params.label,
          params.sourceType,
          measuredLatency
        );
      } catch (err: unknown) {
        const score = params.metrics.dspRiskScore;
        if (score >= policy.blockThreshold) {
          setVerdict("SYNTHETIC_CLONE");
        } else if (score >= policy.challengeThreshold) {
          setVerdict("SUSPICIOUS");
        } else {
          setVerdict("AUTHENTIC_HUMAN");
        }
        setConfidence(score);
        setAiError(
          err instanceof Error ? err.message : "Failed to inspect audio stream."
        );
      } finally {
        setIsAnalyzingAi(false);
      }
    },
    [evaluatePreventionPolicy, policy.blockThreshold, policy.challengeThreshold]
  );

  const startLiveDspLoop = useCallback((analyser: AnalyserNode, sr: number) => {
    if (dspTimerRef.current) window.clearInterval(dspTimerRef.current);
    const timeBuf = new Float32Array(analyser.fftSize);
    const freqBuf = new Uint8Array(analyser.frequencyBinCount);
    pitchHistoryRef.current = [];

    dspTimerRef.current = window.setInterval(() => {
      analyser.getFloatTimeDomainData(timeBuf);
      analyser.getByteFrequencyData(freqBuf);
      const { metrics } = computeLiveFrameMetrics(
        timeBuf,
        freqBuf,
        sr,
        pitchHistoryRef.current
      );
      setDspMetrics(metrics);
    }, 120);
  }, []);

  const inspectAudioArrayBuffer = useCallback(
    async (
      rawBuffer: ArrayBuffer,
      mimeType: string,
      label: string,
      sourceType: StreamSourceType
    ) => {
      stopAllStreams();
      setActiveView("monitor");
      setSourceLabel(label);
      setQuarantined(false);
      setAiAnalysis(null);
      setAiError(null);
      setVerdict("INSPECTING");

      const clonedForReplay = rawBuffer.slice(0);
      lastClipRef.current = {
        arrayBuffer: clonedForReplay,
        mimeType,
        label,
        sourceType,
      };

      const { ctx, analyser, gain } = ensureAudioContext();
      gain.gain.setValueAtTime(1, ctx.currentTime);

      // Decode audio for playback + full-buffer DSP forensics
      const audioBuffer = await ctx.decodeAudioData(rawBuffer.slice(0));
      const fullDsp = analyzeAudioBufferDsp(audioBuffer);
      setDspMetrics(fullDsp);
      setConfidence(fullDsp.dspRiskScore);

      // Connect playback graph: Source -> Analyser -> Gain -> Speakers
      const source = ctx.createBufferSource();
      source.buffer = audioBuffer;
      source.connect(analyser);
      analyser.connect(gain);

      bufferSourceRef.current = source;
      setIsPlayingClip(true);
      startLiveDspLoop(analyser, ctx.sampleRate);

      source.onended = () => {
        setIsPlayingClip(false);
        if (dspTimerRef.current) {
          window.clearInterval(dspTimerRef.current);
          dspTimerRef.current = null;
        }
      };

      source.start(0);

      // Concurrently run Gemini multimodal audio forensics
      const audioBase64 = arrayBufferToBase64(rawBuffer);
      await runAiForensicInspection({
        audioBase64,
        mimeType,
        metrics: fullDsp,
        label,
        sourceType,
      });
    },
    [
      ensureAudioContext,
      runAiForensicInspection,
      startLiveDspLoop,
      stopAllStreams,
    ]
  );

  const handleToggleMic = async () => {
    if (isMicActive) {
      stopAllStreams();
      return;
    }

    stopAllStreams();
    setActiveView("monitor");
    setQuarantined(false);
    setAiError(null);
    setAiAnalysis(null);
    setVerdict("INSPECTING");
    setSourceLabel("Live Microphone Guard");

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const { ctx, analyser } = ensureAudioContext();
      const source = ctx.createMediaStreamSource(stream);
      const processor = ctx.createScriptProcessor(4096, 1, 1);

      micPcmWindowRef.current = [];
      micLastAnalyzeTsRef.current = Date.now();

      processor.onaudioprocess = (ev) => {
        const channel = ev.inputBuffer.getChannelData(0);
        micPcmWindowRef.current.push(new Float32Array(channel));

        // Keep ~4 seconds of rolling audio
        const maxChunks = Math.ceil((ctx.sampleRate * 4) / 4096);
        if (micPcmWindowRef.current.length > maxChunks) {
          micPcmWindowRef.current.shift();
        }

        // Trigger rolling inspection every 4.2s if speech energy present
        const now = Date.now();
        if (
          now - micLastAnalyzeTsRef.current > 4200 &&
          micPcmWindowRef.current.length >= Math.floor(maxChunks * 0.6)
        ) {
          let sumSq = 0;
          let count = 0;
          for (const chunk of micPcmWindowRef.current) {
            for (let i = 0; i < chunk.length; i += 8) {
              sumSq += chunk[i] * chunk[i];
              count += 1;
            }
          }
          const rms = Math.sqrt(sumSq / Math.max(1, count));
          if (rms > 0.014) {
            micLastAnalyzeTsRef.current = now;
            const totalLen = micPcmWindowRef.current.reduce(
              (acc, c) => acc + c.length,
              0
            );
            const merged = new Float32Array(totalLen);
            let offset = 0;
            for (const c of micPcmWindowRef.current) {
              merged.set(c, offset);
              offset += c.length;
            }
            const wavBase64 = encodeFloat32ToWavBase64(merged, ctx.sampleRate);
            const timeBuf = new Float32Array(analyser.fftSize);
            const freqBuf = new Uint8Array(analyser.frequencyBinCount);
            analyser.getFloatTimeDomainData(timeBuf);
            analyser.getByteFrequencyData(freqBuf);
            const { metrics } = computeLiveFrameMetrics(
              timeBuf,
              freqBuf,
              ctx.sampleRate,
              pitchHistoryRef.current
            );
            runAiForensicInspection({
              audioBase64: wavBase64,
              mimeType: "audio/wav",
              metrics,
              label: "Live Microphone Window",
              sourceType: "microphone",
            });
          }
        }
      };

      // Note: connect processor to a silent dummy gain so onaudioprocess fires without mic echo
      const silentGain = ctx.createGain();
      silentGain.gain.value = 0;
      source.connect(analyser);
      source.connect(processor);
      processor.connect(silentGain);
      silentGain.connect(ctx.destination);

      micStreamRef.current = stream;
      micSourceRef.current = source;
      micProcessorRef.current = processor;
      setIsMicActive(true);
      startLiveDspLoop(analyser, ctx.sampleRate);
    } catch (err: unknown) {
      setAiError(
        err instanceof Error
          ? err.message
          : "Microphone access was denied or unavailable."
      );
      setVerdict("IDLE");
    }
  };

  const handleFileSelected = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    try {
      const buffer = await file.arrayBuffer();
      const mime = file.type && file.type.startsWith("audio/")
        ? file.type
        : "audio/wav";
      await inspectAudioArrayBuffer(buffer, mime, file.name, "upload");
    } catch (err: unknown) {
      setAiError(
        err instanceof Error
          ? err.message
          : "Unable to decode selected audio file."
      );
    }
  };

  const handleLaunchAttackAudio = async (params: {
    audioBase64: string;
    mimeType: string;
    label: string;
  }) => {
    const buffer = base64ToArrayBuffer(params.audioBase64);
    await inspectAudioArrayBuffer(
      buffer,
      params.mimeType,
      params.label,
      "simulator"
    );
  };

  const handleQuickDemoAttack = async () => {
    if (isQuickDemoLoading) return;
    setIsQuickDemoLoading(true);
    setAiError(null);
    try {
      const scenario = ATTACK_SCENARIOS[0];
      const res = await fetch("/api/synthesize-attack", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          script: scenario.script,
          voiceName: scenario.voiceName,
          style: scenario.deliveryStyle,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to generate demo attack stream.");
      }
      await handleLaunchAttackAudio({
        audioBase64: data.audioBase64,
        mimeType: data.mimeType || "audio/wav",
        label: `${scenario.title} (${scenario.voiceName})`,
      });
    } catch (err: unknown) {
      setAiError(
        err instanceof Error ? err.message : "Failed to start attack demo."
      );
    } finally {
      setIsQuickDemoLoading(false);
    }
  };

  const handleOverrideMute = () => {
    setQuarantined(false);
    if (gainNodeRef.current && audioCtxRef.current) {
      gainNodeRef.current.gain.setTargetAtTime(
        1,
        audioCtxRef.current.currentTime,
        0.02
      );
    }
  };

  const handleReplayLastClip = () => {
    if (!lastClipRef.current) return;
    inspectAudioArrayBuffer(
      lastClipRef.current.arrayBuffer,
      lastClipRef.current.mimeType,
      lastClipRef.current.label,
      lastClipRef.current.sourceType
    );
  };

  // Session summary metrics derived strictly from real logged records
  const totalInspected = incidents.length;
  const blockedCount = incidents.filter(
    (i) => i.verdict === "SYNTHETIC_CLONE"
  ).length;
  const avgLatencyMs =
    incidents.length > 0
      ? Math.round(
          incidents.reduce((sum, i) => sum + i.latencyMs, 0) / incidents.length
        )
      : 0;

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-slate-900">
      <TopBar
        activeView={activeView}
        onSelectView={setActiveView}
        isMicActive={isMicActive}
        onToggleMic={handleToggleMic}
        incidentCount={incidents.length}
      />

      <main className="flex-1 max-w-[1320px] w-full mx-auto px-6 py-7">
        {activeView === "monitor" && (
          <div className="space-y-6">
            {/* Workspace Header & Action Controls */}
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
              <div>
                <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
                  Real-Time Acoustic Forensics & Call Guard
                </h1>
                <p className="text-sm text-slate-600 mt-1 max-w-2xl">
                  Inspect live microphone audio, uploaded call recordings, or
                  synthesized deepfake streams to detect neural vocoders and
                  quarantine voice cloning attacks in real time.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="audio/*"
                  onChange={handleFileSelected}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload Audio</span>
                </button>

                <button
                  type="button"
                  disabled={isQuickDemoLoading}
                  onClick={handleQuickDemoAttack}
                  className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {isQuickDemoLoading ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Generating Attack...</span>
                    </>
                  ) : (
                    <>
                      <Zap className="w-3.5 h-3.5" />
                      <span>Test Cloned Call Attack</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* 2-Column Focal Instrument */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
              <div className="lg:col-span-8 flex flex-col gap-3">
                <AcousticCanvas
                  analyserNode={analyserRef.current}
                  isStreaming={isMicActive || isPlayingClip}
                  verdict={verdict}
                  riskScore={confidence || dspMetrics.dspRiskScore}
                  quarantined={quarantined}
                  sampleRateHz={sampleRateHz}
                  onOverrideMute={handleOverrideMute}
                  sourceLabel={sourceLabel}
                />

                {/* Transport & Stream Controls */}
                <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 text-xs text-slate-600">
                    <ShieldCheck className="w-4 h-4 text-slate-500 shrink-0" />
                    <span>
                      Auto-Quarantine at{" "}
                      <span className="font-mono tabular-nums font-semibold text-slate-900">
                        {policy.blockThreshold}%
                      </span>{" "}
                      · Step-Up at{" "}
                      <span className="font-mono tabular-nums font-semibold text-slate-900">
                        {policy.challengeThreshold}%
                      </span>
                    </span>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {lastClipRef.current && !isPlayingClip && (
                      <button
                        type="button"
                        onClick={handleReplayLastClip}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
                      >
                        <Play className="w-3 h-3 fill-current" />
                        <span>Replay & Re-inspect</span>
                      </button>
                    )}

                    {(isPlayingClip || isMicActive) && (
                      <button
                        type="button"
                        onClick={stopAllStreams}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 rounded-lg transition-colors cursor-pointer"
                      >
                        <Square className="w-3 h-3 fill-current" />
                        <span>Stop Stream</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="lg:col-span-4">
                <ForensicPanel
                  verdict={verdict}
                  confidence={confidence || dspMetrics.dspRiskScore}
                  dspMetrics={dspMetrics}
                  aiAnalysis={aiAnalysis}
                  isAnalyzingAi={isAnalyzingAi}
                  aiError={aiError}
                  latencyMs={latencyMs}
                  onTriggerChallenge={() => setIsChallengeOpen(true)}
                  onRetryAi={
                    lastAnalysisPayloadRef.current
                      ? () => {
                          if (lastAnalysisPayloadRef.current) {
                            runAiForensicInspection(
                              lastAnalysisPayloadRef.current
                            );
                          }
                        }
                      : undefined
                  }
                />
              </div>
            </div>

            {/* 4-Column Session Summary Strip */}
            <div className="bg-white border border-slate-200 rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-100">
              <div className="p-4 sm:px-5">
                <div className="text-xs text-slate-500">Inspected Streams</div>
                <div className="text-xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
                  {totalInspected}
                </div>
              </div>
              <div className="p-4 sm:px-5">
                <div className="text-xs text-slate-500">
                  Blocked Clone Attacks
                </div>
                <div className="text-xl font-semibold font-mono tabular-nums text-red-700 mt-1">
                  {blockedCount}
                </div>
              </div>
              <div className="p-4 sm:px-5">
                <div className="text-xs text-slate-500">
                  Avg AI Inspection Latency
                </div>
                <div className="text-xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
                  {avgLatencyMs > 0 ? `${avgLatencyMs} ms` : "—"}
                </div>
              </div>
              <div className="p-4 sm:px-5">
                <div className="text-xs text-slate-500">
                  Prevention Enforcement
                </div>
                <div className="text-xl font-semibold text-slate-900 mt-1">
                  {policy.autoQuarantineMute ? "Auto-Mute Active" : "Alert Only"}
                </div>
              </div>
            </div>
          </div>
        )}

        {activeView === "simulator" && (
          <AttackSimulator onLaunchAttackAudio={handleLaunchAttackAudio} />
        )}

        {activeView === "rules" && (
          <PreventionRules policy={policy} onChangePolicy={setPolicy} />
        )}

        {activeView === "incidents" && (
          <IncidentLog
            incidents={incidents}
            onClearIncidents={() => setIncidents([])}
          />
        )}
      </main>

      <LivenessChallengeModal
        isOpen={isChallengeOpen}
        onClose={() => setIsChallengeOpen(false)}
        onVerified={(passed, phrase, transcript) => {
          const record: IncidentRecord = {
            id: `${Date.now()}-liveness`,
            timestamp: new Date().toISOString(),
            sourceLabel: `Liveness Challenge ("${phrase}")`,
            sourceType: "microphone",
            verdict: passed ? "AUTHENTIC_HUMAN" : "SUSPICIOUS",
            cloneConfidence: passed ? 8 : 68,
            actionTaken: passed ? "ALLOW" : "STEP_UP_CHALLENGE",
            quarantined: false,
            latencyMs: latencyMs ?? 0,
            transcript,
            detectedArtifacts: [
              passed
                ? "Spoken liveness phrase matched randomized challenge"
                : "Spoken phrase failed verification threshold",
            ],
            dspMetrics,
          };
          setIncidents((prev) => [record, ...prev].slice(0, 50));
          setVerdict(passed ? "AUTHENTIC_HUMAN" : "SUSPICIOUS");
          setConfidence(passed ? 8 : 68);
        }}
      />
    </div>
  );
}
