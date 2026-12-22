import {
  BOARD_SIZE,
  BiggestBluff,
  CENTER_BOUNTY_BONUS,
  CENTER_TILE_INDEX,
  CLASH_PENALTY_AMOUNT,
  CellOwner,
  DailyTwist,
  ENERGY_SIPHON_AMOUNT,
  INNER_CORE_INDICES,
  MatchEngineState,
  MatchPointThreat,
  MysteryReward,
  PlayerSlot,
  RoundOutcome,
  RoundResult,
  START_ENERGY,
  SURGE_ENERGY_BONUS,
  TIGHT_TANK_ENERGY,
  TOTAL_TILES,
  WinReason,
} from './constants';
import { getDailyDateKey, mulberry32, seededShuffle } from './prng';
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
  const mod = Math.abs(Math.floor(seed)) % 5;
  if (mod === 0) return 'energy_jackpot';
  if (mod === 1) return 'bid_refund';
  if (mod === 2) return 'double_claim';
  if (mod === 3) return 'energy_siphon';
  return 'rival_shatter';
}

function getSecondMysteryRewardForSeed(seed: number): MysteryReward {
  const pool: readonly MysteryReward[] = ['bid_refund', 'double_claim', 'rival_shatter'];
  return pool[Math.abs(Math.floor(seed)) % pool.length];
}

/**
 * Picks the highest-impact rival square to lock into ✕ on a Rival Shatter Mystery:
 * 1) Any rival square inside an unblocked rival 3-in-a-row threat (breaks their win line!),
 * 2) Any rival square adjacent to the Mystery Square,
 * 3) Any owned rival square on the board.
 */
export function findBestRivalShatterTile(
  board: readonly CellOwner[],
  loserSlot: PlayerSlot,
  aroundTile: number
): number | null {
  for (const line of ALL_WIN_LINES) {
    let loserCount = 0;
    let blocked = false;
    let candidate: number | null = null;
    for (const idx of line) {
      const val = board[idx];
      if (val === loserSlot) {
        loserCount++;
        if (candidate === null) candidate = idx;
      } else if (val !== 0) {
        blocked = true;
        break;
      }
    }
    if (!blocked && loserCount === 3 && candidate !== null) {
      return candidate;
    }
  }

  const row = Math.floor(aroundTile / BOARD_SIZE);
  const col = aroundTile % BOARD_SIZE;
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
      if (board[idx] === loserSlot) return idx;
    }
  }

  for (let i = 0; i < board.length; i++) {
    if (board[i] === loserSlot) return i;
  }
  return null;
}

const DAILY_TWISTS: Record<number, DailyTwist> = {
  1: {
    id: 'shadow',
    emoji: '🕶️',
    title: 'Shadow Monday',
    shortLabel: '🕶️ Shadow Twist',
    description: 'Rival’s exact Energy & bids stay hidden until Match Over.',
    startEnergy: START_ENERGY,
    isShadow: true,
    doubleMystery: false,
    clashPenalty: 0,
    centerBounty: 0,
  },
  2: {
    id: 'tight_tank',
    emoji: '⚡',
    title: 'Tight Tank (65⚡)',
    shortLabel: '⚡ 65⚡ Tight Tank',
    description: 'Both players start with only 65⚡ Energy — every single bid hurts!',
    startEnergy: TIGHT_TANK_ENERGY,
    isShadow: false,
    doubleMystery: false,
    clashPenalty: 0,
    centerBounty: 0,
  },
  3: {
    id: 'double_mystery',
    emoji: '❓',
    title: 'Double Mystery',
    shortLabel: '❓❓ 2 Mysteries',
    description: 'Two hidden Mystery Squares wait on today’s 5×5 board!',
    startEnergy: START_ENERGY,
    isShadow: false,
    doubleMystery: true,
    clashPenalty: 0,
    centerBounty: 0,
  },
  4: {
    id: 'clash_tax',
    emoji: '💣',
    title: 'High-Stakes Clash',
    shortLabel: '💣 Clash -5⚡ Tax',
    description: 'Exact bid ties lock the square AND burn 5⚡ extra from both players.',
    startEnergy: START_ENERGY,
    isShadow: false,
    doubleMystery: false,
    clashPenalty: CLASH_PENALTY_AMOUNT,
    centerBounty: 0,
  },
  5: {
    id: 'center_bounty',
    emoji: '🔥',
    title: 'Center Bounty (C3)',
    shortLabel: '🔥 C3 = +15⚡',
    description: 'Winning the exact center square C3 grants +15⚡ Energy instantly!',
    startEnergy: START_ENERGY,
    isShadow: false,
    doubleMystery: false,
    clashPenalty: 0,
    centerBounty: CENTER_BOUNTY_BONUS,
  },
};

const WEEKEND_CLASSIC_TWIST: DailyTwist = {
  id: 'classic',
  emoji: '🏆',
  title: 'Weekend Championship',
  shortLabel: '🏆 Classic 100⚡',
  description: 'Pure 100⚡ Classic rules for the weekend global leaderboard.',
  startEnergy: START_ENERGY,
  isShadow: false,
  doubleMystery: false,
  clashPenalty: 0,
  centerBounty: 0,
};

/**
 * Deterministic UTC day-of-week Daily Twist so every player worldwide gets the exact same twist.
 */
