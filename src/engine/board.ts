import {
  BOARD_SIZE,
  BiggestBluff,
  CellOwner,
  INNER_CORE_INDICES,
  MatchEngineState,
  MatchPointThreat,
  MysteryReward,
  PlayerSlot,
  RoundOutcome,
  RoundResult,
  START_ENERGY,
  SURGE_ENERGY_BONUS,
  TOTAL_TILES,
  WinReason,
} from './constants';
import { mulberry32, seededShuffle } from './prng';
import { classifyRoundTag } from './scoring';

/**
 * Precomputed 28 four-in-a-row winning lines on a 5x5 grid:
 * - 10 horizontal (2 per row * 5 rows)
 * - 10 vertical   (2 per col * 5 cols)
 * - 4 main diagonals (\)
 * - 4 anti diagonals (/)
 */
export const ALL_WIN_LINES: readonly (readonly number[])[] = (() => {
  const lines: number[][] = [];

  // Horizontal
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c <= BOARD_SIZE - 4; c++) {
      lines.push([
        r * BOARD_SIZE + c,
        r * BOARD_SIZE + (c + 1),
        r * BOARD_SIZE + (c + 2),
        r * BOARD_SIZE + (c + 3),
      ]);
    }
  }

  // Vertical
  for (let c = 0; c < BOARD_SIZE; c++) {
    for (let r = 0; r <= BOARD_SIZE - 4; r++) {
      lines.push([
        r * BOARD_SIZE + c,
        (r + 1) * BOARD_SIZE + c,
        (r + 2) * BOARD_SIZE + c,
        (r + 3) * BOARD_SIZE + c,
      ]);
    }
  }

  // Main diagonals (\)
  for (let r = 0; r <= BOARD_SIZE - 4; r++) {
    for (let c = 0; c <= BOARD_SIZE - 4; c++) {
      lines.push([
        r * BOARD_SIZE + c,
        (r + 1) * BOARD_SIZE + (c + 1),
        (r + 2) * BOARD_SIZE + (c + 2),
        (r + 3) * BOARD_SIZE + (c + 3),
      ]);
    }
  }

  // Anti diagonals (/)
  for (let r = 0; r <= BOARD_SIZE - 4; r++) {
    for (let c = 3; c < BOARD_SIZE; c++) {
      lines.push([
        r * BOARD_SIZE + c,
        (r + 1) * BOARD_SIZE + (c - 1),
        (r + 2) * BOARD_SIZE + (c - 2),
        (r + 3) * BOARD_SIZE + (c - 3),
      ]);
    }
  }

  return lines;
})();

export function createEmptyBoard(): CellOwner[] {
  return new Array<CellOwner>(TOTAL_TILES).fill(0);
}

export function indexToCoord(index: number): string {
  const row = Math.floor(index / BOARD_SIZE);
  const col = index % BOARD_SIZE;
  return `${String.fromCharCode(65 + col)}${row + 1}`;
}

export function getMysteryRewardForSeed(seed: number): MysteryReward {
  const mod = Math.abs(Math.floor(seed)) % 3;
  if (mod === 0) return 'energy_jackpot';
  if (mod === 1) return 'bid_refund';
  return 'double_claim';
}

export function findAdjacentOpenTile(
  board: readonly CellOwner[],
  tileIndex: number
): number | null {
  const row = Math.floor(tileIndex / BOARD_SIZE);
  const col = tileIndex % BOARD_SIZE;
  const offsets: readonly (readonly [number, number])[] = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
    [-1, -1],
    [-1, 1],
    [1, -1],
    [1, 1],
  ];

  for (const [dr, dc] of offsets) {
    const nr = row + dr;
    const nc = col + dc;
    if (nr >= 0 && nr < BOARD_SIZE && nc >= 0 && nc < BOARD_SIZE) {
      const idx = nr * BOARD_SIZE + nc;
      if (board[idx] === 0) return idx;
    }
  }
  return null;
}

export function getMatchPointThreat(
  board: readonly CellOwner[],
  tileIndex: number | null,
  mySlot: PlayerSlot
): MatchPointThreat {
  if (tileIndex === null || tileIndex < 0 || tileIndex >= TOTAL_TILES) return null;
  if (board[tileIndex] !== 0) return null;

  const oppSlot: PlayerSlot = mySlot === 1 ? 2 : 1;
  const testMine = [...board];
  testMine[tileIndex] = mySlot;
  const iCanWin = findFourInARow(testMine, mySlot) !== null;

  const testOpp = [...board];
  testOpp[tileIndex] = oppSlot;
  const oppCanWin = findFourInARow(testOpp, oppSlot) !== null;

  if (iCanWin && oppCanWin) return 'both';
  if (iCanWin) return 'mine';
  if (oppCanWin) return 'opponent';
  return null;
}

