import type { DspMetrics } from "../types/forensics";

/**
 * In-place radix-2 Cooley-Tukey FFT on real+imag arrays of power-of-two length.
 */
function fftInPlace(re: Float32Array, im: Float32Array): void {
  const n = re.length;
  let j = 0;
  for (let i = 0; i < n; i++) {
    if (i < j) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
      const ti = im[i];
      im[i] = im[j];
      im[j] = ti;
    }
    let m = n >> 1;
    while (m >= 1 && j >= m) {
      j -= m;
      m >>= 1;
    }
    j += m;
  }

  for (let size = 2; size <= n; size <<= 1) {
    const halfSize = size >> 1;
    const angleStep = (-2 * Math.PI) / size;
    for (let i = 0; i < n; i += size) {
      for (let k = 0; k < halfSize; k++) {
        const angle = k * angleStep;
        const wr = Math.cos(angle);
        const wi = Math.sin(angle);
        const evenIdx = i + k;
        const oddIdx = evenIdx + halfSize;
        const tr = wr * re[oddIdx] - wi * im[oddIdx];
        const ti = wr * im[oddIdx] + wi * re[oddIdx];
        re[oddIdx] = re[evenIdx] - tr;
        im[oddIdx] = im[evenIdx] - ti;
        re[evenIdx] += tr;
        im[evenIdx] += ti;
      }
    }
  }
}

/**
 * Estimates fundamental pitch F0 (Hz) and HNR (dB) using normalized autocorrelation
 * over human vocal frequencies (75 Hz - 380 Hz).
 */
function estimatePitchAndHnr(
  samples: Float32Array,
  sampleRate: number
): { f0: number | null; hnrDb: number } {
  const n = samples.length;
  let energy = 0;
  for (let i = 0; i < n; i++) {
    energy += samples[i] * samples[i];
  }
  const rms = Math.sqrt(energy / n);
  if (rms < 0.008) {
    return { f0: null, hnrDb: 0 };
  }

  const minLag = Math.max(16, Math.floor(sampleRate / 380));
  const maxLag = Math.min(Math.floor(n / 2), Math.floor(sampleRate / 75));
  if (maxLag <= minLag) {
    return { f0: null, hnrDb: 0 };
  }

  let bestLag = -1;
  let bestCorr = 0;

  for (let lag = minLag; lag <= maxLag; lag++) {
    let dot = 0;
    let normA = 0;
    let normB = 0;
    for (let i = 0; i < n - lag; i++) {
      const a = samples[i];
      const b = samples[i + lag];
      dot += a * b;
      normA += a * a;
      normB += b * b;
    }
    const denom = Math.sqrt(normA * normB);
    const corr = denom > 1e-9 ? dot / denom : 0;
    if (corr > bestCorr) {
      bestCorr = corr;
      bestLag = lag;
    }
  }

  if (bestLag <= 0 || bestCorr < 0.25) {
    return { f0: null, hnrDb: 4 };
  }

  const clamped = Math.min(0.995, Math.max(0.05, bestCorr));
  const hnrDb = 10 * Math.log10(clamped / (1 - clamped));
  return { f0: sampleRate / bestLag, hnrDb };
}

/**
 * Computes real-time acoustic biometric metrics from an active Web Audio AnalyserNode
 * and a rolling history of recent F0 pitch estimates.
 */
