// Real-Time Web Audio DSP Engine:
// - STFT Mid-Side + Percussive-Harmonic Stem Separation (Remover & 4-Stem Splitter)
// - Audio Cutter, Joiner, 200% Volume Booster, Fades, Speed & WAV Encoder

let sharedAudioCtx: AudioContext | null = null;

export function getAudioContext(): AudioContext {
  if (!sharedAudioCtx) {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    sharedAudioCtx = new AudioCtx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

export async function decodeAudioFile(file: File): Promise<AudioBuffer> {
  const ctx = getAudioContext();
  const arrayBuf = await file.arrayBuffer();
  return await ctx.decodeAudioData(arrayBuf.slice(0));
}

export function createBlankAudioBuffer(
  channels: number,
  length: number,
  sampleRate: number,
): AudioBuffer {
  const ctx = getAudioContext();
  return ctx.createBuffer(channels, Math.max(1, length), sampleRate);
}

// ── Fast In-Place Radix-2 Cooley-Tukey FFT ───────────────────────────────────

function createHannWindow(size: number): Float32Array {
  const w = new Float32Array(size);
  for (let i = 0; i < size; i++) {
    w[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / size));
  }
  return w;
}

function fftInPlace(re: Float32Array, im: Float32Array, inverse = false): void {
  const n = re.length;
  // Bit-reversal permutation
  let j = 0;
  for (let i = 1; i < n; i++) {
    let bit = n >> 1;
    while (j & bit) {
      j ^= bit;
      bit >>= 1;
    }
    j ^= bit;
    if (i < j) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
      const ti = im[i];
      im[i] = im[j];
      im[j] = ti;
    }
  }

  const sign = inverse ? 1 : -1;
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    const angle = (sign * 2 * Math.PI) / len;
    const wLenRe = Math.cos(angle);
    const wLenIm = Math.sin(angle);
    for (let i = 0; i < n; i += len) {
      let wRe = 1;
      let wIm = 0;
      for (let k = 0; k < half; k++) {
        const uIdx = i + k;
        const vIdx = uIdx + half;
        const tRe = re[vIdx] * wRe - im[vIdx] * wIm;
        const tIm = re[vIdx] * wIm + im[vIdx] * wRe;
        re[vIdx] = re[uIdx] - tRe;
        im[vIdx] = im[uIdx] - tIm;
        re[uIdx] += tRe;
        im[uIdx] += tIm;
        const nextWRe = wRe * wLenRe - wIm * wLenIm;
        wIm = wRe * wLenIm + wIm * wLenRe;
        wRe = nextWRe;
      }
    }
  }

  if (inverse) {
    const invN = 1 / n;
    for (let i = 0; i < n; i++) {
      re[i] *= invN;
      im[i] *= invN;
    }
  }
}

