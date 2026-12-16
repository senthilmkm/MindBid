import { THEME_LIST, THEMES } from '../../src/theme/themes';

describe('MindBid Themes Regression (100% Coverage)', () => {
  test('provides 6 valid minimalist themes with free defaults and distinct tokens', () => {
    expect(THEME_LIST).toHaveLength(6);
    expect(THEMES.midnight.premium).toBe(false);
    expect(THEMES.paper.premium).toBe(false);
    expect(THEMES.paper.isDark).toBe(false);
    expect(THEMES.neon.premium).toBe(true);

    for (const t of THEME_LIST) {
      expect(t.bg).toMatch(/^#/);
      expect(t.p1).toMatch(/^#/);
      expect(t.p2).toMatch(/^#/);
      expect(t.p1).not.toBe(t.p2);
    }
  });
});
