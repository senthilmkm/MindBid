import {
  ALL_WIN_LINES,
  CENTER_BOUNTY_BONUS,
  CENTER_TILE_INDEX,
  CLASH_PENALTY_AMOUNT,
  CellOwner,
  clampBid,
  countTiles,
  createEmptyBoard,
  createInitialMatchState,
  createRandomSeed,
  ENERGY_SIPHON_AMOUNT,
  findAdjacentOpenTile,
  findBestRivalShatterTile,
  findFourInARow,
  generateMatchSetup,
  getDailyDateKey,
  getDailySeed,
  getDailyTwist,
  getMatchPointThreat,
  getMysteryRewardForSeed,
  getNextOpenTileIndex,
  INNER_CORE_INDICES,
  resolveRound,
  START_ENERGY,
  SURGE_ENERGY_BONUS,
  TIGHT_TANK_ENERGY,
  TOTAL_TILES,
} from '../../src/engine';

describe('MindBid Engine — Board & Rules Regression (100% Coverage)', () => {
  test('precomputes all 28 valid 4-in-a-row win lines on 5x5 grid', () => {
    expect(ALL_WIN_LINES).toHaveLength(28);
    for (const line of ALL_WIN_LINES) {
      expect(line).toHaveLength(4);
      expect(new Set(line).size).toBe(4);
      for (const idx of line) {
        expect(idx).toBeGreaterThanOrEqual(0);
        expect(idx).toBeLessThan(TOTAL_TILES);
      }
    }
  });

  test('detects every single one of the 28 winning lines for both P1 and P2', () => {
    for (const slot of [1, 2] as const) {
      for (const line of ALL_WIN_LINES) {
        const board = createEmptyBoard();
        for (const idx of line) board[idx] = slot;
        expect(findFourInARow(board, slot)).toEqual(line);
        expect(findFourInARow(board, slot === 1 ? 2 : 1)).toBeNull();
      }
    }
  });

  test('does not false-trigger on 3-in-a-row or tie-interrupted lines', () => {
    const board = createEmptyBoard();
    board[0] = 1;
    board[1] = 1;
    board[2] = 3;
    board[3] = 1;
    board[4] = 1;
    expect(findFourInARow(board, 1)).toBeNull();
  });

  test('generateMatchSetup is deterministic, covers all 25 tiles, and weights first 5 in inner 3x3', () => {
    const a = generateMatchSetup(4821);
    const b = generateMatchSetup(4821);
    expect(a).toEqual(b);
    expect(a.auctionOrder).toHaveLength(TOTAL_TILES);
    expect(new Set(a.auctionOrder).size).toBe(TOTAL_TILES);

    const coreSet = new Set<number>(INNER_CORE_INDICES);
    for (let i = 0; i < 5; i++) {
      expect(coreSet.has(a.auctionOrder[i])).toBe(true);
    }

    expect(a.surgeRound).toBeGreaterThanOrEqual(4);
    expect(a.surgeRound).toBeLessThanOrEqual(10);
    expect(a.surgeTileIndex).toBe(a.auctionOrder[a.surgeRound - 1]);
  });

  test('daily date key, daily seed, and random seed helpers work deterministically', () => {
    expect(getDailyDateKey(new Date(Date.UTC(2026, 11, 15)))).toBe('2026-12-15');
    expect(getDailyDateKey()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(getDailySeed()).toBeGreaterThan(0);
    expect(getDailySeed('2026-12-15')).toBe(getDailySeed('2026-12-15'));
    expect(getDailySeed('2026-12-15')).not.toBe(getDailySeed('2026-12-16'));
    const r = createRandomSeed();
    expect(r).toBeGreaterThanOrEqual(10000);
    expect(r).toBeLessThan(910000);
  });

  test('both players spend their bids; higher bid claims square; tie locks square', () => {
    const init = createInitialMatchState(777);
    const r1 = resolveRound(init, 20, 12);

    expect(init.p1Energy).toBe(START_ENERGY);
    expect(init.board[init.auctionOrder[0]]).toBe(0);

    expect(r1.p1Energy).toBe(80);
    expect(r1.p2Energy).toBe(88);
    expect(r1.board[init.auctionOrder[0]]).toBe(1);
    expect(r1.currentRound).toBe(2);

    const r2 = resolveRound(r1, 15, 15);
    expect(r2.p1Energy).toBe(65);
    expect(r2.p2Energy).toBe(73);
    expect(r2.board[init.auctionOrder[1]]).toBe(3);
    expect(r2.lastRoundResult?.winner).toBe(3);
    expect(r2.lastRoundResult?.tag).toBe('CLASH');
  });

  test('Mystery Square awards all 5 rewards (jackpot, bid_refund, double_claim, energy_siphon, rival_shatter) with clean fallbacks', () => {
    // 1. All 5 deterministic rewards (seed % 5)
    expect(getMysteryRewardForSeed(12345)).toBe('energy_jackpot');
    expect(getMysteryRewardForSeed(12346)).toBe('bid_refund');
    expect(getMysteryRewardForSeed(12347)).toBe('double_claim');
    expect(getMysteryRewardForSeed(12348)).toBe('energy_siphon');
    expect(getMysteryRewardForSeed(12349)).toBe('rival_shatter');

    let state = createInitialMatchState(12345);
    while (state.currentRound < state.surgeRound) {
      state = resolveRound(state, 1, 0);
    }
    const preP1 = state.p1Energy;
    const preP2 = state.p2Energy;

    // P1 wins energy_jackpot (+25)
    const p1Surge = resolveRound(state, 10, 5);
    expect(p1Surge.p1Energy).toBe(preP1 - 10 + SURGE_ENERGY_BONUS);
    expect(p1Surge.p2Energy).toBe(preP2 - 5);
    expect(p1Surge.lastRoundResult?.surgeWon).toBe(true);
    expect(p1Surge.lastRoundResult?.mysteryReward).toBe('energy_jackpot');

    // P2 wins energy_jackpot (+25)
    const p2Surge = resolveRound(state, 5, 10);
    expect(p2Surge.p1Energy).toBe(preP1 - 5);
    expect(p2Surge.p2Energy).toBe(preP2 - 10 + SURGE_ENERGY_BONUS);
    expect(p2Surge.lastRoundResult?.surgeWon).toBe(true);

    // Tie on Mystery Square -> no reward
    const tiedSurge = resolveRound(state, 10, 10);
    expect(tiedSurge.p1Energy).toBe(preP1 - 10);
    expect(tiedSurge.p2Energy).toBe(preP2 - 10);
    expect(tiedSurge.lastRoundResult?.surgeWon).toBe(false);

    // 2. bid_refund (P1 and P2)
    const refundState = {
      ...state,
      mysteryReward: 'bid_refund' as const,
    };
    const p1Refund = resolveRound(refundState, 18, 5);
    expect(p1Refund.p1Energy).toBe(preP1); // full bid refunded!
    expect(p1Refund.lastRoundResult?.mysteryReward).toBe('bid_refund');

    const p2Refund = resolveRound(refundState, 5, 18);
    expect(p2Refund.p2Energy).toBe(preP2);
    expect(p2Refund.lastRoundResult?.mysteryReward).toBe('bid_refund');

    // 3. energy_siphon (steals up to 15 from rival for P1 & P2, with 0-energy fallback to jackpot)
    const siphonState = {
      ...state,
      mysteryReward: 'energy_siphon' as const,
    };
    const p1Siphon = resolveRound(siphonState, 10, 5);
    expect(p1Siphon.p1Energy).toBe(preP1 - 10 + ENERGY_SIPHON_AMOUNT);
    expect(p1Siphon.p2Energy).toBe(preP2 - 5 - ENERGY_SIPHON_AMOUNT);
    expect(p1Siphon.lastRoundResult?.mysteryReward).toBe('energy_siphon');
    expect(p1Siphon.lastRoundResult?.siphonAmount).toBe(ENERGY_SIPHON_AMOUNT);

    const p2Siphon = resolveRound(siphonState, 5, 10);
    expect(p2Siphon.p2Energy).toBe(preP2 - 10 + ENERGY_SIPHON_AMOUNT);
    expect(p2Siphon.p1Energy).toBe(preP1 - 5 - ENERGY_SIPHON_AMOUNT);
    expect(p2Siphon.lastRoundResult?.mysteryReward).toBe('energy_siphon');

    // Fallback when loser has 0 Energy left after round -> energy_jackpot (+25) for P1 & P2
    const p1SiphonFb = resolveRound({ ...siphonState, p2Energy: 5 }, 10, 5);
    expect(p1SiphonFb.lastRoundResult?.mysteryReward).toBe('energy_jackpot');
    expect(p1SiphonFb.p1Energy).toBe(preP1 - 10 + SURGE_ENERGY_BONUS);

    const p2SiphonFb = resolveRound({ ...siphonState, p1Energy: 5 }, 5, 10);
    expect(p2SiphonFb.lastRoundResult?.mysteryReward).toBe('energy_jackpot');
    expect(p2SiphonFb.p2Energy).toBe(preP2 - 10 + SURGE_ENERGY_BONUS);

    // 4. rival_shatter: Priority 1 (unblocked 3-in-a-row), Priority 2 (adjacent), Priority 3 (any), & fallback
    const threeThreatBoard = createEmptyBoard();
    threeThreatBoard[0] = 2;
    threeThreatBoard[1] = 2;
    threeThreatBoard[2] = 2; // unblocked 3-in-a-row
    threeThreatBoard[17] = 2; // adjacent to 12
    expect(findBestRivalShatterTile(threeThreatBoard, 2, 12)).toBe(0);

    // Blocked 3-in-a-row skipped -> picks adjacent tile 7
    const blockedLineBoard = createEmptyBoard();
    blockedLineBoard[0] = 2;
    blockedLineBoard[1] = 2;
    blockedLineBoard[2] = 2;
    blockedLineBoard[3] = 1; // blocks line [0,1,2,3]
    blockedLineBoard[7] = 2; // adjacent north of 12
    expect(findBestRivalShatterTile(blockedLineBoard, 2, 12)).toBe(7);

    // No 3-in-a-row, no adjacent -> picks first rival square on board (24)
    const farOnlyBoard = createEmptyBoard();
    farOnlyBoard[24] = 2;
    expect(findBestRivalShatterTile(farOnlyBoard, 2, 0)).toBe(24);
    expect(findBestRivalShatterTile(createEmptyBoard(), 2, 12)).toBeNull();

    // Resolve rival_shatter (P1 & P2 success + fallback when rival has 0 tiles)
    const shatterBase = {
      ...createInitialMatchState(12349),
      currentRound: 1,
      surgeRound: 1,
      auctionOrder: [12, ...createInitialMatchState(12349).auctionOrder.filter((x) => x !== 12)],
    };
    const p1Shatter = resolveRound({ ...shatterBase, board: farOnlyBoard }, 10, 4);
    expect(p1Shatter.board[24]).toBe(3); // locked into ✕!
    expect(p1Shatter.lastRoundResult?.mysteryReward).toBe('rival_shatter');
    expect(p1Shatter.lastRoundResult?.bonusTileCoord).toBe('E5');

    const p1ShatterFb = resolveRound(shatterBase, 10, 4);
    expect(p1ShatterFb.lastRoundResult?.mysteryReward).toBe('energy_jackpot');
    expect(p1ShatterFb.p1Energy).toBe(START_ENERGY - 10 + SURGE_ENERGY_BONUS);

    const p2ShatterFb = resolveRound(shatterBase, 4, 10);
    expect(p2ShatterFb.lastRoundResult?.mysteryReward).toBe('energy_jackpot');
    expect(p2ShatterFb.p2Energy).toBe(START_ENERGY - 10 + SURGE_ENERGY_BONUS);

    // 5. double_claim claims an adjacent open tile and skips it if next round points to it
    const dcBase = createInitialMatchState(12347);
    const dcState = {
      ...dcBase,
      currentRound: 1,
      surgeRound: 1,
      auctionOrder: [12, 7, ...dcBase.auctionOrder.filter((x) => x !== 12 && x !== 7)],
    };
    const dcRes = resolveRound(dcState, 12, 4);
    expect(dcRes.board[12]).toBe(1);
    expect(dcRes.board[7]).toBe(1); // adjacent north neighbor of 12
    expect(dcRes.lastRoundResult?.mysteryReward).toBe('double_claim');
    expect(dcRes.lastRoundResult?.bonusTileCoord).toBe('C2');
    expect(dcRes.currentRound).toBe(3); // skipped round 2 because tile 7 is already claimed!

    // 6. double_claim surrounded fallback -> falls back to energy_jackpot (+25) for P1 & P2
    const fullBoard: CellOwner[] = createEmptyBoard().map(() => 3);
    fullBoard[12] = 0;
    expect(findAdjacentOpenTile(fullBoard, 12)).toBeNull();
    const surrounded = {
      ...dcState,
      board: fullBoard,
    };
    const fbP1 = resolveRound(surrounded, 10, 4);
    expect(fbP1.lastRoundResult?.mysteryReward).toBe('energy_jackpot');
    expect(fbP1.p1Energy).toBe(START_ENERGY - 10 + SURGE_ENERGY_BONUS);

    const fbP2 = resolveRound(surrounded, 4, 10);
    expect(fbP2.lastRoundResult?.mysteryReward).toBe('energy_jackpot');
    expect(fbP2.p2Energy).toBe(START_ENERGY - 10 + SURGE_ENERGY_BONUS);
  });

  test('Daily Twists map every UTC weekday and apply Tight Tank, Double Mystery, Clash Tax, and Center Bounty', () => {
    expect(getDailyTwist('2026-12-21').id).toBe('shadow'); // Mon
    expect(getDailyTwist('2026-12-22').id).toBe('tight_tank'); // Tue
    expect(getDailyTwist('2026-12-23').id).toBe('double_mystery'); // Wed
    expect(getDailyTwist('2026-12-24').id).toBe('clash_tax'); // Thu
    expect(getDailyTwist('2026-12-25').id).toBe('center_bounty'); // Fri
    expect(getDailyTwist('2026-12-26').id).toBe('classic'); // Sat
    expect(getDailyTwist('2026-12-27').id).toBe('classic'); // Sun
    expect(getDailyTwist('bad-date').id).toBe('classic');
    expect(getDailyTwist().id).toBeTruthy();

    // Tight Tank (65 Energy start)
    const tight = createInitialMatchState(404, { startEnergy: TIGHT_TANK_ENERGY });
    expect(tight.p1Energy).toBe(65);
    expect(tight.p2Energy).toBe(65);

    // Double Mystery (secondSurgeRound in 11..17 + resolves 2nd Mystery Square cleanly)
    const dbl = createInitialMatchState(405, { doubleMystery: true });
    expect(dbl.secondSurgeRound).toBeGreaterThanOrEqual(11);
    expect(dbl.secondSurgeRound).toBeLessThanOrEqual(17);
    expect(dbl.secondSurgeTileIndex).toBe(dbl.auctionOrder[dbl.secondSurgeRound! - 1]);
    const atSecond = resolveRound(
      { ...dbl, currentRound: dbl.secondSurgeRound!, secondMysteryReward: null },
      12,
      4
    );
    expect(atSecond.lastRoundResult?.surgeWon).toBe(true);
    expect(atSecond.lastRoundResult?.mysteryReward).toBe('bid_refund');

    // High-Stakes Clash (-5 extra Energy on non-zero ties, NOT on 0 vs 0)
    const clashState = createInitialMatchState(406, { clashPenalty: CLASH_PENALTY_AMOUNT });
    const clashZero = resolveRound(clashState, 0, 0);
    expect(clashZero.p1Energy).toBe(100);
    expect(clashZero.lastRoundResult?.clashPenaltyApplied).toBeUndefined();

    const clashHit = resolveRound(clashState, 10, 10);
    expect(clashHit.p1Energy).toBe(100 - 10 - CLASH_PENALTY_AMOUNT);
    expect(clashHit.p2Energy).toBe(100 - 10 - CLASH_PENALTY_AMOUNT);
    expect(clashHit.lastRoundResult?.clashPenaltyApplied).toBe(CLASH_PENALTY_AMOUNT);

    // Center Bounty (winning C3 grants +15 Energy for P1 and P2)
    const baseCenter = createInitialMatchState(407, { centerBounty: CENTER_BOUNTY_BONUS });
    const riggedCenter = {
      ...baseCenter,
      surgeRound: 10,
      auctionOrder: [
        CENTER_TILE_INDEX,
        ...baseCenter.auctionOrder.filter((x) => x !== CENTER_TILE_INDEX),
      ],
    };
    const p1Center = resolveRound(riggedCenter, 10, 5);
    expect(p1Center.p1Energy).toBe(100 - 10 + CENTER_BOUNTY_BONUS);
    expect(p1Center.lastRoundResult?.centerBountyWon).toBe(true);

    const p2Center = resolveRound(riggedCenter, 5, 10);
    expect(p2Center.p2Energy).toBe(100 - 10 + CENTER_BOUNTY_BONUS);
    expect(p2Center.lastRoundResult?.centerBountyWon).toBe(true);

    // Backward-compatible legacy state without optional twist fields resolves cleanly
    const legacy = resolveRound(
      { ...baseCenter, clashPenalty: undefined, centerBounty: undefined },
      10,
      10
    );
    expect(legacy.p1Energy).toBe(90);
    expect(legacy.lastRoundResult?.clashPenaltyApplied).toBeUndefined();
  });

  test('getMatchPointThreat detects mine, opponent, both, and null threats cleanly', () => {
    const empty = createEmptyBoard();
    expect(getMatchPointThreat(empty, null, 1)).toBeNull();
    expect(getMatchPointThreat(empty, -1, 1)).toBeNull();
    expect(getMatchPointThreat(empty, 25, 1)).toBeNull();

    const board = createEmptyBoard();
    board[0] = 1;
    board[1] = 1;
    board[2] = 1;
    expect(getMatchPointThreat(board, 3, 1)).toBe('mine');
    expect(getMatchPointThreat(board, 3, 2)).toBe('opponent');
    expect(getMatchPointThreat(board, 0, 1)).toBeNull(); // already occupied
    expect(getMatchPointThreat(board, 24, 1)).toBeNull();

    // Double match point (both P1 row and P2 col finish at tile 3)
    board[8] = 2;
    board[13] = 2;
    board[18] = 2;
    expect(getMatchPointThreat(board, 3, 1)).toBe('both');

    // getNextOpenTileIndex skips already-claimed tiles and returns null when none left
    const order = [0, 1, 2, 3, 4];
    expect(getNextOpenTileIndex(board, order, 1)).toBe(3); // skips occupied 1, 2
    const full = createEmptyBoard().map(() => 1 as CellOwner);
    expect(getNextOpenTileIndex(full, order, 1)).toBeNull();
  });

  test('clampBid prevents negative, NaN, float, or overspending bids', () => {
    expect(clampBid(-50, 100)).toBe(0);
    expect(clampBid(Number.NaN, 100)).toBe(0);
    expect(clampBid(12.9, 100)).toBe(12);
    expect(clampBid(250, 40)).toBe(40);
  });

  test('instant victory triggers immediately on 4-in-a-row for P1 and P2, and post-finish resolve is a no-op', () => {
    const base = createInitialMatchState(999);
    const riggedP1 = {
      ...base,
      board: base.board.map((v, idx) => (idx <= 2 ? 1 : v)),
      auctionOrder: [3, ...base.auctionOrder.filter((x) => x !== 3)],
      surgeRound: 10,
    };
    const nextP1 = resolveRound(riggedP1, 10, 5);
    expect(nextP1.status).toBe('finished');
    expect(nextP1.winnerSlot).toBe(1);
    expect(nextP1.winReason).toBe('4_in_a_row');
    expect(nextP1.winLine).toEqual([0, 1, 2, 3]);
    // Calling resolveRound on already finished state returns identical object
    expect(resolveRound(nextP1, 5, 5)).toBe(nextP1);

    const riggedP2 = {
      ...base,
      board: base.board.map((v, idx) => (idx <= 2 ? 2 : v)),
      auctionOrder: [3, ...base.auctionOrder.filter((x) => x !== 3)],
      surgeRound: 10,
    };
    const nextP2 = resolveRound(riggedP2, 5, 10);
    expect(nextP2.status).toBe('finished');
    expect(nextP2.winnerSlot).toBe(2);
    expect(nextP2.winReason).toBe('4_in_a_row');
    expect(nextP2.winLine).toEqual([0, 1, 2, 3]);
  });

  test('resolves all end-of-game tiebreakers: most_tiles (P1 & P2), energy_tiebreak (P1 & P2), and draw', () => {
    const s0 = createInitialMatchState(555);

    // 1. Exact draw at 0 Energy
    const d1 = resolveRound(s0, 60, 50);
    const d2 = resolveRound(d1, 40, 50);
    expect(d2.status).toBe('finished');
    expect(d2.winnerSlot).toBeNull();
    expect(d2.winReason).toBe('draw');

    // 2. P1 wins most_tiles when both hit 0 Energy
    const m1 = resolveRound(s0, 100, 99); // P1 wins tile 1, energies 0 vs 1
    const m2 = resolveRound(m1, 0, 0); // tie tile 2
    const m3 = resolveRound(m2, 0, 1); // P2 wins tile 3, energies 0 vs 0 -> 1 vs 1 draw
    expect(m3.winReason).toBe('draw');

    const p1Most = resolveRound(
      { ...s0, currentRound: 25, board: s0.board.map((_, i) => (i === 0 ? 1 : 0)) },
      1,
      0
    );
    expect(p1Most.winnerSlot).toBe(1);
    expect(p1Most.winReason).toBe('most_tiles');
    expect(countTiles(p1Most.board, 1)).toBe(2);

    const p2Most = resolveRound(
      { ...s0, currentRound: 25, board: s0.board.map((_, i) => (i === 0 ? 2 : 0)) },
      0,
      1
    );
    expect(p2Most.winnerSlot).toBe(2);
    expect(p2Most.winReason).toBe('most_tiles');

    // 3. Equal tiles at round 25 -> energy_tiebreak (P1 > P2 and P2 > P1)
    const p1EnergyWin = resolveRound(
      { ...s0, currentRound: 25, p1Energy: 40, p2Energy: 20, surgeRound: 1 },
      0,
      0
    );
    expect(p1EnergyWin.winnerSlot).toBe(1);
    expect(p1EnergyWin.winReason).toBe('energy_tiebreak');

    const p2EnergyWin = resolveRound(
      { ...s0, currentRound: 25, p1Energy: 10, p2Energy: 35, surgeRound: 1 },
      0,
      0
    );
    expect(p2EnergyWin.winnerSlot).toBe(2);
    expect(p2EnergyWin.winReason).toBe('energy_tiebreak');
  });
});
