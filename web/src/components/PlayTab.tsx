import {
  BotPersonality,
  createRandomSeed,
  getDailyDateKey,
  getDailyTwist,
  getOnlineQuotaStatus,
  getRankProgress,
  LIVE_ONLINE_DISPLAY_THRESHOLD,
} from '@engine';
import React, { useState } from 'react';
import { playWebSound } from '../services/sound';
import { useWebStore } from '../store/useWebStore';
import type { LocalMatchLaunch } from '../types/match';

interface PlayTabProps {
  onStartMatchmaking: () => void;
  onLaunchLocal: (launch: LocalMatchLaunch) => void;
  onOpenTutorial: () => void;
  onOpenHistory: () => void;
  onOpenFaq: () => void;
  onGoDaily: () => void;
}

const PRACTICE_BOTS: readonly {
  id: BotPersonality;
  emoji: string;
  label: string;
  desc: string;
}[] = [
  { id: 'steady', emoji: '🌱', label: 'Easy', desc: 'Balanced & friendly' },
  { id: 'bluffer', emoji: '🎭', label: 'Tricky', desc: 'Baits & traps' },
  { id: 'shark', emoji: '🦈', label: 'Hard', desc: 'Reads your habits' },
];

export const PlayTab: React.FC<PlayTabProps> = ({
  onStartMatchmaking,
  onLaunchLocal,
  onOpenTutorial,
  onOpenHistory,
  onOpenFaq,
  onGoDaily,
}) => {
  const profile = useWebStore((s) => s.profile);
  const winStreak = useWebStore((s) => s.winStreak);
  const liveOnlineCount = useWebStore((s) => s.liveOnlineCount);
  const soundEnabled = useWebStore((s) => s.soundEnabled);
  const matchHistory = useWebStore((s) => s.matchHistory);

  const [difficulty, setDifficulty] = useState<BotPersonality>('bluffer');
  const [shadowPractice, setShadowPractice] = useState(false);

  const todayKey = getDailyDateKey();
  const todayTwist = getDailyTwist(todayKey);
  const quota = getOnlineQuotaStatus(profile, todayKey);
  const rank = getRankProgress(profile.elo);

  const handleStartPractice = () => {
    playWebSound('tap', soundEnabled);
    const botLabel =
      difficulty === 'steady'
        ? 'Steady AI'
        : difficulty === 'bluffer'
          ? 'Bluffer AI'
          : 'Shark AI';
    onLaunchLocal({
      kind: 'local',
      mode: 'practice',
      personality: difficulty,
      seed: createRandomSeed(),
      isShadow: shadowPractice,
      opponentName: botLabel,
    });
  };

  return (
    <div>
      {/* Hero Play Online Card */}
      <section className="card card-hero" aria-label="Play Online Ranked 1v1">
        <div className="row-between">
          <span className="section-kicker">ONLINE RANKED 1V1</span>
          <div className="row-wrap">
            {liveOnlineCount >= LIVE_ONLINE_DISPLAY_THRESHOLD && (
              <span className="live-pill" data-testid="play-live-pill">
                <span className="live-dot" />
                {liveOnlineCount} Online
              </span>
            )}
            {winStreak > 0 && (
              <span className="pill pill-amber">🔥 {winStreak} Streak</span>
            )}
            <span className="pill pill-p1">
              {rank.tier.name} · {profile.elo}
            </span>
          </div>
        </div>

        <h1 className="card-title" style={{ fontSize: 25, marginTop: 8 }}>
          Outthink. Outbluff. Connect 4.
        </h1>
        <p className="card-sub">
          Both players start with 100⚡ Energy and secretly bid for the pulsing square.
          10s turn timer · affects Rating · cross-play with iOS &amp; Web.
        </p>

        <div style={{ margin: '14px 0' }}>
          <div className="row-between" style={{ fontSize: 12, marginBottom: 6 }}>
            <span style={{ color: 'var(--text-muted)', fontWeight: 700 }}>
              {rank.nextTierName
                ? `${rank.pointsToNext} pts to ${rank.nextTierName}`
                : 'Top Rank Reached!'}
            </span>
            <span style={{ color: 'var(--text-muted)', fontWeight: 700 }}>
              {quota.isLifetime
                ? '∞ Unlimited Online'
                : `${quota.remaining}/${quota.limit} free online left today`}
            </span>
          </div>
          <div className="progress-track">
            <div className="progress-fill" style={{ width: `${rank.progressPct}%` }} />
          </div>
        </div>

        <button
          type="button"
          className="btn btn-primary btn-block"
          onClick={() => {
            playWebSound('lock', soundEnabled);
            onStartMatchmaking();
          }}
          disabled={!quota.allowed}
        >
          ⚡ {quota.allowed ? 'Play Online Now' : 'Daily Free Online Limit Reached'}
        </button>

        {!quota.allowed && (
          <p className="card-sub" style={{ marginTop: 8, textAlign: 'center' }}>
            Free online games reset at midnight UTC. Practice AI, Daily Duel &amp; Private Friend Rooms are always unlimited!
          </p>
        )}
      </section>

      {/* Today's Daily Twist Banner */}
      <section className="card" aria-label="Today's Daily Twist">
        <div className="row-between">
          <div>
            <span className="section-kicker">TODAY’S GLOBAL DAILY TWIST</span>
            <h2 className="card-title" style={{ fontSize: 18 }}>
              {todayTwist.emoji} {todayTwist.title}
            </h2>
            <p className="card-sub">{todayTwist.description}</p>
          </div>
          <button
            type="button"
            className="btn btn-amber btn-sm"
            onClick={() => {
              playWebSound('tap', soundEnabled);
              onGoDaily();
            }}
          >
            Play Daily →
          </button>
        </div>
      </section>

      {/* Practice vs. AI Card */}
      <section className="card" aria-label="Practice vs AI">
        <div className="row-between">
          <div>
            <span className="section-kicker">UNLIMITED · NO TIMER · UNRANKED</span>
            <h2 className="card-title">Practice vs. AI</h2>
          </div>
          <span className="pill">Free Forever</span>
        </div>
        <p className="card-sub">
          Sharpen your baits, test Shadow Mode, and send Board Dares to friends.
        </p>

        <div className="diff-grid" role="radiogroup" aria-label="AI Difficulty">
          {PRACTICE_BOTS.map((bot) => (
            <button
              key={bot.id}
              type="button"
              role="radio"
              aria-checked={difficulty === bot.id}
              className={`diff-btn ${difficulty === bot.id ? 'active' : ''}`}
              onClick={() => {
                playWebSound('tap', soundEnabled);
                setDifficulty(bot.id);
              }}
            >
              <div style={{ fontSize: 20 }}>{bot.emoji}</div>
              <div className="diff-title">{bot.label}</div>
              <div className="diff-sub">{bot.desc}</div>
            </button>
          ))}
        </div>

        <div className="toggle-row" style={{ marginBottom: 12 }}>
          <div>
            <div className="toggle-label">🕶️ Shadow Mode (Hidden Energy)</div>
            <div className="toggle-hint">
              Rival Energy shows HIGH / MID / LOW and bids stay secret until Match Over.
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-label="Shadow Mode"
            aria-checked={shadowPractice}
            className="switch"
            onClick={() => {
              playWebSound('tap', soundEnabled);
              setShadowPractice((v) => !v);
            }}
          >
            <span className="switch-knob" />
          </button>
        </div>

        <button
          type="button"
          className="btn btn-secondary btn-block"
          onClick={handleStartPractice}
        >
          {shadowPractice ? '🕶️ Start Shadow Practice' : '🤖 Start Practice Match'}
        </button>
      </section>

      {/* Quick Actions */}
      <div className="quick-grid">
        <button
          type="button"
          className="quick-tile"
          onClick={() => {
            playWebSound('tap', soundEnabled);
            onOpenTutorial();
          }}
        >
          <span className="quick-emoji">🎓</span>
          <div>
            <div className="quick-title">30s Tutorial</div>
            <div className="quick-sub">Learn &amp; bait fast</div>
          </div>
        </button>

        <button
          type="button"
          className="quick-tile"
          onClick={() => {
            playWebSound('tap', soundEnabled);
            onOpenHistory();
          }}
        >
          <span className="quick-emoji">📅</span>
          <div>
            <div className="quick-title">Match History</div>
            <div className="quick-sub">{matchHistory.length} games logged</div>
          </div>
        </button>

        <button
          type="button"
          className="quick-tile"
          onClick={() => {
            playWebSound('tap', soundEnabled);
            onOpenFaq();
          }}
        >
          <span className="quick-emoji">❓</span>
          <div>
            <div className="quick-title">Rules &amp; FAQ</div>
            <div className="quick-sub">Modes, ranks &amp; tips</div>
          </div>
        </button>
      </div>
    </div>
  );
};