export interface MatchSetup {
  auctionOrder: number[];
  surgeRound: number; // 1-indexed (4..10)
  surgeTileIndex: number;
}

/**
 * Generates a balanced auction order:
 * First 5 rounds are guaranteed inside the inner 3x3 core so action starts immediately.
 * One +20 Energy Surge Tile appears between Rounds 4 and 10.
 */
export function generateMatchSetup(seed: number): MatchSetup {
  const rng = mulberry32(seed);
  const innerSet = new Set<number>(INNER_CORE_INDICES);
  const outer: number[] = [];
  for (let i = 0; i < TOTAL_TILES; i++) {
    if (!innerSet.has(i)) outer.push(i);
  }

  const shuffledInner = seededShuffle(INNER_CORE_INDICES, rng);
  const firstFive = shuffledInner.slice(0, 5);
  const remaining = seededShuffle([...shuffledInner.slice(5), ...outer], rng);
  const auctionOrder = [...firstFive, ...remaining];

  // Rounds 4..10 (1-indexed)
  const surgeRound = 4 + Math.floor(rng() * 7);
  const surgeTileIndex = auctionOrder[surgeRound - 1];

  return { auctionOrder, surgeRound, surgeTileIndex };
}

export function createInitialMatchState(seed: number): MatchEngineState {
  const setup = generateMatchSetup(seed);
  return {
    seed,
    auctionOrder: setup.auctionOrder,
    surgeRound: setup.surgeRound,
    surgeTileIndex: setup.surgeTileIndex,
    mysteryReward: getMysteryRewardForSeed(seed),
    board: createEmptyBoard(),
    p1Energy: START_ENERGY,
    p2Energy: START_ENERGY,
    currentRound: 1,
    status: 'active',
    winnerSlot: null,
    winReason: null,
    winLine: null,
    history: [],
    lastRoundResult: null,
    biggestBluff: null,
  };
}

export function getNextOpenTileIndex(
  board: readonly CellOwner[],
  auctionOrder: readonly number[],
  currentRound: number
): number | null {
  for (let r = currentRound; r < auctionOrder.length; r++) {
    const idx = auctionOrder[r];
    if (board[idx] === 0) return idx;
  }
  return null;
}

export function findFourInARow(
  board: readonly CellOwner[],
  playerSlot: PlayerSlot
): number[] | null {
  for (const line of ALL_WIN_LINES) {
    if (
      board[line[0]] === playerSlot &&
      board[line[1]] === playerSlot &&
      board[line[2]] === playerSlot &&
      board[line[3]] === playerSlot
    ) {
      return [...line];
    }
  }
  return null;
}

export function countTiles(board: readonly CellOwner[], playerSlot: PlayerSlot): number {
  let count = 0;
  for (let i = 0; i < board.length; i++) {
    if (board[i] === playerSlot) count++;
  }
  return count;
}

export function clampBid(rawBid: number, availableEnergy: number): number {
  if (!Number.isFinite(rawBid)) return 0;
  return Math.max(0, Math.min(availableEnergy, Math.floor(rawBid)));
}

/**
 * Pure, deterministic round resolver.
 * Returns a brand-new MatchEngineState without mutating the input state.
 */
