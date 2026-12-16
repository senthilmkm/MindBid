// Generates tiny crisp 16-bit PCM .wav sound effects for MindBid (no external downloads needed)
const fs = require('fs');
const path = require('path');

const OUT_DIR = path.join(__dirname, '..', 'assets', 'sounds');
fs.mkdirSync(OUT_DIR, { recursive: true });

const SAMPLE_RATE = 22050;

function writeWav(filename, samples) {
  const numSamples = samples.length;
  const buffer = Buffer.alloc(44 + numSamples * 2);
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + numSamples * 2, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16); // PCM chunk size
  buffer.writeUInt16LE(1, 20);  // PCM format
  buffer.writeUInt16LE(1, 22);  // Mono
  buffer.writeUInt32LE(SAMPLE_RATE, 24);
  buffer.writeUInt32LE(SAMPLE_RATE * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(numSamples * 2, 40);

  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    buffer.writeInt16LE(Math.round(clamped * 32767), 44 + i * 2);
  }
  fs.writeFileSync(path.join(OUT_DIR, filename), buffer);
}

function synthNotes(notes, durationSec) {
  const len = Math.floor(SAMPLE_RATE * durationSec);
  const out = new Float32Array(len);
  for (const n of notes) {
    const startIdx = Math.floor(n.start * SAMPLE_RATE);
    const endIdx = Math.min(len, Math.floor((n.start + n.dur) * SAMPLE_RATE));
    for (let i = startIdx; i < endIdx; i++) {
      const t = (i - startIdx) / SAMPLE_RATE;
      const progress = (i - startIdx) / (endIdx - startIdx);
      const env = Math.min(1, progress * 18) * Math.pow(1 - progress, 1.5);
      const freq = n.freqEnd
        ? n.freq + (n.freqEnd - n.freq) * progress
        : n.freq;
      const wave =
        n.type === 'tri'
          ? (2 / Math.PI) * Math.asin(Math.sin(2 * Math.PI * freq * t))
          : Math.sin(2 * Math.PI * freq * t);
      out[i] += wave * env * (n.vol ?? 0.35);
    }
  }
  return out;
}

// 1. Subtle mechanical tick
writeWav('tick.wav', synthNotes([{ start: 0, dur: 0.035, freq: 920, freqEnd: 640, vol: 0.25 }], 0.04));

// 2. Lock-in thump
writeWav(
  'lock.wav',
  synthNotes(
    [
      { start: 0, dur: 0.09, freq: 260, freqEnd: 140, vol: 0.45 },
      { start: 0.03, dur: 0.08, freq: 520, vol: 0.22 },
    ],
    0.13
  )
);

// 3. Card flip swoosh + chime
writeWav(
  'flip.wav',
  synthNotes(
    [
      { start: 0, dur: 0.11, freq: 380, freqEnd: 780, vol: 0.3, type: 'tri' },
    ],
    0.13
  )
);

// 4. Victory arpeggio
writeWav(
  'win.wav',
  synthNotes(
    [
      { start: 0.0, dur: 0.14, freq: 523.25, vol: 0.32 },
      { start: 0.09, dur: 0.14, freq: 659.25, vol: 0.32 },
      { start: 0.18, dur: 0.24, freq: 783.99, vol: 0.36 },
      { start: 0.28, dur: 0.32, freq: 1046.5, vol: 0.38 },
    ],
    0.65
  )
);

// 5. BAITED celebratory cheeky double-ping
writeWav(
  'bait.wav',
  synthNotes(
    [
      { start: 0.0, dur: 0.11, freq: 660, freqEnd: 880, vol: 0.34, type: 'tri' },
      { start: 0.1, dur: 0.22, freq: 990, freqEnd: 1320, vol: 0.38, type: 'tri' },
    ],
    0.35
  )
);

// 6. Clash / Tie low metallic thud
writeWav(
  'clash.wav',
  synthNotes(
    [
      { start: 0, dur: 0.18, freq: 210, freqEnd: 110, vol: 0.42, type: 'tri' },
      { start: 0, dur: 0.14, freq: 295, freqEnd: 165, vol: 0.24 },
    ],
    0.2
  )
);

console.log('Generated 6 sound assets in assets/sounds/');