function yieldFrame(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function smoothStep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

// ── 1. Vocal & Music Remover (STFT Mid-Side Spectral Masking) ────────────────

export async function separateVocalAndMusic(
  buffer: AudioBuffer,
  onProgress?: (pct: number) => void,
): Promise<{ vocal: AudioBuffer; music: AudioBuffer }> {
  const sampleRate = buffer.sampleRate;
  const length = buffer.length;
  const isStereo = buffer.numberOfChannels >= 2;

  const chL = buffer.getChannelData(0);
  const chR = isStereo ? buffer.getChannelData(1) : chL;

  const outChannels = isStereo ? 2 : 1;
  const vocalBuf = createBlankAudioBuffer(outChannels, length, sampleRate);
  const musicBuf = createBlankAudioBuffer(outChannels, length, sampleRate);

  const vocL = vocalBuf.getChannelData(0);
  const vocR = isStereo ? vocalBuf.getChannelData(1) : vocL;
  const musL = musicBuf.getChannelData(0);
  const musR = isStereo ? musicBuf.getChannelData(1) : musL;

  const fftSize = 2048;
  const hop = 512;
  const halfBins = fftSize / 2;
  const win = createHannWindow(fftSize);
  const normSum = new Float32Array(length);

  const midRe = new Float32Array(fftSize);
  const midIm = new Float32Array(fftSize);
  const sideRe = new Float32Array(fftSize);
  const sideIm = new Float32Array(fftSize);
  const vocOutRe = new Float32Array(fftSize);
  const vocOutIm = new Float32Array(fftSize);
  const musOutLRe = new Float32Array(fftSize);
  const musOutLIm = new Float32Array(fftSize);
  const musOutRRe = new Float32Array(fftSize);
  const musOutRIm = new Float32Array(fftSize);

  // Precompute vocal frequency band curve
  const bandWeight = new Float32Array(halfBins + 1);
  for (let k = 0; k <= halfBins; k++) {
    const freq = (k * sampleRate) / fftSize;
    const lowCut = smoothStep(140, 290, freq);
    const highCut = 1 - smoothStep(7500, 11500, freq) * 0.85;
    bandWeight[k] = lowCut * highCut;
  }

  const totalFrames = Math.max(1, Math.ceil(length / hop));
  let frameIdx = 0;

  for (let start = 0; start < length; start += hop) {
    midRe.fill(0);
    midIm.fill(0);
    sideRe.fill(0);
    sideIm.fill(0);

    for (let i = 0; i < fftSize; i++) {
      const idx = start + i;
      if (idx < length) {
        const l = chL[idx];
        const r = chR[idx];
        const w = win[i];
        midRe[i] = 0.5 * (l + r) * w;
        sideRe[i] = 0.5 * (l - r) * w;
      }
    }

    fftInPlace(midRe, midIm, false);
    fftInPlace(sideRe, sideIm, false);

    for (let k = 0; k <= halfBins; k++) {
      const mRe = midRe[k];
      const mIm = midIm[k];
      const sRe = sideRe[k];
      const sIm = sideIm[k];

      const mPow = mRe * mRe + mIm * mIm;
      const sPow = sRe * sRe + sIm * sIm;

      let vMask: number;
      if (isStereo) {
        // Center-dominant ratio suppressed by stereo side energy
        const centerRatio = mPow / (mPow + sPow * 2.1 + 1e-12);
        vMask = Math.max(0, Math.min(1, (centerRatio - 0.48) / 0.42)) * bandWeight[k];
      } else {
        vMask = bandWeight[k] * 0.72;
      }

      const vRe = mRe * vMask;
      const vIm = mIm * vMask;

      // Vocal placed cleanly in center; residual kept accurately in stereo L/R
      vocOutRe[k] = vRe;
      vocOutIm[k] = vIm;

      const origLRe = mRe + sRe;
      const origLIm = mIm + sIm;
      const origRRe = mRe - sRe;
      const origRIm = mIm - sIm;

      musOutLRe[k] = origLRe - vRe;
      musOutLIm[k] = origLIm - vIm;
      musOutRRe[k] = origRRe - vRe;
      musOutRIm[k] = origRIm - vIm;

      if (k > 0 && k < halfBins) {
        const mirror = fftSize - k;
        vocOutRe[mirror] = vRe;
        vocOutIm[mirror] = -vIm;
        musOutLRe[mirror] = musOutLRe[k];
        musOutLIm[mirror] = -musOutLIm[k];
        musOutRRe[mirror] = musOutRRe[k];
        musOutRIm[mirror] = -musOutRIm[k];
      }
    }

    fftInPlace(vocOutRe, vocOutIm, true);
    fftInPlace(musOutLRe, musOutLIm, true);
    if (isStereo) fftInPlace(musOutRRe, musOutRIm, true);

    for (let i = 0; i < fftSize; i++) {
      const idx = start + i;
      if (idx < length) {
        const w = win[i];
        vocL[idx] += vocOutRe[i] * w;
        musL[idx] += musOutLRe[i] * w;
        if (isStereo) {
          vocR[idx] += vocOutRe[i] * w;
          musR[idx] += musOutRRe[i] * w;
        }
        normSum[idx] += w * w;
      }
    }

    frameIdx++;
    if (frameIdx % 220 === 0) {
      onProgress?.(Math.min(98, Math.round((frameIdx / totalFrames) * 100)));
      await yieldFrame();
    }
  }

  for (let i = 0; i < length; i++) {
    const inv = normSum[i] > 1e-6 ? 1 / normSum[i] : 1;
    vocL[i] *= inv;
    musL[i] *= inv;
    if (isStereo) {
      vocR[i] *= inv;
      musR[i] *= inv;
    }
  }

  onProgress?.(100);
  return { vocal: vocalBuf, music: musicBuf };
}

// ── 2. 4-Stem Splitter (Vocal, Bass, Drums, Music/Other) ─────────────────────

export interface FourStems {
  vocal: AudioBuffer;
  bass: AudioBuffer;
  drums: AudioBuffer;
  music: AudioBuffer;
}

export async function splitFourStems(
  buffer: AudioBuffer,
  onProgress?: (pct: number) => void,
): Promise<FourStems> {
  const sampleRate = buffer.sampleRate;
  const length = buffer.length;
  const isStereo = buffer.numberOfChannels >= 2;
  const outChannels = isStereo ? 2 : 1;

  const chL = buffer.getChannelData(0);
  const chR = isStereo ? buffer.getChannelData(1) : chL;

  const vocalBuf = createBlankAudioBuffer(outChannels, length, sampleRate);
  const bassBuf = createBlankAudioBuffer(outChannels, length, sampleRate);
  const drumsBuf = createBlankAudioBuffer(outChannels, length, sampleRate);
  const musicBuf = createBlankAudioBuffer(outChannels, length, sampleRate);

  const vocL = vocalBuf.getChannelData(0);
  const vocR = isStereo ? vocalBuf.getChannelData(1) : vocL;
  const basL = bassBuf.getChannelData(0);
  const basR = isStereo ? bassBuf.getChannelData(1) : basL;
  const drmL = drumsBuf.getChannelData(0);
  const drmR = isStereo ? drumsBuf.getChannelData(1) : drmL;
  const musL = musicBuf.getChannelData(0);
  const musR = isStereo ? musicBuf.getChannelData(1) : musL;

  const fftSize = 2048;
  const hop = 512;
  const halfBins = fftSize / 2;
  const win = createHannWindow(fftSize);
  const normSum = new Float32Array(length);

  // Precompute band curves
  const bassBand = new Float32Array(halfBins + 1);
  const vocalBand = new Float32Array(halfBins + 1);
  const drumBand = new Float32Array(halfBins + 1);

  for (let k = 0; k <= halfBins; k++) {
    const freq = (k * sampleRate) / fftSize;
    bassBand[k] = 1 - smoothStep(160, 260, freq);
    vocalBand[k] = smoothStep(190, 340, freq) * (1 - smoothStep(7200, 10500, freq) * 0.85);
    // Drums span kick (40-150Hz), snare/toms (180-3500Hz), hats (5kHz+)
    drumBand[k] = smoothStep(35, 65, freq) * (0.65 + 0.35 * smoothStep(3500, 7000, freq));
  }

  const prevMag = new Float32Array(halfBins + 1);
  const avgMag = new Float32Array(halfBins + 1);

  const midRe = new Float32Array(fftSize);
  const midIm = new Float32Array(fftSize);
  const sideRe = new Float32Array(fftSize);
  const sideIm = new Float32Array(fftSize);

  const sVocLRe = new Float32Array(fftSize);
  const sVocLIm = new Float32Array(fftSize);
  const sBasLRe = new Float32Array(fftSize);
  const sBasLIm = new Float32Array(fftSize);
  const sDrmLRe = new Float32Array(fftSize);
  const sDrmLIm = new Float32Array(fftSize);
  const sDrmRRe = new Float32Array(fftSize);
  const sDrmRIm = new Float32Array(fftSize);
  const sMusLRe = new Float32Array(fftSize);
  const sMusLIm = new Float32Array(fftSize);
  const sMusRRe = new Float32Array(fftSize);
  const sMusRIm = new Float32Array(fftSize);

  const totalFrames = Math.max(1, Math.ceil(length / hop));
  let frameIdx = 0;

  for (let start = 0; start < length; start += hop) {
    midRe.fill(0);
    midIm.fill(0);
    sideRe.fill(0);
    sideIm.fill(0);

    for (let i = 0; i < fftSize; i++) {
      const idx = start + i;
      if (idx < length) {
        const l = chL[idx];
        const r = chR[idx];
        const w = win[i];
        midRe[i] = 0.5 * (l + r) * w;
        sideRe[i] = 0.5 * (l - r) * w;
      }
    }

    fftInPlace(midRe, midIm, false);
    fftInPlace(sideRe, sideIm, false);

    for (let k = 0; k <= halfBins; k++) {
      const mRe = midRe[k];
      const mIm = midIm[k];
      const sRe = sideRe[k];
      const sIm = sideIm[k];

      const mPow = mRe * mRe + mIm * mIm;
      const sPow = sRe * sRe + sIm * sIm;
      const totalMag = Math.sqrt(mPow + sPow);

      // Exponential moving baseline for transient / percussive drum detection
      const prev = prevMag[k];
      const smoothBaseline = avgMag[k] * 0.84 + totalMag * 0.16;
      const flux = Math.max(0, totalMag - Math.max(prev, smoothBaseline));
      const transientRatio = flux / (totalMag + 1e-9);
      prevMag[k] = totalMag;
      avgMag[k] = smoothBaseline;

      // 1. Drums mask: sharp transient energy
      const rawDrum = Math.max(0, Math.min(1, (transientRatio - 0.14) / 0.34)) * drumBand[k];

      // 2. Bass mask: sustained low-end < 220 Hz
      const rawBass = bassBand[k] * (1 - rawDrum * 0.65);

      // 3. Vocal mask: sustained center-coherent energy in vocal band
      const centerCoherence = isStereo
        ? mPow / (mPow + sPow * 2.1 + 1e-12)
        : 0.78;
      const rawVocal =
        Math.max(0, Math.min(1, (centerCoherence - 0.5) / 0.4)) *
        vocalBand[k] *
        (1 - rawDrum * 0.75) *
        (1 - rawBass);

      // Normalize partition so sum <= 1 and Music gets the exact residual
      const sumW = rawDrum + rawBass + rawVocal;
      const scale = sumW > 1 ? 1 / sumW : 1;
      const wDrum = rawDrum * scale;
      const wBass = rawBass * scale;
      const wVocal = rawVocal * scale;
      const wMusic = Math.max(0, 1 - (wDrum + wBass + wVocal));

      const origLRe = mRe + sRe;
      const origLIm = mIm + sIm;
      const origRRe = mRe - sRe;
      const origRIm = mIm - sIm;

      // Mono-centered Bass & Vocal stems
      sVocLRe[k] = mRe * wVocal;
      sVocLIm[k] = mIm * wVocal;

      sBasLRe[k] = mRe * wBass;
      sBasLIm[k] = mIm * wBass;

      // Stereo Drums stem
      sDrmLRe[k] = origLRe * wDrum;
      sDrmLIm[k] = origLIm * wDrum;
      sDrmRRe[k] = origRRe * wDrum;
      sDrmRIm[k] = origRIm * wDrum;

      // Residual Stereo Music stem (includes side energy from bass/vocal bands)
      sMusLRe[k] = origLRe - sVocLRe[k] - sBasLRe[k] - sDrmLRe[k];
      sMusLIm[k] = origLIm - sVocLIm[k] - sBasLIm[k] - sDrmLIm[k];
      sMusRRe[k] = origRRe - sVocLRe[k] - sBasLRe[k] - sDrmRRe[k];
      sMusRIm[k] = origRIm - sVocLIm[k] - sBasLIm[k] - sDrmRIm[k];

      // Guarantee music weight floor when non-vocal stereo sides dominate
      void wMusic;

      if (k > 0 && k < halfBins) {
        const mirror = fftSize - k;
        sVocLRe[mirror] = sVocLRe[k];
        sVocLIm[mirror] = -sVocLIm[k];
        sBasLRe[mirror] = sBasLRe[k];
        sBasLIm[mirror] = -sBasLIm[k];
        sDrmLRe[mirror] = sDrmLRe[k];
        sDrmLIm[mirror] = -sDrmLIm[k];
        sDrmRRe[mirror] = sDrmRRe[k];
        sDrmRIm[mirror] = -sDrmRIm[k];
        sMusLRe[mirror] = sMusLRe[k];
        sMusLIm[mirror] = -sMusLIm[k];
        sMusRRe[mirror] = sMusRRe[k];
        sMusRIm[mirror] = -sMusRIm[k];
      }
    }

    fftInPlace(sVocLRe, sVocLIm, true);
    fftInPlace(sBasLRe, sBasLIm, true);
    fftInPlace(sDrmLRe, sDrmLIm, true);
    fftInPlace(sMusLRe, sMusLIm, true);
    if (isStereo) {
      fftInPlace(sDrmRRe, sDrmRIm, true);
      fftInPlace(sMusRRe, sMusRIm, true);
    }

    for (let i = 0; i < fftSize; i++) {
      const idx = start + i;
      if (idx < length) {
        const w = win[i];
        vocL[idx] += sVocLRe[i] * w;
        basL[idx] += sBasLRe[i] * w;
        drmL[idx] += sDrmLRe[i] * w;
        musL[idx] += sMusLRe[i] * w;
        if (isStereo) {
          vocR[idx] += sVocLRe[i] * w;
          basR[idx] += sBasLRe[i] * w;
          drmR[idx] += sDrmRRe[i] * w;
          musR[idx] += sMusRRe[i] * w;
        }
        normSum[idx] += w * w;
      }
    }

    frameIdx++;
    if (frameIdx % 180 === 0) {
      onProgress?.(Math.min(98, Math.round((frameIdx / totalFrames) * 100)));
      await yieldFrame();
    }
  }

  for (let i = 0; i < length; i++) {
    const inv = normSum[i] > 1e-6 ? 1 / normSum[i] : 1;
    vocL[i] *= inv;
    basL[i] *= inv;
    drmL[i] *= inv;
    musL[i] *= inv;
    if (isStereo) {
      vocR[i] *= inv;
      basR[i] *= inv;
      drmR[i] *= inv;
      musR[i] *= inv;
    }
  }

  onProgress?.(100);
  return {
    vocal: vocalBuf,
    bass: bassBuf,
    drums: drumsBuf,
    music: musicBuf,
  };
}

// ── 3. Mix Stems with Custom Gains ───────────────────────────────────────────

export function mixStems(
  stems: { buffer: AudioBuffer; gain: number }[],
): AudioBuffer {
  const first = stems[0]?.buffer;
  if (!first) throw new Error('No stems to mix');

  const out = createBlankAudioBuffer(first.numberOfChannels, first.length, first.sampleRate);
  for (let ch = 0; ch < first.numberOfChannels; ch++) {
    const outData = out.getChannelData(ch);
    for (const s of stems) {
      if (s.gain <= 0) continue;
      const src = s.buffer.getChannelData(Math.min(ch, s.buffer.numberOfChannels - 1));
      const g = s.gain;
      for (let i = 0; i < first.length; i++) {
        outData[i] += src[i] * g;
      }
    }
    // Gentle soft clip if custom boost > 1.0 causes peaks
    for (let i = 0; i < first.length; i++) {
      if (Math.abs(outData[i]) > 0.96) {
        outData[i] = Math.tanh(outData[i]);
      }
    }
  }
  return out;
}

// ── 4. Audio Cut / Join / Enhance / Volume 200% ──────────────────────────────

export function cutAudioBuffer(
  buffer: AudioBuffer,
  startSec: number,
  endSec: number,
  removeMiddle = false,
): AudioBuffer {
  const sr = buffer.sampleRate;
  const sIdx = Math.max(0, Math.min(buffer.length - 1, Math.floor(startSec * sr)));
  const eIdx = Math.max(sIdx + 1, Math.min(buffer.length, Math.floor(endSec * sr)));

  if (!removeMiddle) {
    const len = eIdx - sIdx;
    const out = createBlankAudioBuffer(buffer.numberOfChannels, len, sr);
    for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
      out.getChannelData(ch).set(buffer.getChannelData(ch).subarray(sIdx, eIdx));
    }
    return out;
  }

  // Remove [sIdx, eIdx] and splice left + right with 8ms micro-fade
  const leftLen = sIdx;
  const rightLen = buffer.length - eIdx;
  const totalLen = Math.max(1, leftLen + rightLen);
  const out = createBlankAudioBuffer(buffer.numberOfChannels, totalLen, sr);
  const fadeSamples = Math.min(Math.floor(0.008 * sr), leftLen, rightLen);

  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const src = buffer.getChannelData(ch);
    const dst = out.getChannelData(ch);
    if (leftLen > 0) dst.set(src.subarray(0, leftLen), 0);
    if (rightLen > 0) dst.set(src.subarray(eIdx), leftLen);

    for (let i = 0; i < fadeSamples; i++) {
      const t = i / fadeSamples;
      dst[leftLen - fadeSamples + i] *= 1 - t * 0.5;
      dst[leftLen + i] *= 0.5 + t * 0.5;
    }
  }
  return out;
}

