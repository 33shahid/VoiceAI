import React, { useEffect, useRef } from "react";
import { ShieldAlert, Volume2, VolumeX } from "lucide-react";
import type { VerdictType } from "../types/forensics";

interface AcousticCanvasProps {
  analyserNode: AnalyserNode | null;
  isStreaming: boolean;
  verdict: VerdictType;
  riskScore: number;
  quarantined: boolean;
  sampleRateHz: number;
  onOverrideMute: () => void;
  sourceLabel: string;
}

function colorForSpectrogram(intensity: number): string {
  // 0..255 -> deep slate -> sapphire -> amber -> crimson
  if (intensity < 30) {
    return `rgb(15, 23, ${42 + Math.round(intensity * 1.4)})`;
  }
  if (intensity < 120) {
    const t = (intensity - 30) / 90;
    const r = Math.round(15 + t * 22);
    const g = Math.round(65 + t * 90);
    const b = Math.round(160 + t * 75);
    return `rgb(${r}, ${g}, ${b})`;
  }
  if (intensity < 200) {
    const t = (intensity - 120) / 80;
    const r = Math.round(37 + t * 208);
    const g = Math.round(155 - t * 25);
    const b = Math.round(235 - t * 200);
    return `rgb(${r}, ${g}, ${b})`;
  }
  const t = (intensity - 200) / 55;
  const r = Math.round(245 - t * 10);
  const g = Math.round(130 - t * 95);
  const b = Math.round(35 + t * 30);
  return `rgb(${r}, ${g}, ${b})`;
}

