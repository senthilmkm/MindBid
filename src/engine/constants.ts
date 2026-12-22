export const BOARD_SIZE = 5;
export const TOTAL_TILES = BOARD_SIZE * BOARD_SIZE;
export const START_ENERGY = 100;
export const TIGHT_TANK_ENERGY = 65;
export const SURGE_ENERGY_BONUS = 25;
export const ENERGY_SIPHON_AMOUNT = 15;
export const CLASH_PENALTY_AMOUNT = 5;
export const CENTER_BOUNTY_BONUS = 15;
export const CENTER_TILE_INDEX = 12;
export const LIVE_ROUND_SECONDS = 10;
export const ASYNC_ROUND_HOURS = 24;
export const FREE_DAILY_ONLINE_LIMIT = 3;
export const MATCHMAKING_TIMEOUT_SECONDS = 10;
export const BAIT_THRESHOLD = 18;
export const LIVE_ONLINE_DISPLAY_THRESHOLD = 10;

export const LEGAL_URLS = {
  marketing: 'https://senthilmkm.github.io/MindBid/',
  openLink: 'https://senthilmkm.github.io/MindBid/open.html',
  appStore: 'https://apps.apple.com/app/id6848146899',
  support: 'https://senthilmkm.github.io/MindBid/support.html',
  privacy: 'https://senthilmkm.github.io/MindBid/privacy.html',
  terms: 'https://senthilmkm.github.io/MindBid/terms.html',
} as const;

/** 0 = empty, 1 = player1, 2 = player2, 3 = tie-locked */
export type CellOwner = 0 | 1 | 2 | 3;
export type PlayerSlot = 1 | 2;
export type RoundOutcome = 1 | 2 | 3;

export type RoundTag = 'BAITED' | 'BY_ONE' | 'SNIPE' | 'CLASH' | 'SURGE' | 'NORMAL';

export type MysteryReward =
  | 'energy_jackpot'
  | 'bid_refund'
  | 'double_claim'
  | 'energy_siphon'
  | 'rival_shatter';

export type DailyTwistId =
  | 'classic'
  | 'shadow'
  | 'tight_tank'
  | 'double_mystery'
  | 'clash_tax'
  | 'center_bounty';

export interface DailyTwist {
  id: DailyTwistId;
  emoji: string;
  title: string;
  shortLabel: string;
  description: string;
  startEnergy: number;
  isShadow: boolean;
  doubleMystery: boolean;
  clashPenalty: number;
  centerBounty: number;
}

export type MatchPointThreat = 'both' | 'mine' | 'opponent' | null;

export type WinReason =
  | '4_in_a_row'
  | 'most_tiles'
  | 'energy_tiebreak'
  | 'draw'
  | 'forfeit';

export type BotPersonality = 'steady' | 'bluffer' | 'shark';

export type GameMode =
  | 'practice'
  | 'daily'
  | 'ranked'
  | 'ranked_bot'
  | 'friend_live'
  | 'friend_async'
  | 'tutorial';

export interface RoundResult {
  round: number; // 1..25
  tileIndex: number; // 0..24
  coord: string; // e.g. 'C3'
  p1Bid: number;
  p2Bid: number;
  winner: RoundOutcome; // 1 | 2 | 3 (tie)
  tag: RoundTag;
  surgeWon: boolean;
  mysteryReward?: MysteryReward | null;
  bonusTileCoord?: string | null;
  siphonAmount?: number | null;
  centerBountyWon?: boolean;
  clashPenaltyApplied?: number;
  baitVictim?: PlayerSlot;
}

export interface BiggestBluff {
  round: number;
  coord: string;
  victimSlot: PlayerSlot;
  winnerSlot: PlayerSlot;
  wastedEnergy: number;
}

export interface MatchEngineState {
  seed: number;
  auctionOrder: number[];
  surgeRound: number; // 1..25
  surgeTileIndex: number; // 0..24
  mysteryReward: MysteryReward;
  secondSurgeRound?: number | null;
  secondSurgeTileIndex?: number | null;
  secondMysteryReward?: MysteryReward | null;
  clashPenalty?: number;
  centerBounty?: number;
  board: CellOwner[];
  p1Energy: number;
  p2Energy: number;
  currentRound: number; // 1..25 (26 when complete)
  status: 'active' | 'finished';
  winnerSlot: PlayerSlot | null; // null on draw or active
  winReason: WinReason | null;
  winLine: number[] | null;
  history: RoundResult[];
  lastRoundResult: RoundResult | null;
  biggestBluff: BiggestBluff | null;
}

export const QUICK_REACTIONS = [
  { id: 'bluff', label: 'Nice Bluff!' },
  { id: 'gotcha', label: 'Gotcha!' },
  { id: 'noway', label: 'No Way!' },
  { id: 'thinking', label: 'Thinking...' },
  { id: 'close', label: 'Close One!' },
  { id: 'gg', label: 'GG!' },
] as const;

export type QuickReactionId = (typeof QUICK_REACTIONS)[number]['id'];

export const INNER_CORE_INDICES = [6, 7, 8, 11, 12, 13, 16, 17, 18] as const;
