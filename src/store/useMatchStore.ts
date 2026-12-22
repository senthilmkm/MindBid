import { RealtimeChannel } from '@supabase/supabase-js';
import { create } from 'zustand';
import {
  BoardChallenge,
  BotPersonality,
  clampBid,
  classifyRoundTag,
  computeBotBid,
  createInitialMatchState,
  createRandomSeed,
  DailyTwist,
  GameMode,
  getDailyDateKey,
  getDailySeed,
  getDailyTwist,
  getMysteryRewardForSeed,
  indexToCoord,
  LIVE_ROUND_SECONDS,
  MatchEngineState,
  mulberry32,
  PlayerSlot,
  QuickReactionId,
  resolveRound,
  RoundResult,
  sanitizeAuctionOrder,
  sanitizeBoardState,
  sanitizeInt,
} from '../engine';
import {
  claimRoundTimeout,
  fetchMatchById,
  fetchProfileById,
  fetchResolvedMatchRounds,
  MatchRow,
  ResolvedMatchRoundRow,
  sendMatchReaction,
  submitOnlineBid,
  subscribeToMatch,
  supabase,
} from '../services/supabase';
import { soundFx } from '../services/sound';

export interface ActiveReaction {
  id: number;
  sender: 'me' | 'opponent';
  reactionId: QuickReactionId;
}

interface MatchStoreState {
  matchId: string | null;
  mode: GameMode;
  isOnline: boolean;
  isShadow: boolean;
  roomCode: string | null;
  waitingForFriend: boolean;
  rematchMatchId: string | null;
  activeChallenge: BoardChallenge | null;
  activeDailyTwist: DailyTwist | null;

  mySlot: PlayerSlot;
  myName: string;
  opponentName: string;
  opponentElo: number;
  botPersonality: BotPersonality;

  engine: MatchEngineState;
  currentBid: number;
  myLocked: boolean;
  opponentLocked: boolean;
  roundDeadlineIso: string | null;
  secondsLeft: number;

  revealQueue: RoundResult | null;
  lastReaction: ActiveReaction | null;
  eloDelta: number | null;
  errorMessage: string | null;

  // Actions
  startLocalMatch: (params: {
    mode: 'practice' | 'daily' | 'ranked_bot' | 'tutorial';
    myName: string;
    opponentName?: string;
    opponentElo?: number;
    personality?: BotPersonality;
    seed?: number;
    challenge?: BoardChallenge | null;
    dailyTwist?: DailyTwist | null;
    isShadow?: boolean;
  }) => void;

  loadOnlineMatch: (matchId: string, myUserId: string, myName: string) => Promise<void>;
  pollOnlineMatch: (myUserId: string) => Promise<void>;
  syncOnlineMatchRow: (row: MatchRow, myUserId: string) => void;
  setBid: (bid: number) => void;
  lockMyBid: (myUserId?: string) => Promise<void>;
  handleShotClockExpired: (myUserId?: string) => Promise<void>;
  dismissReveal: () => void;
  sendReaction: (reactionId: QuickReactionId, myUserId: string) => void;
  setEloDelta: (delta: number) => void;
  tickTimer: (myUserId?: string) => void;
  cleanup: () => void;
}

let activeChannel: RealtimeChannel | null = null;
let botTimer: ReturnType<typeof setTimeout> | null = null;
let reactionTimer: ReturnType<typeof setTimeout> | null = null;
let botPlannedBid: number | null = null;
let localBotRng: (() => number) | null = null;
let reactionCounter = 0;
let sessionSeq = 0;
let timeoutClaimedKey: string | null = null;

function clearTimersAndChannel(): void {
  sessionSeq += 1;
  timeoutClaimedKey = null;
  if (botTimer) {
    clearTimeout(botTimer);
    botTimer = null;
  }
  if (reactionTimer) {
    clearTimeout(reactionTimer);
    reactionTimer = null;
  }
  botPlannedBid = null;
  if (activeChannel) {
    void supabase.removeChannel(activeChannel);
    activeChannel = null;
  }
}

