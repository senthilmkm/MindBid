import { FREE_DAILY_ONLINE_LIMIT } from './constants';
import { getDailyDateKey } from './prng';

export interface QuotaProfileInput {
  is_lifetime: boolean;
  daily_online_matches: number;
  daily_reset_date: string;
}

export interface OnlineQuotaStatus {
  allowed: boolean;
  usedToday: number;
  remaining: number; // Infinity when is_lifetime = true
  limit: number;
  isLifetime: boolean;
}

/**
 * Pure deterministic free-tier quota check.
 * Lifetime Pass holders always have unlimited online matches.
 * Free users get FREE_DAILY_ONLINE_LIMIT (3) ad-free online matches per UTC day.
 */
export function getOnlineQuotaStatus(
  profile: QuotaProfileInput,
  todayKey: string = getDailyDateKey()
): OnlineQuotaStatus {
  if (profile.is_lifetime) {
    return {
      allowed: true,
      usedToday: 0,
      remaining: Number.POSITIVE_INFINITY,
      limit: FREE_DAILY_ONLINE_LIMIT,
      isLifetime: true,
    };
  }

  const usedToday =
    profile.daily_reset_date < todayKey ? 0 : Math.max(0, profile.daily_online_matches);
  const remaining = Math.max(0, FREE_DAILY_ONLINE_LIMIT - usedToday);

  return {
    allowed: remaining > 0,
    usedToday,
    remaining,
    limit: FREE_DAILY_ONLINE_LIMIT,
    isLifetime: false,
  };
}

/**
 * Pure check for whether a board theme can be applied immediately.
 */
export function canUseTheme(isPremiumTheme: boolean, isLifetime: boolean): boolean {
  return !isPremiumTheme || isLifetime;
}
