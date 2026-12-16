import {
  BAIT_THRESHOLD,
  BiggestBluff,
  BOARD_SIZE,
  CellOwner,
  PlayerSlot,
  RoundOutcome,
  RoundTag,
  WinReason,
} from './constants';

export function classifyRoundTag(
  p1Bid: number,
  p2Bid: number,
  winner: RoundOutcome,
  surgeWon: boolean
): RoundTag {
  if (winner === 3) {
    return p1Bid > 0 ? 'CLASH' : 'NORMAL';
  }

  const winningBid = winner === 1 ? p1Bid : p2Bid;
  const losingBid = winner === 1 ? p2Bid : p1Bid;

  if (losingBid === 0 && winningBid >= BAIT_THRESHOLD) {
    return 'BAITED';
  }
  if (surgeWon) {
    return 'SURGE';
  }
  if (losingBid === 0 && winningBid <= 3) {
    return 'SNIPE';
  }
  if (winningBid - losingBid === 1) {
    return 'BY_ONE';
  }
  return 'NORMAL';
}

/**
 * Standard chess ELO delta.
 * K = 32 for first 20 matches (fast calibration), K = 20 thereafter.
 */
export function calculateEloDelta(
  playerElo: number,
  opponentElo: number,
  actualScore: 1 | 0.5 | 0,
  matchesPlayed: number
): number {
  const k = matchesPlayed < 20 ? 32 : 20;
  const expected = 1 / (1 + Math.pow(10, (opponentElo - playerElo) / 400));
  return Math.round(k * (actualScore - expected));
}

export interface RankTier {
  name: 'Bronze' | 'Silver' | 'Gold' | 'Platinum' | 'Master';
  color: string;
  minElo: number;
}

export interface RankProgress {
  tier: RankTier;
  nextTierName: RankTier['name'] | null;
  nextMinElo: number | null;
  progressPct: number;
  pointsToNext: number;
}

const RANK_LADDER: readonly RankTier[] = [
  { name: 'Bronze', color: '#D97706', minElo: 0 },
  { name: 'Silver', color: '#94A3B8', minElo: 1000 },
  { name: 'Gold', color: '#FBBF24', minElo: 1200 },
  { name: 'Platinum', color: '#38BDF8', minElo: 1400 },
  { name: 'Master', color: '#F59E0B', minElo: 1600 },
];

export function getRankTier(elo: number): RankTier {
  if (elo >= 1600) return RANK_LADDER[4];
  if (elo >= 1400) return RANK_LADDER[3];
  if (elo >= 1200) return RANK_LADDER[2];
  if (elo >= 1000) return RANK_LADDER[1];
  return RANK_LADDER[0];
}

export function getRankProgress(elo: number): RankProgress {
  const safeElo = Number.isFinite(elo) ? Math.max(0, Math.round(elo)) : 1000;
  const tier = getRankTier(safeElo);
  const idx = RANK_LADDER.findIndex((t) => t.name === tier.name);
  const next = RANK_LADDER[idx + 1] ?? null;

  if (!next) {
    return {
      tier,
      nextTierName: null,
      nextMinElo: null,
      progressPct: 100,
      pointsToNext: 0,
    };
  }

  const floor = tier.minElo === 0 ? 600 : tier.minElo;
  const span = Math.max(1, next.minElo - floor);
  const pct = Math.max(0, Math.min(100, Math.round(((safeElo - floor) / span) * 100)));

  return {
    tier,
    nextTierName: next.name,
    nextMinElo: next.minElo,
    progressPct: pct,
    pointsToNext: Math.max(0, next.minElo - safeElo),
  };
}

export interface ShareCardParams {
  title: string;
  board: readonly CellOwner[];
  mySlot: PlayerSlot;
  winnerSlot: PlayerSlot | null;
  winReason: WinReason | null;
  myEnergyLeft: number;
  roundsPlayed: number;
  biggestBluff: BiggestBluff | null;
}

/**
 * Generates a spoiler-free shareable emoji card for iMessage / WhatsApp / TikTok.
 */
export function formatShareCard(params: ShareCardParams): string {
  const {
    title,
    board,
    mySlot,
    winnerSlot,
    winReason,
    myEnergyLeft,
    roundsPlayed,
    biggestBluff,
  } = params;

  const outcomeLine =
    winnerSlot === mySlot
      ? winReason === '4_in_a_row'
        ? `🏆 Won by 4-in-a-Row in ${roundsPlayed} rounds (${myEnergyLeft}⚡ left)`
        : `🏆 Victory in ${roundsPlayed} rounds (${myEnergyLeft}⚡ left)`
      : winnerSlot === null
        ? `🤝 Exact Draw after ${roundsPlayed} rounds`
        : `⚔️ Defeat in ${roundsPlayed} rounds — Rematch me!`;

  const rows: string[] = [];
  for (let r = 0; r < BOARD_SIZE; r++) {
    let rowStr = '';
    for (let c = 0; c < BOARD_SIZE; c++) {
      const cell = board[r * BOARD_SIZE + c];
      if (cell === mySlot) rowStr += '🟦';
      else if (cell === 3) rowStr += '⬛';
      else if (cell === 0) rowStr += '⬜';
      else rowStr += '🟥';
    }
    rows.push(rowStr);
  }

  const lines = [`MindBid — ${title}`, outcomeLine, '', ...rows];

  if (biggestBluff && biggestBluff.wastedEnergy >= 10) {
    const bluffText =
      biggestBluff.winnerSlot === mySlot
        ? `🔥 Biggest Bait: Round ${biggestBluff.round} — I bid 0, rival burned ${biggestBluff.wastedEnergy}⚡!`
        : `💀 Biggest Bait: Round ${biggestBluff.round} — Rival baited ${biggestBluff.wastedEnergy}⚡!`;
    lines.push('', bluffText);
  }

  lines.push('', 'Play MindBid: mindbid://');
  return lines.join('\n');
}
