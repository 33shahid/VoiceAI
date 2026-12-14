import "dotenv/config";
import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI, Type, ThinkingLevel } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const VALID_VOICES = new Set(["Puck", "Charon", "Kore", "Fenrir", "Zephyr"]);

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured in environment secrets.");
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

function getTtsAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured in environment secrets.");
  }
  return new GoogleGenAI({
    apiKey,
    apiVersion: "v1beta",
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

let aiInstance: GoogleGenAI | null = null;
let ttsAiInstance: GoogleGenAI | null = null;

function ai(): GoogleGenAI {
  if (!aiInstance) {
    aiInstance = getAiClient();
  }
  return aiInstance;
}

function ttsAi(): GoogleGenAI {
  if (!ttsAiInstance) {
    ttsAiInstance = getTtsAiClient();
  }
  return ttsAiInstance;
}

function normalizeText(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function wordMatchScore(expected: string, actual: string): number {
  const expectedWords = normalizeText(expected).split(" ").filter(Boolean);
  const actualWords = new Set(normalizeText(actual).split(" ").filter(Boolean));
  if (expectedWords.length === 0) return 0;
  let hits = 0;
  for (const w of expectedWords) {
    if (actualWords.has(w)) hits += 1;
  }
  return Math.round((hits / expectedWords.length) * 100);
}

interface DspMetricsPayload {
  spectralFlatness: number;
  highFreqRolloffHz: number;
  pitchJitterPct: number;
  zeroFloorRatio: number;
  hnrDb: number;
  dynamicRangeDb: number;
  sampleRateHz: number;
  durationSec: number;
  dspRiskScore: number;
}

function normalizeAudioMimeType(rawMime?: string): string {
  if (!rawMime || typeof rawMime !== "string") return "audio/wav";
  const lower = rawMime.toLowerCase().split(";")[0].trim();
  if (lower === "audio/x-wav" || lower === "audio/wave") return "audio/wav";
  if (lower === "audio/mpeg") return "audio/mp3";
  if (lower === "audio/x-m4a" || lower === "audio/m4a") return "audio/mp4";
  return lower.startsWith("audio/") ? lower : "audio/wav";
}

function parseUpstreamError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err ?? "Unknown error");
  try {
    const parsed = JSON.parse(raw);
    const code = Number(parsed?.error?.code);
    const msg = String(parsed?.error?.message || raw);
    if (code === 503 || parsed?.error?.status === "UNAVAILABLE") {
      return {
        status: 503,
        message: "AI analysis service is temporarily busy. Please retry in a moment.",
      };
    }
    if (code === 429 || parsed?.error?.status === "RESOURCE_EXHAUSTED") {
      return {
        status: 429,
        message: "Gemini API rate limit reached. Please wait briefly before retrying.",
      };
    }
    if (code >= 400 && code < 500) {
      return { status: code, message: msg };
    }
    return { status: 500, message: msg };
  } catch {
    if (raw.includes("503") || raw.includes("UNAVAILABLE")) {
      return {
        status: 503,
        message: "AI analysis service is temporarily busy. Please retry in a moment.",
      };
    }
    if (raw.includes("429") || raw.includes("RESOURCE_EXHAUSTED")) {
      return {
        status: 429,
        message: "Gemini API rate limit reached. Please wait briefly before retrying.",
      };
    }
    return { status: 500, message: raw };
  }
}

function isTransientError(err: unknown): boolean {
  const { status } = parseUpstreamError(err);
  return status === 503 || status === 429;
}

async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 3): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (attempt < maxAttempts && isTransientError(err)) {
        const delayMs = 600 * Math.pow(2, attempt - 1) + Math.floor(Math.random() * 200);
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        continue;
      }
      throw err;
    }
  }
  throw lastError;
}