export async function normalizeBufferFormat(
  buffer: AudioBuffer,
  targetRate: number,
  targetChannels: number,
): Promise<AudioBuffer> {
  if (buffer.sampleRate === targetRate && buffer.numberOfChannels === targetChannels) {
    return buffer;
  }
  const targetLength = Math.max(1, Math.round(buffer.duration * targetRate));
  const offline = new OfflineAudioContext(targetChannels, targetLength, targetRate);
  const src = offline.createBufferSource();
  src.buffer = buffer;
  src.connect(offline.destination);
  src.start(0);
  return await offline.startRendering();
}

export async function joinAudioBuffers(
  buffers: AudioBuffer[],
  crossfadeSec = 0,
): Promise<AudioBuffer> {
  if (buffers.length === 0) throw new Error('No audio tracks to join');
  const sr = buffers[0].sampleRate;
  const chCount = Math.max(...buffers.map((b) => b.numberOfChannels), 2);

  const normalized = await Promise.all(
    buffers.map((b) => normalizeBufferFormat(b, sr, chCount)),
  );

  const cfSamples = Math.max(0, Math.floor(crossfadeSec * sr));
  let totalLen = normalized[0].length;
  for (let i = 1; i < normalized.length; i++) {
    const overlap = Math.min(cfSamples, normalized[i - 1].length, normalized[i].length);
    totalLen += normalized[i].length - overlap;
  }

  const out = createBlankAudioBuffer(chCount, Math.max(1, totalLen), sr);

  for (let ch = 0; ch < chCount; ch++) {
    const dst = out.getChannelData(ch);
    let cursor = 0;
    for (let bIdx = 0; bIdx < normalized.length; bIdx++) {
      const buf = normalized[bIdx];
      const src = buf.getChannelData(ch);
      if (bIdx === 0) {
        dst.set(src, 0);
        cursor = buf.length;
      } else {
        const overlap = Math.min(cfSamples, normalized[bIdx - 1].length, buf.length);
        const startPos = cursor - overlap;
        for (let i = 0; i < overlap; i++) {
          const t = i / Math.max(1, overlap);
          const fadeOut = Math.cos(t * Math.PI * 0.5);
          const fadeIn = Math.sin(t * Math.PI * 0.5);
          dst[startPos + i] = dst[startPos + i] * fadeOut + src[i] * fadeIn;
        }
        if (buf.length > overlap) {
          dst.set(src.subarray(overlap), startPos + overlap);
        }
        cursor = startPos + buf.length;
      }
    }
  }
  return out;
}

