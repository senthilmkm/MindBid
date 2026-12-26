import {
  createRandomSeed,
  decodeBoardChallenge,
  LEGAL_URLS,
  LIVE_ONLINE_DISPLAY_THRESHOLD,
  PERSONALITY_DISPLAY_NAME,
} from '@engine';
import React, { useEffect, useRef, useState } from 'react';
import { DailyTab } from './components/DailyTab';
import { FaqModal } from './components/FaqModal';
import { FriendsTab } from './components/FriendsTab';
import { HistoryModal } from './components/HistoryModal';
import { MatchArena } from './components/MatchArena';
import { MatchmakingModal } from './components/MatchmakingModal';
import { PlayTab } from './components/PlayTab';
import { ProfileTab } from './components/ProfileTab';
import { TutorialModal } from './components/TutorialModal';
import {
  joinFriendRoom,
  subscribeToOnlinePresence,
  supabase,
} from './services/supabase';
import { useWebStore, WebTab } from './store/useWebStore';
import type { ActiveMatchLaunch } from './types/match';

const NAV_TABS: readonly { id: WebTab; icon: string; label: string }[] = [
  { id: 'play', icon: '⚡', label: 'Play' },
  { id: 'daily', icon: '🏆', label: 'Daily' },
  { id: 'friends', icon: '👥', label: 'Friends' },
  { id: 'profile', icon: '👤', label: 'Profile' },
];

