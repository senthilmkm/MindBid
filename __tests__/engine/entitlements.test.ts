import { canUseTheme, getOnlineQuotaStatus } from '../../src/engine';

describe('MindBid Phase 4 — Entitlements & Free Quota Regression (100% Coverage)', () => {
  test('Lifetime Pass holders always have unlimited online matches', () => {
    const q = getOnlineQuotaStatus(
      { is_lifetime: true, daily_online_matches: 99, daily_reset_date: '2026-12-15' },
      '2026-12-15'
    );
    expect(q.allowed).toBe(true);
    expect(q.isLifetime).toBe(true);
    expect(q.remaining).toBe(Number.POSITIVE_INFINITY);
  });

  test('Free users get 3 online matches per UTC day and reset cleanly on a new day', () => {
    const fresh = getOnlineQuotaStatus({
      is_lifetime: false,
      daily_online_matches: 0,
      daily_reset_date: '2099-01-01',
    });
    expect(fresh.allowed).toBe(true);
    expect(fresh.remaining).toBe(3);

    const twoUsed = getOnlineQuotaStatus(
      { is_lifetime: false, daily_online_matches: 2, daily_reset_date: '2026-12-15' },
      '2026-12-15'
    );
    expect(twoUsed.allowed).toBe(true);
    expect(twoUsed.remaining).toBe(1);

    const maxed = getOnlineQuotaStatus(
      { is_lifetime: false, daily_online_matches: 3, daily_reset_date: '2026-12-15' },
      '2026-12-15'
    );
    expect(maxed.allowed).toBe(false);
    expect(maxed.remaining).toBe(0);

    // Next UTC day resets count to 0
    const nextDay = getOnlineQuotaStatus(
      { is_lifetime: false, daily_online_matches: 3, daily_reset_date: '2026-12-14' },
      '2026-12-15'
    );
    expect(nextDay.allowed).toBe(true);
    expect(nextDay.usedToday).toBe(0);
    expect(nextDay.remaining).toBe(3);
  });

  test('canUseTheme allows free themes for everyone and premium themes only for Lifetime holders', () => {
    expect(canUseTheme(false, false)).toBe(true);
    expect(canUseTheme(false, true)).toBe(true);
    expect(canUseTheme(true, false)).toBe(false);
    expect(canUseTheme(true, true)).toBe(true);
  });
});
