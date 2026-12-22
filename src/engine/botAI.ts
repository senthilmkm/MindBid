import { ALL_WIN_LINES, clampBid, countTiles, findFourInARow } from './board';
import {
  BOARD_SIZE,
  BotPersonality,
  CellOwner,
  PlayerSlot,
  RoundResult,
  SURGE_ENERGY_BONUS,
  TOTAL_TILES,
} from './constants';

/**
 * Scores how strategically valuable a single tile is for `slot` on `board`.
 * Returns 100 if claiming it completes an immediate 4-in-a-row.
 * Rewards double-threat forks (creating 2+ simultaneous 3-in-a-row lines).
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
  let threeInARowCount = 0;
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
      if (mine === 3) {
        score += 32;
        threeInARowCount++;
      } else if (mine === 2) {
        score += 10;
      } else {
        score += 2;
      }
    }
  }

  // Double-threat fork bonus (creates 2+ simultaneous 3-in-a-row threats)
  if (threeInARowCount >= 2) {
    score += 22;
  }

  // Slight bonus for inner center control
  const r = Math.floor(tileIndex / BOARD_SIZE);
  const c = tileIndex % BOARD_SIZE;
  if (r >= 1 && r <= 3 && c >= 1 && c <= 3) score += 3;
  if (r === 2 && c === 2) score += 3;

  // Reserve 100 strictly for an immediate game-winning 4-in-a-row
  return Math.min(89, score);
}

export type OpponentStyle = 'balanced' | 'sniper' | 'heavy' | 'hoarder';

export interface OpponentTendency {
  style: OpponentStyle;
  avgBid: number;
}

/**
 * Zero-cheat habit reader: inspects only already-resolved recent rounds
 * to detect 0-Energy hoarders, cheap-snipe spam (1-4 Energy), or heavy overbidding (16+ Energy).
 */
export function analyzeOpponentTendency(
  history: readonly RoundResult[] | undefined,
  oppSlot: PlayerSlot
): OpponentTendency {
  if (!history || history.length < 2) {
    return { style: 'balanced', avgBid: 0 };
  }

  const recent = history.slice(0, 6);
  let total = 0;
  let zeros = 0;
  let snipes = 0;
  let heavies = 0;

  for (const r of recent) {
    const bid = oppSlot === 1 ? r.p1Bid : r.p2Bid;
    total += bid;
    if (bid === 0) zeros++;
    else if (bid <= 4) snipes++;
    else if (bid >= 16) heavies++;
  }

  // Catch 0-Energy hoarding immediately after 2 consecutive 0-bids
  if (recent.length === 2) {
    return zeros === 2
      ? { style: 'hoarder', avgBid: 0 }
      : { style: 'balanced', avgBid: 0 };
  }

  const avgBid = total / recent.length;
  const threshold = Math.ceil(recent.length * 0.5);
  if (zeros >= threshold) return { style: 'hoarder', avgBid };
  if (snipes >= threshold) return { style: 'sniper', avgBid };
  if (heavies >= threshold) return { style: 'heavy', avgBid };
  return { style: 'balanced', avgBid };
}

function hasAnyOpenFourLine(board: readonly CellOwner[]): boolean {
  for (const line of ALL_WIN_LINES) {
    let p1Open = true;
    let p2Open = true;
    for (const idx of line) {
      const cell = board[idx];
      if (cell === 2 || cell === 3) p1Open = false;
      if (cell === 1 || cell === 3) p2Open = false;
    }
    if (p1Open || p2Open) return true;
  }
  return false;
}

