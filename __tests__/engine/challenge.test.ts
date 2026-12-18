import {
  decodeBoardChallenge,
  encodeBoardChallenge,
  evaluateBoardChallenge,
  formatChallengeShareText,
  PERSONALITY_DISPLAY_NAME,
} from '../../src/engine';

describe('MindBid Viral Board Dare (Same-Board Challenge) Regression (100% Coverage)', () => {
  test('encodes and decodes BoardChallenge codes from raw codes, deep links, and full pasted messages', () => {
    const sample = {
      seed: 482910,
      personality: 'bluffer' as const,
      targetEnergy: 42,
      targetRounds: 8,
      challengerName: 'EchoKing',
    };

    const code = encodeBoardChallenge(sample);
    expect(code).toMatch(/^MB-[A-Z0-9]+-B-[A-Z0-9]+-[A-Z0-9]+-EchoKing$/);
    expect(decodeBoardChallenge(code)).toEqual(sample);

    // Extracts cleanly from full pasted iMessage share text with smart https link
    const shareWithAward = formatChallengeShareText(sample, '🐍 BAIT MASTER');
    expect(shareWithAward).toContain('🐍 BAIT MASTER');
    expect(shareWithAward).toContain(`https://senthilmkm.github.io/MindBid/open.html?dare=${code}`);
    expect(decodeBoardChallenge(shareWithAward)).toEqual(sample);

    const sharePlain = formatChallengeShareText(sample);
    expect(sharePlain).not.toContain('undefined');

    // Sanitizes blank / symbol-only challenger names safely to Rival
    const sanitizedCode = encodeBoardChallenge({
      seed: 99,
      personality: 'shark',
      targetEnergy: 0,
      targetRounds: 25,
      challengerName: '!!!',
    });
    expect(decodeBoardChallenge(sanitizedCode)).toEqual({
      seed: 99,
      personality: 'shark',
      targetEnergy: 0,
      targetRounds: 25,
      challengerName: 'Rival',
    });

    // Shadow Mode Board Dare encodes backward-compatible -SH suffix and viral Shadow copy
    const shadowSample = { ...sample, isShadow: true };
    const shadowCode = encodeBoardChallenge(shadowSample);
    expect(shadowCode).toBe(`${code}-SH`);
    expect(decodeBoardChallenge(shadowCode)).toEqual(shadowSample);
    const shadowShare = formatChallengeShareText(shadowSample, '🕶️ SHADOW MASTER');
    expect(shadowShare).toContain('SHADOW board blind');
    expect(shadowShare).toContain(`https://senthilmkm.github.io/MindBid/open.html?dare=${shadowCode}`);
    expect(decodeBoardChallenge(shadowShare)).toEqual(shadowSample);

    // Steady personality & display map
    expect(PERSONALITY_DISPLAY_NAME.steady).toBe('Steady AI');
    expect(
      decodeBoardChallenge(
        encodeBoardChallenge({
          seed: 7,
          personality: 'steady',
          targetEnergy: 15,
          targetRounds: 6,
          challengerName: 'Fox1',
        })
      )?.personality
    ).toBe('steady');
  });

  test('decodeBoardChallenge safely rejects null, malformed, and out-of-range codes', () => {
    expect(decodeBoardChallenge(null)).toBeNull();
    expect(decodeBoardChallenge('')).toBeNull();
    expect(decodeBoardChallenge('K7MP')).toBeNull();
    expect(decodeBoardChallenge('MB-0-B-10-5-Echo')).toBeNull(); // seed < 1
    expect(decodeBoardChallenge('MB-10-B-ZZZ-5-Echo')).toBeNull(); // energy > 250
    expect(decodeBoardChallenge('MB-10-B-10-0-Echo')).toBeNull(); // rounds < 1
    expect(decodeBoardChallenge('MB-10-B-10-Z-Echo')).toBeNull(); // rounds > 25
  });

  test('evaluateBoardChallenge handles win-higher-energy, faster-tie, exact-tie, lower-energy-win, and loss', () => {
    const ch = {
      seed: 12345,
      personality: 'shark' as const,
      targetEnergy: 30,
      targetRounds: 9,
      challengerName: 'VoltSage',
    };

    // Beat by Energy
    const beatEnergy = evaluateBoardChallenge(ch, { won: true, myEnergyLeft: 38, roundsPlayed: 11 });
    expect(beatEnergy.beatChallenger).toBe(true);
    expect(beatEnergy.headline).toContain('+8⚡');

    // Equal Energy, faster rounds -> beat!
    const faster = evaluateBoardChallenge(ch, { won: true, myEnergyLeft: 30, roundsPlayed: 7 });
    expect(faster.beatChallenger).toBe(true);
    expect(faster.headline).toContain('FASTER WIN');

    // Equal Energy, equal rounds -> exact tie
    const tie = evaluateBoardChallenge(ch, { won: true, myEnergyLeft: 30, roundsPlayed: 9 });
    expect(tie.tiedChallenger).toBe(true);
    expect(tie.beatChallenger).toBe(false);

    // Equal Energy, slower rounds -> challenger leads
    const slower = evaluateBoardChallenge(ch, { won: true, myEnergyLeft: 30, roundsPlayed: 12 });
    expect(slower.beatChallenger).toBe(false);
    expect(slower.tiedChallenger).toBe(false);

    // Won with less Energy -> challenger leads
    const less = evaluateBoardChallenge(ch, { won: true, myEnergyLeft: 20, roundsPlayed: 6 });
    expect(less.beatChallenger).toBe(false);
    expect(less.headline).toContain('SO CLOSE');

    // Lost match -> challenger keeps crown
    const lost = evaluateBoardChallenge(ch, { won: false, myEnergyLeft: 40, roundsPlayed: 8 });
    expect(lost.beatChallenger).toBe(false);
    expect(lost.headline).toContain('Keeps the Crown');
  });
});