export function computeLiveFrameMetrics(
  timeSamples: Float32Array,
  freqBytes: Uint8Array,
  sampleRate: number,
  pitchHistory: number[]
): { metrics: DspMetrics; detectedF0: number | null } {
  const binCount = freqBytes.length;
  const nyquist = sampleRate / 2;
  const binHz = nyquist / binCount;

  // RMS, peak, and digital zero-floor ratio
  let sumSq = 0;
  let peak = 0;
  let zeroFloorCount = 0;
  for (let i = 0; i < timeSamples.length; i++) {
    const v = Math.abs(timeSamples[i]);
    sumSq += v * v;
    if (v > peak) peak = v;
    if (v < 0.00035) zeroFloorCount += 1;
  }
  const rms = Math.sqrt(sumSq / timeSamples.length);
  const zeroFloorRatio = zeroFloorCount / timeSamples.length;
  const dynamicRangeDb =
    rms > 1e-6 && peak > 1e-6 ? Math.min(48, 20 * Math.log10(peak / rms)) : 0;

  // Spectral rolloff (92% energy boundary) & upper-band spectral flatness (2kHz - 10kHz)
  let totalPower = 0;
  const powers = new Float32Array(binCount);
  for (let i = 0; i < binCount; i++) {
    const mag = freqBytes[i] / 255;
    const p = mag * mag + 1e-9;
    powers[i] = p;
    totalPower += p;
  }

  let cumulative = 0;
  let rolloffHz = nyquist;
  const targetEnergy = totalPower * 0.92;
  for (let i = 0; i < binCount; i++) {
    cumulative += powers[i];
    if (cumulative >= targetEnergy) {
      rolloffHz = i * binHz;
      break;
    }
  }

  const startBin = Math.max(1, Math.floor(2000 / binHz));
  const endBin = Math.min(binCount - 1, Math.floor(10000 / binHz));
  let logSum = 0;
  let arithSum = 0;
  let upperCount = 0;
  for (let i = startBin; i <= endBin; i++) {
    logSum += Math.log(powers[i]);
    arithSum += powers[i];
    upperCount += 1;
  }
  const spectralFlatness =
    upperCount > 0 && arithSum > 0
      ? Math.min(1, Math.exp(logSum / upperCount) / (arithSum / upperCount))
      : 0;

  // Pitch & HNR
  const { f0, hnrDb } = estimatePitchAndHnr(timeSamples, sampleRate);
  if (f0 !== null) {
    pitchHistory.push(f0);
    if (pitchHistory.length > 24) pitchHistory.shift();
  }

  let pitchJitterPct = 0.9;
  if (pitchHistory.length >= 4) {
    let diffSum = 0;
    let meanF0 = 0;
    for (let i = 0; i < pitchHistory.length; i++) {
      meanF0 += pitchHistory[i];
      if (i > 0) {
        diffSum += Math.abs(pitchHistory[i] - pitchHistory[i - 1]);
      }
    }
    meanF0 /= pitchHistory.length;
    const avgDiff = diffSum / (pitchHistory.length - 1);
    pitchJitterPct = meanF0 > 0 ? Math.min(8, (avgDiff / meanF0) * 100) : 0.9;
  }

  const dspRiskScore = calculateDspRiskScore({
    spectralFlatness,
    highFreqRolloffHz: rolloffHz,
    pitchJitterPct,
    zeroFloorRatio,
    hnrDb,
    hasSpeech: rms > 0.012,
  });

  return {
    metrics: {
      spectralFlatness,
      highFreqRolloffHz: rolloffHz,
      pitchJitterPct,
      zeroFloorRatio,
      hnrDb,
      dynamicRangeDb,
      sampleRateHz: sampleRate,
      durationSec: timeSamples.length / sampleRate,
      dspRiskScore,
    },
    detectedF0: f0,
  };
}

/**
 * Computes full-clip acoustic forensics over a decoded AudioBuffer using
 * Hann-windowed 2048-point FFT frames.
 */
