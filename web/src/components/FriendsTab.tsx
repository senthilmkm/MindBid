import {
  BoardChallenge,
  getHeadToHeadRecord,
  PERSONALITY_DISPLAY_NAME,
} from '@engine';
import React, { useEffect, useState } from 'react';
import {
  formatWebRoomInvite,
  parseSmartJoinInput,
  shareOrCopyText,
} from '../services/share';
import { playWebSound } from '../services/sound';
import {
  createFriendRoom,
  joinFriendRoom,
  leaveFriendMatch,
  MatchRow,
} from '../services/supabase';
import { useWebStore } from '../store/useWebStore';
import type { LocalMatchLaunch, OnlineMatchLaunch } from '../types/match';

interface FriendsTabProps {
  onLaunchOnline: (launch: OnlineMatchLaunch) => void;
  onLaunchDare: (launch: LocalMatchLaunch) => void;
}

export const FriendsTab: React.FC<FriendsTabProps> = ({
  onLaunchOnline,
  onLaunchDare,
}) => {
  const profile = useWebStore((s) => s.profile);
  const isOnlineReady = useWebStore((s) => s.isOnlineReady);
  const activeMatches = useWebStore((s) => s.activeMatches);
  const matchHistory = useWebStore((s) => s.matchHistory);
  const soundEnabled = useWebStore((s) => s.soundEnabled);
  const refreshActiveMatches = useWebStore((s) => s.refreshActiveMatches);
  const showToast = useWebStore((s) => s.showToast);

  const [isShadow, setIsShadow] = useState(false);
  const [useLiveTimer, setUseLiveTimer] = useState(false);
  const [creating, setCreating] = useState(false);
  const [joining, setJoining] = useState(false);
  const [joinInput, setJoinInput] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [leavingId, setLeavingId] = useState<string | null>(null);

  useEffect(() => {
    void refreshActiveMatches();
  }, [refreshActiveMatches]);

  const handleCreateRoom = async () => {
    setErrorMsg(null);
    if (!isOnlineReady) {
      setErrorMsg('Connecting to online servers… try again in a moment.');
      return;
    }
    setCreating(true);
    playWebSound('lock', soundEnabled);
    try {
      const mode = useLiveTimer ? 'friend_live' : 'friend_async';
      const match = await createFriendRoom(mode, isShadow);
      await refreshActiveMatches();
      if (match.room_code) {
        const text = formatWebRoomInvite(match.room_code, isShadow, useLiveTimer);
        const res = await shareOrCopyText(text, `MindBid Room ${match.room_code}`);
        if (res === 'copied') {
          showToast(`Room ${match.room_code} created & invite link copied!`);
        }
      }
      onLaunchOnline({ kind: 'online', match });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not create room');
      await refreshActiveMatches();
    } finally {
      setCreating(false);
    }
  };

  const launchChallenge = (challenge: BoardChallenge) => {
    onLaunchDare({
      kind: 'local',
      mode: 'practice',
      personality: challenge.personality,
      seed: challenge.seed,
      isShadow: Boolean(challenge.isShadow),
      opponentName: PERSONALITY_DISPLAY_NAME[challenge.personality],
      challenge,
    });
  };

  const handleSmartJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const parsed = parseSmartJoinInput(joinInput);
    if (parsed.kind === 'invalid') {
      setErrorMsg('Enter a 4-letter Room Code, Board Dare code, or invite link.');
      return;
    }

    if (parsed.kind === 'dare') {
      playWebSound('lock', soundEnabled);
      setJoinInput('');
      launchChallenge(parsed.challenge);
      return;
    }

    if (!isOnlineReady) {
      setErrorMsg('Connecting to online servers… try again in a moment.');
      return;
    }

    setJoining(true);
    playWebSound('lock', soundEnabled);
    try {
      const match = await joinFriendRoom(parsed.roomCode);
      setJoinInput('');
      await refreshActiveMatches();
      onLaunchOnline({ kind: 'online', match });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not join room');
    } finally {
      setJoining(false);
    }
  };

  const handleLeaveRoom = async (match: MatchRow) => {
    setLeavingId(match.id);
    playWebSound('tap', soundEnabled);
    try {
      await leaveFriendMatch(match.id);
      await refreshActiveMatches();
      showToast(match.status === 'waiting' ? 'Room cancelled.' : 'Left friend match.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not cancel room');
    } finally {
      setLeavingId(null);
    }
  };

  const handleCopyInvite = async (match: MatchRow) => {
    if (!match.room_code) return;
    const text = formatWebRoomInvite(
      match.room_code,
      Boolean(match.is_shadow),
      match.mode === 'friend_live'
    );
    const res = await shareOrCopyText(text, `MindBid Room ${match.room_code}`);
    showToast(res === 'failed' ? `Room code: ${match.room_code}` : `Invite link copied!`);
  };

  const friendRooms = activeMatches.filter(
    (m) => m.mode === 'friend_live' || m.mode === 'friend_async'
  );

  return (
    <div>
      {/* Card 1: Create Private Room */}
      <section className="card card-hero" aria-label="Create Private Friend Room">
        <div className="row-between">
          <span className="section-kicker">CROSS-PLAY · IOS &amp; WEB · FREE FOREVER</span>
          <span className="pill pill-surge">Unranked</span>
        </div>
        <h1 className="card-title">Create Private Room</h1>
        <p className="card-sub">
          Share a 4-letter code or clickable web link. Your friend can join right in their browser or in the iOS app!
        </p>

        <div className="list-stack" style={{ margin: '14px 0' }}>
          <div className="toggle-row">
            <div>
              <div className="toggle-label">🕶️ Shadow Mode</div>
              <div className="toggle-hint">Hide rival’s Energy &amp; bids until Match Over.</div>
            </div>
            <button
              type="button"
              role="switch"
              aria-label="Friend Shadow Mode"
              aria-checked={isShadow}
              className="switch"
              onClick={() => {
                playWebSound('tap', soundEnabled);
                setIsShadow((v) => !v);
              }}
            >
              <span className="switch-knob" />
            </button>
          </div>

          <div className="toggle-row">
            <div>
              <div className="toggle-label">⏱️ 10s Turn Timer</div>
              <div className="toggle-hint">
                Off by default for relaxed play. Turn on for fast 10s Blitz duels.
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-label="10s Turn Timer"
              aria-checked={useLiveTimer}
              className="switch"
              onClick={() => {
                playWebSound('tap', soundEnabled);
                setUseLiveTimer((v) => !v);
              }}
            >
              <span className="switch-knob" />
            </button>
          </div>
        </div>

        <button
          type="button"
          className="btn btn-primary btn-block"
          onClick={handleCreateRoom}
          disabled={creating}
        >
          {creating
            ? 'Creating Room…'
            : isShadow
              ? '🕶️ Create Shadow Room'
              : '👥 Create Private Room'}
        </button>
      </section>

      {/* Card 2: Join by Room Code or Board Dare */}
      <section className="card" aria-label="Join by Code or Board Dare">
        <span className="section-kicker">JOIN FRIEND OR BOARD DARE</span>
        <h2 className="card-title" style={{ fontSize: 19 }}>
          Paste a Room Code, Dare Code, or Link
        </h2>
        <p className="card-sub" style={{ marginBottom: 12 }}>
          Works with 4-letter codes (e.g. <strong>K9TR</strong>), Board Dares (<strong>MB-...</strong>), or full invite links.
        </p>

        <form onSubmit={handleSmartJoin} className="input-row">
          <input
            type="text"
            className="text-input"
            placeholder="Code or invite link…"
            aria-label="Room Code or Board Dare"
            value={joinInput}
            onChange={(e) => setJoinInput(e.target.value)}
          />
          <button
            type="submit"
            className="btn btn-amber"
            disabled={joining || !joinInput.trim()}
            style={{ flexShrink: 0 }}
          >
            {joining ? 'Joining…' : 'Join →'}
          </button>
        </form>

        {errorMsg && (
          <p style={{ color: 'var(--danger)', fontSize: 13, fontWeight: 700, marginTop: 10 }}>
            {errorMsg}
          </p>
        )}
      </section>

      {/* Active Friend Rooms */}
      {friendRooms.length > 0 && (
        <section className="card" aria-label="Active Friend Matches">
          <div className="row-between" style={{ marginBottom: 10 }}>
            <h2 className="card-title" style={{ fontSize: 18, margin: 0 }}>
              Active Friend Rooms ({friendRooms.length}/5)
            </h2>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => void refreshActiveMatches()}
            >
              Refresh
            </button>
          </div>

          <div className="list-stack">
            {friendRooms.map((match) => {
              const mySlot = match.player1_id === profile.id ? 1 : 2;
              const myLocked = mySlot === 1 ? match.p1_locked : match.p2_locked;
              const statusLabel =
                match.status === 'waiting'
                  ? 'Waiting for friend to join'
                  : myLocked
                    ? 'Waiting for rival’s bid'
                    : '⚡ Your turn to bid!';
              const h2h = getHeadToHeadRecord(matchHistory, 'Friend');

              return (
                <div key={match.id} className="list-row">
                  <div>
                    <div className="row-wrap" style={{ gap: 6 }}>
                      <strong style={{ fontSize: 16, letterSpacing: '0.08em' }}>
                        {match.room_code || 'ROOM'}
                      </strong>
                      {match.is_shadow && <span className="pill pill-surge">🕶️ Shadow</span>}
                      <span className="pill">
                        {match.mode === 'friend_live' ? '⏱️ 10s' : 'No Timer'}
                      </span>
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
                      {statusLabel} · Round {match.current_round}
                      {h2h.total > 0 ? ` · Series ${h2h.wins}–${h2h.losses}` : ''}
                    </div>
                  </div>

                  <div className="row-wrap" style={{ gap: 6 }}>
                    {match.status === 'waiting' && match.room_code && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => void handleCopyInvite(match)}
                      >
                        📋 Invite
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => onLaunchOnline({ kind: 'online', match })}
                    >
                      Open
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger-ghost btn-sm"
                      aria-label={`Cancel room ${match.room_code}`}
                      disabled={leavingId === match.id}
                      onClick={() => void handleLeaveRoom(match)}
                    >
                      ✕
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
