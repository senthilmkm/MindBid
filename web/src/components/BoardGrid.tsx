import {
  BOARD_SIZE,
  CellOwner,
  CENTER_TILE_INDEX,
  indexToCoord,
  PlayerSlot,
} from '@engine';
import React from 'react';

interface BoardGridProps {
  board: readonly CellOwner[];
  mySlot: PlayerSlot;
  activeTileIndex: number | null;
  nextTileIndex: number | null;
  surgeTileIndex: number | null;
  secondSurgeTileIndex?: number | null;
  centerBounty?: number;
  winLine: readonly number[] | null;
  shake: boolean;
  reviewMode?: boolean;
  selectedReviewTile?: number | null;
  onSelectReviewTile?: (tileIndex: number) => void;
}

const COLS = ['A', 'B', 'C', 'D', 'E'] as const;

export const BoardGrid: React.FC<BoardGridProps> = ({
  board,
  mySlot,
  activeTileIndex,
  nextTileIndex,
  surgeTileIndex,
  secondSurgeTileIndex = null,
  centerBounty = 0,
  winLine,
  shake,
  reviewMode = false,
  selectedReviewTile = null,
  onSelectReviewTile,
}) => {
  const oppSlot: PlayerSlot = mySlot === 1 ? 2 : 1;

  return (
    <div className={`board-shell ${shake ? 'shake' : ''}`} data-testid="board-grid">
      <div className="board-col-labels">
        <div />
        {COLS.map((c) => (
          <div key={c}>{c}</div>
        ))}
      </div>

      {Array.from({ length: BOARD_SIZE }, (_, row) => (
        <div key={row} className="board-row">
          <div className="board-row-label">{row + 1}</div>
          {Array.from({ length: BOARD_SIZE }, (_, col) => {
            const idx = row * BOARD_SIZE + col;
            const owner = board[idx];
            const coord = indexToCoord(idx);
            const isActive = !reviewMode && activeTileIndex === idx && owner === 0;
            const isNext = !reviewMode && nextTileIndex === idx && owner === 0 && !isActive;
            const isMystery =
              owner === 0 && (idx === surgeTileIndex || idx === secondSurgeTileIndex);
            const isCenterBounty =
              owner === 0 && centerBounty > 0 && idx === CENTER_TILE_INDEX;
            const isWin = winLine !== null && winLine.includes(idx);
            const isSelectedReview = reviewMode && selectedReviewTile === idx;

            const classes = ['cell'];
            if (owner === mySlot) classes.push('mine');
            else if (owner === oppSlot) classes.push('rival');
            else if (owner === 3) classes.push('tie');
            if (isActive) classes.push('active-bid');
            if (isNext) classes.push('next-tile');
            if (isMystery) classes.push('mystery');
            if (isWin) classes.push('win-line');
            if (isSelectedReview) classes.push('selected-review');

            const content = (
              <>
                {isMystery && <span className="cell-badge-mystery">?</span>}
                {!isMystery && isCenterBounty && (
                  <span className="cell-badge-mystery" title={`+${centerBounty}⚡ Center Bounty`}>
                    🔥
                  </span>
                )}
                {owner === mySlot ? (
                  <span className="cell-symbol" aria-label={`Square ${coord} yours`}>
                    ●
                  </span>
                ) : owner === oppSlot ? (
                  <span className="cell-symbol" aria-label={`Square ${coord} rival`}>
                    ▲
                  </span>
                ) : owner === 3 ? (
                  <span className="cell-symbol" aria-label={`Square ${coord} locked`}>
                    ✕
                  </span>
                ) : (
                  <span className="cell-coord">{coord}</span>
                )}
                {isActive && <span className="cell-badge cell-badge-bid">BID</span>}
                {isNext && <span className="cell-badge-next">NEXT</span>}
              </>
            );

            if (reviewMode && onSelectReviewTile) {
              return (
                <button
                  key={idx}
                  type="button"
                  className={classes.join(' ')}
                  aria-label={`Inspect square ${coord}`}
                  onClick={() => onSelectReviewTile(idx)}
                >
                  {content}
                </button>
              );
            }

            return (
              <div key={idx} className={classes.join(' ')} data-coord={coord}>
                {content}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
};
