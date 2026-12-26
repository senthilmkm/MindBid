import {
  formatShortDate,
  getActiveDailyStreak,
  getDailyDateKey,
  getDailySeed,
  getDailyTwist,
} from '@engine';
import React, { useEffect, useState } from 'react';
import { playWebSound } from '../services/sound';
import {
  DailyLeaderboardEntry,
  fetchDailyLeaderboard,
  hasCompletedDailyRun,
} from '../services/supabase';
import { useWebStore } from '../store/useWebStore';
import type { LocalMatchLaunch } from '../types/match';

interface DailyTabProps {
  onLaunchDaily: (launch: LocalMatchLaunch) => void;
}

function formatUtcResetCountdown(now: Date): string {
  const nextMidnightUtc = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate() + 1,
    0,
    0,
    0
  );
  const diffSec = Math.max(0, Math.floor((nextMidnightUtc - now.getTime()) / 1000));
  const hrs = Math.floor(diffSec / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  const secs = diffSec % 60;
  return `${String(hrs).padStart(2, '0')}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
}

export const DailyTab: React.FC<DailyTabProps> = ({ onLaunchDaily }) => {
  const profile = useWebStore((s) => s.profile);
  const isOnlineReady = useWebStore((s) => s.isOnlineReady);
  const dailyStreak = useWebStore((s) => s.dailyStreak);
  const completedDailyDateKey = useWebStore((s) => s.completedDailyDateKey);
  const officialDailyLockedDateKey = useWebStore((s) => s.officialDailyLockedDateKey);
  const soundEnabled = useWebStore((s) => s.soundEnabled);

  const [todayKey] = useState(() => getDailyDateKey());
  const [countdown, setCountdown] = useState(() => formatUtcResetCountdown(new Date()));
  const [leaderboard, setLeaderboard] = useState<DailyLeaderboardEntry[]>([]);
  const [loadingBoard, setLoadingBoard] = useState(false);
  const [remoteCompleted, setRemoteCompleted] = useState(false);

  const twist = getDailyTwist(todayKey);
  const activeStreak = getActiveDailyStreak(dailyStreak, todayKey);
  const hasOfficialAttemptUsed =
    remoteCompleted ||
    completedDailyDateKey === todayKey ||
    officialDailyLockedDateKey === todayKey;

  useEffect(() => {
    const id = window.setInterval(() => {
      setCountdown(formatUtcResetCountdown(new Date()));
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      setLoadingBoard(true);
      try {
        const [rows, done] = await Promise.all([
          fetchDailyLeaderboard(todayKey),
          isOnlineReady
            ? hasCompletedDailyRun(profile.id, todayKey)
            : Promise.resolve(false),
        ]);
        if (!alive) return;
        setLeaderboard(rows);
        setRemoteCompleted(done);
      } finally {
        if (alive) setLoadingBoard(false);
      }
    };
    void load();
    return () => {
      alive = false;
    };
  }, [todayKey, isOnlineReady, profile.id, completedDailyDateKey]);

  const handlePlayDaily = () => {
    playWebSound('lock', soundEnabled);
    onLaunchDaily({
      kind: 'local',
      mode: 'daily',
      personality: 'shark',
      seed: getDailySeed(todayKey),
      isShadow: twist.isShadow,
      opponentName: 'Daily Master',
      dailyDateKey: todayKey,
      dailyTwist: twist,
      isOfficialDaily: !hasOfficialAttemptUsed,
    });
  };

  return (
    <div>
      <section className="card card-hero" aria-label="Daily Mind Duel">
        <div className="row-between">
          <span className="section-kicker">DAILY DUEL · {formatShortDate(todayKey)} (UTC)</span>
          <div className="row-wrap">
            {activeStreak > 0 && (
              <span className="pill pill-amber">🔥 {activeStreak}d Streak</span>
            )}
            <span className="pill">⏳ {countdown}</span>
          </div>
        </div>

        <h1 className="card-title" style={{ fontSize: 24, marginTop: 8 }}>
          {twist.emoji} {twist.title}
        </h1>
        <p className="card-sub">{twist.description}</p>

        <div className="row-wrap" style={{ margin: '14px 0' }}>
          <span className="pill pill-p1">⚡ {twist.startEnergy} Start Energy</span>
          <span className="pill">{twist.doubleMystery ? '❓❓ 2 Mysteries' : '❓ 1 Mystery'}</span>
          {twist.isShadow && <span className="pill pill-surge">🕶️ Shadow Active</span>}
          {twist.clashPenalty > 0 && (
            <span className="pill pill-danger">💣 Clash -{twist.clashPenalty}⚡</span>
          )}
          {twist.centerBounty > 0 && (
            <span className="pill pill-amber">🔥 C3 = +{twist.centerBounty}⚡</span>
          )}
        </div>

        <button
          type="button"
          className="btn btn-amber btn-block"
          onClick={handlePlayDaily}
        >
          {hasOfficialAttemptUsed
            ? '🔄 Replay Today’s Board (Practice)'
            : '🏆 Play Today’s Official Daily Duel'}
        </button>

        <p className="card-sub" style={{ marginTop: 10, fontSize: 12.5 }}>
          {hasOfficialAttemptUsed
            ? 'Your official score is locked in for today. Replay anytime for fun!'
            : 'Same exact 5×5 board worldwide. Your 1st attempt posts to today’s Global Leaderboard and builds your Daily Streak.'}
        </p>
      </section>

      {/* Global Daily Leaderboard */}
      <section className="card" aria-label="Today's Global Leaderboard">
        <div className="row-between" style={{ marginBottom: 12 }}>
          <div>
            <span className="section-kicker">IOS + WEB COMBINED</span>
            <h2 className="card-title" style={{ fontSize: 18 }}>
              🌍 Today’s Global Leaderboard
            </h2>
          </div>
          <span className="pill">{leaderboard.length} runs</span>
        </div>

        {loadingBoard ? (
          <p className="card-sub">Loading today’s scores…</p>
        ) : leaderboard.length === 0 ? (
          <p className="card-sub">
            No scores posted yet for {formatShortDate(todayKey)}. Be the first to claim #1!
          </p>
        ) : (
          <div className="list-stack">
            {leaderboard.map((row, idx) => {
              const isMe = row.user_id === profile.id;
              const name = row.profiles?.username || 'Player';
              return (
                <div
                  key={row.id}
                  className={`list-row ${isMe ? 'highlight' : ''}`}
                >
                  <div className="row-wrap" style={{ gap: 10 }}>
                    <span
                      style={{
                        width: 26,
                        fontWeight: 900,
                        color: idx < 3 ? 'var(--active-bid)' : 'var(--text-muted)',
                      }}
                    >
                      #{idx + 1}
                    </span>
                    <div>
                      <div style={{ fontWeight: 800, fontSize: 14 }}>
                        {name} {isMe ? '(You)' : ''}
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        {row.won ? '🏆 Won' : '⚔️ Played'} · {row.tiles_owned} squares ·{' '}
                        {row.rounds_played} rounds
                      </div>
                    </div>
                  </div>
                  <span className="pill pill-p1">{row.energy_left}⚡ left</span>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