function getUpcomingThreatSummary(
  board: readonly CellOwner[],
  auctionOrder: readonly number[],
  currentRound: number,
  surgeRound: number,
  botSlot: PlayerSlot,
  oppSlot: PlayerSlot
): { upcomingMaxVal: number; upcomingHasMatchPoint: boolean; nextIsSurge: boolean } {
  let upcomingMaxVal = 0;
  let upcomingHasMatchPoint = false;
  let nextIsSurge = false;
  const surgeTileIdx = auctionOrder[surgeRound - 1];
  let seen = 0;

  for (let r = currentRound; r < auctionOrder.length && seen < 3; r++) {
    const idx = auctionOrder[r];
    if (board[idx] !== 0) continue;
    const weight = seen === 0 ? 1 : seen === 1 ? 0.85 : 0.7;
    const val = Math.max(
      evaluateTileValue(board, idx, botSlot),
      evaluateTileValue(board, idx, oppSlot)
    );
    upcomingMaxVal = Math.max(upcomingMaxVal, Math.round(val * weight));
    if (seen < 2 && val >= 100) upcomingHasMatchPoint = true;
    if (seen < 2 && idx === surgeTileIdx) nextIsSurge = true;
    seen++;
  }

  return { upcomingMaxVal, upcomingHasMatchPoint, nextIsSurge };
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
  history?: readonly RoundResult[];
  rng?: () => number;
}

