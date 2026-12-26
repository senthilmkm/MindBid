import {
  BoardChallenge,
  calculateEloDelta,
  clampBid,
  computeBotBid,
  countTiles,
  createInitialMatchState,
  evaluateBoardChallenge,
  getHeadToHeadRecord,
  getLocalDateKey,
  getMatchAwardTitle,
  getMatchPointThreat,
  getMysteryRewardForSeed,
  getNextOpenTileIndex,
  getShadowEnergyGauge,
  indexToCoord,
  LEGAL_URLS,
  LIVE_ROUND_SECONDS,
  MatchEngineState,
  PlayerSlot,
  QUICK_REACTIONS,
  QuickReactionId,
  resolveRound,
  RoundResult,
  sanitizeAuctionOrder,
  sanitizeBoardState,
} from '@engine';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  formatWebDareText,
  formatWebRoomInvite,
  formatWebShareCard,
  shareOrCopyText,
} from '../services/share';
import { playWebSound } from '../services/sound';
import {
  claimRoundTimeout,
  fetchMatchById,
  fetchResolvedMatchRounds,
  MatchRow,
  recordBotRankedResult,
  requestFriendRematch,
  ResolvedMatchRoundRow,
  sendMatchReaction,
  submitDailyRun,
  submitOnlineBid,
  subscribeToMatch,
  supabase,
} from '../services/supabase';
import { useWebStore } from '../store/useWebStore';
import type { ActiveMatchLaunch, LocalMatchLaunch } from '../types/match';
import { BidControls } from './BidControls';
import { BoardGrid } from './BoardGrid';
import { RevealBanner } from './RevealBanner';

interface MatchArenaProps {
  launch: ActiveMatchLaunch;
  onExit: () => void;
  onLaunchNext: (next: ActiveMatchLaunch) => void;
}

function buildEngineFromOnlineMatch(m: MatchRow): MatchEngineState {
  const auctionOrder = sanitizeAuctionOrder(m.auction_order);
  const board = sanitizeBoardState(m.board_state);
  const surgeTileIndex = auctionOrder[(m.surge_round || 5) - 1] ?? auctionOrder[4];
  const winnerSlot: PlayerSlot | null =
    m.winner_id === null ? null : m.winner_id === m.player1_id ? 1 : 2;
  return {
    seed: m.seed,
    auctionOrder,
    surgeRound: m.surge_round || 5,
    surgeTileIndex,
    mysteryReward: getMysteryRewardForSeed(m.seed),
    board,
    p1Energy: m.p1_energy,
    p2Energy: m.p2_energy,
    currentRound: m.current_round,
    status: m.status === 'finished' || m.status === 'abandoned' ? 'finished' : 'active',
    winnerSlot,
    winReason: m.win_reason,
    winLine: m.win_line,
    history: m.last_round_result ? [m.last_round_result] : [],
    lastRoundResult: m.last_round_result,
    biggestBluff: m.biggest_bluff,
  };
}

