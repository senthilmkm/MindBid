import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Animated,
  AppState,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BidControls } from '../../src/components/BidControls';
import { BoardGrid } from '../../src/components/BoardGrid';
import { VictoryConfetti, VictoryCrest } from '../../src/components/GameVisuals';
import { PlayerHud } from '../../src/components/PlayerHud';
import { ReactionBar } from '../../src/components/ReactionBar';
import { RevealOverlay } from '../../src/components/RevealOverlay';
import { runAfterModalDismiss } from '../../src/components/safeNavigation';
import { useResponsiveLayout } from '../../src/components/useResponsiveLayout';
import {
  CENTER_TILE_INDEX,
  countTiles,
  evaluateBoardChallenge,
  formatChallengeShareText,
  formatShareCard,
  getDailyDateKey,
  getHeadToHeadRecord,
  getLocalDateKey,
  getMatchAwardTitle,
  getMatchPointThreat,
  getNextOpenTileIndex,
  getOnlineQuotaStatus,
  indexToCoord,
  LEGAL_URLS,
  LIVE_ROUND_SECONDS,
  QUICK_REACTIONS,
} from '../../src/engine';
import { soundFx } from '../../src/services/sound';
import { requestFriendRematch, submitDailyRun } from '../../src/services/supabase';
import { useAppStore } from '../../src/store/useAppStore';
import { useMatchStore } from '../../src/store/useMatchStore';

