import {
  analyzeOpponentTendency,
  BotPersonality,
  computeBotBid,
  createEmptyBoard,
  createInitialMatchState,
  evaluateTileValue,
  mulberry32,
  personalityForElo,
  resolveRound,
  RoundResult,
} from '../../src/engine';

function makeRound(round: number, p1Bid: number, p2Bid: number): RoundResult {
  return {
    round,
    tileIndex: round - 1,
    coord: 'A1',
    p1Bid,
    p2Bid,
    winner: p1Bid > p2Bid ? 1 : p2Bid > p1Bid ? 2 : 3,
    tag: 'NORMAL',
    surgeWon: false,
  };
}

describe('MindBid Engine — Upgraded Bot AI, Counterplay & Strength Benchmarks', () => {
  test('evaluateTileValue scores occupied (0), 4-in-a-row (100), double-threat forks, and center control', () => {
    const board = createEmptyBoard();
    board[6] = 2;
    board[7] = 2;
    board[8] = 2;
    expect(evaluateTileValue(board, 6, 2)).toBe(0);
    expect(evaluateTileValue(board, 9, 2)).toBe(100);

    // Center cell (12) beats corner cell (0)
    expect(evaluateTileValue(createEmptyBoard(), 12, 1)).toBeGreaterThan(
      evaluateTileValue(createEmptyBoard(), 0, 1)
    );

    // Double-threat fork at center (12): row 2 has [10,11] and col 2 has [2,7]
    const forkBoard = createEmptyBoard();
    forkBoard[10] = 2;
    forkBoard[11] = 2;
    forkBoard[2] = 2;
    forkBoard[7] = 2;

    const singleThreeBoard = createEmptyBoard();
    singleThreeBoard[10] = 2;
    singleThreeBoard[11] = 2;

    const forkScore = evaluateTileValue(forkBoard, 12, 2);
    const singleScore = evaluateTileValue(singleThreeBoard, 12, 2);
    expect(forkScore).toBe(89);
    expect(forkScore).toBeGreaterThan(singleScore + 25);
  });

  test('analyzeOpponentTendency classifies balanced, hoarder, sniper, and heavy players from history', () => {
    expect(analyzeOpponentTendency(undefined, 1)).toEqual({ style: 'balanced', avgBid: 0 });
    expect(analyzeOpponentTendency([makeRound(1, 0, 5)], 1)).toEqual({
      style: 'balanced',
      avgBid: 0,
    });
    expect(analyzeOpponentTendency([makeRound(1, 2, 5), makeRound(2, 3, 5)], 1)).toEqual({
      style: 'balanced',
      avgBid: 0,
    });
    // 2 consecutive 0-bids immediately trigger hoarder detection
    expect(analyzeOpponentTendency([makeRound(2, 0, 6), makeRound(1, 0, 5)], 1)).toEqual({
      style: 'hoarder',
      avgBid: 0,
    });

    const hoarderHistory = [
      makeRound(4, 0, 2),
      makeRound(3, 0, 1),
      makeRound(2, 10, 2),
      makeRound(1, 0, 5),
    ];
    expect(analyzeOpponentTendency(hoarderHistory, 1).style).toBe('hoarder');

    const sniperHistory = [
      makeRound(4, 2, 8),
      makeRound(3, 3, 0),
      makeRound(2, 2, 1),
      makeRound(1, 4, 6),
    ];
    expect(analyzeOpponentTendency(sniperHistory, 1).style).toBe('sniper');

    const heavyHistory = [
      makeRound(4, 5, 22),
      makeRound(3, 0, 18),
      makeRound(2, 6, 20),
      makeRound(1, 8, 9),
    ];
    expect(analyzeOpponentTendency(heavyHistory, 2).style).toBe('heavy');

    const balancedHistory = [
      makeRound(4, 9, 10),
      makeRound(3, 11, 8),
      makeRound(2, 7, 12),
      makeRound(1, 10, 9),
    ];
    expect(analyzeOpponentTendency(balancedHistory, 1).style).toBe('balanced');
  });

  test('personalityForElo keeps Ranked tight (no steady Beginner) and escalates on hot streaks', () => {
    expect(personalityForElo(900)).toBe('bluffer');
    expect(personalityForElo(1000, 1)).toBe('bluffer');
    expect(personalityForElo(1000, 2)).toBe('shark');
    expect(personalityForElo(1120)).toBe('shark');
    expect(personalityForElo(1350)).toBe('shark');
  });

  test('bot handles edge budgets: 0 Energy, opponent 0 Energy, and round > 25', () => {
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

    expect(
      computeBotBid({
        board: s.board,
        auctionOrder: s.auctionOrder,
        currentRound: 26,
        surgeRound: s.surgeRound,
        botSlot: 2,
        botEnergy: 20,
        opponentEnergy: 20,
        personality: 'shark',
      })
    ).toBe(0);
  });

  test('match-point offense and defense: guaranteed wins, guaranteed blocks, mutual match point, and early big-stack defense', () => {
    const s = createInitialMatchState(808);
    const winBoard = createEmptyBoard();
    winBoard[0] = 2;
    winBoard[1] = 2;
    winBoard[2] = 2;
    const orderWith3First = [3, ...s.auctionOrder.filter((x) => x !== 3)];

    // Shark & Bluffer with energy advantage take guaranteed instant win (oppEnergy + 1)
    expect(
      computeBotBid({
        board: winBoard,
        auctionOrder: orderWith3First,
        currentRound: 1,
        surgeRound: 10,
        botSlot: 2,
        botEnergy: 50,
        opponentEnergy: 30,
        personality: 'shark',
      })
    ).toBe(31);

    // Shark on mutual match point (both win on tile 3) with <= energy goes all-in
    const mutualBoard = [...winBoard];
    mutualBoard[8] = 1;
    mutualBoard[13] = 1;
    mutualBoard[18] = 1;
    expect(
      computeBotBid({
        board: mutualBoard,
        auctionOrder: orderWith3First,
        currentRound: 1,
        surgeRound: 10,
        botSlot: 2,
        botEnergy: 25,
        opponentEnergy: 35,
        personality: 'shark',
      })
    ).toBe(25);

    // Shark / Bluffer / Steady on own match point without energy lead
    for (const p of ['shark', 'bluffer', 'steady'] as const) {
      const bid = computeBotBid({
        board: winBoard,
        auctionOrder: orderWith3First,
        currentRound: 1,
        surgeRound: 10,
        botSlot: 2,
        botEnergy: 25,
        opponentEnergy: 40,
        personality: p,
        rng: () => 0.5,
      });
      expect(bid).toBeGreaterThanOrEqual(1);
      expect(bid).toBeLessThanOrEqual(25);
    }

    // Shark blocking opponent's 4-in-a-row (botSlot = 1, opp = 2 wins on tile 3)
    // Case 1: Affordable guaranteed block (oppEnergy <= 25) -> matches oppEnergy (Clash or win!)
    expect(
      computeBotBid({
        board: winBoard,
        auctionOrder: orderWith3First,
        currentRound: 1,
        surgeRound: 10,
        botSlot: 1,
        botEnergy: 35,
        opponentEnergy: 22,
        personality: 'shark',
      })
    ).toBe(22);

    // Case 2: Affordable block + also gives bot a 3-in-a-row (myVal >= 30) -> oppEnergy + 1 to claim outright
    const dualBlockBoard = [...winBoard];
    dualBlockBoard[8] = 1;
    dualBlockBoard[13] = 1;
    expect(
      computeBotBid({
        board: dualBlockBoard,
        auctionOrder: orderWith3First,
        currentRound: 1,
        surgeRound: 10,
        botSlot: 1,
        botEnergy: 35,
        opponentEnergy: 22,
        personality: 'shark',
      })
    ).toBe(23);

    // Case 3: Huge early stack (oppEnergy > 25, small lead < 18) -> strong disciplined block (78%-94%)
    const earlyBlock = computeBotBid({
      board: winBoard,
      auctionOrder: orderWith3First,
      currentRound: 1,
      surgeRound: 10,
      botSlot: 1,
      botEnergy: 65,
      opponentEnergy: 60,
      personality: 'shark',
      rng: () => 0.5,
    });
    expect(earlyBlock).toBeGreaterThanOrEqual(46);
    expect(earlyBlock).toBeLessThanOrEqual(60);

    // Case 4: Shark behind in energy blocking opponent match point -> commits 86%-100% of stack
    const underdogBlock = computeBotBid({
      board: winBoard,
      auctionOrder: orderWith3First,
      currentRound: 1,
      surgeRound: 10,
      botSlot: 1,
      botEnergy: 20,
      opponentEnergy: 35,
      personality: 'shark',
      rng: () => 0.5,
    });
    expect(underdogBlock).toBeGreaterThanOrEqual(17);
    expect(underdogBlock).toBeLessThanOrEqual(20);

    // Bluffer & Steady blocking opponent match point
    for (const p of ['bluffer', 'steady'] as const) {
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
  });

  test('endgame tile-count mode clinches cleanly, skips decided tiles, and contests final deciders', () => {
    // Build a board with NO open 4-in-a-row lines (every line blocked by ties/opponents)
    // and only 2 open tiles left (indices 23 and 24).
    const lockedBoard = createEmptyBoard();
    for (let i = 0; i < 23; i++) {
      lockedBoard[i] = 3; // tie-locked blocks every 4-in-a-row line
    }
    // Give bot (slot 2) 4 tiles, opp (slot 1) 0 tiles -> tileDiff = +4 > 2 open tiles -> clinched!
    lockedBoard[0] = 2;
    lockedBoard[4] = 2;
    lockedBoard[12] = 2;
    lockedBoard[20] = 2;

    const order = Array.from({ length: 25 }, (_, i) => i);

    expect(
      computeBotBid({
        board: lockedBoard,
        auctionOrder: order,
        currentRound: 24,
        surgeRound: 5,
        botSlot: 2,
        botEnergy: 20,
        opponentEnergy: 20,
        personality: 'shark',
      })
    ).toBe(0);

    // Last tile (index 24 only open): tileDiff = -2 (decided loss) -> bid 0
    const lostEndBoard = [...lockedBoard];
    lostEndBoard[23] = 3;
    lostEndBoard[0] = 1;
    lostEndBoard[4] = 1;
    lostEndBoard[12] = 1;
    lostEndBoard[20] = 1;
    lostEndBoard[1] = 2;
    lostEndBoard[2] = 2;
    expect(
      computeBotBid({
        board: lostEndBoard,
        auctionOrder: order,
        currentRound: 25,
        surgeRound: 5,
        botSlot: 2,
        botEnergy: 20,
        opponentEnergy: 20,
        personality: 'shark',
      })
    ).toBe(0);

    // Last tile (index 24 only open): tied on tiles -> bid maxUsefulBid!
    const tiedEndBoard = [...lostEndBoard];
    tiedEndBoard[0] = 2;
    tiedEndBoard[4] = 2;
    // Now slot 2 has 4 tiles (0,1,2,4) and slot 1 has 2 tiles... let's make exact tie (2 vs 2)
    tiedEndBoard[1] = 3;
    tiedEndBoard[2] = 3;
    expect(
      computeBotBid({
        board: tiedEndBoard,
        auctionOrder: order,
        currentRound: 25,
        surgeRound: 5,
        botSlot: 2,
        botEnergy: 25,
        opponentEnergy: 18,
        personality: 'shark',
      })
    ).toBe(19);

    // 2 open tiles left, no open 4-lines, tied on tiles -> budgets across remaining 2 tiles
    const twoLeftTiedBoard = [...lockedBoard];
    twoLeftTiedBoard[0] = 1;
    twoLeftTiedBoard[4] = 1;
    twoLeftTiedBoard[12] = 2;
    twoLeftTiedBoard[20] = 2;
    const twoLeftBid = computeBotBid({
      board: twoLeftTiedBoard,
      auctionOrder: order,
      currentRound: 24,
      surgeRound: 5,
      botSlot: 2,
      botEnergy: 20,
      opponentEnergy: 20,
      personality: 'shark',
      rng: () => 0.5,
    });
    expect(twoLeftBid).toBeGreaterThanOrEqual(0);
    expect(twoLeftBid).toBeLessThanOrEqual(20);

    // Endgame with 4 open tiles left & a 3-in-a-row urgency tile -> capped smartly
    const lateBoard = createEmptyBoard();
    for (let i = 0; i < 21; i++) lateBoard[i] = 3;
    lateBoard[18] = 2;
    lateBoard[19] = 2;
    // Open tiles: 21, 22, 23, 24; tile 21 is a regular tile, tile 22 continues
    const lateBid = computeBotBid({
      board: lateBoard,
      auctionOrder: order,
      currentRound: 22,
      surgeRound: 5,
      botSlot: 2,
      botEnergy: 30,
      opponentEnergy: 30,
      personality: 'shark',
      rng: () => 0.5,
    });
    expect(lateBid).toBeGreaterThanOrEqual(0);
    expect(lateBid).toBeLessThanOrEqual(30);
  });

  test('habit counterplay (anti-snipe & heavy counter-bait), lookahead conservation, and cheeky snipe', () => {
    const s = createInitialMatchState(808);

    // 1. Anti-snipe: facing a sniper history (bids 2-3), Shark refuses 0-pass and surgically beats them (>= 4)
    const sniperHistory = [
      makeRound(4, 3, 1),
      makeRound(3, 2, 0),
      makeRound(2, 3, 0),
      makeRound(1, 2, 4),
    ];
    const antiSnipeBid = computeBotBid({
      board: createEmptyBoard(),
      auctionOrder: s.auctionOrder,
      currentRound: 1,
      surgeRound: 9,
      botSlot: 2,
      botEnergy: 70,
      opponentEnergy: 70,
      personality: 'shark',
      history: sniperHistory,
      rng: () => 0.2,
    });
    expect(antiSnipeBid).toBeGreaterThanOrEqual(4);
    expect(antiSnipeBid).toBeLessThanOrEqual(6);

    // 2. Heavy overbidder counter-bait: Bluffer and Shark spring 0-Energy traps on low/mid tiles,
    //    but still contest high-importance (26..31) tiles instead of blindly trapping
    const heavyHistory = [
      makeRound(4, 22, 4),
      makeRound(3, 19, 8),
      makeRound(2, 20, 6),
      makeRound(1, 18, 9),
    ];
    expect(
      computeBotBid({
        board: createEmptyBoard(),
        auctionOrder: s.auctionOrder,
        currentRound: 1,
        surgeRound: 9,
        botSlot: 2,
        botEnergy: 70,
        opponentEnergy: 40,
        personality: 'bluffer',
        history: heavyHistory,
        rng: () => 0.2,
      })
    ).toBe(0);

    expect(
      computeBotBid({
        board: createEmptyBoard(),
        auctionOrder: s.auctionOrder,
        currentRound: 1,
        surgeRound: 9,
        botSlot: 2,
        botEnergy: 70,
        opponentEnergy: 40,
        personality: 'shark',
        history: heavyHistory,
        rng: () => 0.2,
      })
    ).toBe(0);

    // Tile 6 with ally at 7 gives importance = 23 + 8 = 31? Let's place ally at 11 -> importance = 27 (26..31)
    const heavyMidBoard = createEmptyBoard();
    heavyMidBoard[11] = 2;
    const heavyHighMidBid = computeBotBid({
      board: heavyMidBoard,
      auctionOrder: [6, 24, ...s.auctionOrder.filter((x) => x !== 6 && x !== 24)],
      currentRound: 1,
      surgeRound: 10,
      botSlot: 2,
      botEnergy: 95,
      opponentEnergy: 20,
      personality: 'shark',
      history: heavyHistory,
      rng: () => 0.2,
    });
    expect(heavyHighMidBid).toBeGreaterThanOrEqual(1);

    // 3. Upcoming match-point conservation: Shark conserves when next tile is a 4-in-a-row
    const mpNextBoard = createEmptyBoard();
    mpNextBoard[0] = 1;
    mpNextBoard[1] = 1;
    mpNextBoard[2] = 1;
    // Round 1 is corner 24 (unimportant), Round 2 is tile 3 (opp match point!)
    const mpOrder = [24, 3, ...s.auctionOrder.filter((x) => x !== 24 && x !== 3)];
    const conservePass = computeBotBid({
      board: mpNextBoard,
      auctionOrder: mpOrder,
      currentRound: 1,
      surgeRound: 10,
      botSlot: 2,
      botEnergy: 60,
      opponentEnergy: 60,
      personality: 'shark',
      rng: () => 0.2,
    });
    expect(conservePass).toBe(0);

    const conserveBid = computeBotBid({
      board: mpNextBoard,
      auctionOrder: mpOrder,
      currentRound: 1,
      surgeRound: 10,
      botSlot: 2,
      botEnergy: 60,
      opponentEnergy: 60,
      personality: 'shark',
      rng: () => 0.8,
    });
    expect(conserveBid).toBeGreaterThanOrEqual(0);
    expect(conserveBid).toBeLessThanOrEqual(12);

    // 4. Relative energy lead boosts aggression vs deficit tightens bids
    const aheadBid = computeBotBid({
      board: createEmptyBoard(),
      auctionOrder: s.auctionOrder,
      currentRound: 1,
      surgeRound: 9,
      botSlot: 2,
      botEnergy: 90,
      opponentEnergy: 40,
      personality: 'shark',
      rng: () => 0.6,
    });
    const behindBid = computeBotBid({
      board: createEmptyBoard(),
      auctionOrder: s.auctionOrder,
      currentRound: 1,
      surgeRound: 9,
      botSlot: 2,
      botEnergy: 90,
      opponentEnergy: 120,
      personality: 'shark',
      rng: () => 0.6,
    });
    expect(aheadBid).toBeGreaterThan(behindBid);

    // 5. Cheeky 1-Energy snipe on low-importance non-surge tile vs balanced opponent
    const cheekySnipe = computeBotBid({
      board: createEmptyBoard(),
      auctionOrder: [0, 24, ...s.auctionOrder.filter((x) => x !== 0 && x !== 24)],
      currentRound: 1,
      surgeRound: 10,
      botSlot: 2,
      botEnergy: 80,
      opponentEnergy: 80,
      personality: 'bluffer',
      rng: () => 0.08,
    });
    // rng 0.08 < passChance 0.22 triggers 0; test rng 0.11 with higher importance?
    // When tile is inner cell (importance >= 14), passChance is 0.06 so rng 0.09 skips pass and hits 1-snipe (< 0.12)
    expect(cheekySnipe).toBe(0);

    // Cheeky 1-Energy snipe when winBid > maxWilling (behind in energy on a non-critical tile)
    const snipeBoard = createEmptyBoard();
    snipeBoard[1] = 2;
    const oneSnipe = computeBotBid({
      board: snipeBoard,
      auctionOrder: [0, 24, ...s.auctionOrder.filter((x) => x !== 0 && x !== 24)],
      currentRound: 1,
      surgeRound: 10,
      botSlot: 2,
      botEnergy: 45,
      opponentEnergy: 100,
      personality: 'shark',
      rng: () => 0.09,
    });
    expect(oneSnipe).toBe(1);

    // 6. Surge cap keeps Mystery Square bid economically sane
    const surgeBid = computeBotBid({
      board: createEmptyBoard(),
      auctionOrder: s.auctionOrder,
      currentRound: 4,
      surgeRound: 4,
      botSlot: 2,
      botEnergy: 100,
      opponentEnergy: 100,
      personality: 'shark',
      rng: () => 0.9,
    });
    expect(surgeBid).toBeGreaterThanOrEqual(1);
    expect(surgeBid).toBeLessThanOrEqual(31);
  });

  test('120 full bot-vs-bot matches finish cleanly and Shark decisively outperforms Steady', () => {
    const personalities: BotPersonality[] = ['steady', 'bluffer', 'shark'];
    let sharkWins = 0;
    let steadyWins = 0;

    for (let i = 0; i < 120; i++) {
      const seed = 10000 + i * 37;
      const rng = mulberry32(seed + 5);
      let state = createInitialMatchState(seed);
      const isBenchmarkPair = i < 60;
      const p1Type: BotPersonality = isBenchmarkPair
        ? i % 2 === 0
          ? 'shark'
          : 'steady'
        : personalities[i % 3];
      const p2Type: BotPersonality = isBenchmarkPair
        ? i % 2 === 0
          ? 'steady'
          : 'shark'
        : personalities[(i + 1) % 3];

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
          history: state.history,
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
          history: state.history,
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

      if (isBenchmarkPair && state.winnerSlot !== null) {
        const winnerType = state.winnerSlot === 1 ? p1Type : p2Type;
        if (winnerType === 'shark') sharkWins++;
        else steadyWins++;
      }
    }

    // Upgraded Shark should clearly beat Beginner Steady across 60 mirrored seeds
    expect(sharkWins).toBeGreaterThan(steadyWins);
  });

  test('anti-exploit benchmark: upgraded Shark beats naive cheap-sniper spam strategy', () => {
    let sharkWins = 0;
    let sniperWins = 0;

    for (let i = 0; i < 60; i++) {
      const seed = 55000 + i * 41;
      const rng = mulberry32(seed + 13);
      let state = createInitialMatchState(seed);

      let safety = 0;
      while (state.status === 'active' && safety < 30) {
        // Naive exploiter: bids 2-3 on normal tiles, dumps 30 on immediate 4-in-a-row
        const tileIdx = state.auctionOrder[state.currentRound - 1];
        const myVal = evaluateTileValue(state.board, tileIdx, 1);
        const oppVal = evaluateTileValue(state.board, tileIdx, 2);
        const rawExploitBid =
          myVal >= 100 || oppVal >= 100
            ? Math.min(state.p1Energy, 30)
            : state.currentRound === state.surgeRound
              ? Math.min(state.p1Energy, 14)
              : Math.min(state.p1Energy, 2 + (state.currentRound % 2));

        const sharkBid = computeBotBid({
          board: state.board,
          auctionOrder: state.auctionOrder,
          currentRound: state.currentRound,
          surgeRound: state.surgeRound,
          botSlot: 2,
          botEnergy: state.p2Energy,
          opponentEnergy: state.p1Energy,
          personality: 'shark',
          history: state.history,
          rng,
        });

        state = resolveRound(state, rawExploitBid, sharkBid);
        safety++;
      }

      if (state.winnerSlot === 2) sharkWins++;
      else if (state.winnerSlot === 1) sniperWins++;
    }

    // Shark should convincingly punish cheap-sniper spam
    expect(sharkWins).toBeGreaterThan(sniperWins * 2);
  });

  test('anti-exploit benchmark: upgraded Shark beats naive heavy-overbidder strategy', () => {
    let sharkWins = 0;
    let heavyWins = 0;

    for (let i = 0; i < 60; i++) {
      const seed = 77000 + i * 29;
      const rng = mulberry32(seed + 17);
      let state = createInitialMatchState(seed);

      let safety = 0;
      while (state.status === 'active' && safety < 30) {
        // Naive heavy bully: slams 18-22 on early/mid tiles trying to steamroll a 4-in-a-row
        const heavyBid = Math.min(state.p1Energy, 18 + (state.currentRound % 4));
        const sharkBid = computeBotBid({
          board: state.board,
          auctionOrder: state.auctionOrder,
          currentRound: state.currentRound,
          surgeRound: state.surgeRound,
          botSlot: 2,
          botEnergy: state.p2Energy,
          opponentEnergy: state.p1Energy,
          personality: 'shark',
          history: state.history,
          rng,
        });

        state = resolveRound(state, heavyBid, sharkBid);
        safety++;
      }

      if (state.winnerSlot === 2) sharkWins++;
      else if (state.winnerSlot === 1) heavyWins++;
    }

    expect(sharkWins).toBeGreaterThan(heavyWins * 2);
  });

  test('anti-hoarder punish mode, 4-in-a-row counter-bait, and 60-game regression vs 0-Energy hoarder', () => {
    const s = createInitialMatchState(909);
    const hoarderHistory = [makeRound(2, 0, 5), makeRound(1, 0, 6)];

    // 1. On normal tiles vs a 0-Energy hoarder, Shark steals squares for just 1-2 Energy
    const cheapSteal = computeBotBid({
      board: createEmptyBoard(),
      auctionOrder: s.auctionOrder,
      currentRound: 3,
      surgeRound: 10,
      botSlot: 2,
      botEnergy: 85,
      opponentEnergy: 100,
      personality: 'shark',
      history: hoarderHistory,
      rng: () => 0.1,
    });
    expect(cheapSteal).toBe(2);

    const oneSteal = computeBotBid({
      board: createEmptyBoard(),
      auctionOrder: s.auctionOrder,
      currentRound: 3,
      surgeRound: 10,
      botSlot: 2,
      botEnergy: 85,
      opponentEnergy: 100,
      personality: 'shark',
      history: hoarderHistory,
      rng: () => 0.8,
    });
    expect(oneSteal).toBe(1);

    // 2. On 3-in-a-row builder tile vs hoarder -> crisp 2-3 Energy
    const threeBuilder = createEmptyBoard();
    threeBuilder[0] = 2;
    threeBuilder[1] = 2;
    const threeSteal = computeBotBid({
      board: threeBuilder,
      auctionOrder: [2, ...s.auctionOrder.filter((x) => x !== 2)],
      currentRound: 1,
      surgeRound: 10,
      botSlot: 2,
      botEnergy: 85,
      opponentEnergy: 100,
      personality: 'shark',
      history: hoarderHistory,
      rng: () => 0.5,
    });
    expect(threeSteal).toBeGreaterThanOrEqual(2);
    expect(threeSteal).toBeLessThanOrEqual(3);

    // 3. On Mystery Square vs hoarder -> crisp 3-5 Energy
    const surgeSteal = computeBotBid({
      board: createEmptyBoard(),
      auctionOrder: s.auctionOrder,
      currentRound: 4,
      surgeRound: 4,
      botSlot: 2,
      botEnergy: 85,
      opponentEnergy: 100,
      personality: 'shark',
      history: hoarderHistory,
      rng: () => 0.5,
    });
    expect(surgeSteal).toBeGreaterThanOrEqual(3);
    expect(surgeSteal).toBeLessThanOrEqual(5);

    // 4. On 4-in-a-row match point vs a hoarder with more Energy while leading the board:
    //    Shark sets a 0-Energy trap (70%) or cheap 25% probe (30%) instead of burning its tank
    const winBoard = createEmptyBoard();
    winBoard[0] = 2;
    winBoard[1] = 2;
    winBoard[2] = 2;
    const orderWith3First = [3, ...s.auctionOrder.filter((x) => x !== 3)];

    expect(
      computeBotBid({
        board: winBoard,
        auctionOrder: orderWith3First,
        currentRound: 1,
        surgeRound: 10,
        botSlot: 2,
        botEnergy: 80,
        opponentEnergy: 100,
        personality: 'shark',
        history: hoarderHistory,
        rng: () => 0.2,
      })
    ).toBe(0);

    const probeBid = computeBotBid({
      board: winBoard,
      auctionOrder: orderWith3First,
      currentRound: 1,
      surgeRound: 10,
      botSlot: 2,
      botEnergy: 80,
      opponentEnergy: 100,
      personality: 'shark',
      history: hoarderHistory,
      rng: () => 0.9,
    });
    expect(probeBid).toBe(20);

    // 5. Full 60-game regression: Shark crushes "0-Energy Hoard + Block 4-in-a-Row" exploit
    let sharkWins = 0;
    let hoarderWins = 0;
    for (let i = 0; i < 60; i++) {
      const seed = 88000 + i * 31;
      const rng = mulberry32(seed + 19);
      let state = createInitialMatchState(seed);

      let safety = 0;
      while (state.status === 'active' && safety < 30) {
        const ti = state.auctionOrder[state.currentRound - 1];
        const mv = evaluateTileValue(state.board, ti, 1);
        const ov = evaluateTileValue(state.board, ti, 2);
        const hoarderBid =
          state.p2Energy <= 0
            ? Math.min(state.p1Energy, 1)
            : mv >= 100 || ov >= 100
              ? Math.min(state.p1Energy, state.p2Energy + 1)
              : 0;

        const sharkBid = computeBotBid({
          board: state.board,
          auctionOrder: state.auctionOrder,
          currentRound: state.currentRound,
          surgeRound: state.surgeRound,
          botSlot: 2,
          botEnergy: state.p2Energy,
          opponentEnergy: state.p1Energy,
          personality: 'shark',
          history: state.history,
          rng,
        });

        state = resolveRound(state, hoarderBid, sharkBid);
        safety++;
      }

      if (state.winnerSlot === 2) sharkWins++;
      else if (state.winnerSlot === 1) hoarderWins++;
    }

    expect(sharkWins).toBeGreaterThanOrEqual(55);
    expect(hoarderWins).toBeLessThanOrEqual(5);

    // 6. Full 60-game regression: Shark also crushes "Constant 1-Energy + Block 4-in-a-Row" exploit
    let sharkVsOneWins = 0;
    let oneSpamWins = 0;
    for (let i = 0; i < 60; i++) {
      const seed = 91000 + i * 37;
      const rng = mulberry32(seed + 23);
      let state = createInitialMatchState(seed);

      let safety = 0;
      while (state.status === 'active' && safety < 30) {
        const ti = state.auctionOrder[state.currentRound - 1];
        const mv = evaluateTileValue(state.board, ti, 1);
        const ov = evaluateTileValue(state.board, ti, 2);
        const oneSpamBid =
          state.p2Energy <= 0
            ? Math.min(state.p1Energy, 1)
            : mv >= 100
              ? Math.min(state.p1Energy, state.p2Energy + 1)
              : ov >= 100
                ? Math.min(state.p1Energy, state.p2Energy)
                : Math.min(state.p1Energy, 1);

        const sharkBid = computeBotBid({
          board: state.board,
          auctionOrder: state.auctionOrder,
          currentRound: state.currentRound,
          surgeRound: state.surgeRound,
          botSlot: 2,
          botEnergy: state.p2Energy,
          opponentEnergy: state.p1Energy,
          personality: 'shark',
          history: state.history,
          rng,
        });

        state = resolveRound(state, oneSpamBid, sharkBid);
        safety++;
      }

      if (state.winnerSlot === 2) sharkVsOneWins++;
      else if (state.winnerSlot === 1) oneSpamWins++;
    }

    expect(sharkVsOneWins).toBeGreaterThanOrEqual(52);
    expect(oneSpamWins).toBeLessThanOrEqual(8);
  });
});
