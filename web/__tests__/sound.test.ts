import { afterEach, describe, expect, it, vi } from 'vitest';
import { playWebSound, resetAudioContextForTests, WebSoundEvent } from '../src/services/sound';

describe('web/services/sound', () => {
  afterEach(() => {
    resetAudioContextForTests();
    vi.restoreAllMocks();
  });

  it('does nothing when sound is disabled', () => {
    const spy = vi.fn();
    Object.defineProperty(window, 'AudioContext', {
      value: spy,
      configurable: true,
    });
    playWebSound('tap', false);
    expect(spy).not.toHaveBeenCalled();
  });

  it('synthesizes every sound event safely via Web Audio API', () => {
    const start = vi.fn();
    const stop = vi.fn();
    const connect = vi.fn();
    const setValueAtTime = vi.fn();
    const exponentialRampToValueAtTime = vi.fn();
    const resume = vi.fn().mockResolvedValue(undefined);

    class FakeAudioContext {
      currentTime = 0;
      state = 'suspended';
      destination = {};
      resume = resume;
      createOscillator() {
        return {
          type: 'sine',
          frequency: { setValueAtTime },
          connect,
          start,
          stop,
        };
      }
      createGain() {
        return {
          gain: { setValueAtTime, exponentialRampToValueAtTime },
          connect,
        };
      }
    }

    Object.defineProperty(window, 'AudioContext', {
      value: FakeAudioContext,
      configurable: true,
    });

    const events: WebSoundEvent[] = [
      'tap',
      'lock',
      'win_round',
      'lose_round',
      'clash',
      'bait',
      'mystery',
      'victory',
      'defeat',
    ];
    for (const ev of events) {
      playWebSound(ev, true);
    }

    expect(resume).toHaveBeenCalled();
    expect(start).toHaveBeenCalled();
    expect(stop).toHaveBeenCalled();
  });

  it('no-ops cleanly if AudioContext is unavailable', () => {
    Object.defineProperty(window, 'AudioContext', {
      value: undefined,
      configurable: true,
    });
    expect(() => playWebSound('victory', true)).not.toThrow();
  });
});
