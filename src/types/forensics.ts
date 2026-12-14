export type NavView = "monitor" | "simulator" | "rules" | "incidents";

export type StreamSourceType = "microphone" | "upload" | "simulator";

export type VerdictType =
  | "AUTHENTIC_HUMAN"
  | "SUSPICIOUS"
  | "SYNTHETIC_CLONE"
  | "INSPECTING"
  | "IDLE";

export type PreventionAction =
  | "ALLOW"
  | "STEP_UP_CHALLENGE"
  | "BLOCK_AND_QUARANTINE";

export interface DspMetrics {
  spectralFlatness: number; // 0..1 (higher in upper bands often indicates vocoder noise shaping)
  highFreqRolloffHz: number; // Hz where 92% of spectral energy falls below
  pitchJitterPct: number; // F0 micro-variation % (humans typically 0.5–2.2%, TTS often smoother/quantized)
  zeroFloorRatio: number; // Ratio of near-zero digital silence samples (TTS gating signature)
  hnrDb: number; // Harmonic-to-Noise Ratio in dB
  dynamicRangeDb: number; // Peak-to-RMS dynamic range
  sampleRateHz: number;
  durationSec: number;
  dspRiskScore: number; // 0..100 real-time frame-level DSP risk estimate
}

export interface GeminiForensicAnalysis {
  verdict: "SYNTHETIC_CLONE" | "SUSPICIOUS" | "AUTHENTIC_HUMAN";
  cloneConfidence: number;
  transcript: string;
  socialEngineeringRisk: "HIGH" | "MEDIUM" | "LOW";
  challengeMatched: boolean;
  detectedArtifacts: string[];
  summary: string;
  recommendedAction: PreventionAction;
}

export interface PreventionPolicy {
  blockThreshold: number; // 50..95%
  challengeThreshold: number; // 30..75%
  autoQuarantineMute: boolean;
  autoDropUntrustedSip: boolean;
  requireStepUpOnWireTransfer: boolean;
  livenessChallengeEnabled: boolean;
}

export interface IncidentRecord {
  id: string;
  timestamp: string;
  sourceLabel: string;
  sourceType: StreamSourceType;
  verdict: "SYNTHETIC_CLONE" | "SUSPICIOUS" | "AUTHENTIC_HUMAN";
  cloneConfidence: number;
  actionTaken: PreventionAction;
  quarantined: boolean;
  latencyMs: number;
  transcript: string;
  detectedArtifacts: string[];
  dspMetrics: DspMetrics;
}

export interface AttackScenario {
  id: string;
  title: string;
  callerClaim: string;
  voiceName: "Charon" | "Fenrir" | "Kore" | "Zephyr" | "Puck";
  deliveryStyle: string;
  script: string;
  riskCategory: string;
}