function scheduleReactionClear(
  expectedId: number,
  get: () => MatchStoreState,
  set: (partial: Partial<MatchStoreState>) => void
): void {
  if (reactionTimer) clearTimeout(reactionTimer);
  reactionTimer = setTimeout(() => {
    reactionTimer = null;
    if (get().lastReaction?.id === expectedId) {
      set({ lastReaction: null });
    }
  }, 2800);
}

function reconstructRoundHistory(
  row: MatchRow,
  resolvedRows: readonly ResolvedMatchRoundRow[]
): RoundResult[] {
  const safeSeed = sanitizeInt(row.seed, 4821, 1, 2147483647);
  const safeSurgeRound = sanitizeInt(row.surge_round, 6, 1, 25);
  const mysteryReward = getMysteryRewardForSeed(safeSeed);

  const built: RoundResult[] = [];
  for (const r of resolvedRows) {
    const p1Bid = sanitizeInt(r.p1_bid, 0, 0, 200);
    const p2Bid = sanitizeInt(r.p2_bid, 0, 0, 200);
    const winner = r.outcome === 1 || r.outcome === 2 ? r.outcome : 3;
    const surgeWon = r.round_num === safeSurgeRound && winner !== 3;
    const tileIndex = sanitizeInt(r.tile_index, 0, 0, 24);
    const tag = classifyRoundTag(p1Bid, p2Bid, winner, surgeWon);
    const baitVictim: PlayerSlot | undefined =
      p1Bid === 0 && p2Bid > 0 ? 2 : p2Bid === 0 && p1Bid > 0 ? 1 : undefined;

    if (row.last_round_result && row.last_round_result.round === r.round_num) {
      built.unshift(row.last_round_result);
    } else {
      built.unshift({
        round: r.round_num,
        tileIndex,
        coord: indexToCoord(tileIndex),
        p1Bid,
        p2Bid,
        winner,
        tag,
        surgeWon,
        mysteryReward: surgeWon ? mysteryReward : null,
        baitVictim,
      });
    }
  }
  return built;
}

function mapMatchRowToEngine(row: MatchRow, prevHistory: RoundResult[]): MatchEngineState {
  const history = [...prevHistory];
  if (
    row.last_round_result &&
    !history.some((r) => r.round === row.last_round_result?.round)
  ) {
    history.unshift(row.last_round_result);
  }
  const winnerSlot: PlayerSlot | null =
    row.winner_id === null
      ? null
      : row.winner_id === row.player1_id
        ? 1
        : 2;

  const safeOrder = sanitizeAuctionOrder(row.auction_order);
  const safeSurgeRound = sanitizeInt(row.surge_round, 6, 1, 25);
  const safeBoard = sanitizeBoardState(row.board_state);
  const safeSeed = sanitizeInt(row.seed, 4821, 1, 2147483647);

  return {
    seed: safeSeed,
    auctionOrder: safeOrder,
    surgeRound: safeSurgeRound,
    surgeTileIndex: safeOrder[safeSurgeRound - 1],
    mysteryReward: getMysteryRewardForSeed(safeSeed),
    board: safeBoard,
    p1Energy: sanitizeInt(row.p1_energy, 0, 0, 200),
    p2Energy: sanitizeInt(row.p2_energy, 0, 0, 200),
    currentRound: sanitizeInt(row.current_round, 1, 1, 25),
    status: row.status === 'finished' ? 'finished' : 'active',
    winnerSlot,
    winReason: row.win_reason,
    winLine: row.win_line,
    history,
    lastRoundResult: row.last_round_result,
    biggestBluff: row.biggest_bluff,
  };
}

function triggerResultEffects(
  result: RoundResult,
  mySlot: PlayerSlot,
  finished: boolean,
  winnerSlot: PlayerSlot | null,
  isShadow: boolean
): void {
  if (finished && winnerSlot === mySlot) {
    soundFx.matchVictory();
    return;
  }
  const myBid = mySlot === 1 ? result.p1Bid : result.p2Bid;
  const oppBid = mySlot === 1 ? result.p2Bid : result.p1Bid;
  if (!isShadow && result.tag === 'BAITED' && myBid === 0 && oppBid > 0) {
    soundFx.baited();
    return;
  }
  if (result.winner === 3) {
    soundFx.clash();
  } else if (result.winner === mySlot) {
    soundFx.roundWin();
  } else {
    soundFx.roundLoss();
  }
}