export function getDailyTwist(dateKey: string = getDailyDateKey()): DailyTwist {
  const parts = dateKey.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
    return WEEKEND_CLASSIC_TWIST;
  }
  const weekday = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2])).getUTCDay();
  return DAILY_TWISTS[weekday] ?? WEEKEND_CLASSIC_TWIST;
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

export interface MatchRuleOptions {
  startEnergy?: number;
  doubleMystery?: boolean;
  clashPenalty?: number;
  centerBounty?: number;
}

export function createInitialMatchState(
  seed: number,
  options?: MatchRuleOptions
): MatchEngineState {
  const setup = generateMatchSetup(seed);
  const startEnergy = options?.startEnergy ?? START_ENERGY;
  const secondSurgeRound = options?.doubleMystery
    ? 11 + (Math.abs(Math.floor(seed)) % 7)
    : null;
  const secondSurgeTileIndex =
    secondSurgeRound !== null ? setup.auctionOrder[secondSurgeRound - 1] : null;
  const secondMysteryReward = options?.doubleMystery
    ? getSecondMysteryRewardForSeed(seed)
    : null;

  return {
    seed,
    auctionOrder: setup.auctionOrder,
    surgeRound: setup.surgeRound,
    surgeTileIndex: setup.surgeTileIndex,
    mysteryReward: getMysteryRewardForSeed(seed),
    secondSurgeRound,
    secondSurgeTileIndex,
    secondMysteryReward,
    clashPenalty: options?.clashPenalty ?? 0,
    centerBounty: options?.centerBounty ?? 0,
    board: createEmptyBoard(),
    p1Energy: startEnergy,
    p2Energy: startEnergy,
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

  const isPrimarySurge = state.currentRound === state.surgeRound;
  const isSecondSurge =
    state.secondSurgeRound != null && state.currentRound === state.secondSurgeRound;
  const surgeWon = (isPrimarySurge || isSecondSurge) && outcome !== 3;
  let appliedMysteryReward: MysteryReward | null = null;
  let bonusTileCoord: string | null = null;
  let siphonAmount: number | null = null;

  if (surgeWon) {
    const activeReward: MysteryReward = isPrimarySurge
      ? state.mysteryReward
      : (state.secondMysteryReward ?? 'bid_refund');
    appliedMysteryReward = activeReward;

    if (activeReward === 'energy_jackpot') {
      if (outcome === 1) nextP1Energy += SURGE_ENERGY_BONUS;
      else nextP2Energy += SURGE_ENERGY_BONUS;
    } else if (activeReward === 'bid_refund') {
      if (outcome === 1) nextP1Energy += p1Bid;
      else nextP2Energy += p2Bid;
    } else if (activeReward === 'energy_siphon') {
      const loserEnergy = outcome === 1 ? nextP2Energy : nextP1Energy;
      const stolen = Math.min(ENERGY_SIPHON_AMOUNT, loserEnergy);
      if (stolen > 0) {
        siphonAmount = stolen;
        if (outcome === 1) {
          nextP2Energy -= stolen;
          nextP1Energy += stolen;
        } else {
          nextP1Energy -= stolen;
          nextP2Energy += stolen;
        }
      } else {
        // Fallback if rival is already at 0 Energy: award Energy Jackpot
        appliedMysteryReward = 'energy_jackpot';
        if (outcome === 1) nextP1Energy += SURGE_ENERGY_BONUS;
        else nextP2Energy += SURGE_ENERGY_BONUS;
      }
    } else if (activeReward === 'rival_shatter') {
      const loserSlot: PlayerSlot = outcome === 1 ? 2 : 1;
      const shatterIdx = findBestRivalShatterTile(nextBoard, loserSlot, tileIndex);
      if (shatterIdx !== null) {
        nextBoard[shatterIdx] = 3;
        bonusTileCoord = indexToCoord(shatterIdx);
      } else {
        // Fallback if rival owns 0 squares yet: award Energy Jackpot
        appliedMysteryReward = 'energy_jackpot';
        if (outcome === 1) nextP1Energy += SURGE_ENERGY_BONUS;
        else nextP2Energy += SURGE_ENERGY_BONUS;
      }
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

  // Daily Twist: High-Stakes Clash (-5 Energy extra on exact non-zero bid ties)
  let clashPenaltyApplied = 0;
  const clashPenalty = state.clashPenalty ?? 0;
  if (outcome === 3 && p1Bid > 0 && clashPenalty > 0) {
    nextP1Energy = Math.max(0, nextP1Energy - clashPenalty);
    nextP2Energy = Math.max(0, nextP2Energy - clashPenalty);
    clashPenaltyApplied = clashPenalty;
  }

  // Daily Twist: Center Bounty (winning C3 awards +15 Energy instantly)
  let centerBountyWon = false;
  const centerBounty = state.centerBounty ?? 0;
  if (outcome !== 3 && tileIndex === CENTER_TILE_INDEX && centerBounty > 0) {
    centerBountyWon = true;
    if (outcome === 1) nextP1Energy += centerBounty;
    else nextP2Energy += centerBounty;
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
    siphonAmount,
    ...(centerBountyWon ? { centerBountyWon: true } : {}),
    ...(clashPenaltyApplied > 0 ? { clashPenaltyApplied } : {}),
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