export const App: React.FC = () => {
  const activeTab = useWebStore((s) => s.activeTab);
  const themeId = useWebStore((s) => s.themeId);
  const getTheme = useWebStore((s) => s.getTheme);
  const profile = useWebStore((s) => s.profile);
  const isOnlineReady = useWebStore((s) => s.isOnlineReady);
  const liveOnlineCount = useWebStore((s) => s.liveOnlineCount);
  const soundEnabled = useWebStore((s) => s.soundEnabled);
  const toast = useWebStore((s) => s.toast);

  const setActiveTab = useWebStore((s) => s.setActiveTab);
  const setSoundEnabled = useWebStore((s) => s.setSoundEnabled);
  const setLiveOnlineCount = useWebStore((s) => s.setLiveOnlineCount);
  const showToast = useWebStore((s) => s.showToast);
  const bootOnlineSession = useWebStore((s) => s.bootOnlineSession);

  const [activeLaunch, setActiveLaunch] = useState<ActiveMatchLaunch | null>(null);
  const [showMatchmaking, setShowMatchmaking] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [showFaq, setShowFaq] = useState(false);
  const [showTutorial, setShowTutorial] = useState(false);

  const urlHandledRef = useRef(false);

  // Sync selected MindBid theme to CSS custom properties
  useEffect(() => {
    const theme = getTheme();
    const root = document.documentElement;
    root.style.setProperty('--bg', theme.bg);
    root.style.setProperty('--surface', theme.surface);
    root.style.setProperty('--surface-elevated', theme.surfaceElevated);
    root.style.setProperty('--border', theme.border);
    root.style.setProperty('--text', theme.text);
    root.style.setProperty('--text-muted', theme.textMuted);
    root.style.setProperty('--p1', theme.p1);
    root.style.setProperty('--p1-text', theme.p1Text);
    root.style.setProperty('--p2', theme.p2);
    root.style.setProperty('--p2-text', theme.p2Text);
    root.style.setProperty('--tie-bg', theme.tieBg);
    root.style.setProperty('--tie-text', theme.tieText);
    root.style.setProperty('--active-bid', theme.activeBid);
    root.style.setProperty('--surge', theme.surge);
    root.style.setProperty('--success', theme.success);
    root.style.setProperty('--warning', theme.warning);
    root.style.setProperty('--danger', theme.danger);
  }, [themeId, getTheme]);

  // Boot anonymous Supabase session once on mount
  useEffect(() => {
    void bootOnlineSession();
  }, [bootOnlineSession]);

  // Presence live online counter (visible tab only, zero DB writes)
  useEffect(() => {
    if (!isOnlineReady || !profile.id) return;
    let channel: ReturnType<typeof subscribeToOnlinePresence> | null = null;

    const connect = () => {
      if (channel || document.visibilityState === 'hidden') return;
      channel = subscribeToOnlinePresence(profile.id, (count) => {
        setLiveOnlineCount(count);
      });
    };

    const disconnect = () => {
      if (!channel) return;
      const ch = channel;
      channel = null;
      void supabase.removeChannel(ch);
    };

    connect();
    const onVis = () => {
      if (document.visibilityState === 'visible') connect();
      else disconnect();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      disconnect();
    };
  }, [isOnlineReady, profile.id, setLiveOnlineCount]);

  // Auto-dismiss toasts
  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => showToast(null), 3200);
    return () => window.clearTimeout(id);
  }, [toast, showToast]);

  // Deep link query handling: ?dare=MB-..., ?room=ABCD, ?tab=daily|friends|profile
  useEffect(() => {
    if (urlHandledRef.current) return;
    const params = new URLSearchParams(window.location.search);
    const dareParam = params.get('dare');
    const roomParam = params.get('room');
    const tabParam = params.get('tab');

    if (tabParam === 'daily' || tabParam === 'friends' || tabParam === 'profile') {
      setActiveTab(tabParam);
    }

    if (dareParam) {
      const challenge = decodeBoardChallenge(dareParam);
      if (challenge) {
        urlHandledRef.current = true;
        setActiveLaunch({
          kind: 'local',
          mode: 'practice',
          personality: challenge.personality,
          seed: challenge.seed,
          isShadow: Boolean(challenge.isShadow),
          opponentName: PERSONALITY_DISPLAY_NAME[challenge.personality],
          challenge,
        });
      }
      return;
    }

    if (roomParam && isOnlineReady) {
      const cleanCode = roomParam.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 4);
      if (cleanCode.length === 4) {
        urlHandledRef.current = true;
        void joinFriendRoom(cleanCode)
          .then((match) => {
            setActiveLaunch({ kind: 'online', match });
          })
          .catch((err) => {
            setActiveTab('friends');
            showToast(err instanceof Error ? err.message : `Could not join room ${cleanCode}`);
          });
      }
    }
  }, [isOnlineReady, setActiveTab, showToast]);

  return (
    <div className="app-shell">
      {/* Top Bar */}
      <header className="top-nav">
        <div className="top-nav-inner">
          <button
            type="button"
            className="brand-btn"
            onClick={() => {
              setActiveLaunch(null);
              setActiveTab('play');
            }}
          >
            <span className="brand-bolt">⚡</span>
            <span>MindBid</span>
          </button>

          {!activeLaunch && (
            <nav className="desktop-tabs" aria-label="Main Navigation">
              {NAV_TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className={`desktop-tab ${activeTab === t.id ? 'active' : ''}`}
                  aria-current={activeTab === t.id ? 'page' : undefined}
                  onClick={() => setActiveTab(t.id)}
                >
                  <span>{t.icon}</span>
                  <span>{t.label}</span>
                </button>
              ))}
            </nav>
          )}

          <div className="nav-right">
            {liveOnlineCount >= LIVE_ONLINE_DISPLAY_THRESHOLD && (
              <span className="live-pill" data-testid="nav-live-pill">
                <span className="live-dot" />
                {liveOnlineCount} Online
              </span>
            )}
            <button
              type="button"
              className="icon-pill"
              aria-label={soundEnabled ? 'Mute sound' : 'Unmute sound'}
              title={soundEnabled ? 'Sound On' : 'Sound Off'}
              onClick={() => setSoundEnabled(!soundEnabled)}
            >
              {soundEnabled ? '🔊' : '🔇'}
            </button>
            <a
              className="ios-cta-pill"
              href={LEGAL_URLS.appStore}
              target="_blank"
              rel="noopener noreferrer"
            >
               iOS App
            </a>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className={`main-content ${activeLaunch ? 'in-arena' : ''}`}>
        {activeLaunch ? (
          <MatchArena
            key={
              activeLaunch.kind === 'online'
                ? activeLaunch.match.id
                : `${activeLaunch.mode}-${activeLaunch.seed}-${activeLaunch.isShadow}`
            }
            launch={activeLaunch}
            onExit={() => setActiveLaunch(null)}
            onLaunchNext={(next) => setActiveLaunch(next)}
          />
        ) : activeTab === 'play' ? (
          <PlayTab
            onStartMatchmaking={() => setShowMatchmaking(true)}
            onLaunchLocal={(launch) => setActiveLaunch(launch)}
            onOpenTutorial={() => setShowTutorial(true)}
            onOpenHistory={() => setShowHistory(true)}
            onOpenFaq={() => setShowFaq(true)}
            onGoDaily={() => setActiveTab('daily')}
          />
        ) : activeTab === 'daily' ? (
          <DailyTab onLaunchDaily={(launch) => setActiveLaunch(launch)} />
        ) : activeTab === 'friends' ? (
          <FriendsTab
            onLaunchOnline={(launch) => setActiveLaunch(launch)}
            onLaunchDare={(launch) => setActiveLaunch(launch)}
          />
        ) : (
          <ProfileTab
            onOpenHistory={() => setShowHistory(true)}
            onOpenFaq={() => setShowFaq(true)}
            onOpenTutorial={() => setShowTutorial(true)}
          />
        )}
      </main>

      {/* Mobile Bottom Tab Bar */}
      {!activeLaunch && (
        <nav className="bottom-tabs" aria-label="Mobile Navigation">
          {NAV_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              className={`bottom-tab ${activeTab === t.id ? 'active' : ''}`}
              aria-current={activeTab === t.id ? 'page' : undefined}
              onClick={() => setActiveTab(t.id)}
            >
              <span className="tab-icon">{t.icon}</span>
              <span>{t.label}</span>
            </button>
          ))}
        </nav>
      )}

      {/* Modals */}
      {showMatchmaking && (
        <MatchmakingModal
          onCancel={() => setShowMatchmaking(false)}
          onMatchedOnline={(launch) => {
            setShowMatchmaking(false);
            setActiveLaunch(launch);
          }}
          onFallbackRankedBot={(launch) => {
            setShowMatchmaking(false);
            setActiveLaunch(launch);
          }}
        />
      )}

      {showHistory && <HistoryModal onClose={() => setShowHistory(false)} />}
      {showFaq && <FaqModal onClose={() => setShowFaq(false)} />}
      {showTutorial && (
        <TutorialModal
          onClose={() => setShowTutorial(false)}
          onStartPractice={() =>
            setActiveLaunch({
              kind: 'local',
              mode: 'practice',
              personality: 'steady',
              seed: createRandomSeed(),
              isShadow: false,
              opponentName: 'Steady AI',
            })
          }
        />
      )}

      {toast && (
        <div className="toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </div>
  );
};
