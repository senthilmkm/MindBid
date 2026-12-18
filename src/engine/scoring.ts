import {
  BAIT_THRESHOLD,
  BiggestBluff,
  BOARD_SIZE,
  CellOwner,
  LEGAL_URLS,
  MatchEngineState,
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

export type ShadowEnergyLevel = 'high' | 'mid' | 'low' | 'empty';

export interface ShadowEnergyGauge {
  level: ShadowEnergyLevel;
  label: 'HIGH' | 'MID' | 'LOW' | '0⚡';
  bars: 0 | 1 | 2 | 3;
}

/**
 * Maps an opponent's exact Energy to a 3-tier rough gauge for Shadow Mode:
 * 60+ -> HIGH (3 bars), 25-59 -> MID (2 bars), 1-24 -> LOW (1 bar), 0 -> 0⚡ (0 bars).
 */
export function getShadowEnergyGauge(energy: number): ShadowEnergyGauge {
  const safe = Number.isFinite(energy) ? Math.max(0, Math.floor(energy)) : 0;
  if (safe <= 0) return { level: 'empty', label: '0⚡', bars: 0 };
  if (safe < 25) return { level: 'low', label: 'LOW', bars: 1 };
  if (safe < 60) return { level: 'mid', label: 'MID', bars: 2 };
  return { level: 'high', label: 'HIGH', bars: 3 };
}

export interface MatchAwardTitle {
  id:
    | 'bait_master'
    | 'razor_sniper'
    | 'ice_cold'
    | 'mystery_clutch'
    | 'energy_architect'
    | 'shadow_master'
    | 'mind_reader'
    | 'deadlock'
    | 'heartbreaker'
    | 'still_baited';
  emoji: string;
  label: string;
  subtitle: string;
}

/**
 * Computes a dramatic post-match "Mind-Reader Title" badge based on how the match played out.
 */
export function getMatchAwardTitle(
  state: MatchEngineState,
  mySlot: PlayerSlot,
  isShadow = false
): MatchAwardTitle | null {
  const iWon = state.winnerSlot === mySlot;
  const isDraw = state.winnerSlot === null;
  const myEnergy = mySlot === 1 ? state.p1Energy : state.p2Energy;
  const oppEnergy = mySlot === 1 ? state.p2Energy : state.p1Energy;
  const myBestBait =
    state.biggestBluff && state.biggestBluff.winnerSlot === mySlot
      ? state.biggestBluff.wastedEnergy
      : 0;

  const wonByOneRound = state.history.find(
    (r) => r.winner === mySlot && r.tag === 'BY_ONE'
  );
  const wonMystery = state.history.some((r) => r.winner === mySlot && r.surgeWon);
  const lostByOneRound = state.history.find(
    (r) => r.winner !== mySlot && r.winner !== 3 && r.tag === 'BY_ONE'
  );

  if (iWon) {
    if (myBestBait >= 22) {
      return {
        id: 'bait_master',
        emoji: '🐍',
        label: 'BAIT MASTER',
        subtitle: `Made your rival burn ${myBestBait}⚡ on a 0⚡ pass`,
      };
    }
    if (wonByOneRound) {
      return {
        id: 'razor_sniper',
        emoji: '🎯',
        label: 'RAZOR SNIPER',
        subtitle: `Stole ${wonByOneRound.coord} by exactly 1⚡`,
      };
    }
    if (state.winReason === '4_in_a_row' && myEnergy >= 40) {
      return {
        id: 'ice_cold',
        emoji: '🧊',
        label: 'ICE COLD',
        subtitle: `Connected 4 with ${myEnergy}⚡ still in the tank`,
      };
    }
    if (wonMystery) {
      return {
        id: 'mystery_clutch',
        emoji: '❓',
        label: 'MYSTERY CLUTCH',
        subtitle: 'Turned the Mystery Square into victory',
      };
    }
    if (myEnergy >= oppEnergy + 15) {
      return {
        id: 'energy_architect',
        emoji: '⚡',
        label: 'ENERGY ARCHITECT',
        subtitle: `Out-budgeted your rival by ${myEnergy - oppEnergy}⚡`,
      };
    }
    if (isShadow) {
      return {
        id: 'shadow_master',
        emoji: '🕶️',
        label: 'SHADOW MASTER',
        subtitle: 'Outbluffed your rival without seeing their stack',
      };
    }
    return {
      id: 'mind_reader',
      emoji: '🧠',
      label: 'MIND READER',
      subtitle: 'Read every move and owned the board',
    };
  }

  if (isDraw) {
    return {
      id: 'deadlock',
      emoji: '⚖️',
      label: 'DEADLOCK DUEL',
      subtitle: 'Two mind-readers matched move for move',
    };
  }

  if (lostByOneRound) {
    return {
      id: 'heartbreaker',
      emoji: '💔',
      label: 'HEARTBREAKER',
      subtitle: `Lost ${lostByOneRound.coord} by just 1⚡ — rematch time!`,
    };
  }
  if (myBestBait >= 18) {
    return {
      id: 'still_baited',
      emoji: '🐍',
      label: 'STILL GOT THE BAIT',
      subtitle: `Made them burn ${myBestBait}⚡ on a 0⚡ trap!`,
    };
  }
  return null;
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
  award?: MatchAwardTitle | null;
  isShadow?: boolean;
  seriesLine?: string | null;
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
    award,
    isShadow = false,
    seriesLine = null,
  } = params;

  const safeRounds = Math.max(1, roundsPlayed);
  const roundWord = safeRounds === 1 ? 'round' : 'rounds';
  const outcomeLine =
    winnerSlot === mySlot
      ? winReason === '4_in_a_row'
        ? `🏆 Won by 4-in-a-Row in ${safeRounds} ${roundWord} (${myEnergyLeft}⚡ left)`
        : winReason === 'forfeit'
          ? `🏆 Won by forfeit (${myEnergyLeft}⚡ left)`
          : `🏆 Victory in ${safeRounds} ${roundWord} (${myEnergyLeft}⚡ left)`
      : winnerSlot === null
        ? `🤝 Exact Draw after ${safeRounds} ${roundWord}`
        : `⚔️ Defeat in ${safeRounds} ${roundWord} — Rematch me!`;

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

  const headerTitle = isShadow
    ? `MindBid 🕶️ Shadow — ${title}`
    : `MindBid — ${title}`;
  const lines = [headerTitle, outcomeLine];
  if (seriesLine) {
    lines.push(seriesLine);
  }
  if (award) {
    lines.push(`${award.emoji} ${award.label} · ${award.subtitle}`);
  }
  lines.push('', ...rows);

  if (biggestBluff && biggestBluff.wastedEnergy >= 10) {
    const bluffText =
      biggestBluff.winnerSlot === mySlot
        ? `🔥 Biggest Bait: Round ${biggestBluff.round} — I bid 0, rival burned ${biggestBluff.wastedEnergy}⚡!`
        : `💀 Biggest Bait: Round ${biggestBluff.round} — Rival baited ${biggestBluff.wastedEnergy}⚡!`;
    lines.push('', bluffText);
  }

  lines.push('', `Play MindBid: ${LEGAL_URLS.marketing}`);
  return lines.join('\n');
}
