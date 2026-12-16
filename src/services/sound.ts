import { AudioPlayer, createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import * as Haptics from 'expo-haptics';

type SoundName = 'tick' | 'lock' | 'flip' | 'win' | 'bait' | 'clash';

const SOUND_SOURCES: Record<SoundName, number> = {
  tick: require('../../assets/sounds/tick.wav'),
  lock: require('../../assets/sounds/lock.wav'),
  flip: require('../../assets/sounds/flip.wav'),
  win: require('../../assets/sounds/win.wav'),
  bait: require('../../assets/sounds/bait.wav'),
  clash: require('../../assets/sounds/clash.wav'),
};

class SoundHapticsService {
  private enabled = true;
  private audioModeReady = false;
  private players: Partial<Record<SoundName, AudioPlayer>> = {};

  private ensureAudioMode(): void {
    if (this.audioModeReady) return;
    this.audioModeReady = true;
    try {
      void Promise.resolve(
        setAudioModeAsync({
          playsInSilentMode: true,
        })
      ).catch(() => {});
    } catch {
      // Safe no-op in tests / unsupported platforms
    }
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (enabled) {
      this.ensureAudioMode();
    }
  }

  private playSound(name: SoundName): void {
    if (!this.enabled) return;
    this.ensureAudioMode();
    try {
      let player = this.players[name];
      if (!player) {
        player = createAudioPlayer(SOUND_SOURCES[name]);
        this.players[name] = player;
        player.play();
        return;
      }
      Promise.resolve(player.seekTo(0))
        .then(() => player?.play())
        .catch(() => {});
    } catch {
      // Safe no-op in unsupported environments / unit tests
    }
  }

  tick(): void {
    this.playSound('tick');
    try {
      void Haptics.selectionAsync();
    } catch {}
  }

  lockBid(): void {
    this.playSound('lock');
    try {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } catch {}
  }

  opponentLocked(): void {
    try {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch {}
  }

  flipReveal(): void {
    this.playSound('flip');
  }

  roundWin(): void {
    this.playSound('flip');
    try {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch {}
  }

  roundLoss(): void {
    try {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    } catch {}
  }

  baited(): void {
    this.playSound('bait');
    try {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch {}
  }

  clash(): void {
    this.playSound('clash');
    try {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    } catch {}
  }

  matchVictory(): void {
    this.playSound('win');
    try {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch {}
  }

  matchPointAlert(): void {
    this.playSound('tick');
    try {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    } catch {}
  }

  resetForTests(): void {
    this.enabled = true;
    this.audioModeReady = false;
    this.players = {};
  }
}

export const soundFx = new SoundHapticsService();