export default function MatchArenaScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();

  const theme = useAppStore((s) => s.getTheme());
  const authReady = useAppStore((s) => s.authReady);
  const profile = useAppStore((s) => s.profile);
  const matchHistory = useAppStore((s) => s.matchHistory);
  const currentWinStreak = useAppStore((s) => s.currentWinStreak);
  const soundEnabled = useAppStore((s) => s.soundEnabled);
  const toggleSound = useAppStore((s) => s.toggleSound);
  const isOnlineAuthenticated = useAppStore((s) => s.isOnlineAuthenticated);
  const recordBotMatchStats = useAppStore((s) => s.recordBotMatchStats);
  const refreshProfile = useAppStore((s) => s.refreshProfile);
  const addMatchHistory = useAppStore((s) => s.addMatchHistory);
  const dailyCompletedKey = useAppStore((s) => s.dailyCompletedKey);
  const markDailyCompleted = useAppStore((s) => s.markDailyCompleted);

  const matchId = useMatchStore((s) => s.matchId);
  const mode = useMatchStore((s) => s.mode);
  const isOnline = useMatchStore((s) => s.isOnline);
  const isShadow = useMatchStore((s) => s.isShadow);
  const roomCode = useMatchStore((s) => s.roomCode);
  const waitingForFriend = useMatchStore((s) => s.waitingForFriend);
  const rematchMatchId = useMatchStore((s) => s.rematchMatchId);
  const activeChallenge = useMatchStore((s) => s.activeChallenge);
  const activeDailyTwist = useMatchStore((s) => s.activeDailyTwist);
  const mySlot = useMatchStore((s) => s.mySlot);
  const myName = useMatchStore((s) => s.myName);
  const opponentName = useMatchStore((s) => s.opponentName);
  const opponentElo = useMatchStore((s) => s.opponentElo);
  const botPersonality = useMatchStore((s) => s.botPersonality);
  const engine = useMatchStore((s) => s.engine);
  const currentBid = useMatchStore((s) => s.currentBid);
  const myLocked = useMatchStore((s) => s.myLocked);
  const opponentLocked = useMatchStore((s) => s.opponentLocked);
  const secondsLeft = useMatchStore((s) => s.secondsLeft);
  const revealQueue = useMatchStore((s) => s.revealQueue);
  const lastReaction = useMatchStore((s) => s.lastReaction);
  const eloDelta = useMatchStore((s) => s.eloDelta);
  const errorMessage = useMatchStore((s) => s.errorMessage);

  const setBid = useMatchStore((s) => s.setBid);
  const lockMyBid = useMatchStore((s) => s.lockMyBid);
  const dismissReveal = useMatchStore((s) => s.dismissReveal);
  const sendReaction = useMatchStore((s) => s.sendReaction);
  const setEloDelta = useMatchStore((s) => s.setEloDelta);
  const tickTimer = useMatchStore((s) => s.tickTimer);
  const startLocalMatch = useMatchStore((s) => s.startLocalMatch);
  const loadOnlineMatch = useMatchStore((s) => s.loadOnlineMatch);
  const pollOnlineMatch = useMatchStore((s) => s.pollOnlineMatch);
  const cleanup = useMatchStore((s) => s.cleanup);

  const recordedFinishRef = useRef<string | null>(null);
  const [boardHint, setBoardHint] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [rematching, setRematching] = useState(false);
  const [rematchError, setRematchError] = useState<string | null>(null);
  const [reviewingBoard, setReviewingBoard] = useState(false);
  const [inspectedRoundNum, setInspectedRoundNum] = useState<number | null>(null);
  const [autoPassAtZero, setAutoPassAtZero] = useState(false);
  const hintTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sharingRef = useRef(false);
  const rematchingRef = useRef(false);
  const navLockRef = useRef(false);
  const mountedRef = useRef(true);
  const cancelDeferredNavRef = useRef<(() => void) | null>(null);
  const boardShake = useRef(new Animated.Value(0)).current;
  const lastShakenKeyRef = useRef<string | null>(null);
  const layout = useResponsiveLayout();

  useEffect(() => {
    setReviewingBoard(false);
    setInspectedRoundNum(null);
    setAutoPassAtZero(false);
    setRematching(false);
    setRematchError(null);
    rematchingRef.current = false;
    navLockRef.current = false;
  }, [id, matchId, engine.seed]);

  const handleBoardTap = () => {
    if (engine.status !== 'active' || waitingForFriend) return;
    setBoardHint(true);
    if (hintTimerRef.current) clearTimeout(hintTimerRef.current);
    hintTimerRef.current = setTimeout(() => setBoardHint(false), 1800);
  };

  useEffect(() => {
    return () => {
      mountedRef.current = false;
      if (hintTimerRef.current) clearTimeout(hintTimerRef.current);
      cancelDeferredNavRef.current?.();
    };
  }, []);

  const showClock =
    !waitingForFriend &&
    engine.status === 'active' &&
    (mode === 'ranked' || mode === 'ranked_bot' || mode === 'friend_live');

  // Turn timer ticker (1s — only runs when a live turn timer is active)
  useEffect(() => {
    if (!showClock) return;
    const interval = setInterval(() => tickTimer(profile.id), 1000);
    return () => clearInterval(interval);
  }, [showClock, tickTimer, profile.id]);

  const isFriendMatch =
    isOnline && (mode === 'friend_live' || mode === 'friend_async');

  // Lightweight 4s fallback sync while waiting on friend join, rival lock, or friend rematch invite
  useEffect(() => {
    const waitingActive = engine.status === 'active' && (waitingForFriend || myLocked);
    const waitingFriendRematch =
      engine.status === 'finished' && isFriendMatch && !rematchMatchId;
    if (!isOnline || (!waitingActive && !waitingFriendRematch)) {
      return;
    }
    const poll = setInterval(() => {
      void pollOnlineMatch(profile.id);
    }, 4000);
    return () => clearInterval(poll);
  }, [
    isOnline,
    isFriendMatch,
    rematchMatchId,
    engine.status,
    waitingForFriend,
    myLocked,
    pollOnlineMatch,
    profile.id,
  ]);

  // Re-sync authoritative match row when returning from background (disconnect recovery)
  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active' && isOnline && matchId) {
        void loadOnlineMatch(matchId, profile.id, profile.username).catch(() => {
          // Transient offline resume — next poll or Realtime event will recover
        });
      }
    });
    return () => sub.remove();
  }, [isOnline, matchId, profile.id, profile.username, loadOnlineMatch]);

  // Direct UUID route load guard (if user navigated directly via notification/deep link)
  useEffect(() => {
    if (!authReady) return;
    const paramId = typeof id === 'string' ? id : '';
    const isUuid = /^[0-9a-f-]{36}$/i.test(paramId);
    if (isUuid && matchId !== paramId) {
      void loadOnlineMatch(paramId, profile.id, profile.username).catch(() => {
        router.replace('/');
      });
    }
  }, [authReady, id, matchId, profile.id, profile.username, loadOnlineMatch, router]);

  // Clean up on unmount
  useEffect(() => {
    return () => cleanup();
  }, [cleanup]);

  // Persist stats / daily run once match finishes
  useEffect(() => {
    if (engine.status !== 'finished') return;
    const key = `${matchId}-${engine.seed}`;
    if (recordedFinishRef.current === key) return;
    recordedFinishRef.current = key;

    const myWon = engine.winnerSlot === mySlot;
    const isDraw = engine.winnerSlot === null;
    const myTiles = countTiles(engine.board, mySlot);
    const otherTiles = countTiles(engine.board, mySlot === 1 ? 2 : 1);
    const myEnergy = mySlot === 1 ? engine.p1Energy : engine.p2Energy;
    const myBestBait =
      engine.biggestBluff && engine.biggestBluff.winnerSlot === mySlot
        ? engine.biggestBluff.wastedEnergy
        : 0;

    // Record every completed match into Match History (grouped by local day)
    if (mode !== 'tutorial') {
      const nowIso = new Date().toISOString();
      void addMatchHistory({
        id: isOnline && matchId ? matchId : `${mode}-${engine.seed}-${Date.now()}`,
        dateKey: getLocalDateKey(),
        playedAt: nowIso,
        mode,
        opponentName,
        outcome: isDraw ? 'draw' : myWon ? 'win' : 'loss',
        myTiles,
        oppTiles: otherTiles,
        myEnergyLeft: myEnergy,
        roundsPlayed: engine.history.length || engine.currentRound,
        winReason: engine.winReason,
        biggestBaitEnergy: myBestBait,
        ...(isShadow ? { isShadow: true } : {}),
      });
    }

    if (mode === 'daily') {
      const todayKey = getDailyDateKey();
      void markDailyCompleted(todayKey);
      if (isOnlineAuthenticated) {
        void submitDailyRun({
          dayKey: todayKey,
          won: myWon,
          tilesOwned: myTiles,
          energyLeft: Math.min(125, myEnergy),
          roundsPlayed: Math.max(1, engine.history.length),
        });
      }
    } else if (!isOnline) {
      void recordBotMatchStats({
        won: myWon,
        draw: isDraw,
        opponentElo,
        bestBait: myBestBait,
        ranked: mode === 'ranked_bot',
      }).then((delta) => {
        if (mode === 'ranked_bot') setEloDelta(delta);
      });
    } else if (mode === 'ranked') {
      void refreshProfile().then((delta) => {
        setEloDelta(delta);
      });
    }
  }, [
    engine.status,
    engine.seed,
    engine.winnerSlot,
    engine.board,
    engine.p1Energy,
    engine.p2Energy,
    engine.biggestBluff,
    engine.history.length,
    matchId,
    mySlot,
    mode,
    isOnline,
    isShadow,
    isOnlineAuthenticated,
    opponentElo,
    markDailyCompleted,
    recordBotMatchStats,
    refreshProfile,
    addMatchHistory,
    opponentName,
    engine.currentRound,
    engine.winReason,
    setEloDelta,
  ]);

  const myEnergy = mySlot === 1 ? engine.p1Energy : engine.p2Energy;
  const oppEnergy = mySlot === 1 ? engine.p2Energy : engine.p1Energy;
  const myTiles = countTiles(engine.board, mySlot);
  const oppTiles = countTiles(engine.board, mySlot === 1 ? 2 : 1);

  const activeTileIndex =
    engine.status === 'active' && !waitingForFriend
      ? engine.auctionOrder[engine.currentRound - 1]
      : null;
  const nextTileIndex =
    engine.status === 'active' && !waitingForFriend
      ? getNextOpenTileIndex(engine.board, engine.auctionOrder, engine.currentRound)
      : null;

  const displaySecondsLeft = Math.max(0, Math.min(LIVE_ROUND_SECONDS, secondsLeft));
  const clockUrgent = showClock && displaySecondsLeft <= 3;
  const clockWarning = showClock && displaySecondsLeft > 3 && displaySecondsLeft <= 5;
  const clockAccent = clockUrgent
    ? theme.danger
    : clockWarning
      ? theme.activeBid
      : theme.p1;

  const reactionLabel = lastReaction
    ? QUICK_REACTIONS.find((r) => r.id === lastReaction.reactionId)?.label
    : null;

  const handleShareInvite = async () => {
    if (!roomCode || sharingRef.current || navLockRef.current) return;
    sharingRef.current = true;
    setSharing(true);
    try {
      const inviteUrl = `${LEGAL_URLS.openLink}?room=${roomCode}${isShadow ? '&shadow=1' : ''}`;
      await Share.share({
        message: isShadow
          ? `Play MindBid ⚡ Shadow Mode 🕶️ with me! Rival Energy & bids stay hidden until the end.\n\nTap to join Room ${roomCode}: ${inviteUrl}`
          : `Play MindBid ⚡ with me!\n\nTap to join Room ${roomCode}: ${inviteUrl}`,
      });
    } catch {
      // User dismissed or share unavailable
    } finally {
      sharingRef.current = false;
      if (mountedRef.current) setSharing(false);
    }
  };

  const friendSeries = isFriendMatch
    ? getHeadToHeadRecord(matchHistory, opponentName)
    : null;
  const seriesLine =
    friendSeries && friendSeries.total >= 2
      ? `⚔️ Series vs ${opponentName}: You ${friendSeries.wins}–${friendSeries.losses}${
          friendSeries.draws > 0 ? ` (${friendSeries.draws}D)` : ''
        }`
      : null;

  const handleShareResult = async () => {
    if (sharingRef.current || navLockRef.current) return;
    sharingRef.current = true;
    setSharing(true);
    try {
      const card = formatShareCard({
        title:
          mode === 'daily'
            ? `Daily Duel (${getDailyDateKey()})`
            : `vs ${opponentName}`,
        board: engine.board,
        mySlot,
        winnerSlot: engine.winnerSlot,
        winReason: engine.winReason,
        myEnergyLeft: myEnergy,
        roundsPlayed: Math.max(1, engine.history.length || engine.currentRound),
        biggestBluff: engine.biggestBluff,
        award: getMatchAwardTitle(engine, mySlot, isShadow),
        isShadow,
        seriesLine,
      });
      await Share.share({ message: card });
    } catch {
      // User dismissed or share unavailable
    } finally {
      sharingRef.current = false;
      if (mountedRef.current) setSharing(false);
    }
  };

  const handleDareFriend = async () => {
    if (sharingRef.current || navLockRef.current) return;
    sharingRef.current = true;
    setSharing(true);
    try {
      const award = getMatchAwardTitle(engine, mySlot, isShadow);
      const text = formatChallengeShareText(
        {
          seed: engine.seed,
          personality: botPersonality,
          targetEnergy: myEnergy,
          targetRounds: Math.max(1, engine.history.length),
          challengerName: profile.username,
          ...(isShadow ? { isShadow: true } : {}),
        },
        award ? `${award.emoji} ${award.label}` : null
      );
      await Share.share({ message: text });
    } catch {
      // User dismissed or share unavailable
    } finally {
      sharingRef.current = false;
      if (mountedRef.current) setSharing(false);
    }
  };

  const navigateHomeSafe = () => {
    if (navLockRef.current || sharingRef.current) return;
    navLockRef.current = true;
    cleanup();
    router.replace('/');
  };

  const commitAbandonPenaltyIfNeeded = () => {
    const finishKey = `${matchId}-${engine.seed}`;
    if (recordedFinishRef.current === finishKey) return;

    // Ranked AI forfeit guard: prevents rage-quitting losing games to protect Rating & Win Streak
    if (
      mode === 'ranked_bot' &&
      engine.status === 'active' &&
      (engine.history.length >= 1 || myLocked)
    ) {
      recordedFinishRef.current = finishKey;
      void addMatchHistory({
        id: `${mode}-${engine.seed}-${Date.now()}`,
        dateKey: getLocalDateKey(),
        playedAt: new Date().toISOString(),
        mode,
        opponentName,
        outcome: 'loss',
        myTiles,
        oppTiles,
        myEnergyLeft: myEnergy,
        roundsPlayed: Math.max(1, engine.history.length || engine.currentRound),
        winReason: 'forfeit',
        biggestBaitEnergy: 0,
      });
      void recordBotMatchStats({
        won: false,
        draw: false,
        opponentElo,
        bestBait: 0,
        ranked: true,
      });
      return;
    }

    // Daily Duel peek-and-restart guard: locks today's 1st official leaderboard attempt once Round 1 resolves
    const todayKey = getDailyDateKey();
    if (
      mode === 'daily' &&
      engine.status === 'active' &&
      engine.history.length >= 1 &&
      dailyCompletedKey !== todayKey
    ) {
      recordedFinishRef.current = finishKey;
      void markDailyCompleted(todayKey, false);
      if (isOnlineAuthenticated) {
        void submitDailyRun({
          dayKey: todayKey,
          won: false,
          tilesOwned: myTiles,
          energyLeft: 0,
          roundsPlayed: Math.max(1, engine.history.length),
        });
      }
    }
  };

  const handleExit = () => {
    if (navLockRef.current || sharingRef.current) return;
    const isRankedBotPenalty =
      mode === 'ranked_bot' &&
      engine.status === 'active' &&
      (engine.history.length >= 1 || myLocked);
    const isDailyOfficialPeek =
      mode === 'daily' &&
      engine.status === 'active' &&
      engine.history.length >= 1 &&
      dailyCompletedKey !== getDailyDateKey();
    const isLiveInProgress =
      engine.status === 'active' &&
      !waitingForFriend &&
      (mode === 'ranked' || mode === 'ranked_bot' || mode === 'friend_live');

    if (isLiveInProgress || isDailyOfficialPeek) {
      const title = isRankedBotPenalty
        ? 'Forfeit Ranked Match?'
        : isDailyOfficialPeek
          ? 'Leave Today’s Daily Duel?'
          : 'Leave Active Match?';
      const body = isRankedBotPenalty
        ? 'Leaving now counts as a forfeit loss and affects your Rating and Win Streak.'
        : isDailyOfficialPeek
          ? 'Leaving mid-game uses today’s 1st official leaderboard attempt. You can still replay for practice.'
          : 'If you leave now, remaining rounds may time out.';
      const confirmLabel = isRankedBotPenalty
        ? 'Forfeit & Leave'
        : isDailyOfficialPeek
          ? 'Leave Duel'
          : 'Leave Match';

      if (Platform.OS === 'web') {
        const leave =
          typeof globalThis !== 'undefined' && 'confirm' in globalThis
            ? (globalThis as unknown as { confirm: (m: string) => boolean }).confirm(
                `${title} ${body}`
              )
            : true;
        if (leave) {
          commitAbandonPenaltyIfNeeded();
          navigateHomeSafe();
        }
        return;
      }
      Alert.alert(title, body, [
        { text: 'Stay', style: 'cancel' },
        {
          text: confirmLabel,
          style: 'destructive',
          onPress: () => {
            commitAbandonPenaltyIfNeeded();
            cancelDeferredNavRef.current?.();
            cancelDeferredNavRef.current = runAfterModalDismiss(() => {
              if (mountedRef.current) navigateHomeSafe();
            });
          },
        },
      ]);
      return;
    }
    navigateHomeSafe();
  };

  const handleRematch = async () => {
    if (navLockRef.current || sharingRef.current || rematchingRef.current) return;
    setRematchError(null);
    recordedFinishRef.current = null;
    if (mode === 'daily') {
      navLockRef.current = true;
      router.replace('/daily');
      return;
    }
    if (mode === 'ranked' || mode === 'ranked_bot') {
      const quota = getOnlineQuotaStatus(profile);
      if (!quota.allowed) {
        navLockRef.current = true;
        router.replace('/paywall?reason=daily_limit');
        return;
      }
    }
    if (isFriendMatch && matchId) {
      rematchingRef.current = true;
      setRematching(true);
      try {
        const nextMatch = await requestFriendRematch(matchId);
        if (!mountedRef.current) return;
        await loadOnlineMatch(nextMatch.id, profile.id, profile.username);
        if (!mountedRef.current) return;
        rematchingRef.current = false;
        setRematching(false);
        navLockRef.current = false;
        router.replace(`/match/${nextMatch.id}`);
      } catch (err) {
        if (mountedRef.current) {
          setRematchError(
            err instanceof Error ? err.message : 'Could not start rematch. Try again.'
          );
          setRematching(false);
        }
        rematchingRef.current = false;
      }
      return;
    }
    if (isOnline) {
      navLockRef.current = true;
      router.replace('/matchmaking');
      return;
    }
    setReviewingBoard(false);
    setInspectedRoundNum(null);
    setAutoPassAtZero(false);
    startLocalMatch({
      mode: mode === 'ranked_bot' ? 'ranked_bot' : 'practice',
      myName: profile.username,
      opponentName,
      opponentElo,
      personality: activeChallenge ? activeChallenge.personality : botPersonality,
      seed: activeChallenge ? activeChallenge.seed : undefined,
      challenge: activeChallenge,
      isShadow: activeChallenge ? Boolean(activeChallenge.isShadow) : isShadow,
    });
  };

  const rematchBtnLabel =
    mode === 'daily'
      ? 'Leaderboard'
      : rematching
        ? 'Starting...'
        : isFriendMatch && rematchMatchId
          ? 'Accept Rematch'
          : 'Rematch';

  const matchEnded = engine.status === 'finished' && !revealQueue;
  const isReviewMode = matchEnded && reviewingBoard;
  const iWon = engine.winnerSlot === mySlot;
  const isDraw = engine.winnerSlot === null;
  const matchAward = matchEnded ? getMatchAwardTitle(engine, mySlot, isShadow) : null;
  const challengeVerdict =
    matchEnded && activeChallenge
      ? evaluateBoardChallenge(activeChallenge, {
          won: iWon,
          myEnergyLeft: myEnergy,
          roundsPlayed: Math.max(1, engine.history.length),
        })
      : null;
  const canDareFriend = iWon && !isOnline && mode !== 'tutorial';
  const showReactionBar = !waitingForFriend && isOnline && engine.status === 'active';
  const matchPointThreat =
    !waitingForFriend && engine.status === 'active'
      ? getMatchPointThreat(engine.board, activeTileIndex, mySlot)
      : null;

  // Auto-pass cleanly at 0 Energy when player enables the 1-tap Auto-Pass toggle
  useEffect(() => {
    if (
      !autoPassAtZero ||
      myEnergy > 0 ||
      myLocked ||
      waitingForFriend ||
      revealQueue !== null ||
      engine.status !== 'active'
    ) {
      return;
    }
    const timer = setTimeout(() => {
      setBid(0);
      void lockMyBid(profile.id);
    }, 320);
    return () => clearTimeout(timer);
  }, [
    autoPassAtZero,
    myEnergy,
    myLocked,
    waitingForFriend,
    revealQueue,
    engine.status,
    engine.currentRound,
    setBid,
    lockMyBid,
    profile.id,
  ]);
  // Fire a warning haptic once per round when a Match-Point square is up for bid
  const lastAlertedRoundRef = useRef<string | null>(null);
  useEffect(() => {
    if (!matchPointThreat || revealQueue) return;
    const key = `${matchId}-${engine.seed}-${engine.currentRound}`;
    if (lastAlertedRoundRef.current === key) return;
    lastAlertedRoundRef.current = key;
    soundFx.matchPointAlert();
  }, [matchPointThreat, revealQueue, matchId, engine.seed, engine.currentRound]);

  // Tactile arcade screen-shake on big bluff / clash / clutch / 4-in-a-row moments
  useEffect(() => {
    if (!revealQueue) return;
    const isCloseShadow =
      isShadow && Math.abs(revealQueue.p1Bid - revealQueue.p2Bid) <= 3;
    const isBig =
      revealQueue.tag === 'BAITED' ||
      revealQueue.tag === 'BY_ONE' ||
      revealQueue.tag === 'CLASH' ||
      revealQueue.surgeWon ||
      Boolean(revealQueue.centerBountyWon) ||
      (revealQueue.clashPenaltyApplied ?? 0) > 0 ||
      engine.winReason === '4_in_a_row' ||
      isCloseShadow;
    if (!isBig) return;
    const shakeKey = `${matchId}-${engine.seed}-${revealQueue.round}`;
    if (lastShakenKeyRef.current === shakeKey) return;
    lastShakenKeyRef.current = shakeKey;

    const nativeDriver = Platform.OS !== 'web';
    boardShake.setValue(0);
    const anim = Animated.sequence([
      Animated.timing(boardShake, { toValue: 8, duration: 42, useNativeDriver: nativeDriver }),
      Animated.timing(boardShake, { toValue: -8, duration: 42, useNativeDriver: nativeDriver }),
      Animated.timing(boardShake, { toValue: 5, duration: 40, useNativeDriver: nativeDriver }),
      Animated.timing(boardShake, { toValue: -4, duration: 38, useNativeDriver: nativeDriver }),
      Animated.timing(boardShake, { toValue: 0, duration: 38, useNativeDriver: nativeDriver }),
    ]);
    anim.start();
    return () => anim.stop();
  }, [revealQueue, isShadow, engine.winReason, engine.seed, matchId, boardShake]);

  const chronologicalRounds = [...engine.history].sort((a, b) => a.round - b.round);
  const inspectedRound =
    isReviewMode && inspectedRoundNum !== null
      ? chronologicalRounds.find((r) => r.round === inspectedRoundNum) ?? null
      : null;

  const handleReviewCellPress = (tileIndex: number) => {
    const found = chronologicalRounds.find((r) => r.tileIndex === tileIndex);
    setInspectedRoundNum(found ? found.round : null);
  };

  const formatInspectedSummary = () => {
    if (!inspectedRound) {
      return 'Final Board · Tap any square or round below to see both bids';
    }
    const myB = mySlot === 1 ? inspectedRound.p1Bid : inspectedRound.p2Bid;
    const oppB = mySlot === 1 ? inspectedRound.p2Bid : inspectedRound.p1Bid;
    const outcome =
      inspectedRound.winner === 3
        ? 'Exact tie'
        : inspectedRound.winner === mySlot
          ? 'You won'
          : `${opponentName} won`;
    const extra =
      inspectedRound.tag === 'BAITED'
        ? ' · BAITED!'
        : inspectedRound.surgeWon
          ? inspectedRound.mysteryReward === 'bid_refund'
            ? ' · Mystery: Bid Refunded!'
            : inspectedRound.mysteryReward === 'double_claim' && inspectedRound.bonusTileCoord
              ? ` · Mystery: +${inspectedRound.bonusTileCoord}!`
              : inspectedRound.mysteryReward === 'energy_siphon'
                ? ` · Mystery: Stole ${inspectedRound.siphonAmount ?? 15}⚡!`
                : inspectedRound.mysteryReward === 'rival_shatter' && inspectedRound.bonusTileCoord
                  ? ` · Mystery: Shattered ${inspectedRound.bonusTileCoord}!`
                  : ' · Mystery: +25⚡!'
          : inspectedRound.centerBountyWon
            ? ' · Center Bounty +15⚡!'
            : (inspectedRound.clashPenaltyApplied ?? 0) > 0
              ? ` · Clash Tax -${inspectedRound.clashPenaltyApplied}⚡!`
              : inspectedRound.tag === 'BY_ONE'
                ? ' · By 1!'
                : '';
    return `R${inspectedRound.round} (${inspectedRound.coord}): You ${myB}⚡ vs ${oppB}⚡ · ${outcome}${extra}`;
  };

  return (
    <SafeAreaView
      edges={['top', 'bottom', 'left', 'right']}
      style={[styles.safe, { backgroundColor: theme.bg }]}
    >
      <ScrollView
        bounces={isReviewMode}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.container,
          isReviewMode && styles.reviewContainer,
          {
            paddingHorizontal: layout.arenaPadding,
            paddingTop: layout.isCompact ? 2 : 6,
            paddingBottom: isReviewMode ? 28 : layout.isCompact ? 8 : 14,
            gap: isReviewMode ? 10 : layout.isCompact ? 5 : 8,
            maxWidth: layout.contentMaxWidth,
            width: '100%',
            alignSelf: 'center',
          },
        ]}
      >
        {/* Top Bar */}
        <View style={[styles.topBar, layout.isCompact && styles.topBarCompact]}>
          <Pressable
            accessibilityRole="button"
            hitSlop={10}
            onPress={handleExit}
            style={({ pressed }) => [styles.topBtn, { opacity: pressed ? 0.65 : 1 }]}
          >
            <Text style={[styles.backText, { color: theme.textMuted }]}>← Exit</Text>
          </Pressable>

          <View style={styles.roundCenter}>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.85}
              style={[styles.roundText, { color: theme.text }]}
            >
              {waitingForFriend
                ? 'Private Room'
                : isReviewMode
                  ? 'Board & Bids'
                  : `Round ${Math.min(engine.currentRound, 25)} / 25`}
            </Text>
            {roomCode && !waitingForFriend ? (
              <Text
                numberOfLines={1}
                style={[styles.roomTag, { color: isShadow ? theme.surge : theme.p1 }]}
              >
                Room {roomCode}
                {isShadow ? ' · 🕶️ SHADOW' : ''}
              </Text>
            ) : activeDailyTwist && activeDailyTwist.id !== 'classic' && !waitingForFriend ? (
              <Text numberOfLines={1} style={[styles.roomTag, { color: theme.surge }]}>
                {activeDailyTwist.shortLabel}
              </Text>
            ) : isShadow && !waitingForFriend ? (
              <Text numberOfLines={1} style={[styles.roomTag, { color: theme.surge }]}>
                🕶️ SHADOW MODE
              </Text>
            ) : null}
          </View>

          <View style={styles.topRight}>
            {isReviewMode ? (
              <Pressable
                accessibilityRole="button"
                hitSlop={6}
                onPress={() => setReviewingBoard(false)}
                style={({ pressed }) => [
                  styles.summaryPill,
                  {
                    backgroundColor: theme.surfaceElevated,
                    borderColor: theme.p1,
                    opacity: pressed ? 0.72 : 1,
                  },
                ]}
              >
                <Ionicons name="trophy-outline" size={13} color={theme.p1} />
                <Text style={[styles.summaryPillText, { color: theme.p1 }]}>
                  Summary
                </Text>
              </Pressable>
            ) : (
              <>
                {showClock ? (
                  <View
                    accessibilityLabel={`${displaySecondsLeft} seconds left`}
                    style={[
                      styles.clockPill,
                      {
                        backgroundColor: clockUrgent
                          ? 'rgba(239,68,68,0.22)'
                          : clockWarning
                            ? 'rgba(245,158,11,0.18)'
                            : theme.surfaceElevated,
                        borderColor: clockAccent,
                      },
                    ]}
                  >
                    <Text
                      maxFontSizeMultiplier={1.15}
                      style={[styles.clockText, { color: clockAccent }]}
                    >
                      ⏱ {displaySecondsLeft}s
                    </Text>
                  </View>
                ) : !waitingForFriend && engine.status === 'active' ? (
                  <View
                    style={[
                      styles.noClockPill,
                      { backgroundColor: theme.surface, borderColor: theme.border },
                    ]}
                  >
                    <Text
                      maxFontSizeMultiplier={1.1}
                      style={[styles.noClockText, { color: theme.textMuted }]}
                    >
                      No Timer
                    </Text>
                  </View>
                ) : null}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Toggle sound"
                  hitSlop={8}
                  onPress={() => void toggleSound()}
                  style={({ pressed }) => [
                    styles.soundBtn,
                    layout.isCompact && styles.soundBtnCompact,
                    { opacity: pressed ? 0.65 : 1 },
                  ]}
                >
                  <Ionicons
                    name={soundEnabled ? 'volume-high' : 'volume-mute'}
                    size={20}
                    color={soundEnabled ? theme.p1 : theme.textMuted}
                  />
                </Pressable>
              </>
            )}
          </View>
        </View>

        {/* Player HUD (Hidden while waiting for friend to join so screen stays clean) */}
        {!waitingForFriend && (
          <PlayerHud
            myName={myName}
            myEnergy={myEnergy}
            myTiles={myTiles}
            myLocked={myLocked}
            opponentName={opponentName}
            opponentEnergy={oppEnergy}
            opponentTiles={oppTiles}
            opponentLocked={opponentLocked}
            hideOpponentEnergy={isShadow && engine.status === 'active'}
            compact={layout.isCompact}
            theme={theme}
          />
        )}

        {/* Live Board Dare Target Banner (only shown during a friend's Board Dare) */}
        {activeChallenge && engine.status === 'active' && !waitingForFriend && (
          <View
            style={[
              styles.dareTargetBar,
              { backgroundColor: 'rgba(245,158,11,0.14)', borderColor: theme.activeBid },
            ]}
          >
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.82}
              style={[styles.dareTargetText, { color: theme.activeBid }]}
            >
              {activeChallenge.isShadow ? '🕶️ SHADOW DARE' : '🎯 DARE'}: Beat{' '}
              {activeChallenge.challengerName} — Win with{' '}
              {activeChallenge.targetEnergy}⚡+ left!
            </Text>
          </View>
        )}

        {/* Reaction Toast / Board Tap Hint / Active Round Cue / Post-Game Review Cue */}
        {isReviewMode ? (
          <View
            style={[
              styles.reactionBanner,
              {
                backgroundColor: inspectedRound ? theme.surfaceElevated : theme.surface,
                borderColor: inspectedRound ? theme.activeBid : theme.border,
              },
            ]}
          >
            <Text
              numberOfLines={2}
              style={[
                styles.reactionText,
                { color: inspectedRound ? theme.activeBid : theme.textMuted },
              ]}
            >
              {formatInspectedSummary()}
            </Text>
          </View>
        ) : boardHint ? (
          <View
            style={[
              styles.reactionBanner,
              layout.isCompact && styles.reactionBannerCompact,
              { backgroundColor: theme.surfaceElevated, borderColor: theme.activeBid },
            ]}
          >
            <Text
              numberOfLines={2}
              style={[styles.reactionText, { color: theme.activeBid }]}
            >
              💡 Don’t tap squares — lock your secret bid below to win BID!
            </Text>
          </View>
        ) : reactionLabel ? (
          <View
            style={[
              styles.reactionBanner,
              layout.isCompact && styles.reactionBannerCompact,
              { backgroundColor: theme.surfaceElevated, borderColor: theme.border },
            ]}
          >
            <Text
              numberOfLines={1}
              style={[styles.reactionText, { color: theme.text }]}
            >
              {lastReaction?.sender === 'me' ? 'You' : opponentName}: “{reactionLabel}”
            </Text>
          </View>
        ) : errorMessage ? (
          <View
            style={[
              styles.reactionBanner,
              layout.isCompact && styles.reactionBannerCompact,
              { backgroundColor: 'rgba(239,68,68,0.14)', borderColor: theme.danger },
            ]}
          >
            <Text
              numberOfLines={2}
              style={[styles.reactionText, { color: theme.danger }]}
            >
              {errorMessage}
            </Text>
          </View>
        ) : !waitingForFriend && activeTileIndex !== null ? (
          <View
            style={[
              styles.reactionBanner,
              layout.isCompact && styles.reactionBannerCompact,
              {
                backgroundColor:
                  matchPointThreat === 'opponent' || matchPointThreat === 'both'
                    ? 'rgba(239,68,68,0.16)'
                    : matchPointThreat === 'mine'
                      ? 'rgba(34,197,94,0.16)'
                      : theme.surface,
                borderColor:
                  matchPointThreat === 'opponent' || matchPointThreat === 'both'
                    ? theme.danger
                    : matchPointThreat === 'mine'
                      ? theme.success
                      : engine.currentRound === engine.surgeRound
                        ? theme.surge
                        : theme.border,
              },
            ]}
          >
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.84}
              style={[
                styles.reactionText,
                {
                  color:
                    matchPointThreat === 'opponent' || matchPointThreat === 'both'
                      ? theme.danger
                      : matchPointThreat === 'mine'
                        ? theme.success
                        : engine.currentRound === engine.surgeRound
                          ? theme.surge
                          : theme.textMuted,
                },
              ]}
            >
              {matchPointThreat === 'both'
                ? `⚔️ DOUBLE MATCH POINT on ${indexToCoord(activeTileIndex)} — Winner takes the match!`
                : matchPointThreat === 'mine'
                  ? `🚨 MATCH POINT — Win ${indexToCoord(activeTileIndex)} to win the match!`
                  : matchPointThreat === 'opponent'
                    ? `🛡️ DANGER — Block ${indexToCoord(activeTileIndex)} or rival wins!`
                    : engine.currentRound === engine.surgeRound ||
                        (engine.secondSurgeRound != null &&
                          engine.currentRound === engine.secondSurgeRound)
                      ? `❓ MYSTERY SQUARE ${indexToCoord(activeTileIndex)} — Winner opens 1 of 5 hidden twists!`
                      : (engine.centerBounty ?? 0) > 0 && activeTileIndex === CENTER_TILE_INDEX
                        ? `🔥 CENTER BOUNTY on C3 — Winner gets +${engine.centerBounty}⚡ Energy!`
                        : `Bidding on ${indexToCoord(activeTileIndex)} · Higher bid wins it${
                            nextTileIndex !== null ? ` · Next: ${indexToCoord(nextTileIndex)}` : ''
                          }`}
            </Text>
          </View>
        ) : null}

        {/* Waiting For Friend Banner */}
        {waitingForFriend ? (
          <View
            style={[
              styles.waitingCard,
              { backgroundColor: theme.surface, borderColor: theme.p1 },
            ]}
          >
            <Text style={[styles.waitEyebrow, { color: isShadow ? theme.surge : theme.p1 }]}>
              {isShadow ? '🕶️ SHADOW ROOM' : 'PRIVATE ROOM'} ·{' '}
              {mode === 'friend_live' ? '10s TIMER' : 'NO TIMER'}
            </Text>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              style={[styles.waitCode, { color: theme.text }]}
            >
              {roomCode ?? String(id ?? '')}
            </Text>
            <Text style={[styles.waitSub, { color: theme.textMuted }]}>
              Share this 4-letter code. The match starts automatically the instant your friend joins—or leave and resume anytime from the Friends tab.
            </Text>
            <Pressable
              accessibilityRole="button"
              disabled={sharing}
              onPress={() => void handleShareInvite()}
              style={({ pressed }) => [
                styles.shareInviteBtn,
                {
                  backgroundColor: theme.p1,
                  opacity: sharing ? 0.6 : pressed ? 0.85 : 1,
                },
              ]}
            >
              <Text style={[styles.shareInviteText, { color: theme.p1Text }]}>
                {sharing ? 'Opening Share...' : 'Share Invite Link'}
              </Text>
            </Pressable>
          </View>
        ) : (
          <Animated.View style={{ transform: [{ translateX: boardShake }] }}>
            <BoardGrid
              board={engine.board}
              mySlot={mySlot}
              activeTileIndex={activeTileIndex}
              nextTileIndex={nextTileIndex}
              surgeTileIndex={engine.surgeTileIndex}
              surgeConsumed={engine.currentRound > engine.surgeRound}
              secondSurgeTileIndex={engine.secondSurgeTileIndex ?? null}
              secondSurgeConsumed={
                engine.secondSurgeRound == null ||
                engine.currentRound > engine.secondSurgeRound
              }
              centerBountyActive={(engine.centerBounty ?? 0) > 0}
              winLine={engine.winLine}
              lastClaimedIndex={isReviewMode ? null : engine.lastRoundResult?.tileIndex ?? null}
              inspectedTileIndex={inspectedRound?.tileIndex ?? null}
              matchPointThreat={isReviewMode ? null : matchPointThreat}
              hasReactionBar={showReactionBar}
              onBoardTap={isReviewMode ? undefined : handleBoardTap}
              onCellPress={isReviewMode ? handleReviewCellPress : undefined}
              theme={theme}
            />
          </Animated.View>
        )}

        {/* Quick Preset Reactions — Only shown in real human-vs-human online matches */}
        {showReactionBar && (
          <ReactionBar
            onSend={(rid) => sendReaction(rid, profile.id)}
            compact={layout.isCompact}
            theme={theme}
          />
        )}

        {/* Post-Game Round-by-Round Bid Breakdown (Replaces Bid Controls in Review Mode) */}
        {isReviewMode ? (
          <View style={styles.reviewSection}>
            <View
              style={[
                styles.bidLogCard,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              <View style={styles.bidLogHeader}>
                <Text style={[styles.bidLogTitle, { color: theme.text }]}>
                  ROUND-BY-ROUND BIDS
                </Text>
                <Text style={[styles.bidLogCount, { color: theme.textMuted }]}>
                  {chronologicalRounds.length}{' '}
                  {chronologicalRounds.length === 1 ? 'round' : 'rounds'}
                </Text>
              </View>

              {chronologicalRounds.length === 0 ? (
                <Text style={[styles.bidLogEmpty, { color: theme.textMuted }]}>
                  No individual round bids were recorded in this session.
                </Text>
              ) : (
                chronologicalRounds.map((r) => {
                  const myB = mySlot === 1 ? r.p1Bid : r.p2Bid;
                  const oppB = mySlot === 1 ? r.p2Bid : r.p1Bid;
                  const wonRound = r.winner === mySlot;
                  const tieRound = r.winner === 3;
                  const selected = inspectedRoundNum === r.round;

                  let tagLabel = tieRound ? 'TIE' : wonRound ? 'YOU' : 'RIVAL';
                  let tagColor = tieRound
                    ? theme.textMuted
                    : wonRound
                      ? theme.p1
                      : theme.p2;
                  if (r.tag === 'BAITED') {
                    tagLabel = 'BAIT!';
                    tagColor = myB === 0 && oppB > 0 ? theme.activeBid : theme.danger;
                  } else if (r.surgeWon) {
                    tagLabel = 'MYSTERY';
                    tagColor = theme.surge;
                  } else if (r.tag === 'BY_ONE') {
                    tagLabel = wonRound ? 'BY 1!' : '-1';
                    tagColor = wonRound ? theme.success : theme.warning;
                  }

                  return (
                    <Pressable
                      key={r.round}
                      accessibilityRole="button"
                      onPress={() =>
                        setInspectedRoundNum((prev) =>
                          prev === r.round ? null : r.round
                        )
                      }
                      style={({ pressed }) => [
                        styles.bidRow,
                        {
                          backgroundColor: selected ? theme.surfaceElevated : theme.bg,
                          borderColor: selected ? theme.activeBid : theme.border,
                          opacity: pressed ? 0.78 : 1,
                        },
                      ]}
                    >
                      <View style={styles.bidRowLeft}>
                        <Text style={[styles.bidRoundNum, { color: theme.textMuted }]}>
                          R{r.round}
                        </Text>
                        <Text style={[styles.bidCoord, { color: theme.text }]}>
                          {r.coord}
                        </Text>
                      </View>

                      <View style={styles.bidRowCenter}>
                        <Text
                          numberOfLines={1}
                          adjustsFontSizeToFit
                          minimumFontScale={0.85}
                          style={[
                            styles.bidVal,
                            { color: wonRound ? theme.p1 : theme.text },
                          ]}
                        >
                          You {myB}⚡
                        </Text>
                        <Text style={[styles.bidVs, { color: theme.textMuted }]}>
                          vs
                        </Text>
                        <Text
                          numberOfLines={1}
                          adjustsFontSizeToFit
                          minimumFontScale={0.85}
                          style={[
                            styles.bidVal,
                            {
                              color: !wonRound && !tieRound ? theme.p2 : theme.text,
                            },
                          ]}
                        >
                          {oppB}⚡ Rival
                        </Text>
                      </View>

                      <View style={[styles.bidTagPill, { borderColor: tagColor }]}>
                        <Text
                          maxFontSizeMultiplier={1.1}
                          style={[styles.bidTagText, { color: tagColor }]}
                        >
                          {tagLabel}
                        </Text>
                      </View>
                    </Pressable>
                  );
                })
              )}
            </View>

            {isFriendMatch && rematchMatchId && (
              <View
                style={[
                  styles.rematchInviteBanner,
                  { backgroundColor: theme.surfaceElevated, borderColor: theme.activeBid },
                ]}
              >
                <Ionicons name="flash" size={16} color={theme.activeBid} />
                <Text style={[styles.rematchInviteText, { color: theme.text }]}>
                  {opponentName} wants a rematch! Tap Accept Rematch below.
                </Text>
              </View>
            )}
            {rematchError && (
              <Text style={[styles.rematchErrorText, { color: theme.danger }]}>
                {rematchError}
              </Text>
            )}

            <View style={styles.reviewFooterActions}>
              <Pressable
                accessibilityRole="button"
                disabled={sharing || rematching}
                onPress={() => void handleShareResult()}
                style={({ pressed }) => [
                  styles.modalBtnSec,
                  {
                    backgroundColor: theme.surface,
                    borderColor: theme.border,
                    opacity: sharing || rematching ? 0.55 : pressed ? 0.78 : 1,
                  },
                ]}
              >
                <Text style={[styles.modalBtnSecText, { color: theme.text }]}>
                  {sharing ? 'Sharing...' : 'Share Result'}
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={sharing || rematching}
                onPress={() => void handleRematch()}
                style={({ pressed }) => [
                  styles.modalBtnPri,
                  {
                    backgroundColor:
                      isFriendMatch && rematchMatchId ? theme.activeBid : theme.p1,
                    opacity: sharing || rematching ? 0.55 : pressed ? 0.84 : 1,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.modalBtnPriText,
                    {
                      color:
                        isFriendMatch && rematchMatchId ? '#0F172A' : theme.p1Text,
                    },
                  ]}
                >
                  {rematchBtnLabel}
                </Text>
              </Pressable>
            </View>
          </View>
        ) : !waitingForFriend ? (
          <BidControls
            currentBid={currentBid}
            myEnergy={myEnergy}
            locked={myLocked}
            disabled={engine.status !== 'active'}
            compact={layout.isCompact}
            autoPass={autoPassAtZero}
            showClock={showClock}
            secondsLeft={displaySecondsLeft}
            maxSeconds={LIVE_ROUND_SECONDS}
            onToggleAutoPass={() => setAutoPassAtZero((v) => !v)}
            onChangeBid={setBid}
            onLockBid={() => void lockMyBid(profile.id)}
            theme={theme}
          />
        ) : null}
        {waitingForFriend && <View style={{ flex: 1 }} />}
      </ScrollView>

      {/* 1-Second Dramatic Reveal Overlay */}
      <RevealOverlay
        result={revealQueue}
        mySlot={mySlot}
        opponentName={opponentName}
        isShadow={isShadow}
        onDismiss={dismissReveal}
        theme={theme}
      />

      {/* Match Over Summary Modal (Scrollable so nothing ever clips on small iPhones) */}
      {matchEnded && !reviewingBoard && (
        <View style={styles.modalBackdrop}>
          {iWon && <VictoryConfetti theme={theme} />}
          <ScrollView
            bounces={false}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.modalScroll}
          >
            <View
              style={[
                styles.modalCard,
                {
                  maxWidth: layout.modalMaxWidth,
                  backgroundColor: theme.surface,
                  borderColor: iWon ? theme.success : isDraw ? theme.warning : theme.p2,
                },
              ]}
            >
            <VictoryCrest
              icon={iWon ? 'trophy' : isDraw ? 'git-compare' : 'shield-half'}
              color={iWon ? theme.success : isDraw ? theme.warning : theme.p2}
              bgColor={
                iWon
                  ? 'rgba(34,197,94,0.16)'
                  : isDraw
                    ? 'rgba(245,158,11,0.16)'
                    : 'rgba(251,113,133,0.16)'
              }
              celebrate={iWon}
            />
            <View
              style={[
                styles.resultPill,
                {
                  backgroundColor: iWon
                    ? 'rgba(34,197,94,0.18)'
                    : isDraw
                      ? 'rgba(245,158,11,0.18)'
                      : 'rgba(239,68,68,0.18)',
                },
              ]}
            >
              <Text
                style={{
                  fontSize: 12,
                  fontWeight: '900',
                  color: iWon ? theme.success : isDraw ? theme.warning : theme.danger,
                }}
              >
                {iWon ? 'VICTORY' : isDraw ? 'DRAW' : 'DEFEAT'}
                {isShadow ? ' · 🕶️ SHADOW' : ''}
                {eloDelta !== null
                  ? ` · ${eloDelta >= 0 ? '+' : ''}${eloDelta} Rating`
                  : ''}
                {iWon && currentWinStreak >= 2 ? ` · 🔥 ${currentWinStreak} STREAK` : ''}
              </Text>
            </View>

            <Text style={[styles.modalTitle, { color: theme.text }]}>
              {iWon
                ? 'You Outsmarted Them!'
                : isDraw
                  ? 'Dead Even Match!'
                  : `${opponentName} Took This One`}
            </Text>

            <Text style={[styles.modalReason, { color: theme.textMuted }]}>
              {engine.winReason === '4_in_a_row'
                ? 'Won by connecting 4 in a row!'
                : engine.winReason === 'forfeit'
                  ? iWon
                    ? `${opponentName} left the match`
                    : 'You left the match'
                  : engine.winReason === 'most_tiles'
                    ? `Decided by total squares (${myTiles} vs ${oppTiles})`
                    : engine.winReason === 'energy_tiebreak'
                      ? `Equal squares — won by remaining Energy (${myEnergy}⚡ vs ${oppEnergy}⚡)`
                      : 'Exact tie on squares and Energy!'}
            </Text>

            {seriesLine && (
              <View
                style={[
                  styles.seriesPill,
                  { backgroundColor: theme.bg, borderColor: theme.p1 },
                ]}
              >
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.85}
                  style={[styles.seriesPillText, { color: theme.p1 }]}
                >
                  {seriesLine}
                </Text>
              </View>
            )}

            {challengeVerdict && (
              <View
                style={[
                  styles.awardCard,
                  {
                    backgroundColor: challengeVerdict.beatChallenger
                      ? 'rgba(34,197,94,0.14)'
                      : 'rgba(245,158,11,0.12)',
                    borderColor: challengeVerdict.beatChallenger
                      ? theme.success
                      : theme.activeBid,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.awardLabel,
                    {
                      color: challengeVerdict.beatChallenger
                        ? theme.success
                        : theme.activeBid,
                    },
                  ]}
                >
                  {challengeVerdict.headline}
                </Text>
                <Text style={[styles.awardSub, { color: theme.text }]}>
                  {challengeVerdict.detail}
                </Text>
              </View>
            )}

            {matchAward && (
              <View
                style={[
                  styles.awardCard,
                  {
                    backgroundColor: theme.bg,
                    borderColor: iWon ? theme.activeBid : isDraw ? theme.warning : theme.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.awardLabel,
                    { color: iWon ? theme.activeBid : isDraw ? theme.warning : theme.p1 },
                  ]}
                >
                  {matchAward.emoji} {matchAward.label}
                </Text>
                <Text style={[styles.awardSub, { color: theme.textMuted }]}>
                  {matchAward.subtitle}
                </Text>
              </View>
            )}

            <View style={styles.scoreCompareRow}>
              <View style={[styles.scoreTile, { backgroundColor: theme.bg, borderColor: theme.p1 }]}>
                <Text style={[styles.scoreTileLabel, { color: theme.p1 }]}>YOU</Text>
                <Text style={[styles.scoreTileMain, { color: theme.text }]}>
                  {myTiles} {myTiles === 1 ? 'square' : 'squares'}
                </Text>
                <Text style={[styles.scoreTileSub, { color: theme.textMuted }]}>
                  {myEnergy}⚡ left
                </Text>
              </View>
              <View style={[styles.scoreTile, { backgroundColor: theme.bg, borderColor: theme.p2 }]}>
                <Text numberOfLines={1} style={[styles.scoreTileLabel, { color: theme.p2 }]}>
                  {opponentName.toUpperCase()}
                </Text>
                <Text style={[styles.scoreTileMain, { color: theme.text }]}>
                  {oppTiles} {oppTiles === 1 ? 'square' : 'squares'}
                </Text>
                <Text style={[styles.scoreTileSub, { color: theme.textMuted }]}>
                  {oppEnergy}⚡ left
                </Text>
              </View>
            </View>

            {engine.biggestBluff && engine.biggestBluff.wastedEnergy >= 8 && (
              <View
                style={[
                  styles.bluffBox,
                  { backgroundColor: theme.bg, borderColor: theme.activeBid },
                ]}
              >
                <Text style={[styles.bluffLabel, { color: theme.activeBid }]}>
                  🔥 BIGGEST BAIT OF THE MATCH
                </Text>
                <Text style={[styles.bluffDesc, { color: theme.text }]}>
                  Round {engine.biggestBluff.round} ({engine.biggestBluff.coord}):{' '}
                  {engine.biggestBluff.winnerSlot === mySlot
                    ? `You bid 0⚡ — ${opponentName} burned ${engine.biggestBluff.wastedEnergy}⚡!`
                    : `${opponentName} bid 0⚡ — You burned ${engine.biggestBluff.wastedEnergy}⚡!`}
                </Text>
              </View>
            )}

            {isFriendMatch && rematchMatchId && (
              <View
                style={[
                  styles.rematchInviteBanner,
                  { backgroundColor: theme.bg, borderColor: theme.activeBid },
                ]}
              >
                <Ionicons name="flash" size={16} color={theme.activeBid} />
                <Text style={[styles.rematchInviteText, { color: theme.text }]}>
                  {opponentName} wants a rematch! Tap Accept Rematch.
                </Text>
              </View>
            )}
            {rematchError && (
              <Text style={[styles.rematchErrorText, { color: theme.danger }]}>
                {rematchError}
              </Text>
            )}

            <View style={styles.modalActions}>
              <Pressable
                accessibilityRole="button"
                disabled={sharing || rematching}
                onPress={() => void handleShareResult()}
                style={({ pressed }) => [
                  styles.modalBtnSec,
                  {
                    backgroundColor: theme.bg,
                    borderColor: theme.border,
                    opacity: sharing || rematching ? 0.55 : pressed ? 0.78 : 1,
                  },
                ]}
              >
                <Text style={[styles.modalBtnSecText, { color: theme.text }]}>
                  {sharing ? 'Sharing...' : 'Share Result'}
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={sharing || rematching}
                onPress={() => void handleRematch()}
                style={({ pressed }) => [
                  styles.modalBtnPri,
                  {
                    backgroundColor:
                      isFriendMatch && rematchMatchId ? theme.activeBid : theme.p1,
                    opacity: sharing || rematching ? 0.55 : pressed ? 0.84 : 1,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.modalBtnPriText,
                    {
                      color:
                        isFriendMatch && rematchMatchId ? '#0F172A' : theme.p1Text,
                    },
                  ]}
                >
                  {rematchBtnLabel}
                </Text>
              </Pressable>
            </View>

            {canDareFriend && (
              <Pressable
                accessibilityRole="button"
                disabled={sharing}
                onPress={() => void handleDareFriend()}
                style={({ pressed }) => [
                  styles.dareFriendBtn,
                  {
                    backgroundColor: 'rgba(245,158,11,0.15)',
                    borderColor: theme.activeBid,
                    opacity: sharing ? 0.5 : pressed ? 0.78 : 1,
                  },
                ]}
              >
                <Ionicons name="flame" size={16} color={theme.activeBid} />
                <Text style={[styles.reviewBoardBtnText, { color: theme.activeBid }]}>
                  {activeChallenge
                    ? 'Counter-Dare Friend (Same Board)'
                    : 'Dare a Friend (Same Board)'}
                </Text>
              </Pressable>
            )}

            <Pressable
              accessibilityRole="button"
              disabled={sharing}
              onPress={() => setReviewingBoard(true)}
              style={({ pressed }) => [
                styles.reviewBoardBtn,
                {
                  backgroundColor: theme.surfaceElevated,
                  borderColor: theme.border,
                  opacity: sharing ? 0.5 : pressed ? 0.78 : 1,
                },
              ]}
            >
              <Ionicons
                name={isShadow ? 'eye-outline' : 'grid-outline'}
                size={16}
                color={isShadow ? theme.surge : theme.p1}
              />
              <Text
                style={[
                  styles.reviewBoardBtnText,
                  { color: isShadow ? theme.surge : theme.p1 },
                ]}
              >
                {isShadow ? 'Reveal All Hidden Bids' : 'View Board & Bids'}
              </Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              disabled={sharing}
              hitSlop={10}
              onPress={navigateHomeSafe}
              style={({ pressed }) => [
                styles.homeLinkBtn,
                { opacity: sharing ? 0.45 : pressed ? 0.65 : 1 },
              ]}
            >
              <Text style={[styles.homeLink, { color: theme.textMuted }]}>
                Back to Home
              </Text>
            </Pressable>
            </View>
          </ScrollView>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  container: {
    flexGrow: 1,
    paddingHorizontal: 14,
    paddingTop: 6,
    paddingBottom: 14,
    justifyContent: 'space-between',
    gap: 8,
  },
  reviewContainer: {
    justifyContent: 'flex-start',
  },
  summaryPill: {
    minHeight: 36,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: 1.2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  summaryPillText: { fontSize: 12, fontWeight: '800' },
  reviewSection: { gap: 10, width: '100%' },
  bidLogCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 12,
    gap: 7,
  },
  bidLogHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 2,
  },
  bidLogTitle: { fontSize: 12, fontWeight: '900', letterSpacing: 0.7 },
  bidLogCount: { fontSize: 12, fontWeight: '600' },
  bidLogEmpty: { fontSize: 13, textAlign: 'center', paddingVertical: 10 },
  bidRow: {
    minHeight: 44,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  bidRowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    width: 58,
    flexShrink: 0,
  },
  bidRoundNum: { fontSize: 11, fontWeight: '800', fontVariant: ['tabular-nums'], width: 24 },
  bidCoord: { fontSize: 13, fontWeight: '900' },
  bidRowCenter: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  bidVal: { fontSize: 12, fontWeight: '800', fontVariant: ['tabular-nums'], flexShrink: 1 },
  bidVs: { fontSize: 11, fontWeight: '600' },
  bidTagPill: {
    minWidth: 48,
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1.2,
    alignItems: 'center',
    flexShrink: 0,
  },
  bidTagText: { fontSize: 9, fontWeight: '900', letterSpacing: 0.4 },
  reviewFooterActions: { flexDirection: 'row', gap: 10, width: '100%' },
  reviewBoardBtn: {
    width: '100%',
    minHeight: 46,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    marginTop: 2,
  },
  reviewBoardBtnText: { fontSize: 14, fontWeight: '800' },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 44,
    gap: 4,
  },
  topBarCompact: {
    minHeight: 38,
  },
  topBtn: {
    minHeight: 40,
    minWidth: 56,
    justifyContent: 'center',
    paddingRight: 4,
    flexShrink: 0,
  },
  backText: { fontSize: 15, fontWeight: '700' },
  roundCenter: { flex: 1, minWidth: 0, alignItems: 'center', paddingHorizontal: 4 },
  roundText: { fontSize: 15, fontWeight: '900', fontVariant: ['tabular-nums'] },
  roomTag: { fontSize: 11, fontWeight: '800' },
  topRight: { flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 0 },
  clockPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 9,
    borderWidth: 1.5,
  },
  clockText: { fontSize: 14, fontWeight: '900', fontVariant: ['tabular-nums'] },
  noClockPill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
  },
  noClockText: { fontSize: 11, fontWeight: '700' },
  soundBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  soundBtnCompact: {
    width: 38,
    height: 38,
  },
  reactionBanner: {
    borderRadius: 10,
    borderWidth: 1,
    paddingVertical: 6,
    paddingHorizontal: 10,
    alignItems: 'center',
  },
  reactionBannerCompact: {
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  reactionText: { fontSize: 12, fontWeight: '700', textAlign: 'center' },
  waitingCard: {
    borderRadius: 18,
    borderWidth: 2,
    padding: 24,
    alignItems: 'center',
    gap: 10,
  },
  waitEyebrow: { fontSize: 11, fontWeight: '900', letterSpacing: 1 },
  waitCode: { fontSize: 40, fontWeight: '900', letterSpacing: 10 },
  waitSub: { fontSize: 13, textAlign: 'center', lineHeight: 18 },
  shareInviteBtn: {
    marginTop: 6,
    minHeight: 48,
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 12,
    justifyContent: 'center',
  },
  shareInviteText: { fontSize: 14, fontWeight: '900' },
  modalBackdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 50,
    backgroundColor: 'rgba(0,0,0,0.72)',
  },
  modalScroll: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 340,
    borderRadius: 22,
    borderWidth: 1.5,
    padding: 20,
    alignItems: 'center',
    gap: 10,
  },
  modalCrest: {
    width: 56,
    height: 56,
    borderRadius: 16,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scoreCompareRow: {
    flexDirection: 'row',
    gap: 10,
    width: '100%',
    marginTop: 2,
  },
  scoreTile: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 10,
    paddingHorizontal: 8,
    alignItems: 'center',
    gap: 2,
  },
  scoreTileLabel: { fontSize: 10, fontWeight: '900', letterSpacing: 0.5 },
  scoreTileMain: { fontSize: 17, fontWeight: '900', fontVariant: ['tabular-nums'] },
  scoreTileSub: { fontSize: 11, fontWeight: '700', fontVariant: ['tabular-nums'] },
  resultPill: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: 999 },
  modalTitle: { fontSize: 22, fontWeight: '900', textAlign: 'center' },
  modalReason: { fontSize: 13, fontWeight: '600', textAlign: 'center' },
  seriesPill: {
    borderRadius: 999,
    borderWidth: 1.2,
    paddingHorizontal: 12,
    paddingVertical: 5,
    maxWidth: '100%',
  },
  seriesPillText: {
    fontSize: 12,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  awardCard: {
    width: '100%',
    borderRadius: 12,
    borderWidth: 1.5,
    paddingHorizontal: 12,
    paddingVertical: 9,
    alignItems: 'center',
    gap: 2,
  },
  awardLabel: { fontSize: 12, fontWeight: '900', letterSpacing: 0.7 },
  awardSub: { fontSize: 12, fontWeight: '600', textAlign: 'center' },
  dareTargetBar: {
    borderRadius: 10,
    borderWidth: 1.5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    alignItems: 'center',
  },
  dareTargetText: { fontSize: 12, fontWeight: '900', textAlign: 'center' },
  dareFriendBtn: {
    width: '100%',
    minHeight: 46,
    borderRadius: 12,
    borderWidth: 1.5,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  bluffBox: {
    width: '100%',
    borderRadius: 12,
    borderWidth: 1.5,
    padding: 12,
    gap: 4,
    marginTop: 4,
  },
  bluffLabel: { fontSize: 11, fontWeight: '900', letterSpacing: 0.7 },
  bluffDesc: { fontSize: 13, fontWeight: '700', lineHeight: 18 },
  modalActions: { flexDirection: 'row', gap: 10, width: '100%', marginTop: 6 },
  modalBtnSec: {
    flex: 1,
    minHeight: 48,
    paddingVertical: 13,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBtnSecText: { fontSize: 14, fontWeight: '800' },
  modalBtnPri: {
    flex: 1,
    minHeight: 48,
    paddingVertical: 13,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBtnPriText: { fontSize: 14, fontWeight: '900' },
  homeLinkBtn: {
    minHeight: 44,
    paddingHorizontal: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  homeLink: { fontSize: 14, fontWeight: '700' },
  rematchInviteBanner: {
    width: '100%',
    borderRadius: 12,
    borderWidth: 1.5,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  rematchInviteText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '800',
    lineHeight: 18,
  },
  rematchErrorText: {
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
  },
});
