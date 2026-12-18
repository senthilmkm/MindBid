import {
  calculateEloDelta,
  classifyRoundTag,
  createEmptyBoard,
  createInitialMatchState,
  formatShareCard,
  getMatchAwardTitle,
  getRankProgress,
  getRankTier,
  getShadowEnergyGauge,
  resolveRound,
} from '../../src/engine';

describe('MindBid Engine — Scoring, Bluff Tags, ELO & Share Card Regression (100% Coverage)', () => {
  test('classifyRoundTag accurately tags BAITED, BY_ONE, SNIPE, CLASH, SURGE, NORMAL', () => {
    expect(classifyRoundTag(0, 22, 2, false)).toBe('BAITED');
    expect(classifyRoundTag(18, 0, 1, false)).toBe('BAITED');
    expect(classifyRoundTag(15, 14, 1, false)).toBe('BY_ONE');
    expect(classifyRoundTag(0, 2, 2, false)).toBe('SNIPE');
    expect(classifyRoundTag(10, 10, 3, false)).toBe('CLASH');
    expect(classifyRoundTag(0, 0, 3, false)).toBe('NORMAL');
    expect(classifyRoundTag(12, 8, 1, true)).toBe('SURGE');
    expect(classifyRoundTag(20, 10, 1, false)).toBe('NORMAL');
  });

  test('tracks biggestBluff accurately across multiple rounds and ignores smaller baits', () => {
    let s = createInitialMatchState(3030);
    s = resolveRound(s, 0, 14);
    expect(s.biggestBluff?.wastedEnergy).toBe(14);
    expect(s.biggestBluff?.victimSlot).toBe(2);

    // Smaller bait should NOT overwrite existing biggestBluff
    s = resolveRound(s, 0, 6);
    expect(s.biggestBluff?.wastedEnergy).toBe(14);

    s = resolveRound(s, 29, 0);
    expect(s.biggestBluff?.wastedEnergy).toBe(29);
    expect(s.biggestBluff?.victimSlot).toBe(1);
    expect(s.biggestBluff?.winnerSlot).toBe(2);

    // Smaller bait against P1 should NOT overwrite 29
    s = resolveRound(s, 5, 0);
    expect(s.biggestBluff?.wastedEnergy).toBe(29);
  });

  test('ELO calculation uses K=32 for calibration (<20 matches) and K=20 afterwards', () => {
    expect(calculateEloDelta(1000, 1000, 1, 0)).toBe(16);
    expect(calculateEloDelta(1000, 1000, 1, 25)).toBe(10);
    expect(calculateEloDelta(1000, 1000, 0.5, 5)).toBe(0);
    const upset = calculateEloDelta(1000, 1300, 1, 10);
    const expectedWin = calculateEloDelta(1300, 1000, 1, 10);
    expect(upset).toBeGreaterThan(expectedWin);
  });

  test('getRankTier and getRankProgress map all ELO thresholds cleanly', () => {
    expect(getRankTier(850).name).toBe('Bronze');
    expect(getRankTier(1000).name).toBe('Silver');
    expect(getRankTier(1250).name).toBe('Gold');
    expect(getRankTier(1450).name).toBe('Platinum');
    expect(getRankTier(1700).name).toBe('Master');

    const bronze = getRankProgress(800);
    expect(bronze.tier.name).toBe('Bronze');
    expect(bronze.nextTierName).toBe('Silver');
    expect(bronze.pointsToNext).toBe(200);
    expect(bronze.progressPct).toBe(50);

    const silver = getRankProgress(1100);
    expect(silver.nextTierName).toBe('Gold');
    expect(silver.progressPct).toBe(50);

    const master = getRankProgress(1750);
    expect(master.nextTierName).toBeNull();
    expect(master.nextMinElo).toBeNull();
    expect(master.progressPct).toBe(100);
    expect(master.pointsToNext).toBe(0);

    const invalid = getRankProgress(Number.NaN);
    expect(invalid.tier.name).toBe('Silver');
  });

  test('formatShareCard covers 4-in-a-row win, tile win, draw, defeat, all cell types, and both bait perspectives', () => {
    const board = createEmptyBoard();
    board[0] = 1; // my tile
    board[1] = 2; // rival tile
    board[2] = 3; // tie-locked

    // 1. 4-in-a-row win + I baited rival
    const cardWin4 = formatShareCard({
      title: 'Daily Duel (2026-12-15)',
      board,
      mySlot: 1,
      winnerSlot: 1,
      winReason: '4_in_a_row',
      myEnergyLeft: 42,
      roundsPlayed: 8,
      biggestBluff: { round: 3, coord: 'C3', victimSlot: 2, winnerSlot: 1, wastedEnergy: 25 },
    });
    expect(cardWin4).toContain('Won by 4-in-a-Row');
    expect(cardWin4).toContain('🟦🟥⬛⬜⬜');
    expect(cardWin4).toContain('I bid 0, rival burned 25⚡');

    // Share card includes Mind-Reader award title when provided
    const cardWithAward = formatShareCard({
      title: 'vs Rival',
      board,
      mySlot: 1,
      winnerSlot: 1,
      winReason: '4_in_a_row',
      myEnergyLeft: 50,
      roundsPlayed: 6,
      biggestBluff: null,
      award: { id: 'ice_cold', emoji: '🧊', label: 'ICE COLD', subtitle: 'Connected 4 with 50⚡ still in the tank' },
    });
    expect(cardWithAward).toContain('🧊 ICE COLD');

    // 2. Non-4-in-a-row victory + rival baited me
    const cardWinTiles = formatShareCard({
      title: 'vs Alex',
      board,
      mySlot: 1,
      winnerSlot: 1,
      winReason: 'most_tiles',
      myEnergyLeft: 10,
      roundsPlayed: 25,
      biggestBluff: { round: 6, coord: 'B2', victimSlot: 1, winnerSlot: 2, wastedEnergy: 20 },
    });
    expect(cardWinTiles).toContain('Victory in 25 rounds');
    expect(cardWinTiles).toContain('Rival baited 20⚡');

    // 3. Draw + small bait (< 10 omitted)
    const cardDraw = formatShareCard({
      title: 'vs Sam',
      board,
      mySlot: 1,
      winnerSlot: null,
      winReason: 'draw',
      myEnergyLeft: 0,
      roundsPlayed: 20,
      biggestBluff: { round: 2, coord: 'A1', victimSlot: 2, winnerSlot: 1, wastedEnergy: 5 },
    });
    expect(cardDraw).toContain('Exact Draw');
    expect(cardDraw).not.toContain('Biggest Bait');

    // 4. Defeat + null bluff + singular 1 round + forfeit victory
    const cardLoss = formatShareCard({
      title: 'vs Shark',
      board,
      mySlot: 1,
      winnerSlot: 2,
      winReason: '4_in_a_row',
      myEnergyLeft: 18,
      roundsPlayed: 9,
      biggestBluff: null,
    });
    expect(cardLoss).toContain('Defeat in 9 rounds');

    const cardForfeit = formatShareCard({
      title: 'vs Friend',
      board,
      mySlot: 1,
      winnerSlot: 1,
      winReason: 'forfeit',
      myEnergyLeft: 100,
      roundsPlayed: 0,
      biggestBluff: null,
    });
    expect(cardForfeit).toContain('Won by forfeit (100⚡ left)');

    const cardOneRound = formatShareCard({
      title: 'vs Friend',
      board,
      mySlot: 1,
      winnerSlot: 2,
      winReason: 'forfeit',
      myEnergyLeft: 100,
      roundsPlayed: 1,
      biggestBluff: null,
    });
    expect(cardOneRound).toContain('Defeat in 1 round');
  });

  test('getMatchAwardTitle assigns all Mind-Reader titles across Victory, Draw, and Defeat for both slots', () => {
    const base = createInitialMatchState(4242);

    // 1. Bait Master (P1 win with >=22 bait)
    expect(
      getMatchAwardTitle(
        {
          ...base,
          status: 'finished',
          winnerSlot: 1,
          winReason: '4_in_a_row',
          biggestBluff: { round: 2, coord: 'C3', victimSlot: 2, winnerSlot: 1, wastedEnergy: 26 },
        },
        1
      )?.id
    ).toBe('bait_master');

    // 2. Razor Sniper (P2 win with BY_ONE round)
    expect(
      getMatchAwardTitle(
        {
          ...base,
          status: 'finished',
          winnerSlot: 2,
          winReason: 'most_tiles',
          p1Energy: 10,
          p2Energy: 12,
          history: [
            {
              round: 4,
              tileIndex: 12,
              coord: 'C3',
              p1Bid: 11,
              p2Bid: 12,
              winner: 2,
              tag: 'BY_ONE',
              surgeWon: false,
            },
          ],
        },
        2
      )?.id
    ).toBe('razor_sniper');

    // 3. Ice Cold (4-in-a-row win with >=40 Energy)
    expect(
      getMatchAwardTitle(
        {
          ...base,
          status: 'finished',
          winnerSlot: 1,
          winReason: '4_in_a_row',
          p1Energy: 48,
          p2Energy: 45,
        },
        1
      )?.id
    ).toBe('ice_cold');

    // 4. Mystery Clutch (won mystery square)
    expect(
      getMatchAwardTitle(
        {
          ...base,
          status: 'finished',
          winnerSlot: 1,
          winReason: 'most_tiles',
          p1Energy: 20,
          p2Energy: 15,
          history: [
            {
              round: 5,
              tileIndex: 7,
              coord: 'C2',
              p1Bid: 15,
              p2Bid: 10,
              winner: 1,
              tag: 'SURGE',
              surgeWon: true,
            },
          ],
        },
        1
      )?.id
    ).toBe('mystery_clutch');

    // 5. Energy Architect (won with >=15 Energy lead)
    expect(
      getMatchAwardTitle(
        {
          ...base,
          status: 'finished',
          winnerSlot: 1,
          winReason: 'most_tiles',
          p1Energy: 35,
          p2Energy: 10,
        },
        1
      )?.id
    ).toBe('energy_architect');

    // 6. Mind Reader (default victory)
    expect(
      getMatchAwardTitle(
        {
          ...base,
          status: 'finished',
          winnerSlot: 1,
          winReason: 'most_tiles',
          p1Energy: 12,
          p2Energy: 10,
        },
        1
      )?.id
    ).toBe('mind_reader');

    // 7. Draw -> Deadlock Duel
    expect(
      getMatchAwardTitle(
        { ...base, status: 'finished', winnerSlot: null, winReason: 'draw' },
        1
      )?.id
    ).toBe('deadlock');

    // 8. Defeat -> Heartbreaker (lost a square by 1)
    expect(
      getMatchAwardTitle(
        {
          ...base,
          status: 'finished',
          winnerSlot: 2,
          winReason: '4_in_a_row',
          history: [
            {
              round: 3,
              tileIndex: 6,
              coord: 'B2',
              p1Bid: 14,
              p2Bid: 15,
              winner: 2,
              tag: 'BY_ONE',
              surgeWon: false,
            },
          ],
        },
        1
      )?.id
    ).toBe('heartbreaker');

    // 9. Defeat -> Still Got the Bait (>=18 bait)
    expect(
      getMatchAwardTitle(
        {
          ...base,
          status: 'finished',
          winnerSlot: 2,
          winReason: 'most_tiles',
          biggestBluff: { round: 2, coord: 'B2', victimSlot: 2, winnerSlot: 1, wastedEnergy: 20 },
        },
        1
      )?.id
    ).toBe('still_baited');

    // 10. Plain defeat -> null
    expect(
      getMatchAwardTitle(
        { ...base, status: 'finished', winnerSlot: 2, winReason: 'most_tiles' },
        1
      )
    ).toBeNull();

    // 11. Shadow Mode victory -> Shadow Master (when no specific higher-priority badge applies)
    expect(
      getMatchAwardTitle(
        {
          ...base,
          status: 'finished',
          winnerSlot: 1,
          winReason: 'most_tiles',
          p1Energy: 12,
          p2Energy: 10,
        },
        1,
        true
      )?.id
    ).toBe('shadow_master');
  });

  test('getShadowEnergyGauge and Shadow Share Card map every threshold and header accurately', () => {
    expect(getShadowEnergyGauge(100)).toEqual({ level: 'high', label: 'HIGH', bars: 3 });
    expect(getShadowEnergyGauge(60)).toEqual({ level: 'high', label: 'HIGH', bars: 3 });
    expect(getShadowEnergyGauge(59)).toEqual({ level: 'mid', label: 'MID', bars: 2 });
    expect(getShadowEnergyGauge(25)).toEqual({ level: 'mid', label: 'MID', bars: 2 });
    expect(getShadowEnergyGauge(24)).toEqual({ level: 'low', label: 'LOW', bars: 1 });
    expect(getShadowEnergyGauge(1)).toEqual({ level: 'low', label: 'LOW', bars: 1 });
    expect(getShadowEnergyGauge(0)).toEqual({ level: 'empty', label: '0⚡', bars: 0 });
    expect(getShadowEnergyGauge(-5)).toEqual({ level: 'empty', label: '0⚡', bars: 0 });
    expect(getShadowEnergyGauge(Number.NaN)).toEqual({ level: 'empty', label: '0⚡', bars: 0 });

    const shadowCard = formatShareCard({
      title: 'vs Friend',
      board: createEmptyBoard(),
      mySlot: 1,
      winnerSlot: 1,
      winReason: '4_in_a_row',
      myEnergyLeft: 32,
      roundsPlayed: 9,
      biggestBluff: null,
      isShadow: true,
      seriesLine: '⚔️ Series vs Friend: You 3–1',
    });
    expect(shadowCard).toContain('MindBid 🕶️ Shadow — vs Friend');
    expect(shadowCard).toContain('⚔️ Series vs Friend: You 3–1');
    expect(shadowCard).toContain('https://senthilmkm.github.io/MindBid/');
  });
});
