import {
  createRandomSeed,
  generateDefaultCallsign,
  MATCHMAKING_TIMEOUT_SECONDS,
  personalityForElo,
} from '@engine';
import React, { useEffect, useRef, useState } from 'react';
import {
  fetchMatchById,
  findRecentMatchedRankedGame,
  joinMatchmaking,
  leaveMatchmaking,
  MatchRow,
  supabase,
  subscribeToNewMatchedGame,
} from '../services/supabase';
import { useWebStore } from '../store/useWebStore';
import type { LocalMatchLaunch, OnlineMatchLaunch } from '../types/match';

interface MatchmakingModalProps {
  onCancel: () => void;
  onMatchedOnline: (launch: OnlineMatchLaunch) => void;
  onFallbackRankedBot: (launch: LocalMatchLaunch) => void;
}

export const MatchmakingModal: React.FC<MatchmakingModalProps> = ({
  onCancel,
  onMatchedOnline,
  onFallbackRankedBot,
}) => {
  const profile = useWebStore((s) => s.profile);
  const winStreak = useWebStore((s) => s.winStreak);
  const isOnlineReady = useWebStore((s) => s.isOnlineReady);

  const [secondsLeft, setSecondsLeft] = useState(MATCHMAKING_TIMEOUT_SECONDS);
  const [statusText, setStatusText] = useState('Searching for an online rival near your Rating…');
  const resolvedRef = useRef(false);

  useEffect(() => {
    const searchSinceIso = new Date(Date.now() - 60_000).toISOString();
    let channel: ReturnType<typeof subscribeToNewMatchedGame> | null = null;

    const enterOnlineMatch = (match: MatchRow) => {
      if (resolvedRef.current) return;
      resolvedRef.current = true;
      onMatchedOnline({ kind: 'online', match });
    };

    const enterRankedBot = () => {
      if (resolvedRef.current) return;
      resolvedRef.current = true;
      void leaveMatchmaking().catch(() => {});
      const personality = personalityForElo(profile.elo, winStreak);
      onFallbackRankedBot({
        kind: 'local',
        mode: 'ranked_bot',
        personality,
        seed: createRandomSeed(),
        isShadow: false,
        opponentName: generateDefaultCallsign(),
        opponentElo: Math.max(850, profile.elo + Math.round((Math.random() - 0.5) * 90)),
      });
    };

    const attemptQueue = async () => {
      if (!isOnlineReady || resolvedRef.current) return;
      try {
        const res = await joinMatchmaking();
        if (resolvedRef.current) return;
        if (res.status === 'matched' && res.match_id) {
          const match = await fetchMatchById(res.match_id);
          enterOnlineMatch(match);
          return;
        }
        if (res.status === 'daily_limit_reached') {
          resolvedRef.current = true;
          onCancel();
          return;
        }
        const recent = await findRecentMatchedRankedGame(profile.id, searchSinceIso);
        if (recent) enterOnlineMatch(recent);
      } catch {
        setStatusText('Pairing you with a Ranked Rival…');
      }
    };

    if (isOnlineReady) {
      channel = subscribeToNewMatchedGame(profile.id, enterOnlineMatch);
      void attemptQueue();
    } else {
      setStatusText('Offline — launching Ranked AI opponent…');
    }

    const pollTimer = window.setInterval(() => {
      void attemptQueue();
    }, 2500);

    const countdownTimer = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          enterRankedBot();
          return 0;
        }
        if (prev === 7) {
          setStatusText('Widening Rating range to match any live player…');
        }
        return prev - 1;
      });
    }, 1000);

    return () => {
      window.clearInterval(pollTimer);
      window.clearInterval(countdownTimer);
      if (channel) void supabase.removeChannel(channel);
      if (!resolvedRef.current) {
        void leaveMatchmaking().catch(() => {});
      }
    };
  }, [isOnlineReady, profile.id, profile.elo, winStreak, onCancel, onMatchedOnline, onFallbackRankedBot]);

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Matchmaking">
      <div className="modal-card" style={{ textAlign: 'center', maxWidth: 420 }}>
        <div style={{ fontSize: 40, marginBottom: 8 }}>⚡</div>
        <h2 className="card-title">Finding Ranked Rival</h2>
        <p className="card-sub" style={{ marginBottom: 16 }}>
          {statusText}
        </p>
        <div className="pill pill-p1" style={{ fontSize: 15, padding: '8px 16px', marginBottom: 18 }}>
          ⏱️ {secondsLeft}s
        </div>
        <button
          type="button"
          className="btn btn-secondary btn-block"
          onClick={() => {
            resolvedRef.current = true;
            void leaveMatchmaking().catch(() => {});
            onCancel();
          }}
        >
          Cancel Search
        </button>
      </div>
    </div>
  );
};
