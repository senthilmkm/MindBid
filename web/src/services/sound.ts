export type WebSoundEvent =
  | 'tap'
  | 'lock'
  | 'win_round'
  | 'lose_round'
  | 'clash'
  | 'bait'
  | 'mystery'
  | 'victory'
  | 'defeat';

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!audioCtx) {
    try {
      audioCtx = new Ctor();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(
  ctx: AudioContext,
  freq: number,
  startOffset: number,
  duration: number,
  type: OscillatorType = 'sine',
  gainPeak = 0.08
): void {
  const now = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export function playWebSound(event: WebSoundEvent, enabled = true): void {
  if (!enabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    switch (event) {
      case 'tap':
        playTone(ctx, 540, 0, 0.045, 'triangle', 0.04);
        break;
      case 'lock':
        playTone(ctx, 420, 0, 0.07, 'triangle', 0.07);
        playTone(ctx, 640, 0.05, 0.09, 'sine', 0.07);
        break;
      case 'win_round':
        playTone(ctx, 523.25, 0, 0.11, 'sine', 0.08);
        playTone(ctx, 659.25, 0.08, 0.15, 'sine', 0.08);
        break;
      case 'lose_round':
        playTone(ctx, 290, 0, 0.12, 'triangle', 0.07);
        playTone(ctx, 220, 0.08, 0.16, 'triangle', 0.06);
        break;
      case 'clash':
        playTone(ctx, 310, 0, 0.12, 'sawtooth', 0.05);
        playTone(ctx, 295, 0.04, 0.14, 'sawtooth', 0.05);
        break;
      case 'bait':
        playTone(ctx, 440, 0, 0.08, 'triangle', 0.08);
        playTone(ctx, 587.33, 0.06, 0.09, 'triangle', 0.08);
        playTone(ctx, 880, 0.12, 0.18, 'sine', 0.09);
        break;
      case 'mystery':
        playTone(ctx, 523.25, 0, 0.08, 'sine', 0.07);
        playTone(ctx, 659.25, 0.06, 0.08, 'sine', 0.07);
        playTone(ctx, 783.99, 0.12, 0.09, 'sine', 0.08);
        playTone(ctx, 1046.5, 0.18, 0.2, 'sine', 0.08);
        break;
      case 'victory':
        playTone(ctx, 523.25, 0, 0.12, 'triangle', 0.09);
        playTone(ctx, 659.25, 0.1, 0.12, 'triangle', 0.09);
        playTone(ctx, 783.99, 0.2, 0.14, 'triangle', 0.09);
        playTone(ctx, 1046.5, 0.3, 0.32, 'sine', 0.1);
        break;
      case 'defeat':
        playTone(ctx, 392, 0, 0.14, 'triangle', 0.07);
        playTone(ctx, 349.23, 0.12, 0.16, 'triangle', 0.07);
        playTone(ctx, 293.66, 0.24, 0.28, 'sine', 0.07);
        break;
    }
  } catch {
    // Ignore audio context edge errors
  }
}

export function resetAudioContextForTests(): void {
  audioCtx = null;
}
