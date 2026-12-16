export type DeviceSizeTier = 'small' | 'medium' | 'large' | 'tablet';

export interface LayoutMetrics {
  tier: DeviceSizeTier;
  isCompact: boolean;
  isShortScreen: boolean;
  usableWidth: number;
  usableHeight: number;
  screenPadding: number;
  arenaPadding: number;
  sectionGap: number;
  contentMaxWidth: number;
  modalMaxWidth: number;
  titleSize: number;
  brandSize: number;
}

export interface BoardLayoutMetrics {
  boardSize: number;
  cellGap: number;
  tokenFontSize: number;
  activeLabelSize: number;
  subLabelSize: number;
  reservedChromeHeight: number;
}

export interface BoardSizeInput {
  width: number;
  height: number;
  insetTop?: number;
  insetBottom?: number;
  hasReactionBar?: boolean;
  hasTipBox?: boolean;
}

/**
 * Pure, deterministic responsive layout metrics across all iOS screen sizes:
 * - small:  iPhone SE (375x667), iPhone 13 mini (375x812)
 * - medium: iPhone 14/15/16 (390x844, 393x852)
 * - large:  iPhone Plus / Pro Max (428x926, 430x932, 440x956)
 * - tablet: iPad compatibility / wide viewports (width >= 600)
 */
export function getLayoutMetrics(
  width: number,
  height: number,
  insetTop = 0,
  insetBottom = 0
): LayoutMetrics {
  const safeWidth = Number.isFinite(width) && width > 0 ? width : 390;
  const safeHeight = Number.isFinite(height) && height > 0 ? height : 844;
  const safeTop = Number.isFinite(insetTop) && insetTop >= 0 ? insetTop : 0;
  const safeBottom = Number.isFinite(insetBottom) && insetBottom >= 0 ? insetBottom : 0;

  const usableWidth = Math.max(320, Math.floor(safeWidth));
  const usableHeight = Math.max(480, Math.floor(safeHeight - safeTop - safeBottom));

  let tier: DeviceSizeTier;
  if (usableWidth >= 600) {
    tier = 'tablet';
  } else if (usableWidth <= 375 || safeHeight < 740) {
    tier = 'small';
  } else if (usableWidth >= 420 || safeHeight >= 900) {
    tier = 'large';
  } else {
    tier = 'medium';
  }

  const isShortScreen = usableHeight < 700;
  const isCompact = tier === 'small' || isShortScreen;

  const screenPadding =
    tier === 'small' ? 14 : tier === 'medium' ? 18 : tier === 'large' ? 20 : 24;
  const arenaPadding = tier === 'small' ? 12 : tier === 'medium' ? 14 : 16;
  const sectionGap = tier === 'small' ? 12 : tier === 'medium' ? 16 : 18;
  const contentMaxWidth = tier === 'tablet' ? 520 : Math.min(480, usableWidth);
  const modalMaxWidth = Math.min(360, usableWidth - 32);
  const titleSize = tier === 'small' ? 24 : tier === 'medium' ? 26 : 28;
  const brandSize = tier === 'small' ? 26 : tier === 'medium' ? 30 : 32;

  return {
    tier,
    isCompact,
    isShortScreen,
    usableWidth,
    usableHeight,
    screenPadding,
    arenaPadding,
    sectionGap,
    contentMaxWidth,
    modalMaxWidth,
    titleSize,
    brandSize,
  };
}

/**
 * Computes exact 5x5 BoardGrid dimensions so Top Bar + Player HUD + Cue/Tip +
 * optional Reaction Bar + BoardGrid + BidControls fit cleanly without burying
 * controls on iPhone SE (667pt) through iPhone Pro Max (956pt) & iPad.
 */
export function computeBoardLayout(input: BoardSizeInput): BoardLayoutMetrics {
  const {
    width,
    height,
    insetTop = 0,
    insetBottom = 0,
    hasReactionBar = false,
    hasTipBox = false,
  } = input;

  const metrics = getLayoutMetrics(width, height, insetTop, insetBottom);

  const baseChrome = metrics.isCompact
    ? 52 + 56 + 184 + 24 // topBar/padding + compact HUD + compact BidControls + gaps
    : 62 + 68 + 210 + 32; // standard topBar/padding + HUD + BidControls + gaps

  const bannerOrTip = hasTipBox
    ? metrics.isCompact
      ? 74
      : 84
    : metrics.isCompact
      ? 28
      : 32;

  const reactionReserve = hasReactionBar ? (metrics.isCompact ? 42 : 50) : 0;
  const reservedChromeHeight = baseChrome + bannerOrTip + reactionReserve;

  const maxByWidth = Math.min(
    400,
    Math.min(metrics.contentMaxWidth, metrics.usableWidth) - metrics.arenaPadding * 2
  );
  const maxByHeight = Math.min(400, Math.max(210, metrics.usableHeight - reservedChromeHeight));

  const boardSize = Math.floor(Math.min(maxByWidth, maxByHeight));
  const cellGap = boardSize < 260 ? 5 : boardSize < 320 ? 6 : 7;
  const tokenFontSize = boardSize < 250 ? 16 : boardSize < 310 ? 19 : 22;
  const activeLabelSize = boardSize < 250 ? 9 : boardSize < 310 ? 10 : 11;
  const subLabelSize = boardSize < 250 ? 8 : 9;

  return {
    boardSize,
    cellGap,
    tokenFontSize,
    activeLabelSize,
    subLabelSize,
    reservedChromeHeight,
  };
}
