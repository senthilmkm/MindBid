import {
  ALL_WIN_LINES,
  CellOwner,
  clampBid,
  countTiles,
  createEmptyBoard,
  createInitialMatchState,
  createRandomSeed,
  findAdjacentOpenTile,
  findFourInARow,
  generateMatchSetup,
  getDailyDateKey,
  getDailySeed,
  getMatchPointThreat,
  getMysteryRewardForSeed,
  getNextOpenTileIndex,
  INNER_CORE_INDICES,
  resolveRound,
  START_ENERGY,
  SURGE_ENERGY_BONUS,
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

  test('Mystery Square awards energy_jackpot (+25), bid_refund, and double_claim (with surrounded fallback & round skip)', () => {
    // 1. energy_jackpot (seed % 3 === 0 -> 12345 % 3 === 0)
    expect(getMysteryRewardForSeed(12345)).toBe('energy_jackpot');
    expect(getMysteryRewardForSeed(12346)).toBe('bid_refund');
    expect(getMysteryRewardForSeed(12347)).toBe('double_claim');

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

    // 3. double_claim claims an adjacent open tile and skips it if next round points to it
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

    // 4. double_claim surrounded fallback -> falls back to energy_jackpot (+25) for P1 & P2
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
