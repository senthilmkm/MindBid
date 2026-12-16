import {
  BotPersonality,
  computeBotBid,
  createEmptyBoard,
  createInitialMatchState,
  evaluateTileValue,
  mulberry32,
  personalityForElo,
  resolveRound,
} from '../../src/engine';

describe('MindBid Engine — Bot AI & 100-Match Fuzz Regression (100% Coverage)', () => {
  test('evaluateTileValue returns 0 for occupied tiles and 100 for immediate 4-in-a-row', () => {
    const board = createEmptyBoard();
    board[6] = 2;
    board[7] = 2;
    board[8] = 2;
    expect(evaluateTileValue(board, 6, 2)).toBe(0);
    expect(evaluateTileValue(board, 9, 2)).toBe(100);
    // Center cell (12) gets center bonus
    expect(evaluateTileValue(createEmptyBoard(), 12, 1)).toBeGreaterThan(
      evaluateTileValue(createEmptyBoard(), 0, 1)
    );
  });

  test('personalityForElo scales across steady, bluffer, and shark tiers', () => {
    expect(personalityForElo(900)).toBe('steady');
    expect(personalityForElo(1100)).toBe('bluffer');
    expect(personalityForElo(1350)).toBe('shark');
  });

  test('bot handles edge budgets: 0 Energy, opponent 0 Energy, Shark immediate win, and default Math.random', () => {
    const s = createInitialMatchState(808);
    expect(
      computeBotBid({
        board: s.board,
        auctionOrder: s.auctionOrder,
        currentRound: 1,
        surgeRound: s.surgeRound,
        botSlot: 2,
        botEnergy: 35,
        opponentEnergy: 0,
        personality: 'shark',
        rng: mulberry32(1),
      })
    ).toBe(1);

    expect(
      computeBotBid({
        board: s.board,
        auctionOrder: s.auctionOrder,
        currentRound: 1,
        surgeRound: s.surgeRound,
        botSlot: 2,
        botEnergy: 0,
        opponentEnergy: 50,
        personality: 'bluffer',
      })
    ).toBe(0);

    // Shark immediate 4-in-a-row win with Energy advantage outbids opponent by +1
    const winBoard = createEmptyBoard();
    winBoard[0] = 2;
    winBoard[1] = 2;
    winBoard[2] = 2;
    const sharkWinBid = computeBotBid({
      board: winBoard,
      auctionOrder: [3, ...s.auctionOrder.filter((x) => x !== 3)],
      currentRound: 1,
      surgeRound: 10,
      botSlot: 2,
      botEnergy: 50,
      opponentEnergy: 30,
      personality: 'shark',
    });
    expect(sharkWinBid).toBe(31);

    // Steady & Bluffer facing 4-in-a-row threat + round 25 (no next tile)
    for (const p of ['steady', 'bluffer'] as const) {
      const b = computeBotBid({
        board: winBoard,
        auctionOrder: [...s.auctionOrder.slice(0, 24), 3],
        currentRound: 25,
        surgeRound: 10,
        botSlot: 1,
        botEnergy: 40,
        opponentEnergy: 40,
        personality: p,
        rng: () => 0.5,
      });
      expect(b).toBeGreaterThanOrEqual(1);
      expect(b).toBeLessThanOrEqual(40);
    }

    // Bluffer pass when next tile is Surge vs non-threat high importance
    const passOnNextSurge = computeBotBid({
      board: createEmptyBoard(),
      auctionOrder: s.auctionOrder,
      currentRound: 3,
      surgeRound: 4,
      botSlot: 2,
      botEnergy: 80,
      opponentEnergy: 80,
      personality: 'bluffer',
      rng: () => 0.1,
    });
    expect(passOnNextSurge).toBe(0);

    // Low-rng cheeky snipe branch
    const snipe = computeBotBid({
      board: createEmptyBoard(),
      auctionOrder: s.auctionOrder,
      currentRound: 4,
      surgeRound: 4,
      botSlot: 2,
      botEnergy: 80,
      opponentEnergy: 80,
      personality: 'shark',
      rng: () => 0.1,
    });
    expect(snipe).toBeGreaterThanOrEqual(1);
  });

  test('100 full bot-vs-bot matches across all 3 personalities finish cleanly with valid invariants', () => {
    const personalities: BotPersonality[] = ['steady', 'bluffer', 'shark'];

    for (let i = 0; i < 100; i++) {
      const seed = 10000 + i * 37;
      const rng = mulberry32(seed + 5);
      let state = createInitialMatchState(seed);
      const p1Type = personalities[i % 3];
      const p2Type = personalities[(i + 1) % 3];

      let safety = 0;
      while (state.status === 'active' && safety < 30) {
        const b1 = computeBotBid({
          board: state.board,
          auctionOrder: state.auctionOrder,
          currentRound: state.currentRound,
          surgeRound: state.surgeRound,
          botSlot: 1,
          botEnergy: state.p1Energy,
          opponentEnergy: state.p2Energy,
          personality: p1Type,
          rng,
        });
        const b2 = computeBotBid({
          board: state.board,
          auctionOrder: state.auctionOrder,
          currentRound: state.currentRound,
          surgeRound: state.surgeRound,
          botSlot: 2,
          botEnergy: state.p2Energy,
          opponentEnergy: state.p1Energy,
          personality: p2Type,
          rng,
        });

        expect(b1).toBeGreaterThanOrEqual(0);
        expect(b1).toBeLessThanOrEqual(state.p1Energy);
        expect(b2).toBeGreaterThanOrEqual(0);
        expect(b2).toBeLessThanOrEqual(state.p2Energy);

        state = resolveRound(state, b1, b2);
        expect(state.p1Energy).toBeGreaterThanOrEqual(0);
        expect(state.p2Energy).toBeGreaterThanOrEqual(0);
        safety++;
      }

      expect(state.status).toBe('finished');
      expect(state.winReason).not.toBeNull();
      expect(state.history.length).toBeGreaterThanOrEqual(1);
      expect(state.history.length).toBeLessThanOrEqual(25);
    }
  });
});