/**
 * Smart, fun, zero-cheat AI bidder with 3 distinct personalities:
 * - steady:  Balanced resource pacing for Practice beginners.
 * - bluffer: Tight tactical rival with disciplined baits and sharp reads.
 * - shark:   Ruthless 4-in-a-row defense, fork recognition, 3-tile lookahead,
 *            endgame tile-count budgeting, and zero-cheat habit counterplay.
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
    history,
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

  const openTilesLeft = Math.max(
    1,
    board.reduce<number>((acc, cell) => acc + (cell === 0 ? 1 : 0), 0)
  );
  const paceDivisor =
    personality === 'shark'
      ? Math.max(2.4, openTilesLeft * 0.72)
      : personality === 'bluffer'
        ? Math.max(2.4, openTilesLeft * 0.6)
        : Math.max(2.5, openTilesLeft * 0.45);
  const paceBudget = botEnergy / paceDivisor;
  const maxUsefulBid = Math.min(botEnergy, opponentEnergy + 1);
  const tendency = analyzeOpponentTendency(history, oppSlot);

  // 1. Instant Win or Must-Block 4-in-a-Row!
  if (myVal >= 100) {
    if (personality !== 'steady' && botEnergy > opponentEnergy) {
      return clampBid(opponentEnergy + 1, botEnergy);
    }
    // Anti-hoarder & anti-sniper counter-bait: when a passive rival has more Energy and MUST
    // block our 4-in-a-row while we already control the board, punish them with a 0-Energy trap
    // (or cheap probe) instead of burning our entire tank into their guaranteed block!
    if (
      personality !== 'steady' &&
      (tendency.style === 'hoarder' || tendency.style === 'sniper') &&
      oppVal < 100 &&
      countTiles(board, botSlot) >= countTiles(board, oppSlot) + 2
    ) {
      return rng() < 0.7 ? 0 : clampBid(Math.max(2, Math.round(botEnergy * 0.25)), botEnergy);
    }
    const desired =
      personality === 'shark'
        ? oppVal >= 100
          ? botEnergy
          : Math.round(botEnergy * (0.88 + rng() * 0.12))
        : personality === 'bluffer'
          ? Math.round(botEnergy * (0.78 + rng() * 0.17))
          : Math.max(Math.round(paceBudget * 2.2), Math.round(maxUsefulBid * 0.65));
    return clampBid(Math.max(1, Math.min(maxUsefulBid, desired)), botEnergy);
  }

  if (oppVal >= 100) {
    if (personality === 'shark') {
      if (botEnergy >= opponentEnergy) {
        if (opponentEnergy <= 25 || botEnergy - opponentEnergy >= 18) {
          // Matching opponentEnergy guarantees a win or Clash-lock block; +1 if also vital for us
          const blockBid =
            myVal >= 30 && botEnergy > opponentEnergy
              ? opponentEnergy + 1
              : opponentEnergy;
          return clampBid(blockBid, botEnergy);
        }
        return clampBid(
          Math.max(1, Math.round(opponentEnergy * (0.78 + rng() * 0.16))),
          botEnergy
        );
      }
      return clampBid(Math.max(1, Math.round(botEnergy * (0.86 + rng() * 0.14))), botEnergy);
    }
    if (personality === 'bluffer') {
      const desired = Math.round(
        Math.min(botEnergy, opponentEnergy) * (0.8 + rng() * 0.18)
      );
      return clampBid(Math.max(1, Math.min(maxUsefulBid, desired)), botEnergy);
    }
    const desired = Math.max(
      Math.round(paceBudget * 2.0),
      Math.round(maxUsefulBid * 0.62)
    );
    return clampBid(Math.max(1, Math.min(maxUsefulBid, desired)), botEnergy);
  }

  // 2. Endgame Tile-Count Mode (last 6 open tiles or no 4-in-a-row possible)
  let endgameCap: number | null = null;
  if (personality !== 'steady') {
    const anyFourLine = hasAnyOpenFourLine(board);
    if (openTilesLeft <= 6 || !anyFourLine) {
      const myTiles = countTiles(board, botSlot);
      const oppTiles = countTiles(board, oppSlot);
      const tileDiff = myTiles - oppTiles;

      if (!anyFourLine) {
        // Mathematically clinched Most Tiles -> spend 0
        if (tileDiff > openTilesLeft) return 0;
        if (openTilesLeft === 1) {
          if (Math.abs(tileDiff) >= 2) return 0;
          return clampBid(maxUsefulBid, botEnergy);
        }
      }

      const tilesNeeded = Math.max(
        1,
        Math.min(openTilesLeft, Math.ceil((openTilesLeft - tileDiff + 1) / 2))
      );
      const urgency = myVal >= 32 || oppVal >= 32 ? 1.35 : 1.05;
      endgameCap = Math.max(1, Math.round((botEnergy / tilesNeeded) * urgency));
    }
  }

  // 3. 3-tile upcoming lookahead and Mystery Square valuation
  const { upcomingMaxVal, upcomingHasMatchPoint, nextIsSurge } =
    getUpcomingThreatSummary(board, auctionOrder, currentRound, surgeRound, botSlot, oppSlot);

  const surgeBoost = isSurge ? SURGE_ENERGY_BONUS * 0.85 : 0;
  const importance = Math.max(myVal, oppVal * 0.96) + surgeBoost;

  // Beginner Practice AI (`steady`) keeps simple, approachable linear pacing
  if (personality === 'steady') {
    if (!isSurge && rng() < (importance < 10 ? 0.25 : 0.05)) {
      return 0;
    }
    let rawBid =
      paceBudget *
      (0.45 + Math.min(importance, 60) / 40) *
      (0.75 + rng() * 0.4);
    if (isSurge && myVal < 32 && oppVal < 32) {
      rawBid = Math.min(rawBid, SURGE_ENERGY_BONUS + 4);
    }
    return clampBid(Math.max(1, Math.min(maxUsefulBid, Math.round(rawBid))), botEnergy);
  }

  // Anti-hoarder punish mode: when rival repeatedly passes with 0 Energy, claim open
  // squares for just 1-2 Energy (3-5 on Mystery/3-in-a-row) to take over the board while
  // preserving almost our entire Energy tank!
  if (tendency.style === 'hoarder') {
    const punishBid = isSurge
      ? 3 + Math.floor(rng() * 3) // 3-5
      : myVal >= 32 || oppVal >= 32
        ? 2 + Math.floor(rng() * 2) // 2-3
        : 1 + (rng() < 0.35 ? 1 : 0); // 1-2
    return clampBid(Math.min(maxUsefulBid, punishBid), botEnergy);
  }

  // 4. All-Pay Auction Economic Decision Engine (`bluffer` & `shark`)
  // Estimate what it will cost to win this square vs. the max we are willing to pay.
  // Avoids the two classic all-pay mistakes: wasted half-bids and overpaying a broke rival.
  const oppPace = opponentEnergy / Math.max(2, openTilesLeft * 0.55);
  const myPace = botEnergy / Math.max(2, openTilesLeft * 0.58);

  const baseOpp =
    tendency.style === 'sniper'
      ? Math.min(oppPace * 1.15, Math.max(1, tendency.avgBid))
      : tendency.style === 'heavy'
        ? Math.min(opponentEnergy, Math.max(oppPace, tendency.avgBid * 0.9))
        : tendency.avgBid > 0
          ? tendency.avgBid * 0.55 + oppPace * 0.45
          : oppPace * 0.95;

  const oppTileMult = isSurge
    ? 1.55
    : oppVal >= 32
      ? 1.45
      : oppVal >= 16
        ? 1.1
        : 0.85;
  const estOppBid = Math.min(
    opponentEnergy,
    Math.max(1, Math.round(baseOpp * oppTileMult))
  );

  const jitter =
    personality === 'shark'
      ? Math.round((rng() - 0.35) * 2) // -1..+1
      : Math.round((rng() - 0.45) * 4); // -2..+2
  const winMargin = personality === 'shark' ? 2 : 1;
  const winBid = Math.max(
    1,
    Math.min(maxUsefulBid, estOppBid + winMargin + jitter)
  );

  // Maximum we are willing to invest in THIS tile
  const importanceScale =
    importance < 14
      ? 0.8
      : importance < 28
        ? 1.3
        : importance < 45
          ? 2.2
          : 2.95;

  const energyDiff = botEnergy - opponentEnergy;
  const energyFactor =
    energyDiff >= 0
      ? 1 + Math.min(0.45, energyDiff / 60)
      : 1 - Math.min(0.35, Math.abs(energyDiff) / 75);

  const conserveFactor = isSurge
    ? 1
    : upcomingHasMatchPoint && importance < 35
      ? 0.45
      : (upcomingMaxVal >= 32 || nextIsSurge) && importance < 20
        ? 0.7
        : 1;

  let maxWilling = Math.round(myPace * importanceScale * energyFactor * conserveFactor);

  if (endgameCap !== null) {
    maxWilling = Math.min(maxWilling, endgameCap);
  }
  if (isSurge && myVal < 32 && oppVal < 32) {
    maxWilling = Math.min(maxWilling, SURGE_ENERGY_BONUS + 4);
  }

  // Bimodal all-pay rule:
  // If winning costs more than the tile is worth (and it's not a critical threat/Mystery),
  // PASS with 0 Energy to bank a huge energy swing instead of wasting a losing half-bid!
  if (!isSurge && importance < 32) {
    const trapChance =
      tendency.style === 'heavy' && importance < 26
        ? personality === 'bluffer'
          ? 0.55
          : 0.48
        : personality === 'bluffer' && (upcomingMaxVal >= 32 || nextIsSurge)
          ? 0.32
          : upcomingHasMatchPoint && importance < 22
            ? 0.45
            : 0;

    if (trapChance > 0 && rng() < trapChance) {
      return 0;
    }

    if (winBid > maxWilling) {
      // Occasional cheeky 1-Energy snipe in case rival also passes (never vs. known sniper)
      if (tendency.style !== 'sniper' && importance >= 10 && rng() < 0.14) {
        return 1;
      }
      return 0;
    }
  }

  // Otherwise commit surgically: pay only what's needed to win (never overpay a low-energy rival!)
  const targetBid = Math.min(maxWilling, winBid);
  return clampBid(Math.max(1, Math.min(maxUsefulBid, targetBid)), botEnergy);
}

/**
 * Ranked Online AI tiering (Beginner `steady` is reserved for offline Practice):
 * - Hot streak (2+ wins) or 1120+ Rating -> `shark`
 * - Below 1120 Rating -> tightened `bluffer`
 */
export function personalityForElo(elo: number, winStreak = 0): BotPersonality {
  if (winStreak >= 2 || elo >= 1120) return 'shark';
  return 'bluffer';
}