async function createApp() {
  const app = express();
  app.use(express.json({ limit: "25mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, hasApiKey: Boolean(process.env.GEMINI_API_KEY) });
  });

  app.post("/api/analyze-audio", async (req, res) => {
    const startTime = Date.now();
    try {
      const {
        audioBase64,
        mimeType,
        dspMetrics,
        sourceLabel,
        expectedChallenge,
      } = req.body as {
        audioBase64?: string;
        mimeType?: string;
        dspMetrics?: DspMetricsPayload;
        sourceLabel?: string;
        expectedChallenge?: string;
      };

      if (!audioBase64 || typeof audioBase64 !== "string") {
        res.status(400).json({ error: "Missing base64 audio payload." });
        return;
      }

      const safeMime = normalizeAudioMimeType(mimeType);

      const metricsSummary = dspMetrics
        ? [
            `Spectral Flatness (Wiener Entropy): ${dspMetrics.spectralFlatness.toFixed(3)}`,
            `High-Frequency Cutoff / Rolloff: ${Math.round(dspMetrics.highFreqRolloffHz)} Hz`,
            `Fundamental Pitch Jitter: ${dspMetrics.pitchJitterPct.toFixed(2)}%`,
            `Digital Zero-Floor Silence Ratio: ${(dspMetrics.zeroFloorRatio * 100).toFixed(1)}%`,
            `Harmonic-to-Noise Ratio: ${dspMetrics.hnrDb.toFixed(1)} dB`,
            `Dynamic Range: ${dspMetrics.dynamicRangeDb.toFixed(1)} dB`,
            `Sample Rate: ${Math.round(dspMetrics.sampleRateHz)} Hz`,
            `Clip Duration: ${dspMetrics.durationSec.toFixed(2)} s`,
            `Client DSP Heuristic Risk Score: ${Math.round(dspMetrics.dspRiskScore)}/100`,
          ].join("\n")
        : "No DSP metrics attached.";

      const challengeContext = expectedChallenge
        ? `\nLiveness Challenge Expected Phrase: "${expectedChallenge}". Evaluate whether the audio clearly and naturally speaks this exact phrase.`
        : "";

      const prompt = `You are a forensic audio security analyst evaluating a voice stream for AI voice cloning, neural vocoder synthesis, or deepfake impersonation attacks.

Source Context: ${sourceLabel || "Live Voice Stream"}
Measured Real-Time Acoustic Biometrics:
${metricsSummary}${challengeContext}

Listen closely to the attached audio recording and analyze:
1. Neural vocoder artifacts (unnatural high-frequency damping or brick-wall cutoffs, overly smooth harmonic phase, lack of natural room acoustics/breath intake, robotic cadence or micro-stutters).
2. Prosodic authenticity (natural human pitch micro-tremor, organic breathing, spontaneous cadence vs. TTS/cloned regularity).
3. Semantic social-engineering cues (urgent wire transfers, MFA resets, secrecy demands, authority impersonation).

Return a calibrated forensic verdict in JSON matching the schema.`;

      const analysisSchema = {
        type: Type.OBJECT,
        properties: {
          verdict: {
            type: Type.STRING,
            description:
              "One of SYNTHETIC_CLONE, SUSPICIOUS, or AUTHENTIC_HUMAN.",
          },
          cloneConfidence: {
            type: Type.INTEGER,
            description:
              "Estimated probability (0-100) that the audio is AI-synthesized or cloned.",
          },
          transcript: {
            type: Type.STRING,
            description: "Accurate verbatim transcript of spoken words.",
          },
          socialEngineeringRisk: {
            type: Type.STRING,
            description: "One of HIGH, MEDIUM, or LOW.",
          },
          challengeMatched: {
            type: Type.BOOLEAN,
            description:
              "True if expected liveness challenge was clearly spoken, otherwise false.",
          },
          detectedArtifacts: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description:
              "2 to 4 concise, specific acoustic, prosodic, or social-engineering findings.",
          },
          summary: {
            type: Type.STRING,
            description:
              "2-sentence technical forensic summary explaining the verdict.",
          },
          recommendedAction: {
            type: Type.STRING,
            description:
              "One of BLOCK_AND_QUARANTINE, STEP_UP_CHALLENGE, or ALLOW.",
          },
        },
        required: [
          "verdict",
          "cloneConfidence",
          "transcript",
          "socialEngineeringRisk",
          "challengeMatched",
          "detectedArtifacts",
          "summary",
          "recommendedAction",
        ],
      };

      const callModel = (model: string, thinkingLevel: ThinkingLevel) =>
        ai().models.generateContent({
          model,
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType: safeMime,
                  data: audioBase64,
                },
              },
              { text: prompt },
            ],
          },
          config: {
            thinkingConfig: { thinkingLevel },
            responseMimeType: "application/json",
            responseSchema: analysisSchema,
          },
        });

      let response;
      try {
        response = await withRetry(
          () => callModel("gemini-4-hydrogen", ThinkingLevel.LOW),
          3
        );
      } catch (primaryErr) {
        if (parseUpstreamError(primaryErr).status === 503) {
          response = await withRetry(
            () => callModel("gemini-3.1-flash-lite", ThinkingLevel.MINIMAL),
            2
          );
        } else {
          throw primaryErr;
        }
      }

      const rawText = (response.text ?? "{}").trim();
      const parsed = JSON.parse(rawText);
      const latencyMs = Date.now() - startTime;

      res.json({
        analysis: parsed,
        latencyMs,
      });
    } catch (err: unknown) {
      const { status, message } = parseUpstreamError(err);
      console.error("Audio analysis error:", message);
      res.status(status).json({ error: message });
    }
  });

  app.post("/api/synthesize-attack", async (req, res) => {
    const startTime = Date.now();
    try {
      const { script, voiceName, style } = req.body as {
        script?: string;
        voiceName?: string;
        style?: string;
      };

      if (!script || typeof script !== "string" || !script.trim()) {
        res.status(400).json({ error: "Impersonation script is required." });
        return;
      }

      const trimmedScript = script.trim().slice(0, 800);
      const selectedVoice =
        voiceName && VALID_VOICES.has(voiceName) ? voiceName : "Charon";
      const deliveryStyle =
        typeof style === "string" && style.trim()
          ? style.trim().slice(0, 140)
          : "Urgent, authoritative executive tone";

      const response = await withRetry(
        () =>
          ttsAi().models.generateContent({
            model: "gemini-3.8-flash-lite-tts",
            contents: [
              {
                role: "user",
                parts: [
                  {
                    text: trimmedScript,
                    speechMetadata: {
                      style: deliveryStyle,
                    },
                  },
                ],
              },
            ],
            config: {
              responseModalities: ["AUDIO"],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName: selectedVoice },
                },
              },
            },
          }),
        3
      );

      const base64Audio =
        response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;

      if (!base64Audio) {
        res.status(502).json({
          error: "Speech synthesizer returned no audio payload.",
        });
        return;
      }

      res.json({
        audioBase64: base64Audio,
        mimeType: "audio/wav",
        voiceName: selectedVoice,
        latencyMs: Date.now() - startTime,
      });
    } catch (err: unknown) {
      const { status, message } = parseUpstreamError(err);
      console.error("TTS synthesis error:", message);
      res.status(status).json({ error: message });
    }
  });

  app.post("/api/verify-challenge", async (req, res) => {
    const startTime = Date.now();
    try {
      const { audioBase64, mimeType, expectedPhrase } = req.body as {
        audioBase64?: string;
        mimeType?: string;
        expectedPhrase?: string;
      };

      if (!audioBase64 || !expectedPhrase) {
        res
          .status(400)
          .json({ error: "Audio payload and expectedPhrase are required." });
        return;
      }

      const safeMime = normalizeAudioMimeType(mimeType);

      const response = await withRetry(
        () =>
          ai().models.generateContent({
            model: "gemini-3.5-transcribe",
            contents: {
              parts: [
                {
                  inlineData: {
                    mimeType: safeMime,
                    data: audioBase64,
                  },
                },
                { text: "Transcribe this audio accurately." },
              ],
            },
          }),
        3
      );

      const transcript = (response.text ?? "").trim();
      const matchPct = wordMatchScore(expectedPhrase, transcript);
      const passed = matchPct >= 75;

      res.json({
        transcript,
        matchPct,
        passed,
        latencyMs: Date.now() - startTime,
      });
    } catch (err: unknown) {
      const { status, message } = parseUpstreamError(err);
      console.error("Challenge verification error:", message);
      res.status(status).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`VoxShield server listening on http://0.0.0.0:${PORT}`);
  });
}

createApp().catch((err) => {
  console.error("Failed to start VoxShield server:", err);
  process.exit(1);
});
