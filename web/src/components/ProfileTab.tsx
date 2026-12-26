import {
  getActiveDailyStreak,
  getDailyDateKey,
  getRankProgress,
  LEGAL_URLS,
} from '@engine';
import { THEME_LIST, ThemeId } from '@themes';
import React, { useEffect, useState } from 'react';
import { playWebSound } from '../services/sound';
import { useWebStore } from '../store/useWebStore';

interface ProfileTabProps {
  onOpenHistory: () => void;
  onOpenFaq: () => void;
  onOpenTutorial: () => void;
}

export const ProfileTab: React.FC<ProfileTabProps> = ({
  onOpenHistory,
  onOpenFaq,
  onOpenTutorial,
}) => {
  const profile = useWebStore((s) => s.profile);
  const themeId = useWebStore((s) => s.themeId);
  const soundEnabled = useWebStore((s) => s.soundEnabled);
  const winStreak = useWebStore((s) => s.winStreak);
  const dailyStreak = useWebStore((s) => s.dailyStreak);
  const setThemeId = useWebStore((s) => s.setThemeId);
  const setSoundEnabled = useWebStore((s) => s.setSoundEnabled);
  const updateDisplayName = useWebStore((s) => s.updateDisplayName);
  const showToast = useWebStore((s) => s.showToast);

  const [nameInput, setNameInput] = useState(profile.username);
  const [saving, setSaving] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);

  useEffect(() => {
    setNameInput(profile.username);
  }, [profile.username]);

  const rank = getRankProgress(profile.elo);
  const totalRanked = profile.wins + profile.losses + profile.draws;
  const winRate =
    totalRanked > 0
      ? Math.max(0, Math.min(100, Math.round((profile.wins / totalRanked) * 100)))
      : 0;
  const activeDaily = getActiveDailyStreak(dailyStreak, getDailyDateKey());
  const nameChanged = nameInput.trim() !== profile.username;

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nameChanged) return;
    setNameError(null);
    setSaving(true);
    const res = await updateDisplayName(nameInput);
    setSaving(false);
    if (!res.ok) {
      setNameError(res.error ?? 'Could not save display name.');
    } else {
      playWebSound('win_round', soundEnabled);
      showToast('Display name saved!');
    }
  };

  return (
    <div>
      {/* Identity & Stats */}
      <section className="card card-hero" aria-label="Player Profile">
        <div className="row-between">
          <div>
            <span className="section-kicker">PLAYER PROFILE</span>
            <h1 className="card-title">{profile.username}</h1>
          </div>
          <span className="pill pill-p1" style={{ fontSize: 13 }}>
            {rank.tier.name} · {profile.elo}
          </span>
        </div>

        <form onSubmit={handleSaveName} style={{ marginTop: 12 }}>
          <label
            htmlFor="display-name-input"
            style={{ display: 'block', fontSize: 12, fontWeight: 800, color: 'var(--text-muted)', marginBottom: 6 }}
          >
            DISPLAY NAME (3–18 CHARACTERS)
          </label>
          <div className="input-row">
            <input
              id="display-name-input"
              type="text"
              maxLength={18}
              className="text-input"
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
            />
            <button
              type="submit"
              className="btn btn-primary"
              disabled={!nameChanged || saving}
              style={{ flexShrink: 0 }}
            >
              {saving ? 'Saving…' : 'Save'}
            </button>
          </div>
          {nameError && (
            <p style={{ color: 'var(--danger)', fontSize: 12.5, fontWeight: 700, marginTop: 6 }}>
              {nameError}
            </p>
          )}
        </form>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(4, 1fr)',
            gap: 8,
            marginTop: 16,
          }}
        >
          <div className="list-row" style={{ flexDirection: 'column', alignItems: 'center', padding: 10 }}>
            <strong style={{ fontSize: 18 }}>{profile.wins}-{profile.losses}</strong>
            <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Ranked W–L</span>
          </div>
          <div className="list-row" style={{ flexDirection: 'column', alignItems: 'center', padding: 10 }}>
            <strong style={{ fontSize: 18 }}>{winRate}%</strong>
            <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Win Rate</span>
          </div>
          <div className="list-row" style={{ flexDirection: 'column', alignItems: 'center', padding: 10 }}>
            <strong style={{ fontSize: 18 }}>{profile.best_bait_amount}⚡</strong>
            <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Best Bait</span>
          </div>
          <div className="list-row" style={{ flexDirection: 'column', alignItems: 'center', padding: 10 }}>
            <strong style={{ fontSize: 18 }}>{activeDaily > 0 ? `🔥 ${activeDaily}d` : `${winStreak}`}</strong>
            <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
              {activeDaily > 0 ? 'Daily Streak' : 'Win Streak'}
            </span>
          </div>
        </div>
      </section>

      {/* 6 Board Themes */}
      <section className="card" aria-label="Board Themes">
        <div className="row-between">
          <div>
            <span className="section-kicker">ALL 6 ARENA THEMES UNLOCKED ON WEB</span>
            <h2 className="card-title" style={{ fontSize: 19 }}>
              Board Theme
            </h2>
          </div>
        </div>

        <div className="theme-grid">
          {THEME_LIST.map((t) => {
            const selected = t.id === themeId;
            return (
              <button
                key={t.id}
                type="button"
                aria-pressed={selected}
                className="theme-swatch"
                style={{
                  background: t.surface,
                  color: t.text,
                  borderColor: selected ? t.p1 : t.border,
                }}
                onClick={() => {
                  playWebSound('tap', soundEnabled);
                  setThemeId(t.id as ThemeId);
                }}
              >
                <div className="theme-dots">
                  <span className="theme-dot" style={{ background: t.p1 }} />
                  <span className="theme-dot" style={{ background: t.p2 }} />
                  <span className="theme-dot" style={{ background: t.activeBid }} />
                  <span className="theme-dot" style={{ background: t.surge }} />
                </div>
                <div style={{ fontSize: 13.5, fontWeight: 900 }}>{t.name}</div>
                <div style={{ fontSize: 11, color: t.textMuted }}>
                  {selected ? '✓ Active' : 'Tap to equip'}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Preferences & Help */}
      <section className="card" aria-label="Preferences and Help">
        <div className="toggle-row" style={{ marginBottom: 12 }}>
          <div>
            <div className="toggle-label">🔊 Arcade Sound Effects</div>
            <div className="toggle-hint">Synthesized bid lock, bait, and victory chimes.</div>
          </div>
          <button
            type="button"
            role="switch"
            aria-label="Sound Effects"
            aria-checked={soundEnabled}
            className="switch"
            onClick={() => setSoundEnabled(!soundEnabled)}
          >
            <span className="switch-knob" />
          </button>
        </div>

        <div className="list-stack">
          <button type="button" className="btn btn-secondary btn-block" onClick={onOpenHistory}>
            📅 View Match History &amp; Calendar
          </button>
          <button type="button" className="btn btn-secondary btn-block" onClick={onOpenFaq}>
            ❓ How to Play &amp; FAQ
          </button>
          <button type="button" className="btn btn-secondary btn-block" onClick={onOpenTutorial}>
            🎓 Replay 30-Second Tutorial
          </button>
          <a
            href={LEGAL_URLS.appStore}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-primary btn-block"
          >
             Get MindBid on the iOS App Store (Free)
          </a>
        </div>
      </section>
    </div>
  );
};
