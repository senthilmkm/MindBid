const mockSeekTo = jest.fn(async () => undefined);
const mockPlay = jest.fn();
const mockSetAudioModeAsync = jest.fn(async (..._args: unknown[]) => undefined);
const mockCreateAudioPlayer = jest.fn((..._args: unknown[]) => ({
  seekTo: mockSeekTo,
  play: mockPlay,
}));

const mockSelectionAsync = jest.fn();
const mockImpactAsync = jest.fn();
const mockNotificationAsync = jest.fn();

jest.mock('expo-audio', () => ({
  createAudioPlayer: (...args: unknown[]) => mockCreateAudioPlayer(...args),
  setAudioModeAsync: (...args: unknown[]) => mockSetAudioModeAsync(...args),
}));

jest.mock('expo-haptics', () => ({
  selectionAsync: () => mockSelectionAsync(),
  impactAsync: (...args: unknown[]) => mockImpactAsync(...args),
  notificationAsync: (...args: unknown[]) => mockNotificationAsync(...args),
  ImpactFeedbackStyle: { Light: 'Light', Medium: 'Medium', Heavy: 'Heavy' },
  NotificationFeedbackType: { Success: 'Success', Warning: 'Warning' },
}));

import { soundFx } from '../../src/services/sound';

describe('MindBid Sound & Haptics Service Regression (100% Coverage)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    soundFx.resetForTests();
  });

  test('enables playsInSilentMode on iOS, plays on first creation, and seeks on cached replay', async () => {
    soundFx.setEnabled(true);
    expect(mockSetAudioModeAsync).toHaveBeenCalledWith({ playsInSilentMode: true });

    soundFx.tick(); // first creation -> direct play()
    soundFx.tick(); // cached -> seekTo(0) then play()
    soundFx.lockBid();
    soundFx.opponentLocked();
    soundFx.flipReveal();
    soundFx.roundWin();
    soundFx.roundLoss();
    soundFx.baited();
    soundFx.clash();
    soundFx.matchVictory();
    soundFx.matchPointAlert();

    await Promise.resolve();
    expect(mockCreateAudioPlayer).toHaveBeenCalledTimes(6);
    expect(mockSeekTo).toHaveBeenCalledTimes(3); // 2nd tick + flip + matchPointAlert tick
    expect(mockPlay).toHaveBeenCalled();
    expect(mockSelectionAsync).toHaveBeenCalledTimes(2);
    expect(mockImpactAsync).toHaveBeenCalled();
    expect(mockNotificationAsync).toHaveBeenCalled();
  });

  test('respects mute toggle and safely swallows native audio/haptic errors', async () => {
    soundFx.setEnabled(false);
    soundFx.flipReveal();
    expect(mockCreateAudioPlayer).not.toHaveBeenCalled();

    // Synchronous throw in setAudioModeAsync
    mockSetAudioModeAsync.mockImplementationOnce(() => {
      throw new Error('no audio session');
    });
    soundFx.setEnabled(true);

    // Async rejection in setAudioModeAsync
    soundFx.resetForTests();
    mockSetAudioModeAsync.mockRejectedValueOnce(new Error('silent mode err'));
    soundFx.setEnabled(true);

    // Prime flip player then trigger seekTo rejection & sync throw
    soundFx.flipReveal();
    mockSeekTo.mockRejectedValueOnce(new Error('audio rejected'));
    soundFx.flipReveal();

    mockSelectionAsync.mockImplementationOnce(() => {
      throw new Error('no haptics');
    });
    mockImpactAsync.mockImplementation(() => {
      throw new Error('no haptics');
    });
    mockNotificationAsync.mockImplementation(() => {
      throw new Error('no haptics');
    });

    expect(() => soundFx.tick()).not.toThrow();
    expect(() => soundFx.lockBid()).not.toThrow();
    expect(() => soundFx.opponentLocked()).not.toThrow();
    expect(() => soundFx.roundWin()).not.toThrow();
    expect(() => soundFx.roundLoss()).not.toThrow();
    expect(() => soundFx.baited()).not.toThrow();
    expect(() => soundFx.clash()).not.toThrow();
    expect(() => soundFx.matchVictory()).not.toThrow();
    expect(() => soundFx.matchPointAlert()).not.toThrow();

    mockSeekTo.mockImplementationOnce(() => {
      throw new Error('sync crash');
    });
    expect(() => soundFx.flipReveal()).not.toThrow();
    await Promise.resolve();
  });
});