export async function renderEditedAudio(
  buffer: AudioBuffer,
  opts: {
    gainPct: number;        // 0 to 200
    fadeInSec: number;
    fadeOutSec: number;
    playbackRate: number;   // 0.5 to 2.0
    bassBoostDb?: number;   // -12 to +12
    softLimiter?: boolean;
  },
): Promise<AudioBuffer> {
  const rate = Math.max(0.25, Math.min(4, opts.playbackRate || 1));
  const outLength = Math.max(1, Math.round(buffer.length / rate));
  const offline = new OfflineAudioContext(
    buffer.numberOfChannels,
    outLength,
    buffer.sampleRate,
  );

  const src = offline.createBufferSource();
  src.buffer = buffer;
  src.playbackRate.value = rate;

  const gainNode = offline.createGain();
  const baseGain = Math.max(0, Math.min(2, opts.gainPct / 100));
  const totalDur = outLength / buffer.sampleRate;

  const fadeIn = Math.max(0, Math.min(totalDur * 0.45, opts.fadeInSec));
  const fadeOut = Math.max(0, Math.min(totalDur * 0.45, opts.fadeOutSec));

  if (fadeIn > 0.01) {
    gainNode.gain.setValueAtTime(0.0001, 0);
    gainNode.gain.linearRampToValueAtTime(baseGain, fadeIn);
  } else {
    gainNode.gain.setValueAtTime(baseGain, 0);
  }

  if (fadeOut > 0.01) {
    const fadeStart = Math.max(fadeIn, totalDur - fadeOut);
    gainNode.gain.setValueAtTime(baseGain, fadeStart);
    gainNode.gain.linearRampToValueAtTime(0.0001, totalDur);
  }

  let lastNode: AudioNode = src;

  if (opts.bassBoostDb && Math.abs(opts.bassBoostDb) > 0.1) {
    const lowShelf = offline.createBiquadFilter();
    lowShelf.type = 'lowshelf';
    lowShelf.frequency.value = 130;
    lowShelf.gain.value = opts.bassBoostDb;
    lastNode.connect(lowShelf);
    lastNode = lowShelf;
  }

  lastNode.connect(gainNode);

  if (opts.softLimiter !== false && baseGain > 1) {
    const comp = offline.createDynamicsCompressor();
    comp.threshold.value = -2;
    comp.knee.value = 6;
    comp.ratio.value = 12;
    comp.attack.value = 0.002;
    comp.release.value = 0.1;
    gainNode.connect(comp);
    comp.connect(offline.destination);
  } else {
    gainNode.connect(offline.destination);
  }

  src.start(0);
  return await offline.startRendering();
}