export const AcousticCanvas: React.FC<AcousticCanvasProps> = ({
  analyserNode,
  isStreaming,
  verdict,
  riskScore,
  quarantined,
  sampleRateHz,
  onOverrideMute,
  sourceLabel,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const spectroBufferRef = useRef<HTMLCanvasElement | null>(null);
  const animRef = useRef<number>(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    if (!spectroBufferRef.current) {
      const offscreen = document.createElement("canvas");
      offscreen.width = 640;
      offscreen.height = 140;
      const octx = offscreen.getContext("2d");
      if (octx) {
        octx.fillStyle = "#0B1120";
        octx.fillRect(0, 0, offscreen.width, offscreen.height);
      }
      spectroBufferRef.current = offscreen;
    }

    const timeData = analyserNode
      ? new Float32Array(analyserNode.fftSize)
      : new Float32Array(1024);
    const freqData = analyserNode
      ? new Uint8Array(analyserNode.frequencyBinCount)
      : new Uint8Array(512);

    const render = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      const targetW = Math.max(320, Math.round(rect.width * dpr));
      const targetH = Math.max(240, Math.round(rect.height * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const w = canvas.width;
      const h = canvas.height;
      const waveHeight = Math.floor(h * 0.48);
      const spectroTop = waveHeight + Math.round(12 * dpr);
      const spectroHeight = h - spectroTop;

      // Background
      ctx.fillStyle = "#0B1120";
      ctx.fillRect(0, 0, w, h);

      // Subtle oscilloscope grid
      ctx.strokeStyle = "rgba(148, 163, 184, 0.12)";
      ctx.lineWidth = Math.max(1, dpr * 0.75);
      for (let row = 1; row <= 3; row++) {
        const y = Math.round((waveHeight / 4) * row);
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
      for (let col = 1; col < 8; col++) {
        const x = Math.round((w / 8) * col);
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, waveHeight);
        ctx.stroke();
      }

      if (analyserNode && isStreaming) {
        analyserNode.getFloatTimeDomainData(timeData);
        analyserNode.getByteFrequencyData(freqData);
      } else {
        timeData.fill(0);
        freqData.fill(0);
      }

      // Update scrolling waterfall spectrogram
      const offscreen = spectroBufferRef.current;
      if (offscreen) {
        const octx = offscreen.getContext("2d");
        if (octx) {
          const ow = offscreen.width;
          const oh = offscreen.height;
          if (isStreaming && analyserNode) {
            octx.drawImage(offscreen, 2, 0, ow - 2, oh, 0, 0, ow - 2, oh);
            const nyquist = sampleRateHz / 2;
            const maxVisibleHz = Math.min(nyquist, 14000);
            const maxBin = Math.max(
              1,
              Math.floor((maxVisibleHz / nyquist) * freqData.length)
            );
            for (let y = 0; y < oh; y++) {
              const normY = 1 - y / oh;
              const binIdx = Math.min(
                freqData.length - 1,
                Math.floor(normY * maxBin)
              );
              const val = freqData[binIdx];
              octx.fillStyle = colorForSpectrogram(val);
              octx.fillRect(ow - 2, y, 2, 1);
            }
          }
          ctx.drawImage(offscreen, 0, spectroTop, w, spectroHeight);
        }
      }

      // Draw waveform trace
      let strokeColor = "#3B82F6";
      if (verdict === "SYNTHETIC_CLONE" || riskScore >= 72) {
        strokeColor = "#EF4444";
      } else if (verdict === "SUSPICIOUS" || riskScore >= 45) {
        strokeColor = "#F59E0B";
      } else if (verdict === "AUTHENTIC_HUMAN" && isStreaming) {
        strokeColor = "#10B981";
      }

      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = Math.max(1.5, 2 * dpr);
      ctx.beginPath();
      const midY = waveHeight / 2;
      const step = Math.max(1, Math.floor(timeData.length / (w / dpr)));
      let xPos = 0;
      const dx = w / Math.ceil(timeData.length / step);
      for (let i = 0; i < timeData.length; i += step) {
        const sample = timeData[i];
        const y = midY + sample * (waveHeight * 0.42);
        if (i === 0) ctx.moveTo(xPos, y);
        else ctx.lineTo(xPos, y);
        xPos += dx;
      }
      ctx.stroke();

      // Divider & Frequency Scale Labels
      ctx.fillStyle = "#1E293B";
      ctx.fillRect(0, waveHeight, w, Math.round(12 * dpr));

      ctx.fillStyle = "rgba(148, 163, 184, 0.75)";
      ctx.font = `${Math.round(10 * dpr)}px "JetBrains Mono", monospace`;
      ctx.fillText("WAVEFORM (TIME DOMAIN)", Math.round(12 * dpr), Math.round(16 * dpr));
      ctx.fillText(
        "FFT SPECTROGRAM (0 - 14 kHz)",
        Math.round(12 * dpr),
        spectroTop + Math.round(15 * dpr)
      );

      // Vocoder 8 kHz Nyquist marker line on spectrogram
      const markerY = spectroTop + Math.round(spectroHeight * (1 - 8000 / 14000));
      ctx.strokeStyle = "rgba(248, 250, 252, 0.22)";
      ctx.setLineDash([4 * dpr, 4 * dpr]);
      ctx.beginPath();
      ctx.moveTo(0, markerY);
      ctx.lineTo(w, markerY);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillText("8 kHz Vocoder Band", w - Math.round(132 * dpr), markerY - Math.round(4 * dpr));

      animRef.current = requestAnimationFrame(render);
    };

    animRef.current = requestAnimationFrame(render);
    return () => cancelAnimationFrame(animRef.current);
  }, [analyserNode, isStreaming, verdict, riskScore, sampleRateHz]);

  return (
    <div className="relative rounded-xl overflow-hidden border border-slate-800 bg-[#0B1120]">
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-800/80 text-xs text-slate-300">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-mono font-medium text-slate-100 truncate">
            {sourceLabel}
          </span>
          <span className="text-slate-600" aria-hidden="true">
            ·
          </span>
          <span className="font-mono tabular-nums text-slate-400">
            {(sampleRateHz / 1000).toFixed(1)} kHz
          </span>
        </div>
        <div className="flex items-center gap-3 shrink-0 font-mono tabular-nums text-slate-400">
          <span>{isStreaming ? "Capturing" : "Standby"}</span>
          <span aria-hidden="true">·</span>
          <span
            className={
              riskScore >= 72
                ? "text-red-400 font-semibold"
                : riskScore >= 45
                ? "text-amber-400 font-semibold"
                : "text-emerald-400 font-semibold"
            }
          >
            Risk {Math.round(riskScore)}%
          </span>
        </div>
      </div>

      <div className="relative h-[300px] sm:h-[330px] w-full">
        <canvas
          ref={canvasRef}
          className="w-full h-full block"
          aria-label="Real-time voice waveform and frequency spectrogram"
        />

        {quarantined && (
          <div className="absolute inset-0 bg-slate-950/82 backdrop-blur-[2px] flex flex-col items-center justify-center p-6 text-center">
            <div className="inline-flex items-center justify-center w-11 h-11 rounded-full bg-red-500/15 text-red-400 mb-3">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <h3 className="text-base font-semibold text-white mb-1">
              Audio Quarantined — Voice Clone Blocked
            </h3>
            <p className="text-xs text-slate-300 max-w-md mb-4 leading-relaxed">
              Active prevention muted the incoming audio stream because synthetic
              clone probability exceeded your configured policy threshold.
            </p>
            <button
              type="button"
              onClick={onOverrideMute}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-900 bg-white rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <Volume2 className="w-3.5 h-3.5" />
              <span>Unmute for Forensic Playback</span>
            </button>
          </div>
        )}

        {!quarantined && !isStreaming && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="px-4 py-2 rounded-lg bg-slate-900/80 border border-slate-800 text-xs text-slate-300 flex items-center gap-2">
              <VolumeX className="w-3.5 h-3.5 text-slate-400" />
              <span>
                Start live microphone, upload an audio file, or launch an attack
                simulation
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