export function resolveRound(
  state: MatchEngineState,
  rawP1Bid: number,
  rawP2Bid: number
): MatchEngineState {
  if (state.status !== 'active' || state.currentRound > TOTAL_TILES) {
    return state;
  }

  const p1Bid = clampBid(rawP1Bid, state.p1Energy);
  const p2Bid = clampBid(rawP2Bid, state.p2Energy);

  let nextP1Energy = state.p1Energy - p1Bid;
  let nextP2Energy = state.p2Energy - p2Bid;

  const tileIndex = state.auctionOrder[state.currentRound - 1];
  const coord = indexToCoord(tileIndex);

  let outcome: RoundOutcome = 3;
  if (p1Bid > p2Bid) outcome = 1;
  else if (p2Bid > p1Bid) outcome = 2;

  const nextBoard = [...state.board];
  nextBoard[tileIndex] = outcome;

  const isSurgeRound = state.currentRound === state.surgeRound;
  const surgeWon = isSurgeRound && outcome !== 3;
  let appliedMysteryReward: MysteryReward | null = null;
  let bonusTileCoord: string | null = null;

  if (surgeWon) {
    appliedMysteryReward = state.mysteryReward;
    if (state.mysteryReward === 'energy_jackpot') {
      if (outcome === 1) nextP1Energy += SURGE_ENERGY_BONUS;
      else nextP2Energy += SURGE_ENERGY_BONUS;
    } else if (state.mysteryReward === 'bid_refund') {
      if (outcome === 1) nextP1Energy += p1Bid;
      else nextP2Energy += p2Bid;
    } else {
      const bonusIdx = findAdjacentOpenTile(nextBoard, tileIndex);
      if (bonusIdx !== null) {
        nextBoard[bonusIdx] = outcome;
        bonusTileCoord = indexToCoord(bonusIdx);
      } else {
        // Fallback if surrounded: award Energy Jackpot so Mystery Square always feels rewarding
        appliedMysteryReward = 'energy_jackpot';
        if (outcome === 1) nextP1Energy += SURGE_ENERGY_BONUS;
        else nextP2Energy += SURGE_ENERGY_BONUS;
      }
    }
  }

  const tag = classifyRoundTag(p1Bid, p2Bid, outcome, surgeWon);

  let baitVictim: PlayerSlot | undefined;
  let nextBiggestBluff: BiggestBluff | null = state.biggestBluff;

  if (p1Bid === 0 && p2Bid > 0) {
    baitVictim = 2;
    if (!nextBiggestBluff || p2Bid > nextBiggestBluff.wastedEnergy) {
      nextBiggestBluff = {
        round: state.currentRound,
        coord,
        victimSlot: 2,
        winnerSlot: 1,
        wastedEnergy: p2Bid,
      };
    }
  } else if (p2Bid === 0 && p1Bid > 0) {
    baitVictim = 1;
    if (!nextBiggestBluff || p1Bid > nextBiggestBluff.wastedEnergy) {
      nextBiggestBluff = {
        round: state.currentRound,
        coord,
        victimSlot: 1,
        winnerSlot: 2,
        wastedEnergy: p1Bid,
      };
    }
  }

  const roundResult: RoundResult = {
    round: state.currentRound,
    tileIndex,
    coord,
    p1Bid,
    p2Bid,
    winner: outcome,
    tag,
    surgeWon,
    mysteryReward: appliedMysteryReward,
    bonusTileCoord,
    baitVictim,
  };

  // Find next playable round (skip any square already claimed by a Mystery Double Claim)
  let nextRound = state.currentRound + 1;
  while (nextRound <= TOTAL_TILES && nextBoard[state.auctionOrder[nextRound - 1]] !== 0) {
    nextRound += 1;
  }

  // Check instant 4-in-a-row win
  const p1Line = outcome === 1 ? findFourInARow(nextBoard, 1) : null;
  const p2Line = outcome === 2 ? findFourInARow(nextBoard, 2) : null;

  let status: 'active' | 'finished' = 'active';
  let winnerSlot: PlayerSlot | null = null;
  let winReason: WinReason | null = null;
  let winLine: number[] | null = null;

  if (p1Line) {
    status = 'finished';
    winnerSlot = 1;
    winReason = '4_in_a_row';
    winLine = p1Line;
  } else if (p2Line) {
    status = 'finished';
    winnerSlot = 2;
    winReason = '4_in_a_row';
    winLine = p2Line;
  } else if (
    nextRound > TOTAL_TILES ||
    (nextP1Energy === 0 && nextP2Energy === 0)
  ) {
    status = 'finished';
    const p1Tiles = countTiles(nextBoard, 1);
    const p2Tiles = countTiles(nextBoard, 2);
    if (p1Tiles > p2Tiles) {
      winnerSlot = 1;
      winReason = 'most_tiles';
    } else if (p2Tiles > p1Tiles) {
      winnerSlot = 2;
      winReason = 'most_tiles';
    } else if (nextP1Energy > nextP2Energy) {
      winnerSlot = 1;
      winReason = 'energy_tiebreak';
    } else if (nextP2Energy > nextP1Energy) {
      winnerSlot = 2;
      winReason = 'energy_tiebreak';
    } else {
      winnerSlot = null;
      winReason = 'draw';
    }
  }

  return {
    ...state,
    board: nextBoard,
    p1Energy: nextP1Energy,
    p2Energy: nextP2Energy,
    currentRound: status === 'finished' ? state.currentRound : nextRound,
    status,
    winnerSlot,
    winReason,
    winLine,
    history: [roundResult, ...state.history],
    lastRoundResult: roundResult,
    biggestBluff: nextBiggestBluff,
  };
}
