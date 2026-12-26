import { createEmptyBoard, encodeBoardChallenge } from '@engine';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildWebDareUrl,
  buildWebRoomUrl,
  formatWebDareText,
  formatWebRoomInvite,
  formatWebShareCard,
  parseSmartJoinInput,
  shareOrCopyText,
} from '../src/services/share';

describe('web/services/share', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('parses 4-letter room codes, URLs, and deep links', () => {
    expect(parseSmartJoinInput('ab12')).toEqual({ kind: 'room', roomCode: 'AB12' });
    expect(
      parseSmartJoinInput('https://senthilmkm.github.io/MindBid/play/?room=k9tr&shadow=1')
    ).toEqual({ kind: 'room', roomCode: 'K9TR' });
    expect(parseSmartJoinInput('mindbid://join/xy7z')).toEqual({
      kind: 'room',
      roomCode: 'XY7Z',
    });
  });

  it('parses raw Board Dare codes and URLs including Shadow Mode', () => {
    const code = encodeBoardChallenge({
      seed: 123456,
      personality: 'shark',
      targetEnergy: 42,
      targetRounds: 9,
      challengerName: 'AceFox',
      isShadow: true,
    });

    const parsed = parseSmartJoinInput(`Try this: https://senthilmkm.github.io/MindBid/play/?dare=${code}`);
    expect(parsed.kind).toBe('dare');
    if (parsed.kind === 'dare') {
      expect(parsed.challenge.seed).toBe(123456);
      expect(parsed.challenge.personality).toBe('shark');
      expect(parsed.challenge.targetEnergy).toBe(42);
      expect(parsed.challenge.isShadow).toBe(true);
    }
  });

  it('rejects empty or invalid join strings', () => {
    expect(parseSmartJoinInput('')).toEqual({ kind: 'invalid' });
    expect(parseSmartJoinInput('not a valid code at all')).toEqual({ kind: 'invalid' });
  });

  it('builds playable web URLs and viral share text', () => {
    expect(buildWebRoomUrl('ab12', false)).toBe(
      'https://senthilmkm.github.io/MindBid/play/?room=AB12'
    );
    expect(buildWebRoomUrl('ab12', true)).toBe(
      'https://senthilmkm.github.io/MindBid/play/?room=AB12&shadow=1'
    );

    const invite = formatWebRoomInvite('K9TR', true, true);
    expect(invite).toContain('Shadow Mode');
    expect(invite).toContain('10s Blitz Timer');
    expect(invite).toContain('https://senthilmkm.github.io/MindBid/play/?room=K9TR&shadow=1');

    const dare = {
      seed: 77777,
      personality: 'bluffer' as const,
      targetEnergy: 35,
      targetRounds: 8,
      challengerName: 'VoltKing',
      isShadow: false,
    };
    expect(buildWebDareUrl(dare)).toContain('?dare=MB-');
    const dareText = formatWebDareText(dare, '🐍 BAIT MASTER');
    expect(dareText).toContain('35⚡ left');
    expect(dareText).toContain('https://senthilmkm.github.io/MindBid/play/?dare=');

    const card = formatWebShareCard({
      title: 'Practice AI',
      board: createEmptyBoard(),
      mySlot: 1,
      winnerSlot: 1,
      winReason: '4_in_a_row',
      myEnergyLeft: 30,
      roundsPlayed: 7,
      biggestBluff: null,
    });
    expect(card).toContain('Play free in your browser: https://senthilmkm.github.io/MindBid/play/');
  });

  it('uses navigator.share when available and falls back to clipboard', async () => {
    const shareMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'share', {
      value: shareMock,
      configurable: true,
    });
    expect(await shareOrCopyText('hello')).toBe('shared');

    Object.defineProperty(navigator, 'share', {
      value: undefined,
      configurable: true,
    });
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });
    expect(await shareOrCopyText('hello')).toBe('copied');
    expect(writeText).toHaveBeenCalledWith('hello');
  });
});
