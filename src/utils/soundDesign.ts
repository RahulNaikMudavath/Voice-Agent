// Subtle Web Audio API sound design for Kaimana Beach Resort.
// All cues are synthesized locally so they work instantaneously with zero asset latency.

let audioCtx: AudioContext | null = null;
let ambienceNodes: {
  source: AudioBufferSourceNode;
  masterGain: GainNode;
  lfo: OscillatorNode;
} | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!Ctor) return null;
    try {
      audioCtx = new Ctor();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {
      // Ignore autoplay resume errors
    });
  }
  return audioCtx;
}

function playTone(
  ctx: AudioContext,
  frequency: number,
  startTime: number,
  duration: number,
  peakGain: number,
  type: OscillatorType = 'sine'
) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(frequency, startTime);

  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.linearRampToValueAtTime(peakGain, startTime + 0.025);
  gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(startTime);
  osc.stop(startTime + duration + 0.04);
}

/** Soft, warm resort welcome chime played when connecting a call. */
export function playWelcomeChime(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime + 0.02;
  // Gentle major-9th arpeggio reminiscent of a serene wooden lobby bell
  playTone(ctx, 523.25, now, 0.55, 0.055, 'sine'); // C5
  playTone(ctx, 659.25, now + 0.08, 0.6, 0.045, 'sine'); // E5
  playTone(ctx, 783.99, now + 0.16, 0.7, 0.04, 'triangle'); // G5
  playTone(ctx, 987.77, now + 0.25, 0.85, 0.032, 'sine'); // B5
}

/** Subtle chime played when Kai logs a confirmed action to the Front Desk Folio. */
export function playActionConfirmChime(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime + 0.01;
  playTone(ctx, 783.99, now, 0.28, 0.035, 'sine'); // G5
  playTone(ctx, 1046.5, now + 0.09, 0.45, 0.038, 'sine'); // C6
}

/** Gentle descending two-note tone played when ending a call. */
export function playHangupTone(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime + 0.01;
  playTone(ctx, 392.0, now, 0.28, 0.04, 'sine'); // G4
  playTone(ctx, 293.66, now + 0.11, 0.42, 0.038, 'sine'); // D4
}

function createPinkNoiseBuffer(ctx: AudioContext, seconds = 4): AudioBuffer {
  const length = ctx.sampleRate * seconds;
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const output = buffer.getChannelData(0);

  // Paul Kellet refined pink noise filter
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let b3 = 0;
  let b4 = 0;
  let b5 = 0;
  let b6 = 0;

  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + white * 0.0555179;
    b1 = 0.99332 * b1 + white * 0.0750759;
    b2 = 0.96900 * b2 + white * 0.1538520;
    b3 = 0.86650 * b3 + white * 0.3104856;
    b4 = 0.55000 * b4 + white * 0.5329522;
    b5 = -0.7616 * b5 - white * 0.0168980;
    output[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.045;
    b6 = white * 0.115926;
  }

  return buffer;
}

/** Starts a whisper-quiet ocean shoreline breeze loop modulated by a slow wave LFO. */
export function startOceanAmbience(): void {
  if (ambienceNodes) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const source = ctx.createBufferSource();
    source.buffer = createPinkNoiseBuffer(ctx, 5);
    source.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(420, ctx.currentTime);
    filter.Q.setValueAtTime(0.6, ctx.currentTime);

    const waveGain = ctx.createGain();
    waveGain.gain.setValueAtTime(0.65, ctx.currentTime);

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.0001, ctx.currentTime);
    masterGain.gain.linearRampToValueAtTime(0.11, ctx.currentTime + 0.9);

    // Slow shoreline swell (~0.13 Hz ≈ 7.7s wave cycle)
    const lfo = ctx.createOscillator();
    const lfoToGain = ctx.createGain();
    const lfoToFilter = ctx.createGain();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(0.13, ctx.currentTime);
    lfoToGain.gain.setValueAtTime(0.35, ctx.currentTime);
    lfoToFilter.gain.setValueAtTime(190, ctx.currentTime);

    lfo.connect(lfoToGain);
    lfoToGain.connect(waveGain.gain);
    lfo.connect(lfoToFilter);
    lfoToFilter.connect(filter.frequency);

    source.connect(filter);
    filter.connect(waveGain);
    waveGain.connect(masterGain);
    masterGain.connect(ctx.destination);

    source.start();
    lfo.start();

    ambienceNodes = { source, masterGain, lfo };
  } catch {
    ambienceNodes = null;
  }
}

/** Smoothly fades out and stops the ocean breeze loop. */
export function stopOceanAmbience(): void {
  if (!ambienceNodes) return;
  const active = ambienceNodes;
  ambienceNodes = null;

  const ctx = audioCtx;
  if (!ctx) {
    try {
      active.source.stop();
      active.lfo.stop();
    } catch {
      // Ignore stop errors
    }
    return;
  }

  try {
    const now = ctx.currentTime;
    active.masterGain.gain.cancelScheduledValues(now);
    active.masterGain.gain.setValueAtTime(
      Math.max(0.0001, active.masterGain.gain.value),
      now
    );
    active.masterGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);
    window.setTimeout(() => {
      try {
        active.source.stop();
        active.lfo.stop();
        active.source.disconnect();
        active.masterGain.disconnect();
      } catch {
        // Already stopped
      }
    }, 520);
  } catch {
    // Ignore fade errors
  }
}