function scheduleBotThink(
  get: () => MatchStoreState,
  set: (partial: Partial<MatchStoreState>) => void
): void {
  const state = get();
  const delayMs =
    state.mode === 'tutorial' ? 900 : 1200 + Math.floor(Math.random() * 2200);
  botTimer = setTimeout(() => {
    botTimer = null;
    const s = get();
    if (s.engine.status !== 'active') return;
    const effectiveSurgeRound =
      s.engine.secondSurgeRound != null && s.engine.currentRound > s.engine.surgeRound
        ? s.engine.secondSurgeRound
        : s.engine.surgeRound;
    botPlannedBid = computeBotBid({
      board: s.engine.board,
      auctionOrder: s.engine.auctionOrder,
      currentRound: s.engine.currentRound,
      surgeRound: effectiveSurgeRound,
      botSlot: 2,
      botEnergy: s.engine.p2Energy,
      opponentEnergy: s.engine.p1Energy,
      personality: s.botPersonality,
      history: s.engine.history,
      rng: localBotRng ?? Math.random,
    });
    soundFx.opponentLocked();
    set({ opponentLocked: true });
  }, delayMs);
}

export const useMatchStore = create<MatchStoreState>((set, get) => ({
  matchId: null,
  mode: 'practice',
  isOnline: false,
  isShadow: false,
  roomCode: null,
  waitingForFriend: false,
  rematchMatchId: null,
  activeChallenge: null,
  activeDailyTwist: null,
  mySlot: 1,
  myName: 'You',
  opponentName: 'Rival',
  opponentElo: 1000,
  botPersonality: 'bluffer',
  engine: createInitialMatchState(4821),
  currentBid: 10,
  myLocked: false,
  opponentLocked: false,
  roundDeadlineIso: null,
  secondsLeft: LIVE_ROUND_SECONDS,
  revealQueue: null,
  lastReaction: null,
  eloDelta: null,
  errorMessage: null,

  startLocalMatch: ({
    mode,
    myName,
    opponentName,
    opponentElo = 1000,
    personality = 'bluffer',
    seed,
    challenge = null,
    dailyTwist = null,
    isShadow = false,
  }) => {
    clearTimersAndChannel();

    const resolvedSeed =
      seed ??
      (mode === 'daily'
        ? getDailySeed(getDailyDateKey())
        : mode === 'tutorial'
          ? 202601
          : createRandomSeed());

    const resolvedTwist: DailyTwist | null =
      mode === 'daily' ? dailyTwist ?? getDailyTwist(getDailyDateKey()) : null;

    localBotRng = mode === 'daily' || mode === 'tutorial' ? mulberry32(resolvedSeed + 99) : null;
    const engine = createInitialMatchState(
      resolvedSeed,
      resolvedTwist
        ? {
            startEnergy: resolvedTwist.startEnergy,
            doubleMystery: resolvedTwist.doubleMystery,
            clashPenalty: resolvedTwist.clashPenalty,
            centerBounty: resolvedTwist.centerBounty,
          }
        : undefined
    );
    const botLabel =
      opponentName ??
      (mode === 'daily'
        ? 'Daily Master'
        : mode === 'tutorial'
          ? 'Coach Bot'
          : personality === 'shark'
            ? 'Shark AI'
            : personality === 'bluffer'
              ? 'Bluffer AI'
              : 'Steady AI');

    set({
      matchId: `local-${resolvedSeed}`,
      mode,
      isOnline: false,
      isShadow:
        (mode === 'practice' && Boolean(isShadow)) ||
        Boolean(resolvedTwist?.isShadow),
      roomCode: null,
      waitingForFriend: false,
      rematchMatchId: null,
      activeChallenge: challenge,
      activeDailyTwist: resolvedTwist,
      mySlot: 1,
      myName,
      opponentName: botLabel,
      opponentElo,
      botPersonality: personality,
      engine,
      currentBid: Math.min(10, engine.p1Energy),
      myLocked: false,
      opponentLocked: false,
      roundDeadlineIso: null,
      secondsLeft: LIVE_ROUND_SECONDS,
      revealQueue: null,
      lastReaction: null,
      eloDelta: null,
      errorMessage: null,
    });

    scheduleBotThink(get, set);
  },

  loadOnlineMatch: async (matchId: string, myUserId: string, myName: string) => {
    clearTimersAndChannel();
    const mySeq = sessionSeq;
    set({ errorMessage: null, revealQueue: null, eloDelta: null });

    const [row, resolvedRounds] = await Promise.all([
      fetchMatchById(matchId),
      fetchResolvedMatchRounds(matchId),
    ]);
    if (mySeq !== sessionSeq) return;

    const mySlot: PlayerSlot = row.player1_id === myUserId ? 1 : 2;
    const oppId = mySlot === 1 ? row.player2_id : row.player1_id;
    let opponentName = 'Waiting...';
    let opponentElo = 1000;
    if (oppId) {
      const oppProfile = await fetchProfileById(oppId);
      if (mySeq !== sessionSeq) return;
      if (oppProfile) {
        opponentName = oppProfile.username;
        opponentElo = oppProfile.elo;
      }
    }

    const priorHistory = reconstructRoundHistory(row, resolvedRounds);
    const engine = mapMatchRowToEngine(row, priorHistory);
    const myEnergy = mySlot === 1 ? row.p1_energy : row.p2_energy;

    set({
      matchId: row.id,
      mode: row.mode,
      isOnline: true,
      isShadow: Boolean(row.is_shadow),
      roomCode: row.room_code,
      waitingForFriend: row.status === 'waiting',
      rematchMatchId: row.rematch_match_id ?? null,
      activeChallenge: null,
      activeDailyTwist: null,
      mySlot,
      myName,
      opponentName,
      opponentElo,
      engine,
      currentBid: Math.min(10, myEnergy),
      myLocked: mySlot === 1 ? row.p1_locked : row.p2_locked,
      opponentLocked: mySlot === 1 ? row.p2_locked : row.p1_locked,
      roundDeadlineIso: row.round_deadline,
      secondsLeft: row.round_deadline
        ? Math.max(0, Math.ceil((new Date(row.round_deadline).getTime() - Date.now()) / 1000))
        : LIVE_ROUND_SECONDS,
    });

    activeChannel = subscribeToMatch(
      row.id,
      (updatedRow) => {
        if (mySeq !== sessionSeq) return;
        get().syncOnlineMatchRow(updatedRow, myUserId);
      },
      ({ senderId, reactionId }) => {
        if (mySeq !== sessionSeq || senderId === myUserId) return;
        reactionCounter++;
        const nextId = reactionCounter;
        set({
          lastReaction: { id: nextId, sender: 'opponent', reactionId },
        });
        scheduleReactionClear(nextId, get, set);
      }
    );
  },

  pollOnlineMatch: async (myUserId: string) => {
    const s = get();
    const isFinishedFriendWaitingRematch =
      s.engine.status === 'finished' &&
      (s.mode === 'friend_live' || s.mode === 'friend_async') &&
      !s.rematchMatchId;
    if (
      !s.isOnline ||
      !s.matchId ||
      (s.engine.status !== 'active' && !isFinishedFriendWaitingRematch)
    ) {
      return;
    }
    const mySeq = sessionSeq;
    try {
      const fresh = await fetchMatchById(s.matchId);
      if (mySeq !== sessionSeq) return;
      get().syncOnlineMatchRow(fresh, myUserId);
    } catch {
      // Transient network hiccup — next poll or Realtime event will recover
    }
  },

  syncOnlineMatchRow: (row: MatchRow, myUserId: string) => {
    const prev = get();
    // Ignore stale/out-of-order Realtime packets from another match or an earlier round
    if (prev.matchId && row.id !== prev.matchId) return;
    if (prev.engine.status === 'finished' && row.status !== 'finished') return;
    if (row.current_round < prev.engine.currentRound) return;

    const mySlot: PlayerSlot = row.player1_id === myUserId ? 1 : 2;
    const prevRound = prev.engine.lastRoundResult?.round ?? 0;
    const newRoundRes = row.last_round_result;
    const roundJustResolved =
      newRoundRes !== null && newRoundRes.round !== prevRound;

    if (roundJustResolved) {
      timeoutClaimedKey = null;
    }

    const prevOppLocked = prev.opponentLocked;
    const nextOppLocked = mySlot === 1 ? row.p2_locked : row.p1_locked;
    if (!prevOppLocked && nextOppLocked && !roundJustResolved) {
      soundFx.opponentLocked();
    }

    // Fetch opponent profile once friend joins waiting room
    if (prev.waitingForFriend && row.status === 'active' && row.player2_id) {
      const oppId = mySlot === 1 ? row.player2_id : row.player1_id;
      const mySeq = sessionSeq;
      void fetchProfileById(oppId).then((opp) => {
        if (mySeq === sessionSeq && opp) {
          set({ opponentName: opp.username, opponentElo: opp.elo });
        }
      });
    }

    const nextEngine = mapMatchRowToEngine(row, prev.engine.history);
    const myEnergy = mySlot === 1 ? row.p1_energy : row.p2_energy;
    const nextIsShadow = typeof row.is_shadow === 'boolean' ? row.is_shadow : prev.isShadow;

    if (roundJustResolved && newRoundRes) {
      triggerResultEffects(
        newRoundRes,
        mySlot,
        nextEngine.status === 'finished',
        nextEngine.winnerSlot,
        nextIsShadow
      );
    }

    set({
      waitingForFriend: row.status === 'waiting',
      isShadow: nextIsShadow,
      rematchMatchId: row.rematch_match_id ?? prev.rematchMatchId,
      engine: nextEngine,
      myLocked: mySlot === 1 ? row.p1_locked : row.p2_locked,
      opponentLocked: nextOppLocked,
      currentBid: Math.min(prev.currentBid, myEnergy),
      roundDeadlineIso: row.round_deadline,
      secondsLeft: row.round_deadline
        ? Math.max(0, Math.ceil((new Date(row.round_deadline).getTime() - Date.now()) / 1000))
        : LIVE_ROUND_SECONDS,
      revealQueue: roundJustResolved ? newRoundRes : prev.revealQueue,
    });
  },

  setBid: (bid: number) => {
    const s = get();
    if (s.myLocked || s.engine.status !== 'active') return;
    const myEnergy = s.mySlot === 1 ? s.engine.p1Energy : s.engine.p2Energy;
    const clamped = clampBid(bid, myEnergy);
    if (clamped !== s.currentBid && clamped % 5 === 0) {
      soundFx.tick();
    }
    set({ currentBid: clamped });
  },

  lockMyBid: async (myUserId?: string) => {
    const s = get();
    if (s.engine.status !== 'active' || s.waitingForFriend) return;
    const mySeq = sessionSeq;

    // Online mode -> atomic server RPC
    if (s.isOnline && s.matchId) {
      if (s.myLocked) return;
      soundFx.lockBid();
      set({ myLocked: true, errorMessage: null });
      try {
        const updated = await submitOnlineBid(
          s.matchId,
          s.engine.currentRound,
          s.currentBid
        );
        if (mySeq !== sessionSeq) return;
        if (myUserId) {
          get().syncOnlineMatchRow(updated, myUserId);
        }
      } catch (err) {
        if (mySeq !== sessionSeq) return;
        set({
          myLocked: false,
          errorMessage: err instanceof Error ? err.message : 'Bid failed. Try again.',
        });
      }
      return;
    }

    // Local mode (Practice / Daily / Ranked Bot / Tutorial)
    if (s.myLocked) return;
    soundFx.lockBid();
    set({ myLocked: true });

    // If bot already locked, resolve immediately; else resolve after short suspense beat
    const finalizeLocalRound = () => {
      botTimer = null;
      const cur = get();
      if (cur.engine.status !== 'active') return;
      const effectiveSurgeRound =
        cur.engine.secondSurgeRound != null && cur.engine.currentRound > cur.engine.surgeRound
          ? cur.engine.secondSurgeRound
          : cur.engine.surgeRound;
      const botBid =
        botPlannedBid ??
        computeBotBid({
          board: cur.engine.board,
          auctionOrder: cur.engine.auctionOrder,
          currentRound: cur.engine.currentRound,
          surgeRound: effectiveSurgeRound,
          botSlot: 2,
          botEnergy: cur.engine.p2Energy,
          opponentEnergy: cur.engine.p1Energy,
          personality: cur.botPersonality,
          history: cur.engine.history,
          rng: localBotRng ?? Math.random,
        });

      const nextEngine = resolveRound(cur.engine, cur.currentBid, botBid);
      const res = nextEngine.lastRoundResult!;
      triggerResultEffects(
        res,
        1,
        nextEngine.status === 'finished',
        nextEngine.winnerSlot,
        cur.isShadow
      );

      botPlannedBid = null;
      set({
        engine: nextEngine,
        myLocked: false,
        opponentLocked: false,
        currentBid: Math.min(cur.currentBid, nextEngine.p1Energy),
        secondsLeft: LIVE_ROUND_SECONDS,
        revealQueue: res,
      });

      if (nextEngine.status === 'active') {
        scheduleBotThink(get, set);
      }
    };

    if (botTimer) {
      clearTimeout(botTimer);
      botTimer = null;
    }

    const delayMs = get().opponentLocked ? 240 : 420;
    botTimer = setTimeout(finalizeLocalRound, delayMs);
  },

  handleShotClockExpired: async (myUserId?: string) => {
    const s = get();
    if (s.engine.status !== 'active' || s.waitingForFriend) return;
    if (s.mode === 'friend_async' || s.mode === 'tutorial' || s.mode === 'practice') return;

    if (s.isOnline && s.matchId) {
      const claimKey = `${s.matchId}:${s.engine.currentRound}`;
      if (timeoutClaimedKey === claimKey) return;
      timeoutClaimedKey = claimKey;
      const mySeq = sessionSeq;
      try {
        const updated = await claimRoundTimeout(s.matchId, s.engine.currentRound);
        if (mySeq !== sessionSeq) return;
        if (myUserId) {
          get().syncOnlineMatchRow(updated, myUserId);
        }
        // If server clock was still inside its 1s buffer, allow next tick to retry cleanly
        if (
          updated &&
          updated.status === 'active' &&
          updated.current_round === s.engine.currentRound &&
          timeoutClaimedKey === claimKey
        ) {
          timeoutClaimedKey = null;
        }
      } catch {
        if (mySeq === sessionSeq && timeoutClaimedKey === claimKey) {
          timeoutClaimedKey = null;
        }
      }
    } else if (!s.myLocked) {
      set({ currentBid: 0 });
      await get().lockMyBid();
    }
  },

  dismissReveal: () => set({ revealQueue: null }),

  sendReaction: (reactionId: QuickReactionId, myUserId: string) => {
    reactionCounter++;
    const nextId = reactionCounter;
    set({ lastReaction: { id: nextId, sender: 'me', reactionId } });
    scheduleReactionClear(nextId, get, set);
    if (get().isOnline) {
      void sendMatchReaction(activeChannel, myUserId, reactionId);
    }
  },

  setEloDelta: (delta: number) => set({ eloDelta: delta }),

  tickTimer: (myUserId?: string) => {
    const s = get();
    if (
      s.engine.status !== 'active' ||
      s.waitingForFriend ||
      s.mode === 'practice' ||
      s.mode === 'tutorial' ||
      s.mode === 'daily' ||
      s.mode === 'friend_async'
    ) {
      return;
    }

    if (s.isOnline && s.roundDeadlineIso) {
      const deadlineMs = new Date(s.roundDeadlineIso).getTime();
      const now = Date.now();
      const rem = Math.max(0, Math.ceil((deadlineMs - now) / 1000));
      set({ secondsLeft: rem });
      // Wait for server's 1-second grace buffer before claiming timeout
      if (now >= deadlineMs + 1200) {
        void get().handleShotClockExpired(myUserId);
      }
    } else if (!s.isOnline && s.mode === 'ranked_bot' && s.revealQueue === null) {
      const next = Math.max(0, s.secondsLeft - 1);
      set({ secondsLeft: next });
      if (next === 0 && !s.myLocked) {
        void get().handleShotClockExpired();
      }
    }
  },

  cleanup: () => {
    clearTimersAndChannel();
    set({
      isShadow: false,
      revealQueue: null,
      errorMessage: null,
      rematchMatchId: null,
      activeChallenge: null,
      activeDailyTwist: null,
    });
  },
}));
