import React, { useState } from 'react';
import { playWebSound } from '../services/sound';
import { useWebStore } from '../store/useWebStore';

interface TutorialModalProps {
  onClose: () => void;
  onStartPractice: () => void;
}

const STEPS = [
  {
    title: 'Round 1 · Secret Bidding',
    prompt:
      'Both players start with 100⚡ Energy. The center square C3 is up for auction — try bidding 15⚡ to claim it!',
    rivalBid: 10,
    recommended: 15,
    coord: 'C3',
    lesson:
      'You bid 15⚡ vs Rival’s 10⚡ — you claimed C3! Remember: BOTH players spend their bid, even the loser.',
  },
  {
    title: 'Round 2 · The 0⚡ Bait Trap',
    prompt:
      'Rival looks hungry for square A1 on the edge. Bid 0⚡ to pass for free and make them waste Energy!',
    rivalBid: 24,
    recommended: 0,
    coord: 'A1',
    lesson:
      '🐍 BAITED! Rival burned 24⚡ for one corner square while you spent 0⚡! Now you hold a huge Energy advantage.',
  },
  {
    title: 'Round 3 · Connect 4 to Win Instantly',
    prompt:
      'You have 3 squares in a row and Rival only has 12⚡ left! Bid 13⚡ to guarantee 4-in-a-row!',
    rivalBid: 12,
    recommended: 13,
    coord: 'D3',
    lesson:
      '🏆 4-IN-A-ROW! You out-budgeted Rival and won by just 1⚡. You’re ready for Ranked Online, Daily Twists & Shadow Mode!',
  },
] as const;

export const TutorialModal: React.FC<TutorialModalProps> = ({
  onClose,
  onStartPractice,
}) => {
  const soundEnabled = useWebStore((s) => s.soundEnabled);
  const [stepIdx, setStepIdx] = useState(0);
  const [revealed, setRevealed] = useState(false);

  const step = STEPS[stepIdx];
  const isLast = stepIdx === STEPS.length - 1;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Interactive Tutorial">
      <div className="modal-card" style={{ maxWidth: 460 }}>
        <div className="row-between" style={{ marginBottom: 10 }}>
          <span className="pill pill-p1">
            🎓 Tutorial {stepIdx + 1}/{STEPS.length}
          </span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>
            Skip
          </button>
        </div>

        <h2 className="card-title">{step.title}</h2>
        <p className="card-sub" style={{ marginBottom: 16 }}>
          {step.prompt}
        </p>

        {!revealed ? (
          <button
            type="button"
            className="btn btn-primary btn-block"
            onClick={() => {
              playWebSound(stepIdx === 1 ? 'bait' : 'win_round', soundEnabled);
              setRevealed(true);
            }}
          >
            {step.recommended === 0
              ? `🔒 Try Bidding 0⚡ Pass on ${step.coord}`
              : `⚡ Try Bidding ${step.recommended}⚡ on ${step.coord}`}
          </button>
        ) : (
          <div>
            <div className="reveal-banner" style={{ marginBottom: 14 }}>
              <div className="reveal-tag">{step.lesson}</div>
            </div>
            {!isLast ? (
              <button
                type="button"
                className="btn btn-amber btn-block"
                onClick={() => {
                  playWebSound('tap', soundEnabled);
                  setStepIdx((i) => i + 1);
                  setRevealed(false);
                }}
              >
                Next Lesson →
              </button>
            ) : (
              <div className="list-stack">
                <button
                  type="button"
                  className="btn btn-primary btn-block"
                  onClick={() => {
                    playWebSound('victory', soundEnabled);
                    onClose();
                    onStartPractice();
                  }}
                >
                  ⚡ Play Your First Match Now
                </button>
                <button type="button" className="btn btn-secondary btn-block" onClick={onClose}>
                  Back to Home
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
