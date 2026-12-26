import type { BoardChallenge, BotPersonality, DailyTwist } from '@engine';
import type { MatchRow } from '../services/supabase';

export interface LocalMatchLaunch {
  kind: 'local';
  mode: 'practice' | 'daily' | 'ranked_bot' | 'tutorial';
  personality: BotPersonality;
  seed: number;
  isShadow: boolean;
  opponentName: string;
  opponentElo?: number;
  dailyDateKey?: string;
  dailyTwist?: DailyTwist;
  isOfficialDaily?: boolean;
  challenge?: BoardChallenge;
}

export interface OnlineMatchLaunch {
  kind: 'online';
  match: MatchRow;
  opponentName?: string;
}

export type ActiveMatchLaunch = LocalMatchLaunch | OnlineMatchLaunch;