export const MatchArena: React.FC<MatchArenaProps> = ({
  launch,
  onExit,
  onLaunchNext,
}) => {
  const profile = useWebStore((s) => s.profile);
  const soundEnabled = useWebStore((s) => s.soundEnabled);
  const matchHistory = useWebStore((s) => s.matchHistory);
  const setProfile = useWebStore((s) => s.setProfile);
  const addHistoryItem = useWebStore((s) => s.addHistoryItem);
  const recordWinStreakResult = useWebStore((s) => s.recordWinStreakResult);
  const markDailyCompleted = useWebStore((s) => s.markDailyCompleted);
  const refreshActiveMatches = useWebStore((s) => s.refreshActiveMatches);
  const showToast = useWebStore((s) => s.showToast);

  const isOnline = launch.kind === 'online';
  const isShadow = isOnline ? Boolean(launch.match.is_shadow) : launch.isShadow;
  const isTimed = isOnline
    ? launch.match.mode === 'ranked' || launch.match.mode === 'friend_live'
    : launch.mode === 'ranked_bot';

  const [localState, setLocalState] = useState<MatchEngineState>(() => {
    if (launch.kind === 'local') {
      const tw = launch.dailyTwist;
      return createInitialMatchState(launch.seed, {
        startEnergy: tw?.startEnergy,
        doubleMystery: tw?.doubleMystery,
        clashPenalty: tw?.clashPenalty,
        centerBounty: tw?.centerBounty,
      });
    }
    return buildEngineFromOnlineMatch(launch.match);
  });

  const [onlineMatch, setOnlineMatch] = useState<MatchRow | null>(
    launch.kind === 'online' ? launch.match : null
  );
  const [resolvedOnlineRounds, setResolvedOnlineRounds] = useState<ResolvedMatchRoundRow[]>([]);
  const [bid, setBid] = useState(10);
  const [submitting, setSubmitting] = useState(false);
  const [revealResult, setRevealResult] = useState<RoundResult | null>(null);
  const [shake, setShake] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(LIVE_ROUND_SECONDS);
  const [reviewMode, setReviewMode] = useState(false);
  const [selectedReviewTile, setSelectedReviewTile] = useState<number | null>(null);
  const [incomingReaction, setIncomingReaction] = useState<string | null>(null);
  const [eloDelta, setEloDelta] = useState<number | null>(null);
  const [rematchLoading, setRematchLoading] = useState(false);

  const channelRef = useRef<ReturnType<typeof subscribeToMatch> | null>(null);
  const finalizedRef = useRef(false);
  const lastRoundShownRef = useRef<number>(0);

  const engineState = useMemo(
    () => (onlineMatch ? buildEngineFromOnlineMatch(onlineMatch) : localState),
    [onlineMatch, localState]
  );

  const mySlot: PlayerSlot = onlineMatch
    ? onlineMatch.player1_id === profile.id
      ? 1
      : 2
    : 1;
  const oppSlot: PlayerSlot = mySlot === 1 ? 2 : 1;
  const myEnergy = mySlot === 1 ? engineState.p1Energy : engineState.p2Energy;
  const oppEnergy = mySlot === 1 ? engineState.p2Energy : engineState.p1Energy;
  const myTiles = countTiles(engineState.board, mySlot);
  const oppTiles = countTiles(engineState.board, oppSlot);

  const isWaitingForFriend = onlineMatch?.status === 'waiting';
  const myLockedOnline = onlineMatch
    ? mySlot === 1
      ? onlineMatch.p1_locked
      : onlineMatch.p2_locked
    : false;
  const isFinished = engineState.status === 'finished';

  const activeTileIndex =
    !isFinished && !isWaitingForFriend
      ? engineState.auctionOrder[engineState.currentRound - 1] ?? null
      : null;
  const nextTileIndex =
    !isFinished && !isWaitingForFriend
      ? getNextOpenTileIndex(
          engineState.board,
          engineState.auctionOrder,
          engineState.currentRound
        )
      : null;
  const activeCoord = activeTileIndex !== null ? indexToCoord(activeTileIndex) : '—';
  const threat = getMatchPointThreat(engineState.board, activeTileIndex, mySlot);

  const opponentLabel = isOnline
    ? onlineMatch?.mode === 'ranked'
      ? 'Online Rival'
      : launch.opponentName || 'Friend'
    : launch.opponentName;

  const triggerShake = useCallback(() => {
    setShake(true);
    window.setTimeout(() => setShake(false), 450);
  }, []);

  const playRoundFeedback = useCallback(
    (res: RoundResult, finished: boolean, winner: PlayerSlot | null) => {
      if (finished) {
        triggerShake();
        playWebSound(winner === mySlot ? 'victory' : 'defeat', soundEnabled);
        return;
      }
      if (res.tag === 'BAITED') {
        triggerShake();
        playWebSound('bait', soundEnabled);
      } else if (res.surgeWon) {
        triggerShake();
        playWebSound('mystery', soundEnabled);
      } else if (res.winner === 3) {
        playWebSound('clash', soundEnabled);
      } else if (res.winner === mySlot) {
        playWebSound('win_round', soundEnabled);
      } else {
        playWebSound('lose_round', soundEnabled);
      }
    },
    [mySlot, soundEnabled, triggerShake]
  );

  // Clamp slider bid whenever energy drops
  useEffect(() => {
    setBid((prev) => clampBid(prev, myEnergy));
  }, [myEnergy]);

  // Subscribe to Realtime updates for online matches
  useEffect(() => {
    if (!onlineMatch) return;
    const matchId = onlineMatch.id;

    const handleUpdate = (updated: MatchRow) => {
      setOnlineMatch(updated);
      if (
        updated.last_round_result &&
        updated.last_round_result.round > lastRoundShownRef.current
      ) {
        lastRoundShownRef.current = updated.last_round_result.round;
        setRevealResult(updated.last_round_result);
        const winnerSlot: PlayerSlot | null =
          updated.winner_id === null
            ? null
            : updated.winner_id === updated.player1_id
              ? 1
              : 2;
        playRoundFeedback(
          updated.last_round_result,
          updated.status === 'finished',
          winnerSlot
        );
        window.setTimeout(() => setRevealResult(null), 2000);
      }
      if (updated.rematch_match_id) {
        void fetchMatchById(updated.rematch_match_id)
          .then((rematch) => onLaunchNext({ kind: 'online', match: rematch }))
          .catch(() => {});
      }
    };

    const ch = subscribeToMatch(matchId, handleUpdate, ({ senderId, reactionId }) => {
      if (senderId === profile.id) return;
      const found = QUICK_REACTIONS.find((r) => r.id === reactionId);
      if (found) {
        setIncomingReaction(found.label);
        window.setTimeout(() => setIncomingReaction(null), 2600);
      }
    });
    channelRef.current = ch;

    const poll = window.setInterval(() => {
      void fetchMatchById(matchId)
        .then(handleUpdate)
        .catch(() => {});
    }, 3000);

    return () => {
      window.clearInterval(poll);
      if (channelRef.current) {
        void supabase.removeChannel(channelRef.current);
        channelRef.current = null;
      }
    };
  }, [onlineMatch?.id, profile.id, playRoundFeedback, onLaunchNext]);

  // Load resolved rounds when online match finishes (for Board Review & Reveal Hidden Bids)
  useEffect(() => {
    if (!onlineMatch || !isFinished) return;
    void fetchResolvedMatchRounds(onlineMatch.id).then(setResolvedOnlineRounds);
  }, [onlineMatch?.id, isFinished]);

  // Finalize stats, history, Rating, and Daily submission once per match
  useEffect(() => {
    if (!isFinished || finalizedRef.current) return;
    finalizedRef.current = true;

    const iWon = engineState.winnerSlot === mySlot;
    const isDraw = engineState.winnerSlot === null;
    const outcome: 'win' | 'loss' | 'draw' = iWon ? 'win' : isDraw ? 'draw' : 'loss';
    const roundsPlayed = Math.max(
      1,
      engineState.history.length || Math.min(25, engineState.currentRound)
    );
    const bestBait =
      engineState.biggestBluff && engineState.biggestBluff.winnerSlot === mySlot
        ? engineState.biggestBluff.wastedEnergy
        : 0;

    const mode = isOnline ? onlineMatch!.mode : launch.mode;
    addHistoryItem({
      id: isOnline ? onlineMatch!.id : `local-${launch.seed}-${Date.now()}`,
      dateKey: getLocalDateKey(),
      playedAt: new Date().toISOString(),
      mode,
      opponentName: opponentLabel,
      outcome,
      myTiles,
      oppTiles,
      myEnergyLeft: myEnergy,
      roundsPlayed,
      winReason: engineState.winReason,
      biggestBaitEnergy: bestBait,
      ...(isShadow ? { isShadow: true } : {}),
    });

    if (mode === 'ranked' || mode === 'ranked_bot') {
      recordWinStreakResult(outcome);
      if (!isOnline && launch.mode === 'ranked_bot') {
        const oppElo = launch.opponentElo ?? 1000;
        const delta = calculateEloDelta(
          profile.elo,
          oppElo,
          iWon ? 1 : isDraw ? 0.5 : 0,
          profile.matches_played
        );
        setEloDelta(delta);
        void recordBotRankedResult({
          won: iWon,
          draw: isDraw,
          opponentElo: oppElo,
          bestBait,
        }).then((updated) => {
          if (updated) {
            setProfile(updated);
          } else {
            setProfile({
              ...profile,
              elo: Math.max(100, profile.elo + delta),
              matches_played: profile.matches_played + 1,
              wins: profile.wins + (iWon ? 1 : 0),
              losses: profile.losses + (!iWon && !isDraw ? 1 : 0),
              draws: profile.draws + (isDraw ? 1 : 0),
              best_bait_amount: Math.max(profile.best_bait_amount, bestBait),
            });
          }
        });
      }
    }

    if (!isOnline && launch.mode === 'daily' && launch.dailyDateKey) {
      if (launch.isOfficialDaily) {
        markDailyCompleted(launch.dailyDateKey, true);
        void submitDailyRun({
          dayKey: launch.dailyDateKey,
          won: iWon,
          tilesOwned: myTiles,
          energyLeft: myEnergy,
          roundsPlayed,
        }).catch(() => {});
      }
    }

    if (isOnline) {
      void refreshActiveMatches();
    }
  }, [
    isFinished,
    engineState,
    mySlot,
    isOnline,
    onlineMatch,
    launch,
    opponentLabel,
    myTiles,
    oppTiles,
    myEnergy,
    isShadow,
    profile,
    addHistoryItem,
    recordWinStreakResult,
    setProfile,
    markDailyCompleted,
    refreshActiveMatches,
  ]);

  const handleLockBid = useCallback(
    async (overrideBid?: number) => {
      if (submitting || isFinished || isWaitingForFriend || myLockedOnline) return;
      const lockedBid = clampBid(overrideBid ?? bid, myEnergy);
      playWebSound('lock', soundEnabled);

      if (onlineMatch) {
        setSubmitting(true);
        try {
          const updated = await submitOnlineBid(
            onlineMatch.id,
            onlineMatch.current_round,
            lockedBid
          );
          setOnlineMatch(updated);
          if (
            updated.last_round_result &&
            updated.last_round_result.round > lastRoundShownRef.current
          ) {
            lastRoundShownRef.current = updated.last_round_result.round;
            setRevealResult(updated.last_round_result);
            const wSlot: PlayerSlot | null =
              updated.winner_id === null
                ? null
                : updated.winner_id === updated.player1_id
                  ? 1
                  : 2;
            playRoundFeedback(
              updated.last_round_result,
              updated.status === 'finished',
              wSlot
            );
            window.setTimeout(() => setRevealResult(null), 2000);
          }
        } catch (err) {
          showToast(err instanceof Error ? err.message : 'Bid failed — retry');
        } finally {
          setSubmitting(false);
        }
        return;
      }

      if (launch.kind !== 'local') return;
      const botBid = computeBotBid({
        board: localState.board,
        auctionOrder: localState.auctionOrder,
        currentRound: localState.currentRound,
        surgeRound: localState.surgeRound,
        botSlot: 2,
        botEnergy: localState.p2Energy,
        opponentEnergy: localState.p1Energy,
        personality: launch.personality,
        history: localState.history,
      });

      const next = resolveRound(localState, lockedBid, botBid);
      setLocalState(next);
      if (next.lastRoundResult) {
        setRevealResult(next.lastRoundResult);
        playRoundFeedback(
          next.lastRoundResult,
          next.status === 'finished',
          next.winnerSlot
        );
        window.setTimeout(() => setRevealResult(null), 2000);
      }
      setSecondsLeft(LIVE_ROUND_SECONDS);
    },
    [
      submitting,
      isFinished,
      isWaitingForFriend,
      myLockedOnline,
      bid,
      myEnergy,
      soundEnabled,
      onlineMatch,
      launch,
      localState,
      playRoundFeedback,
      showToast,
    ]
  );

  // 10s Shot Clock for timed modes (pauses during reveal overlay)
  useEffect(() => {
    if (!isTimed || isFinished || isWaitingForFriend || revealResult) return;

    if (onlineMatch?.round_deadline) {
      const updateFromDeadline = () => {
        const diff = Math.ceil(
          (Date.parse(onlineMatch.round_deadline!) - Date.now()) / 1000
        );
        setSecondsLeft(Math.max(0, diff));
        if (diff <= 0) {
          if (!myLockedOnline) {
            void handleLockBid(0);
          } else {
            void claimRoundTimeout(onlineMatch.id, onlineMatch.current_round)
              .then(setOnlineMatch)
              .catch(() => {});
          }
        }
      };
      updateFromDeadline();
      const id = window.setInterval(updateFromDeadline, 500);
      return () => window.clearInterval(id);
    }

    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          void handleLockBid(0);
          return LIVE_ROUND_SECONDS;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [
    isTimed,
    isFinished,
    isWaitingForFriend,
    revealResult,
    onlineMatch?.id,
    onlineMatch?.round_deadline,
    onlineMatch?.current_round,
    myLockedOnline,
    handleLockBid,
  ]);

  const handleAutoPassRest = () => {
    if (launch.kind !== 'local' || isFinished || myEnergy > 0) return;
    let st = localState;
    let safety = 0;
    while (st.status === 'active' && safety < 25) {
      const botBid = computeBotBid({
        board: st.board,
        auctionOrder: st.auctionOrder,
        currentRound: st.currentRound,
        surgeRound: st.surgeRound,
        botSlot: 2,
        botEnergy: st.p2Energy,
        opponentEnergy: st.p1Energy,
        personality: launch.personality,
        history: st.history,
      });
      st = resolveRound(st, 0, botBid);
      safety++;
    }
    setLocalState(st);
    playWebSound(st.winnerSlot === 1 ? 'victory' : 'defeat', soundEnabled);
  };

  const handleSafeExit = () => {
    // Anti-exploit parity with iOS:
    // 1) Leaving Ranked AI mid-game counts as a forfeit loss
    if (
      !isFinished &&
      launch.kind === 'local' &&
      launch.mode === 'ranked_bot' &&
      localState.currentRound > 1
    ) {
      const oppElo = launch.opponentElo ?? 1000;
      const delta = calculateEloDelta(profile.elo, oppElo, 0, profile.matches_played);
      recordWinStreakResult('loss');
      void recordBotRankedResult({
        won: false,
        draw: false,
        opponentElo: oppElo,
        bestBait: 0,
      }).then((updated) => {
        if (updated) setProfile(updated);
      });
      showToast(`Ranked forfeit recorded (${delta} Rating).`);
    }

    // 2) Leaving Official Daily Duel after Round 1 locks today's official attempt
    if (
      !isFinished &&
      launch.kind === 'local' &&
      launch.mode === 'daily' &&
      launch.isOfficialDaily &&
      launch.dailyDateKey &&
      localState.currentRound > 1
    ) {
      markDailyCompleted(launch.dailyDateKey, false);
      void submitDailyRun({
        dayKey: launch.dailyDateKey,
        won: false,
        tilesOwned: myTiles,
        energyLeft: myEnergy,
        roundsPlayed: localState.currentRound - 1,
      }).catch(() => {});
      showToast('Official Daily Duel attempt locked for today.');
    }

    onExit();
  };

  const award = isFinished ? getMatchAwardTitle(engineState, mySlot, isShadow) : null;
  const dareVerdict =
    isFinished && launch.kind === 'local' && launch.challenge
      ? evaluateBoardChallenge(launch.challenge, {
          won: engineState.winnerSlot === mySlot,
          myEnergyLeft: myEnergy,
          roundsPlayed: Math.max(1, engineState.history.length),
        })
      : null;

  const myShareTitle = isOnline
    ? onlineMatch?.mode === 'ranked'
      ? 'Ranked Online'
      : 'Friend Duel'
    : launch.mode === 'daily'
      ? `Daily Duel (${launch.dailyDateKey})`
      : launch.mode === 'ranked_bot'
        ? 'Ranked Online'
        : 'Practice AI';

  const handleShareResult = async () => {
    const h2h =
      isOnline && (onlineMatch?.mode === 'friend_live' || onlineMatch?.mode === 'friend_async')
        ? getHeadToHeadRecord(matchHistory, opponentLabel)
        : null;
    const seriesLine =
      h2h && h2h.total > 0
        ? `⚔️ Series vs ${opponentLabel}: You ${h2h.wins}–${h2h.losses}`
        : null;

    const text = formatWebShareCard({
      title: myShareTitle,
      board: engineState.board,
      mySlot,
      winnerSlot: engineState.winnerSlot,
      winReason: engineState.winReason,
      myEnergyLeft: myEnergy,
      roundsPlayed: Math.max(1, engineState.history.length || engineState.currentRound),
      biggestBluff: engineState.biggestBluff,
      award,
      isShadow,
      seriesLine,
    });
    const res = await shareOrCopyText(text, 'MindBid Result');
    showToast(res === 'failed' ? 'Could not copy card' : 'Share card copied!');
  };

  const handleDareFriend = async () => {
    if (launch.kind !== 'local') return;
    const challenge: BoardChallenge = {
      seed: launch.seed,
      personality: launch.personality,
      targetEnergy: myEnergy,
      targetRounds: Math.max(1, engineState.history.length),
      challengerName: profile.username,
      ...(isShadow ? { isShadow: true } : {}),
    };
    const awardLine = award ? `${award.emoji} ${award.label}` : null;
    const text = formatWebDareText(challenge, awardLine);
    const res = await shareOrCopyText(text, 'MindBid Board Dare');
    showToast(res === 'failed' ? 'Could not copy Dare link' : '🔥 Playable Board Dare link copied!');
  };

  const handlePlayAgain = async () => {
    playWebSound('lock', soundEnabled);
    if (onlineMatch && (onlineMatch.mode === 'friend_live' || onlineMatch.mode === 'friend_async')) {
      setRematchLoading(true);
      try {
        const rematch = await requestFriendRematch(onlineMatch.id);
        onLaunchNext({ kind: 'online', match: rematch });
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not start rematch');
      } finally {
        setRematchLoading(false);
      }
      return;
    }

    if (launch.kind === 'local') {
      const nextLaunch: LocalMatchLaunch = {
        ...launch,
        seed:
          launch.mode === 'daily'
            ? launch.seed
            : 10000 + Math.floor(Math.random() * 900000),
        isOfficialDaily: false,
      };
      onLaunchNext(nextLaunch);
      return;
    }

    onExit();
  };

  // Build unified round log for Board Review & Shadow Reveal
  const reviewRounds = useMemo(() => {
    if (onlineMatch && resolvedOnlineRounds.length > 0) {
      return resolvedOnlineRounds.map((r) => ({
        round: r.round_num,
        tileIndex: r.tile_index,
        coord: indexToCoord(r.tile_index),
        p1Bid: r.p1_bid,
        p2Bid: r.p2_bid,
        winner: r.outcome,
      }));
    }
    return [...engineState.history].reverse().map((r) => ({
      round: r.round,
      tileIndex: r.tileIndex,
      coord: r.coord,
      p1Bid: r.p1Bid,
      p2Bid: r.p2Bid,
      winner: r.winner,
    }));
  }, [onlineMatch, resolvedOnlineRounds, engineState.history]);

  const selectedRoundInfo =
    selectedReviewTile !== null
      ? reviewRounds.find((r) => r.tileIndex === selectedReviewTile) ?? null
      : null;

  const shadowGauge = getShadowEnergyGauge(oppEnergy);

  return (
    <div className="arena-wrap" data-testid="match-arena">
      {/* Arena Header */}
      <div className="arena-header">
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={handleSafeExit}
        >
          ← Exit
        </button>

        <div className="row-wrap" style={{ gap: 6, justifyContent: 'center' }}>
          {isShadow && <span className="pill pill-surge">🕶️ Shadow</span>}
          {launch.kind === 'local' && launch.dailyTwist && (
            <span className="pill pill-amber">{launch.dailyTwist.shortLabel}</span>
          )}
          {onlineMatch?.room_code && (
            <span className="pill pill-p1">Room {onlineMatch.room_code}</span>
          )}
          <span className="pill">
            Rd {Math.min(25, engineState.currentRound)}/25
          </span>
        </div>

        {isTimed && !isFinished ? (
          <div
            className={`shot-clock ${secondsLeft <= 3 ? 'danger' : secondsLeft <= 5 ? 'warn' : ''}`}
            data-testid="shot-clock"
          >
            ⏱️ {secondsLeft}s
          </div>
        ) : (
          <span className="pill" style={{ fontSize: 11 }}>
            No Timer
          </span>
        )}
      </div>

      {/* Dare Target Banner */}
      {launch.kind === 'local' && launch.challenge && !isFinished && (
        <div className="threat-banner both">
          🎯 BOARD DARE: Beat {launch.challenge.challengerName}’s {launch.challenge.targetEnergy}⚡ left!
        </div>
      )}

      {/* Waiting for Friend Lobby */}
      {isWaitingForFriend && onlineMatch?.room_code && (
        <div className="card card-hero" style={{ textAlign: 'center' }}>
          <span className="section-kicker">WAITING FOR FRIEND TO JOIN</span>
          <h2
            style={{
              fontSize: 38,
              letterSpacing: '0.2em',
              margin: '8px 0',
              color: 'var(--p1)',
            }}
          >
            {onlineMatch.room_code}
          </h2>
          <p className="card-sub" style={{ marginBottom: 14 }}>
            Share this link — your friend plays immediately in their browser or iOS app!
          </p>
          <button
            type="button"
            className="btn btn-primary btn-block"
            onClick={async () => {
              const text = formatWebRoomInvite(
                onlineMatch.room_code!,
                isShadow,
                onlineMatch.mode === 'friend_live'
              );
              const res = await shareOrCopyText(text, `MindBid Room ${onlineMatch.room_code}`);
              showToast(res === 'failed' ? `Code: ${onlineMatch.room_code}` : 'Invite link copied!');
            }}
          >
            📋 Copy Playable Invite Link
          </button>
        </div>
      )}

      {/* Responsive Arena Body: single column on mobile, side-by-side on laptop/desktop */}
      <div className="arena-body">
        <div className="arena-board-col">
          {/* Match Point / Danger Alert */}
          {!isFinished && !isWaitingForFriend && threat && (
            <div className={`threat-banner ${threat}`} data-testid="threat-banner">
              {threat === 'both'
                ? `🔥 DOUBLE MATCH POINT on ${activeCoord}! Whoever wins claims 4-in-a-row!`
                : threat === 'mine'
                  ? `🏆 MATCH POINT! Win ${activeCoord} to connect 4-in-a-row!`
                  : `⚠️ DANGER! Block ${activeCoord} or rival wins 4-in-a-row!`}
            </div>
          )}

          {/* 5x5 Board Grid */}
          <BoardGrid
            board={engineState.board}
            mySlot={mySlot}
            activeTileIndex={activeTileIndex}
            nextTileIndex={nextTileIndex}
            surgeTileIndex={engineState.surgeTileIndex}
            secondSurgeTileIndex={engineState.secondSurgeTileIndex}
            centerBounty={engineState.centerBounty}
            winLine={engineState.winLine}
            shake={shake}
            reviewMode={reviewMode}
            selectedReviewTile={selectedReviewTile}
            onSelectReviewTile={setSelectedReviewTile}
          />
        </div>

        <div className="arena-side-col">
          {/* Player HUD */}
          <div className="hud-grid">
            <div className="hud-card me">
              <div className="hud-name">
                <span>● {profile.username} (You)</span>
                <span className="hud-tiles">{myTiles} sq</span>
              </div>
              <div className="hud-energy" style={{ color: 'var(--p1)' }} data-testid="my-energy">
                <span>{myEnergy}⚡</span>
              </div>
              <div className="progress-track">
                <div
                  className="progress-fill"
                  style={{ width: `${Math.min(100, myEnergy)}%`, background: 'var(--p1)' }}
                />
              </div>
            </div>

            <div className="hud-card rival">
              <div className="hud-name">
                <span>▲ {opponentLabel}</span>
                <span className="hud-tiles">{oppTiles} sq</span>
              </div>
              <div className="hud-energy" style={{ color: 'var(--p2)' }} data-testid="rival-energy">
                {isShadow && !isFinished ? (
                  <div className="row-wrap" style={{ gap: 8 }}>
                    <span style={{ fontSize: 16 }}>{shadowGauge.label}</span>
                    <span className="shadow-bars" aria-label={`Rival energy ${shadowGauge.label}`}>
                      {[1, 2, 3].map((b) => (
                        <span
                          key={b}
                          className={`shadow-bar ${
                            b <= shadowGauge.bars ? `lit-${shadowGauge.level}` : ''
                          }`}
                        />
                      ))}
                    </span>
                  </div>
                ) : (
                  <span>{oppEnergy}⚡</span>
                )}
              </div>
              <div className="progress-track">
                <div
                  className="progress-fill"
                  style={{
                    width:
                      isShadow && !isFinished
                        ? `${Math.round((shadowGauge.bars / 3) * 100)}%`
                        : `${Math.min(100, oppEnergy)}%`,
                    background: 'var(--p2)',
                  }}
                />
              </div>
            </div>
          </div>

          {/* Incoming Reaction Bubble */}
          {incomingReaction && (
            <div className="pill pill-amber" style={{ alignSelf: 'center' }}>
              💬 {opponentLabel}: “{incomingReaction}”
            </div>
          )}

          {/* Round Reveal Banner */}
          {revealResult && (
            <RevealBanner result={revealResult} mySlot={mySlot} isShadow={isShadow} />
          )}

          {/* Quick Reactions in Online Matches */}
          {isOnline && !isWaitingForFriend && !isFinished && (
            <div className="reaction-row" aria-label="Quick Reactions">
              {QUICK_REACTIONS.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  className="reaction-chip"
                  onClick={() => {
                    playWebSound('tap', soundEnabled);
                    void sendMatchReaction(channelRef.current, profile.id, r.id as QuickReactionId);
                    showToast(`Sent: ${r.label}`);
                  }}
                >
                  {r.label}
                </button>
              ))}
            </div>
          )}

          {/* Active Bid Controls */}
          {!isFinished && !isWaitingForFriend && (
            <BidControls
              maxEnergy={myEnergy}
              bid={bid}
              coord={activeCoord}
              disabled={submitting || myLockedOnline}
              waitingLabel={
                myLockedOnline
                  ? '⏳ Bid Locked — Waiting for Rival…'
                  : submitting
                    ? 'Locking Bid…'
                    : null
              }
              showAutoPass={launch.kind === 'local' && myEnergy === 0 && oppEnergy > 0}
              onChangeBid={(v) => setBid(v)}
              onLockBid={() => void handleLockBid()}
              onAutoPassRest={handleAutoPassRest}
            />
          )}

      {/* Post-Match Board Review Inspector */}
      {isFinished && reviewMode && (
        <div className="card" data-testid="board-review">
          <div className="row-between" style={{ marginBottom: 10 }}>
            <strong>🔍 Tap any square or round to inspect bids</strong>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setReviewMode(false)}
            >
              Back to Summary
            </button>
          </div>
          {selectedRoundInfo && (
            <div className="pill pill-amber" style={{ marginBottom: 10 }}>
              Rd {selectedRoundInfo.round} ({selectedRoundInfo.coord}): You{' '}
              {mySlot === 1 ? selectedRoundInfo.p1Bid : selectedRoundInfo.p2Bid}⚡ vs. Rival{' '}
              {mySlot === 1 ? selectedRoundInfo.p2Bid : selectedRoundInfo.p1Bid}⚡
            </div>
          )}
          <div className="list-stack" style={{ maxHeight: 220, overflowY: 'auto' }}>
            {reviewRounds.map((r) => {
              const myB = mySlot === 1 ? r.p1Bid : r.p2Bid;
              const oppB = mySlot === 1 ? r.p2Bid : r.p1Bid;
              return (
                <button
                  key={r.round}
                  type="button"
                  className={`list-row ${selectedReviewTile === r.tileIndex ? 'highlight' : ''}`}
                  onClick={() => setSelectedReviewTile(r.tileIndex)}
                >
                  <span>
                    <strong>Rd {r.round}</strong> · {r.coord}
                  </span>
                  <span>
                    You <strong>{myB}⚡</strong> vs. Rival <strong>{oppB}⚡</strong> ·{' '}
                    {r.winner === mySlot ? '●' : r.winner === 3 ? '✕' : '▲'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Viral Match Over Card */}
      {isFinished && !reviewMode && (
        <div className="gameover-card" data-testid="gameover-card">
          <span className="section-kicker">MATCH OVER</span>
          <h2 className="card-title" style={{ fontSize: 26, marginTop: 4 }}>
            {engineState.winnerSlot === mySlot
              ? '🏆 VICTORY!'
              : engineState.winnerSlot === null
                ? '🤝 EXACT DRAW!'
                : '⚔️ DEFEAT'}
          </h2>
          <p className="card-sub">
            {engineState.winReason === '4_in_a_row'
              ? '4-in-a-Row Connected!'
              : engineState.winReason === 'most_tiles'
                ? `Most Squares (${myTiles}–${oppTiles})`
                : engineState.winReason === 'energy_tiebreak'
                  ? `Energy Tiebreaker (${myEnergy}⚡ vs ${oppEnergy}⚡)`
                  : engineState.winReason === 'forfeit'
                    ? 'Won by forfeit'
                    : 'Matched square for square & Energy for Energy'}
            {eloDelta !== null && (
              <strong style={{ color: eloDelta >= 0 ? 'var(--success)' : 'var(--danger)' }}>
                {' '}
                · {eloDelta >= 0 ? `+${eloDelta}` : eloDelta} Rating
              </strong>
            )}
          </p>

          {dareVerdict && (
            <div className="award-box" style={{ borderColor: 'var(--surge)' }}>
              <div style={{ fontWeight: 900, fontSize: 15 }}>{dareVerdict.headline}</div>
              <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 3 }}>
                {dareVerdict.detail}
              </div>
            </div>
          )}

          {award && (
            <div className="award-box">
              <div style={{ fontWeight: 900, fontSize: 15, color: 'var(--active-bid)' }}>
                {award.emoji} {award.label}
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 3 }}>
                {award.subtitle}
              </div>
            </div>
          )}

          {engineState.biggestBluff && engineState.biggestBluff.wastedEnergy >= 10 && (
            <div className="bluff-highlight">
              {engineState.biggestBluff.winnerSlot === mySlot
                ? `🧠 BLUFF OF THE MATCH: Round ${engineState.biggestBluff.round} (${engineState.biggestBluff.coord}) — You bid 0⚡, rival wasted ${engineState.biggestBluff.wastedEnergy}⚡!`
                : `💀 BIGGEST BAIT: Round ${engineState.biggestBluff.round} (${engineState.biggestBluff.coord}) — Rival baited ${engineState.biggestBluff.wastedEnergy}⚡!`}
            </div>
          )}

          <div className="list-stack" style={{ marginTop: 14 }}>
            <button
              type="button"
              className="btn btn-primary btn-block"
              disabled={rematchLoading}
              onClick={() => void handlePlayAgain()}
            >
              {rematchLoading
                ? 'Starting Rematch…'
                : onlineMatch && onlineMatch.mode !== 'ranked'
                  ? '🔄 Instant Friend Rematch'
                  : '🔄 Play Again'}
            </button>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <button
                type="button"
                className="btn btn-amber"
                onClick={() => void handleShareResult()}
              >
                📋 Share Result
              </button>
              {launch.kind === 'local' && engineState.winnerSlot === mySlot ? (
                <button
                  type="button"
                  className="btn btn-surge"
                  onClick={() => void handleDareFriend()}
                >
                  🔥 Dare a Friend
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setReviewMode(true)}
                >
                  {isShadow ? '👁️ Reveal Bids' : '🔍 View Bids'}
                </button>
              )}
            </div>

            {launch.kind === 'local' && engineState.winnerSlot === mySlot && (
              <button
                type="button"
                className="btn btn-secondary btn-block"
                onClick={() => setReviewMode(true)}
              >
                {isShadow ? '👁️ Reveal All Hidden Bids' : '🔍 View Board & Round Bids'}
              </button>
            )}

            <a
              href={LEGAL_URLS.appStore}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-secondary btn-block"
              style={{ fontSize: 13 }}
            >
               Love MindBid? Get the Free iOS App →
            </a>
          </div>
        </div>
      )}
        </div>
      </div>
    </div>
  );
};
