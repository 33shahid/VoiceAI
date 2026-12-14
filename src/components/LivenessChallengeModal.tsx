import React, { useEffect, useRef, useState } from "react";
import { CheckCircle2, Loader2, Mic, X, ShieldAlert } from "lucide-react";
import { LIVENESS_PHRASES } from "../lib/scenarios";
import { encodeFloat32ToWavBase64 } from "../lib/audioForensics";

interface LivenessChallengeModalProps {
  isOpen: boolean;
  onClose: () => void;
  onVerified: (passed: boolean, phrase: string, transcript: string) => void;
}

export const LivenessChallengeModal: React.FC<LivenessChallengeModalProps> = ({
  isOpen,
  onClose,
  onVerified,
}) => {
  const [phrase, setPhrase] = useState<string>(LIVENESS_PHRASES[0]);
  const [isRecording, setIsRecording] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(4);
  const [result, setResult] = useState<{
    passed: boolean;
    matchPct: number;
    transcript: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const timerRef = useRef<number | null>(null);
  const cleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (isOpen) {
      const randomPhrase =
        LIVENESS_PHRASES[Math.floor(Math.random() * LIVENESS_PHRASES.length)];
      setPhrase(randomPhrase);
      setResult(null);
      setError(null);
      setSecondsLeft(4);
    }
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (cleanupRef.current) cleanupRef.current();
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const startRecordingChallenge = async () => {
    setError(null);
    setResult(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const audioCtx = new AudioContext();
      const source = audioCtx.createMediaStreamSource(stream);
      const processor = audioCtx.createScriptProcessor(4096, 1, 1);
      const chunks: Float32Array[] = [];

      processor.onaudioprocess = (ev) => {
        const input = ev.inputBuffer.getChannelData(0);
        chunks.push(new Float32Array(input));
      };

      source.connect(processor);
      processor.connect(audioCtx.destination);

      setIsRecording(true);
      setSecondsLeft(4);

      const stopAndVerify = async () => {
        if (timerRef.current) {
          window.clearInterval(timerRef.current);
          timerRef.current = null;
        }
        processor.disconnect();
        source.disconnect();
        stream.getTracks().forEach((t) => t.stop());
        const sampleRate = audioCtx.sampleRate;
        await audioCtx.close();
        setIsRecording(false);

        const totalLen = chunks.reduce((acc, c) => acc + c.length, 0);
        const merged = new Float32Array(totalLen);
        let offset = 0;
        for (const c of chunks) {
          merged.set(c, offset);
          offset += c.length;
        }

        const audioBase64 = encodeFloat32ToWavBase64(merged, sampleRate);
        setIsVerifying(true);
        try {
          const res = await fetch("/api/verify-challenge", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              audioBase64,
              mimeType: "audio/wav",
              expectedPhrase: phrase,
            }),
          });
          const data = await res.json();
          if (!res.ok) {
            throw new Error(data.error || "Challenge verification failed.");
          }
          setResult({
            passed: Boolean(data.passed),
            matchPct: Number(data.matchPct ?? 0),
            transcript: String(data.transcript ?? ""),
          });
          onVerified(Boolean(data.passed), phrase, String(data.transcript ?? ""));
        } catch (err: unknown) {
          setError(
            err instanceof Error ? err.message : "Failed to verify phrase."
          );
        } finally {
          setIsVerifying(false);
        }
      };

      cleanupRef.current = () => {
        processor.disconnect();
        source.disconnect();
        stream.getTracks().forEach((t) => t.stop());
        audioCtx.close().catch(() => undefined);
      };

      let remaining = 4;
      timerRef.current = window.setInterval(() => {
        remaining -= 1;
        setSecondsLeft(Math.max(0, remaining));
        if (remaining <= 0) {
          stopAndVerify();
        }
      }, 1000);
    } catch (err: unknown) {
      setIsRecording(false);
      setError(
        err instanceof Error
          ? err.message
          : "Microphone access denied for liveness verification."
      );
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="liveness-title"
      className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[2px] flex items-center justify-center p-4"
    >
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 space-y-5 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2
              id="liveness-title"
              className="text-base font-semibold text-slate-900"
            >
              Step-Up Voice Liveness Challenge
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Ask the caller to repeat the randomized phrase below to defeat
              pre-recorded or scripted clone attacks.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close challenge modal"
            className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 text-center">
          <div className="text-xs text-slate-500 mb-1">Speak aloud:</div>
          <div className="text-lg font-mono font-semibold text-slate-900 tracking-tight">
            "{phrase}"
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
            {error}
          </div>
        )}

        {result && (
          <div
            className={`p-3.5 rounded-lg border text-xs space-y-1 ${
              result.passed
                ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                : "bg-red-50 border-red-200 text-red-900"
            }`}
          >
            <div className="flex items-center gap-2 font-semibold">
              {result.passed ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              ) : (
                <ShieldAlert className="w-4 h-4 text-red-600" />
              )}
              <span>
                {result.passed
                  ? `Liveness Passed (${result.matchPct}% match)`
                  : `Liveness Failed (${result.matchPct}% match)`}
              </span>
            </div>
            <div className="text-slate-600">
              Heard: "{result.transcript || "No intelligible speech detected"}"
            </div>
          </div>
        )}

        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
          >
            Close
          </button>
          <button
            type="button"
            disabled={isRecording || isVerifying}
            onClick={startRecordingChallenge}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:bg-slate-400 rounded-lg transition-colors cursor-pointer"
          >
            {isRecording ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span className="font-mono tabular-nums">
                  Listening ({secondsLeft}s)...
                </span>
              </>
            ) : isVerifying ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Verifying Transcript...</span>
              </>
            ) : (
              <>
                <Mic className="w-3.5 h-3.5" />
                <span>Record 4s Verification</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