export function analyzeAudioBufferDsp(buffer: AudioBuffer): DspMetrics {
  const channelData = buffer.getChannelData(0);
  const sampleRate = buffer.sampleRate;
  const frameSize = 2048;
  const hopSize = 1024;
  const halfBins = frameSize / 2;
  const binHz = sampleRate / frameSize;

  let sumSq = 0;
  let peak = 0;
  let zeroFloorCount = 0;
  for (let i = 0; i < channelData.length; i++) {
    const v = Math.abs(channelData[i]);
    sumSq += v * v;
    if (v > peak) peak = v;
    if (v < 0.00035) zeroFloorCount += 1;
  }
  const rms = Math.sqrt(sumSq / Math.max(1, channelData.length));
  const zeroFloorRatio = zeroFloorCount / Math.max(1, channelData.length);
  const dynamicRangeDb =
    rms > 1e-6 && peak > 1e-6 ? Math.min(54, 20 * Math.log10(peak / rms)) : 0;

  const re = new Float32Array(frameSize);
  const im = new Float32Array(frameSize);
  const hann = new Float32Array(frameSize);
  for (let i = 0; i < frameSize; i++) {
    hann[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (frameSize - 1)));
  }

  const f0Series: number[] = [];
  let hnrAccum = 0;
  let hnrCount = 0;
  let flatnessAccum = 0;
  let rolloffAccum = 0;
  let activeFrames = 0;

  const startBin = Math.max(1, Math.floor(2000 / binHz));
  const endBin = Math.min(halfBins - 1, Math.floor(10000 / binHz));

  const maxFrames = 140;
  const totalFrames = Math.max(
    1,
    Math.floor((channelData.length - frameSize) / hopSize)
  );
  const stride = Math.max(1, Math.floor(totalFrames / maxFrames));

  for (let f = 0; f < totalFrames; f += stride) {
    const offset = f * hopSize;
    let frameEnergy = 0;
    for (let i = 0; i < frameSize; i++) {
      const s = channelData[offset + i] ?? 0;
      frameEnergy += s * s;
      re[i] = s * hann[i];
      im[i] = 0;
    }
    const frameRms = Math.sqrt(frameEnergy / frameSize);
    if (frameRms < 0.01) continue;

    activeFrames += 1;
    fftInPlace(re, im);

    let totalPower = 0;
    const powers = new Float32Array(halfBins);
    for (let i = 0; i < halfBins; i++) {
      const p = re[i] * re[i] + im[i] * im[i] + 1e-10;
      powers[i] = p;
      totalPower += p;
    }

    let cum = 0;
    const target = totalPower * 0.92;
    let frameRolloff = sampleRate / 2;
    for (let i = 0; i < halfBins; i++) {
      cum += powers[i];
      if (cum >= target) {
        frameRolloff = i * binHz;
        break;
      }
    }
    rolloffAccum += frameRolloff;

    let logSum = 0;
    let arithSum = 0;
    let count = 0;
    for (let i = startBin; i <= endBin; i++) {
      logSum += Math.log(powers[i]);
      arithSum += powers[i];
      count += 1;
    }
    if (count > 0 && arithSum > 0) {
      flatnessAccum += Math.min(
        1,
        Math.exp(logSum / count) / (arithSum / count)
      );
    }

    const slice = channelData.subarray(offset, offset + frameSize);
    const { f0, hnrDb } = estimatePitchAndHnr(slice, sampleRate);
    if (f0 !== null) {
      f0Series.push(f0);
      hnrAccum += hnrDb;
      hnrCount += 1;
    }
  }

  const spectralFlatness =
    activeFrames > 0 ? flatnessAccum / activeFrames : 0.25;
  const highFreqRolloffHz =
    activeFrames > 0 ? rolloffAccum / activeFrames : sampleRate / 2;
  const hnrDb = hnrCount > 0 ? hnrAccum / hnrCount : 12;

  let pitchJitterPct = 0.85;
  if (f0Series.length >= 4) {
    let diffSum = 0;
    let meanF0 = 0;
    for (let i = 0; i < f0Series.length; i++) {
      meanF0 += f0Series[i];
      if (i > 0) diffSum += Math.abs(f0Series[i] - f0Series[i - 1]);
    }
    meanF0 /= f0Series.length;
    pitchJitterPct =
      meanF0 > 0
        ? Math.min(8, (diffSum / (f0Series.length - 1) / meanF0) * 100)
        : 0.85;
  }

  const dspRiskScore = calculateDspRiskScore({
    spectralFlatness,
    highFreqRolloffHz,
    pitchJitterPct,
    zeroFloorRatio,
    hnrDb,
    hasSpeech: activeFrames > 0,
  });

  return {
    spectralFlatness,
    highFreqRolloffHz,
    pitchJitterPct,
    zeroFloorRatio,
    hnrDb,
    dynamicRangeDb,
    sampleRateHz: sampleRate,
    durationSec: buffer.duration,
    dspRiskScore,
  };
}

function calculateDspRiskScore(params: {
  spectralFlatness: number;
  highFreqRolloffHz: number;
  pitchJitterPct: number;
  zeroFloorRatio: number;
  hnrDb: number;
  hasSpeech: boolean;
}): number {
  if (!params.hasSpeech) return 0;

  let score = 14; // Baseline floor

  // Neural vocoder bandwidth ceiling (often capped <= 10.5 kHz or sharp rolloff <= 7.5 kHz)
  if (params.highFreqRolloffHz < 6500) score += 26;
  else if (params.highFreqRolloffHz < 9500) score += 16;

  // Digital silence gating (pure zero samples between phonemes)
  if (params.zeroFloorRatio > 0.14) score += 28;
  else if (params.zeroFloorRatio > 0.05) score += 16;

  // Overly uniform harmonicity / high HNR typical of synthetic clean waveforms
  if (params.hnrDb > 18) score += 14;
  else if (params.hnrDb > 14) score += 7;

  // Extreme low jitter (over-smoothed pitch) or abrupt vocoder pitch jumps
  if (params.pitchJitterPct < 0.35 || params.pitchJitterPct > 3.6) score += 15;

  // High-band spectral flatness anomaly
  if (params.spectralFlatness > 0.42 || params.spectralFlatness < 0.06) score += 12;

  return Math.max(0, Math.min(98, Math.round(score)));
}

/**
 * Encodes mono Float32 PCM samples into a 16-bit RIFF WAV base64 string.
 */
export function encodeFloat32ToWavBase64(
  samples: Float32Array,
  sampleRate: number
): string {
  const numSamples = samples.length;
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + numSamples * 2, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, Math.round(sampleRate), true);
  view.setUint32(28, Math.round(sampleRate) * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, numSamples * 2, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    offset += 2;
  }

  return arrayBufferToBase64(buffer);
}

export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}
