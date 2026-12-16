import { computeBoardLayout, getLayoutMetrics } from '../../src/theme/responsive';

describe('responsive layout metrics across all iPhone sizes', () => {
  it('classifies small iPhone SE (375x667) as compact and fits arena above the fold', () => {
    const metrics = getLayoutMetrics(375, 667, 20, 0);
    expect(metrics.tier).toBe('small');
    expect(metrics.isCompact).toBe(true);
    expect(metrics.isShortScreen).toBe(true);
    expect(metrics.usableHeight).toBe(647);
    expect(metrics.screenPadding).toBe(14);
    expect(metrics.titleSize).toBe(24);
    expect(metrics.brandSize).toBe(26);

    // Offline / Daily match fits completely within 647pt
    const offlineBoard = computeBoardLayout({
      width: 375,
      height: 667,
      insetTop: 20,
      insetBottom: 0,
    });
    expect(offlineBoard.boardSize).toBeGreaterThanOrEqual(260);
    expect(offlineBoard.boardSize + offlineBoard.reservedChromeHeight).toBeLessThanOrEqual(647);

    // Online match with ReactionBar fits completely within 647pt
    const onlineBoard = computeBoardLayout({
      width: 375,
      height: 667,
      insetTop: 20,
      insetBottom: 0,
      hasReactionBar: true,
    });
    expect(onlineBoard.boardSize).toBeGreaterThanOrEqual(240);
    expect(onlineBoard.boardSize + onlineBoard.reservedChromeHeight).toBeLessThanOrEqual(647);

    // Tutorial with TipBox fits completely within 647pt
    const tutorialBoard = computeBoardLayout({
      width: 375,
      height: 667,
      insetTop: 20,
      insetBottom: 0,
      hasTipBox: true,
    });
    expect(tutorialBoard.boardSize).toBeGreaterThanOrEqual(240);
    expect(tutorialBoard.boardSize + tutorialBoard.reservedChromeHeight).toBeLessThanOrEqual(647);
  });

  it('classifies iPhone 13 mini (375x812) as small and gives a generous board', () => {
    const metrics = getLayoutMetrics(375, 812, 50, 34);
    expect(metrics.tier).toBe('small');
    expect(metrics.isCompact).toBe(true);
    expect(metrics.isShortScreen).toBe(false);

    const board = computeBoardLayout({
      width: 375,
      height: 812,
      insetTop: 50,
      insetBottom: 34,
      hasReactionBar: true,
    });
    expect(board.boardSize).toBeGreaterThanOrEqual(330);
    expect(board.boardSize).toBeLessThanOrEqual(351);
  });

  it('classifies medium iPhone 15/16 (393x852) as medium with standard spacing', () => {
    const metrics = getLayoutMetrics(393, 852, 59, 34);
    expect(metrics.tier).toBe('medium');
    expect(metrics.isCompact).toBe(false);
    expect(metrics.screenPadding).toBe(18);
    expect(metrics.titleSize).toBe(26);
    expect(metrics.brandSize).toBe(30);

    const onlineBoard = computeBoardLayout({
      width: 393,
      height: 852,
      insetTop: 59,
      insetBottom: 34,
      hasReactionBar: true,
    });
    expect(onlineBoard.boardSize).toBeGreaterThanOrEqual(290);
    expect(onlineBoard.boardSize + onlineBoard.reservedChromeHeight).toBeLessThanOrEqual(
      metrics.usableHeight
    );

    const tutorialBoard = computeBoardLayout({
      width: 393,
      height: 852,
      insetTop: 59,
      insetBottom: 34,
      hasTipBox: true,
    });
    expect(tutorialBoard.boardSize).toBeGreaterThanOrEqual(290);
    expect(tutorialBoard.boardSize + tutorialBoard.reservedChromeHeight).toBeLessThanOrEqual(
      metrics.usableHeight
    );
  });

  it('classifies large iPhone Pro Max (440x956) as large and scales board up cleanly', () => {
    const metrics = getLayoutMetrics(440, 956, 62, 34);
    expect(metrics.tier).toBe('large');
    expect(metrics.isCompact).toBe(false);
    expect(metrics.screenPadding).toBe(20);
    expect(metrics.titleSize).toBe(28);
    expect(metrics.brandSize).toBe(32);

    const board = computeBoardLayout({
      width: 440,
      height: 956,
      insetTop: 62,
      insetBottom: 34,
      hasReactionBar: true,
    });
    expect(board.boardSize).toBeGreaterThanOrEqual(380);
    expect(board.boardSize).toBeLessThanOrEqual(400);
    expect(board.cellGap).toBe(7);
    expect(board.tokenFontSize).toBe(22);
    expect(board.activeLabelSize).toBe(11);
  });

  it('classifies iPad (768x1024) as tablet and constrains max content width', () => {
    const metrics = getLayoutMetrics(768, 1024, 24, 20);
    expect(metrics.tier).toBe('tablet');
    expect(metrics.contentMaxWidth).toBe(520);
    expect(metrics.modalMaxWidth).toBe(360);
    expect(metrics.screenPadding).toBe(24);
  });

  it('handles tiny, extreme, and invalid dimensions safely without NaN or negative sizes', () => {
    const defaults = getLayoutMetrics(390, 844);
    expect(defaults.tier).toBe('medium');
    expect(defaults.usableHeight).toBe(844);

    const invalid = getLayoutMetrics(0, -10, -5, Number.NaN);
    expect(invalid.tier).toBe('medium');
    expect(invalid.usableWidth).toBe(390);
    expect(invalid.usableHeight).toBe(844);

    // Very short viewport triggers smallest font/gap tiers cleanly
    const tinyBoard = computeBoardLayout({
      width: 320,
      height: 568,
      hasReactionBar: true,
      hasTipBox: true,
    });
    expect(tinyBoard.boardSize).toBe(210);
    expect(tinyBoard.cellGap).toBe(5);
    expect(tinyBoard.tokenFontSize).toBe(16);
    expect(tinyBoard.activeLabelSize).toBe(9);
    expect(tinyBoard.subLabelSize).toBe(8);

    // Medium board size tier (260..319)
    const midBoard = computeBoardLayout({
      width: 390,
      height: 820,
      insetTop: 59,
      insetBottom: 34,
      hasReactionBar: true,
    });
    expect(midBoard.boardSize).toBeGreaterThanOrEqual(260);
    expect(midBoard.boardSize).toBeLessThan(320);
    expect(midBoard.cellGap).toBe(6);
    expect(midBoard.tokenFontSize).toBe(19);
    expect(midBoard.activeLabelSize).toBe(10);
  });
});
