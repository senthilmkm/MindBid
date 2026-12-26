import { FREE_DAILY_ONLINE_LIMIT, getRankProgress } from '@engine';
import React, { useState } from 'react';
import { useWebStore } from '../store/useWebStore';

interface FaqModalProps {
  onClose: () => void;
}

const WIN_PATTERNS = [
  { title: 'Across (Row)', example: 'A2–D2', cells: [5, 6, 7, 8] },
  { title: 'Down (Col)', example: 'C1–C4', cells: [2, 7, 12, 17] },
  { title: 'Diagonal (\\)', example: 'A1–D4', cells: [0, 6, 12, 18] },
  { title: 'Diagonal (/)', example: 'E2–B5', cells: [9, 13, 17, 21] },
];

const FAQ_ENTRIES = [
  {
    id: 'goal',
    q: 'How do I win a match? (All 3 Win Types)',
    a: 'Connect 4 touching squares in a straight line (row, column, or diagonal) to win immediately. If the board ends or both players hit 0⚡ with no 4-in-a-row, Most Squares wins — then Most Energy Left breaks ties.',
  },
  {
    id: 'bidding',
    q: 'How do secret bids & exact ties work?',
    a: 'Both players start with 100⚡ Energy (65⚡ on Tight Tank Tuesdays) and secretly bid on the pulsing BID square. Higher bid wins the square — but BOTH players spend what they bid! Exact ties lock the square forever (✕).',
  },
  {
    id: 'mystery',
    q: 'What is inside the glowing ? Mystery Square?',
    a: 'Every match hides 1 of 5 thrilling surprises for whoever wins it: ⚡ +25⚡ Energy Jackpot, 💸 Full Bid Refund, ⚡⚡ Double Claim (grabs an adjacent square), 🧛 Energy Siphon (steals up to 15⚡ from your rival!), or 💥 Rival Shatter (locks a rival square into ✕, breaking 3-in-a-row threats!).',
  },
  {
    id: 'shadow',
    q: 'What is Shadow Mode (Hidden Energy)?',
    a: 'Available in Practice, Private Friend Rooms, Board Dares, and Shadow Mondays: your rival’s exact Energy shows only a rough HIGH / MID / LOW / 0⚡ gauge and exact bids stay secret until Match Over.',
  },
  {
    id: 'daily',
    q: 'How do Daily Duel, Daily Twists & Streaks work?',
    a: 'Every day at midnight UTC, every player worldwide gets the exact same 5×5 board and a rotating Daily Twist (Shadow Monday, 65⚡ Tight Tank Tuesday, Double Mystery Wednesday, High-Stakes Clash Thursday, Center Bounty Friday, Weekend Championship). Your 1st run posts to the shared iOS + Web Global Leaderboard.',
  },
  {
    id: 'friends',
    q: 'How do Private Friend Rooms & Board Dares work?',
    a: 'Create a Private Room in the Friends tab (No Timer by default, or toggle 10s Blitz / Shadow Mode) and send the clickable web link — friends can join instantly on Web or iOS! After winning solo, send a Board Dare link so a friend tries to beat your leftover Energy on your exact 5×5 board.',
  },
  {
    id: 'ranks',
    q: 'How do Rating, Ranks & Online Quotas work?',
    a: `Only Online Ranked 1v1 changes your Rating. Free accounts get ${FREE_DAILY_ONLINE_LIMIT} Online Ranked matches/day, plus unlimited Practice, Daily Duel, and Private Friend Rooms forever. Ranks: Bronze (<1000), Silver (1000+), Gold (1200+), Platinum (1400+), Master (1600+).`,
  },
];

export const FaqModal: React.FC<FaqModalProps> = ({ onClose }) => {
  const elo = useWebStore((s) => s.profile.elo);
  const rank = getRankProgress(elo);
  const [openId, setOpenId] = useState('goal');

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="How to Play and FAQ">
      <div className="modal-card">
        <div className="row-between" style={{ marginBottom: 12 }}>
          <h2 className="card-title" style={{ margin: 0 }}>
            ❓ How to Play &amp; FAQ
          </h2>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>
            Close
          </button>
        </div>

        <div className="list-stack">
          {FAQ_ENTRIES.map((item) => {
            const isOpen = openId === item.id;
            return (
              <div
                key={item.id}
                style={{
                  background: isOpen ? 'var(--surface-elevated)' : 'var(--bg)',
                  border: `1.5px solid ${isOpen ? 'var(--p1)' : 'var(--border)'}`,
                  borderRadius: 14,
                  padding: 12,
                }}
              >
                <button
                  type="button"
                  className="row-between"
                  style={{ width: '100%', textAlign: 'left', fontWeight: 800, fontSize: 14 }}
                  onClick={() => setOpenId(isOpen ? '' : item.id)}
                >
                  <span>{item.q}</span>
                  <span>{isOpen ? '▲' : '▼'}</span>
                </button>
                {isOpen && (
                  <div style={{ marginTop: 8 }}>
                    <p className="card-sub" style={{ fontSize: 13 }}>
                      {item.a}
                    </p>
                    {item.id === 'goal' && (
                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: 'repeat(4, 1fr)',
                          gap: 8,
                          marginTop: 10,
                        }}
                      >
                        {WIN_PATTERNS.map((pat) => (
                          <div
                            key={pat.title}
                            style={{
                              background: 'var(--bg)',
                              border: '1px solid var(--border)',
                              borderRadius: 10,
                              padding: 8,
                              textAlign: 'center',
                            }}
                          >
                            <div className="mini-grid">
                              {Array.from({ length: 25 }, (_, i) => (
                                <div
                                  key={i}
                                  className={`mini-cell ${pat.cells.includes(i) ? 'lit' : ''}`}
                                />
                              ))}
                            </div>
                            <div style={{ fontSize: 10.5, fontWeight: 800 }}>{pat.title}</div>
                          </div>
                        ))}
                      </div>
                    )}
                    {item.id === 'ranks' && (
                      <div
                        className="pill pill-p1"
                        style={{ marginTop: 10, fontSize: 12 }}
                      >
                        Your Rank: {rank.tier.name} ({elo})
                        {rank.nextTierName
                          ? ` · ${rank.pointsToNext} pts to ${rank.nextTierName}`
                          : ' · Max Rank!'}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
