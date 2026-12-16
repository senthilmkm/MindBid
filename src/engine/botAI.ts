import { ALL_WIN_LINES, clampBid, findFourInARow, getNextOpenTileIndex } from './board';
import {
  BOARD_SIZE,
  BotPersonality,
  CellOwner,
  PlayerSlot,
  SURGE_ENERGY_BONUS,
  TOTAL_TILES,
} from './constants';

/**
 * Scores how strategically valuable a single tile is for `slot` on `board`.
 * Returns 100 if claiming it completes an immediate 4-in-a-row.
 */
export function evaluateTileValue(
  board: readonly CellOwner[],
  tileIndex: number,
  slot: PlayerSlot
): number {
  if (board[tileIndex] !== 0) return 0;

  const next = [...board];
  next[tileIndex] = slot;
  if (findFourInARow(next, slot)) return 100;

  let score = 0;
  for (const line of ALL_WIN_LINES) {
    if (!line.includes(tileIndex)) continue;
    let mine = 0;
    let blocked = false;
    for (const idx of line) {
      const val = next[idx];
      if (val !== 0 && val !== slot) {
        blocked = true;
        break;
      }
      if (val === slot) mine++;
    }
    if (!blocked) {
      if (mine === 3) score += 30;
      else if (mine === 2) score += 9;
      else score += 2;
    }
  }

  // Slight bonus for inner center control
  const r = Math.floor(tileIndex / BOARD_SIZE);
  const c = tileIndex % BOARD_SIZE;
  if (r >= 1 && r <= 3 && c >= 1 && c <= 3) score += 3;
  if (r === 2 && c === 2) score += 3;

  return score;
}

export interface BotBidInput {
  board: readonly CellOwner[];
  auctionOrder: readonly number[];
  currentRound: number; // 1..25
  surgeRound: number; // 1..25
  botSlot: PlayerSlot;
  botEnergy: number;
  opponentEnergy: number;
  personality: BotPersonality;
  rng?: () => number;
}

/**
 * Smart, fun, zero-cheat AI bidder with 3 distinct personalities:
 * - steady:  Balanced resource pacing, rarely bluffs wildly (great for beginners).
 * - bluffer: Loves 0-Energy baits and surprise all-in pushes (thrilling!).
 * - shark:   Sharp 4-in-a-row threat calculation, NEXT-tile lookahead & Surge valuation.
 */
export function computeBotBid(input: BotBidInput): number {
  const {
    board,
    auctionOrder,
    currentRound,
    surgeRound,
    botSlot,
    botEnergy,
    opponentEnergy,
    personality,
    rng = Math.random,
  } = input;

  if (botEnergy <= 0 || currentRound > TOTAL_TILES) return 0;

  // If opponent is completely out of Energy, 1 Energy guarantees winning the tile!
  if (opponentEnergy <= 0) return 1;

  const oppSlot: PlayerSlot = botSlot === 1 ? 2 : 1;
  const tileIndex = auctionOrder[currentRound - 1];
  const myVal = evaluateTileValue(board, tileIndex, botSlot);
  const oppVal = evaluateTileValue(board, tileIndex, oppSlot);
  const isSurge = currentRound === surgeRound;

  // Lookahead to NEXT open square (respects Mystery Double Claim skips)
  let nextVal = 0;
  let nextIsSurge = false;
  const nextIdx = getNextOpenTileIndex(board, auctionOrder, currentRound);
  if (nextIdx !== null) {
    nextVal = Math.max(
      evaluateTileValue(board, nextIdx, botSlot),
      evaluateTileValue(board, nextIdx, oppSlot)
    );
    nextIsSurge = nextIdx === auctionOrder[surgeRound - 1];
  }

  const roundsLeft = Math.max(1, TOTAL_TILES - currentRound + 1);
  const paceBudget = botEnergy / Math.max(2.5, roundsLeft * 0.45);
  const maxUsefulBid = Math.min(botEnergy, opponentEnergy + 1);

  // 1. Instant Win or Must-Block 4-in-a-Row!
  if (myVal >= 100 || oppVal >= 100) {
    const aggression =
      personality === 'shark' ? 0.82 : personality === 'bluffer' ? 0.72 : 0.62;
    const desired = Math.max(
      Math.round(paceBudget * 2.2),
      Math.round(Math.min(botEnergy, opponentEnergy + 1) * aggression)
    );
    // Shark pushes hard to win immediately when holding an energy advantage
    if (personality === 'shark' && myVal >= 100 && botEnergy > opponentEnergy) {
      return clampBid(opponentEnergy + 1, botEnergy);
    }
    return clampBid(Math.max(1, Math.min(maxUsefulBid, desired)), botEnergy);
  }

  // 2. Surge Tile (+20 Energy!) valuation
  const surgeBoost = isSurge ? SURGE_ENERGY_BONUS * 0.75 : 0;
  const importance = Math.max(myVal, oppVal * 0.94) + surgeBoost;

  // 3. Strategic 0-Energy Bait / Pass
  const passChance =
    personality === 'bluffer'
      ? nextVal >= 30 || nextIsSurge
        ? 0.62
        : importance < 18
          ? 0.44
          : 0.14
      : personality === 'shark'
        ? nextVal >= 30 && importance < 24
          ? 0.52
          : importance < 10
            ? 0.32
            : 0.06
        : importance < 10
          ? 0.25
          : 0.05;

  if (!isSurge && rng() < passChance) {
    return 0;
  }

  // 4. Core bid calculation
  const personalityMult =
    personality === 'bluffer'
      ? 0.55 + rng() * 0.95 // Wide unpredictable swings!
      : personality === 'shark'
        ? 0.85 + rng() * 0.35
        : 0.75 + rng() * 0.4;

  let rawBid = paceBudget * (0.45 + Math.min(importance, 60) / 40) * personalityMult;

  // Keep Surge Tile economically smart unless also tactically vital
  if (isSurge && myVal < 30 && oppVal < 30) {
    rawBid = Math.min(rawBid, SURGE_ENERGY_BONUS + 4);
  }

  // Occasional cheeky 1-Energy snipe attempt by Bluffer/Shark
  if (personality !== 'steady' && importance < 20 && rng() < 0.22) {
    return 1;
  }

  return clampBid(Math.max(1, Math.min(maxUsefulBid, Math.round(rawBid))), botEnergy);
}

export function personalityForElo(elo: number): BotPersonality {
  if (elo >= 1250) return 'shark';
  if (elo >= 1020) return 'bluffer';
  return 'steady';
}