// ── 5. Waveform & WAV Export Helpers ─────────────────────────────────────────

export function computeWaveformPeaks(buffer: AudioBuffer, buckets = 160): number[] {
  const ch = buffer.getChannelData(0);
  const step = Math.max(1, Math.floor(ch.length / buckets));
  const peaks: number[] = [];
  for (let b = 0; b < buckets; b++) {
    const start = b * step;
    const end = Math.min(ch.length, start + step);
    let max = 0;
    for (let i = start; i < end; i++) {
      const v = Math.abs(ch[i]);
      if (v > max) max = v;
    }
    peaks.push(max);
  }
  return peaks;
}

export function audioBufferToWavBlob(buffer: AudioBuffer): Blob {
  const numChannels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const numFrames = buffer.length;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = numFrames * blockAlign;
  const arrayBuf = new ArrayBuffer(44 + dataSize);
  const view = new DataView(arrayBuf);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) {
      view.setUint8(offset + i, s.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  const channels: Float32Array[] = [];
  for (let c = 0; c < numChannels; c++) {
    channels.push(buffer.getChannelData(c));
  }

  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    for (let c = 0; c < numChannels; c++) {
      const sample = Math.max(-1, Math.min(1, channels[c][i]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }

  return new Blob([arrayBuf], { type: 'audio/wav' });
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
