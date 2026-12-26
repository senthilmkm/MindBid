import React, { useEffect } from 'react';

interface BidControlsProps {
  maxEnergy: number;
  bid: number;
  coord: string;
  disabled: boolean;
  waitingLabel?: string | null;
  showAutoPass?: boolean;
  onChangeBid: (next: number) => void;
  onLockBid: () => void;
  onAutoPassRest?: () => void;
}

export const BidControls: React.FC<BidControlsProps> = ({
  maxEnergy,
  bid,
  coord,
  disabled,
  waitingLabel,
  showAutoPass = false,
  onChangeBid,
  onLockBid,
  onAutoPassRest,
}) => {
  const safeBid = Math.max(0, Math.min(maxEnergy, Math.floor(bid)));

  // Desktop keyboard shortcuts: Left/Right adjust bid, Enter locks bid
  useEffect(() => {
    if (disabled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      if (e.key === 'ArrowRight' || e.key === '+') {
        e.preventDefault();
        onChangeBid(Math.min(maxEnergy, safeBid + 1));
      } else if (e.key === 'ArrowLeft' || e.key === '-') {
        e.preventDefault();
        onChangeBid(Math.max(0, safeBid - 1));
      } else if (e.key === 'Enter') {
        e.preventDefault();
        onLockBid();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [disabled, maxEnergy, safeBid, onChangeBid, onLockBid]);

  const presets = [
    { label: '0⚡ Pass', value: 0 },
    { label: '5⚡', value: Math.min(5, maxEnergy) },
    { label: '10⚡', value: Math.min(10, maxEnergy) },
    { label: '20⚡', value: Math.min(20, maxEnergy) },
    { label: `All (${maxEnergy})`, value: maxEnergy },
  ];

  return (
    <div className="bid-panel" data-testid="bid-controls">
      <div className="bid-top">
        <div>
          <span className="section-kicker">SECRET BID FOR {coord}</span>
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            Higher bid wins · Both players spend their bid
          </div>
        </div>
        <div className="bid-value-display" data-testid="bid-display">
          {safeBid}⚡
        </div>
      </div>

      <div className="stepper-row">
        <button
          type="button"
          className="step-btn"
          aria-label="Decrease bid by 5"
          disabled={disabled || safeBid <= 0}
          onClick={() => onChangeBid(Math.max(0, safeBid - 5))}
        >
          -5
        </button>
        <button
          type="button"
          className="step-btn"
          aria-label="Decrease bid by 1"
          disabled={disabled || safeBid <= 0}
          onClick={() => onChangeBid(Math.max(0, safeBid - 1))}
        >
          -1
        </button>
        <input
          type="range"
          min={0}
          max={maxEnergy}
          value={safeBid}
          disabled={disabled || maxEnergy === 0}
          aria-label="Bid Energy Amount"
          className="bid-slider"
          onChange={(e) => onChangeBid(Number(e.target.value))}
        />
        <button
          type="button"
          className="step-btn"
          aria-label="Increase bid by 1"
          disabled={disabled || safeBid >= maxEnergy}
          onClick={() => onChangeBid(Math.min(maxEnergy, safeBid + 1))}
        >
          +1
        </button>
        <button
          type="button"
          className="step-btn"
          aria-label="Increase bid by 5"
          disabled={disabled || safeBid >= maxEnergy}
          onClick={() => onChangeBid(Math.min(maxEnergy, safeBid + 5))}
        >
          +5
        </button>
      </div>

      <div className="bid-presets">
        {presets.map((p) => (
          <button
            key={p.label}
            type="button"
            disabled={disabled}
            className={`preset-btn ${safeBid === p.value ? 'selected' : ''}`}
            onClick={() => onChangeBid(p.value)}
          >
            {p.label}
          </button>
        ))}
      </div>

      {showAutoPass && onAutoPassRest && !disabled ? (
        <div className="row-wrap" style={{ gap: 8 }}>
          <button
            type="button"
            className="btn btn-primary"
            style={{ flex: 1 }}
            onClick={onLockBid}
          >
            Pass 0⚡ on {coord}
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onAutoPassRest}
          >
            ⏩ Auto-Pass Rest
          </button>
        </div>
      ) : (
        <button
          type="button"
          className="btn btn-primary btn-block"
          disabled={disabled}
          onClick={onLockBid}
          data-testid="lock-bid-btn"
        >
          {waitingLabel
            ? waitingLabel
            : safeBid === 0
              ? `🔒 Pass 0⚡ on ${coord}`
              : `⚡ Lock Bid: ${safeBid}⚡ on ${coord}`}
        </button>
      )}
      <div className="kbd-hint">Keyboard: ← / → adjust bid · Enter to lock</div>
    </div>
  );
};
