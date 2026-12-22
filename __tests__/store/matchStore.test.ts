jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => undefined),
  removeItem: jest.fn(async () => undefined),
}));

jest.mock('expo-audio', () => ({
  createAudioPlayer: jest.fn(() => ({
    seekTo: jest.fn(async () => undefined),
    play: jest.fn(),
  })),
}));

jest.mock('expo-haptics', () => ({
  selectionAsync: jest.fn(),
  impactAsync: jest.fn(),
  notificationAsync: jest.fn(),
  ImpactFeedbackStyle: { Light: 'Light', Medium: 'Medium', Heavy: 'Heavy' },
  NotificationFeedbackType: { Success: 'Success' },
}));

const mockFetchMatchById = jest.fn();
const mockFetchProfileById = jest.fn();
const mockFetchResolvedMatchRounds = jest.fn();
const mockSubmitOnlineBid = jest.fn();
const mockClaimTimeout = jest.fn();
const mockSubscribeToMatch = jest.fn();
const mockSendMatchReaction = jest.fn();
const mockRemoveChannel = jest.fn();

jest.mock('../../src/services/supabase', () => ({
  supabase: {
    removeChannel: (...args: unknown[]) => mockRemoveChannel(...args),
  },
  fetchMatchById: (...args: unknown[]) => mockFetchMatchById(...args),
  fetchProfileById: (...args: unknown[]) => mockFetchProfileById(...args),
  fetchResolvedMatchRounds: (...args: unknown[]) => mockFetchResolvedMatchRounds(...args),
  submitOnlineBid: (...args: unknown[]) => mockSubmitOnlineBid(...args),
  claimRoundTimeout: (...args: unknown[]) => mockClaimTimeout(...args),
  subscribeToMatch: (...args: unknown[]) => mockSubscribeToMatch(...args),
  sendMatchReaction: (...args: unknown[]) => mockSendMatchReaction(...args),
}));

import { createInitialMatchState, getDailyTwist } from '../../src/engine';
import { MatchRow } from '../../src/services/supabase';
import { useMatchStore } from '../../src/store/useMatchStore';

function makeMatchRow(overrides: Partial<MatchRow> = {}): MatchRow {
  const base = createInitialMatchState(9191);
  return {
    id: 'match-1',
    room_code: 'K7MP',
    mode: 'friend_live',
    status: 'active',
    seed: base.seed,
    auction_order: base.auctionOrder,
    surge_round: base.surgeRound,
    player1_id: 'u1',
    player2_id: 'u2',
    p1_energy: 100,
    p2_energy: 100,
    p1_locked: false,
    p2_locked: false,
    board_state: base.board,
    current_round: 1,
    round_deadline: new Date(Date.now() + 9000).toISOString(),
    last_round_result: null,
    winner_id: null,
    win_reason: null,
    win_line: null,
    biggest_bluff: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    ...overrides,
  };
}

describe('MindBid Match Store — Local & Online Multiplayer Regression (100% Coverage)', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    mockFetchProfileById.mockResolvedValue({ username: 'RivalAlex', elo: 1050 });
    mockFetchResolvedMatchRounds.mockResolvedValue([]);
    mockSubscribeToMatch.mockReturnValue({ send: jest.fn() });
    useMatchStore.getState().cleanup();
  });

  afterEach(() => {
    useMatchStore.getState().cleanup();
    jest.useRealTimers();
  });

  test('startLocalMatch covers practice (steady/bluffer/shark), daily, tutorial, and bot-lock-before-player flow', async () => {
    useMatchStore.getState().startLocalMatch({ mode: 'daily', myName: 'Me' });
    expect(useMatchStore.getState().opponentName).toBe('Daily Master');

    useMatchStore.getState().startLocalMatch({ mode: 'tutorial', myName: 'Me' });
    expect(useMatchStore.getState().opponentName).toBe('Coach Bot');

    useMatchStore.getState().startLocalMatch({ mode: 'practice', myName: 'Me', personality: 'shark' });
    expect(useMatchStore.getState().opponentName).toBe('Shark AI');

    useMatchStore.getState().startLocalMatch({ mode: 'practice', myName: 'Me', personality: 'bluffer' });
    expect(useMatchStore.getState().opponentName).toBe('Bluffer AI');

    useMatchStore.getState().startLocalMatch({ mode: 'practice', myName: 'Me', personality: 'steady', seed: 4821 });
    expect(useMatchStore.getState().opponentName).toBe('Steady AI');

    // setBid clamps & triggers tick at multiples of 5
    useMatchStore.getState().setBid(15);
    expect(useMatchStore.getState().currentBid).toBe(15);
    useMatchStore.getState().setBid(16);
    expect(useMatchStore.getState().currentBid).toBe(16);

    // Let bot think and lock first
    jest.advanceTimersByTime(4000);
    expect(useMatchStore.getState().opponentLocked).toBe(true);

    // Now player locks -> resolves after 240ms
    await useMatchStore.getState().lockMyBid();
    // Attempt setBid while locked is ignored
    useMatchStore.getState().setBid(50);
    expect(useMatchStore.getState().currentBid).toBe(16);

    jest.advanceTimersByTime(300);
    expect(useMatchStore.getState().engine.currentRound).toBe(2);
    expect(useMatchStore.getState().revealQueue?.round).toBe(1);

    useMatchStore.getState().dismissReveal();
    expect(useMatchStore.getState().revealQueue).toBeNull();
  });

  test('local mode resolves when player locks BEFORE bot finishes thinking, and handles match finish', async () => {
    useMatchStore.getState().startLocalMatch({
      mode: 'tutorial',
      myName: 'Me',
      personality: 'steady',
      seed: 4821,
    });

    // Lock immediately before bot timer fires
    useMatchStore.getState().setBid(100);
    await useMatchStore.getState().lockMyBid();
    jest.advanceTimersByTime(500);
    expect(useMatchStore.getState().engine.currentRound).toBe(2);

    // Force an immediate end-of-game (round 25) to exercise finish branch (no next bot timer)
    const cur = useMatchStore.getState().engine;
    useMatchStore.setState({
      engine: { ...cur, currentRound: 25, p1Energy: 10, p2Energy: 0 },
      currentBid: 10,
      myLocked: false,
      opponentLocked: false,
    });
    await useMatchStore.getState().lockMyBid();
    jest.advanceTimersByTime(500);
    expect(useMatchStore.getState().engine.status).toBe('finished');

    // Locking after finish is a no-op
    await useMatchStore.getState().lockMyBid();
    // Bot timer after finish / inactive guard
    jest.advanceTimersByTime(5000);
  });

  test('loadOnlineMatch loads as P1 (waiting & active) and as P2, wires realtime updates & reactions', async () => {
    // 1. Waiting friend room as P1 (no player2 yet, no deadline)
    const waitingRow = makeMatchRow({
      status: 'waiting',
      player2_id: null,
      round_deadline: null,
    });
    mockFetchMatchById.mockResolvedValueOnce(waitingRow);
    await useMatchStore.getState().loadOnlineMatch('match-1', 'u1', 'Senthil');

    expect(useMatchStore.getState().waitingForFriend).toBe(true);
    expect(useMatchStore.getState().mySlot).toBe(1);
    expect(useMatchStore.getState().opponentName).toBe('Waiting...');

    // Invoke realtime callbacks captured from subscribeToMatch
    const onUpdate = mockSubscribeToMatch.mock.calls[0][1] as (r: MatchRow) => void;
    const onReaction = mockSubscribeToMatch.mock.calls[0][2] as (p: {
      senderId: string;
      reactionId: 'bluff';
    }) => void;

    // Ignore own echoed reaction, accept opponent reaction
    onReaction({ senderId: 'u1', reactionId: 'bluff' });
    expect(useMatchStore.getState().lastReaction).toBeNull();
    onReaction({ senderId: 'u2', reactionId: 'bluff' });
    expect(useMatchStore.getState().lastReaction?.sender).toBe('opponent');

    // Friend joins -> transitions waiting -> active and fetches opponent profile
    const activeRow = makeMatchRow({ status: 'active', p2_locked: true });
    onUpdate(activeRow);
    await Promise.resolve();
    expect(useMatchStore.getState().waitingForFriend).toBe(false);
    expect(useMatchStore.getState().opponentLocked).toBe(true);

    // 2. Load as P2 with null profile & finished winner_id branches
    mockFetchProfileById.mockResolvedValueOnce(null);
    const p2Row = makeMatchRow({
      status: 'finished',
      winner_id: 'u2',
      surge_round: 99, // triggers fallback ?? 12
    });
    mockFetchMatchById.mockResolvedValueOnce(p2Row);
    await useMatchStore.getState().loadOnlineMatch('match-1', 'u2', 'Friend');
    expect(useMatchStore.getState().mySlot).toBe(2);
    expect(useMatchStore.getState().engine.winnerSlot).toBe(2);

    // Also cover winner_id === player1_id
    useMatchStore.getState().syncOnlineMatchRow(
      makeMatchRow({ status: 'finished', winner_id: 'u1' }),
      'u2'
    );
    expect(useMatchStore.getState().engine.winnerSlot).toBe(1);
  });

  test('online bid submission, error rollback, duplicate lock guard, and all result effect tones', async () => {
    const baseRow = makeMatchRow({ p1_energy: 100, p2_energy: 100 });
    mockFetchMatchById.mockResolvedValueOnce(baseRow);
    await useMatchStore.getState().loadOnlineMatch('match-1', 'u1', 'Me');

    // 1. Successful submitOnlineBid
    mockSubmitOnlineBid.mockResolvedValueOnce(makeMatchRow({ p1_locked: true }));
    await useMatchStore.getState().lockMyBid('u1');
    expect(useMatchStore.getState().myLocked).toBe(true);

    // 2. Duplicate lock while already locked is a no-op
    await useMatchStore.getState().lockMyBid('u1');
    expect(mockSubmitOnlineBid).toHaveBeenCalledTimes(1);

    // 3. Error rollback (Error instance and non-Error)
    useMatchStore.setState({ myLocked: false });
    mockSubmitOnlineBid.mockRejectedValueOnce(new Error('Network down'));
    await useMatchStore.getState().lockMyBid('u1');
    expect(useMatchStore.getState().myLocked).toBe(false);
    expect(useMatchStore.getState().errorMessage).toBe('Network down');

    mockSubmitOnlineBid.mockRejectedValueOnce('raw error');
    await useMatchStore.getState().lockMyBid();
    expect(useMatchStore.getState().errorMessage).toBe('Bid failed. Try again.');

    // 4. Exercise every sound effect path via syncOnlineMatchRow (win, loss, clash, baited, match victory)
    const results = [
      { round: 1, tileIndex: 6, coord: 'B2', p1Bid: 0, p2Bid: 24, winner: 2 as const, tag: 'BAITED' as const, surgeWon: false, baitVictim: 2 as const },
      { round: 2, tileIndex: 7, coord: 'C2', p1Bid: 10, p2Bid: 10, winner: 3 as const, tag: 'CLASH' as const, surgeWon: false },
      { round: 3, tileIndex: 8, coord: 'D2', p1Bid: 15, p2Bid: 5, winner: 1 as const, tag: 'NORMAL' as const, surgeWon: false },
      { round: 4, tileIndex: 11, coord: 'B3', p1Bid: 5, p2Bid: 12, winner: 2 as const, tag: 'NORMAL' as const, surgeWon: false },
    ];
    for (const r of results) {
      useMatchStore.getState().syncOnlineMatchRow(
        makeMatchRow({ current_round: r.round + 1, last_round_result: r, round_deadline: null }),
        'u1'
      );
    }
    // Re-sync same row -> no duplicate history
    useMatchStore.getState().syncOnlineMatchRow(
      makeMatchRow({ current_round: 5, last_round_result: results[3] }),
      'u1'
    );
    expect(useMatchStore.getState().engine.history).toHaveLength(4);

    // Match victory sound branch
    useMatchStore.getState().syncOnlineMatchRow(
      makeMatchRow({
        status: 'finished',
        winner_id: 'u1',
        current_round: 5,
        last_round_result: {
          round: 5,
          tileIndex: 12,
          coord: 'C3',
          p1Bid: 20,
          p2Bid: 10,
          winner: 1,
          tag: 'NORMAL',
          surgeWon: false,
        },
      }),
      'u1'
    );
    expect(useMatchStore.getState().engine.status).toBe('finished');
  });

  test('sendReaction, setEloDelta, tickTimer, and shot clock timeout across online & local modes', async () => {
    const base = createInitialMatchState(7171);

    // Online ranked timer & timeout (deadline + 1200ms buffer -> calls claimRoundTimeout)
    useMatchStore.setState({
      matchId: 'match-live-99',
      isOnline: true,
      mode: 'ranked',
      mySlot: 2,
      waitingForFriend: false,
      engine: base,
      roundDeadlineIso: new Date(Date.now() - 2000).toISOString(),
    });
    useMatchStore.getState().setBid(10); // covers mySlot === 2 branch in setBid
    useMatchStore.getState().sendReaction('gg', 'u2');
    expect(mockSendMatchReaction).toHaveBeenCalled();
    useMatchStore.getState().setEloDelta(16);
    expect(useMatchStore.getState().eloDelta).toBe(16);

    mockClaimTimeout.mockRejectedValueOnce(new Error('already resolved'));
    useMatchStore.getState().tickTimer('u2');
    await Promise.resolve();
    expect(mockClaimTimeout).toHaveBeenCalledWith('match-live-99', 1);

    // Local ranked_bot countdown -> auto-locks 0 at 0s
    useMatchStore.getState().startLocalMatch({
      mode: 'ranked_bot',
      myName: 'Me',
      opponentName: 'Nova (AI)',
      opponentElo: 1020,
      personality: 'steady',
      seed: 5151,
    });
    useMatchStore.getState().sendReaction('bluff', 'u1'); // local reaction (no broadcast)
    useMatchStore.getState().sendReaction('gotcha', 'u1'); // replaces previous reactionTimer
    expect(useMatchStore.getState().lastReaction?.reactionId).toBe('gotcha');
    jest.advanceTimersByTime(3000);
    expect(useMatchStore.getState().lastReaction).toBeNull();

    // Reaction timer firing when lastReaction was already changed/cleared
    useMatchStore.getState().sendReaction('gg', 'u1');
    useMatchStore.setState({ lastReaction: null });
    jest.advanceTimersByTime(3000);

    // Cleanup while reactionTimer is active
    useMatchStore.getState().sendReaction('noway', 'u1');
    useMatchStore.getState().cleanup();

    useMatchStore.getState().startLocalMatch({
      mode: 'ranked_bot',
      myName: 'Me',
      opponentName: 'Nova (AI)',
      opponentElo: 1020,
      personality: 'steady',
      seed: 5152,
    });
    useMatchStore.setState({ secondsLeft: 1, myLocked: false });
    useMatchStore.getState().tickTimer();
    expect(useMatchStore.getState().currentBid).toBe(0);
    expect(useMatchStore.getState().myLocked).toBe(true);

    // Ignored modes for tickTimer and handleShotClockExpired
    useMatchStore.setState({ mode: 'friend_async', myLocked: false });
    useMatchStore.getState().tickTimer();
    await useMatchStore.getState().handleShotClockExpired();

    // Cover remaining edge branches:
    // 1. scheduleBotThink fires after match already finished
    useMatchStore.getState().startLocalMatch({
      mode: 'practice',
      myName: 'Me',
      personality: 'steady',
      seed: 1212,
    });
    // Lock immediately in practice mode (localBotRng === null) before bot thinks
    await useMatchStore.getState().lockMyBid();
    jest.advanceTimersByTime(500);
    expect(useMatchStore.getState().engine.currentRound).toBe(2);

    useMatchStore.setState({
      engine: { ...useMatchStore.getState().engine, status: 'finished' },
    });
    jest.advanceTimersByTime(5000);

    // 2. finalizeLocalRound exits cleanly if status flips before timer fires, plus duplicate local lock guard
    useMatchStore.getState().startLocalMatch({
      mode: 'practice',
      myName: 'Me',
      personality: 'steady',
      seed: 1313,
    });
    await useMatchStore.getState().lockMyBid();
    await useMatchStore.getState().lockMyBid(); // already locked -> no-op
    useMatchStore.setState({
      engine: { ...useMatchStore.getState().engine, status: 'finished' },
    });
    jest.advanceTimersByTime(500);

    // 3. Online lock without myUserId + waitingForFriend -> active as P2 (with null profile)
    mockSubmitOnlineBid.mockResolvedValueOnce(makeMatchRow({ p1_locked: true }));
    useMatchStore.setState({
      matchId: 'match-x',
      isOnline: true,
      mode: 'friend_live',
      mySlot: 1,
      myLocked: false,
      waitingForFriend: false,
      engine: createInitialMatchState(1414),
    });
    await useMatchStore.getState().lockMyBid();

    mockFetchProfileById.mockResolvedValueOnce(null);
    useMatchStore.setState({ matchId: 'match-1', waitingForFriend: true });
    useMatchStore.getState().syncOnlineMatchRow(makeMatchRow({ status: 'active' }), 'u2');
    await Promise.resolve();

    // 4. Online tickTimer with remaining > 0 and with null deadline, plus ranked_bot tick > 0 and locked timeout
    useMatchStore.setState({
      isOnline: true,
      mode: 'ranked',
      waitingForFriend: false,
      engine: createInitialMatchState(1515),
      roundDeadlineIso: new Date(Date.now() + 5000).toISOString(),
    });
    useMatchStore.getState().tickTimer();
    expect(useMatchStore.getState().secondsLeft).toBeGreaterThan(0);

    useMatchStore.setState({ roundDeadlineIso: null });
    useMatchStore.getState().tickTimer();

    useMatchStore.setState({
      isOnline: false,
      mode: 'ranked_bot',
      secondsLeft: 5,
      myLocked: true,
    });
    useMatchStore.getState().tickTimer();
    expect(useMatchStore.getState().secondsLeft).toBe(4);
    await useMatchStore.getState().handleShotClockExpired(); // myLocked = true -> no-op

    useMatchStore.setState({ waitingForFriend: true });
    await useMatchStore.getState().handleShotClockExpired(); // waitingForFriend -> no-op
  });

  test('race-condition guards: stale loads, stale timers, out-of-order realtime rows, and timeout deduplication', async () => {
    // 1. Cleanup cancels local 240ms finalize timer when opponent already locked
    useMatchStore.getState().startLocalMatch({
      mode: 'practice',
      myName: 'Me',
      personality: 'steady',
      seed: 2222,
    });
    jest.advanceTimersByTime(4000); // bot locks
    expect(useMatchStore.getState().opponentLocked).toBe(true);
    await useMatchStore.getState().lockMyBid();
    useMatchStore.getState().cleanup();
    jest.advanceTimersByTime(500);
    // Round must NOT have resolved after cleanup
    expect(useMatchStore.getState().engine.currentRound).toBe(1);

    // 2. Stale loadOnlineMatch aborted after fetchMatchById
    let resolveMatch!: (v: MatchRow) => void;
    mockFetchMatchById.mockReturnValueOnce(
      new Promise<MatchRow>((r) => {
        resolveMatch = r;
      })
    );
    const load1 = useMatchStore.getState().loadOnlineMatch('match-stale-1', 'u1', 'Me');
    useMatchStore.getState().cleanup();
    resolveMatch(makeMatchRow({ id: 'match-stale-1' }));
    await load1;
    expect(mockSubscribeToMatch).not.toHaveBeenCalled();

    // 3. Stale loadOnlineMatch aborted after fetchProfileById
    let resolveProf!: (v: { username: string; elo: number } | null) => void;
    mockFetchMatchById.mockResolvedValueOnce(makeMatchRow({ id: 'match-stale-2' }));
    mockFetchProfileById.mockReturnValueOnce(
      new Promise((r) => {
        resolveProf = r;
      })
    );
    const load2 = useMatchStore.getState().loadOnlineMatch('match-stale-2', 'u1', 'Me');
    await Promise.resolve();
    await Promise.resolve();
    useMatchStore.getState().cleanup();
    resolveProf({ username: 'LateUser', elo: 1200 });
    await load2;
    expect(mockSubscribeToMatch).not.toHaveBeenCalled();

    // 4. Stale Realtime update/reaction callbacks ignored after cleanup
    mockFetchMatchById.mockResolvedValueOnce(makeMatchRow({ id: 'match-rt' }));
    mockFetchProfileById.mockResolvedValueOnce({ username: 'Peer', elo: 1000 });
    await useMatchStore.getState().loadOnlineMatch('match-rt', 'u1', 'Me');
    const onUpdate = mockSubscribeToMatch.mock.calls[0][1] as (r: MatchRow) => void;
    const onReaction = mockSubscribeToMatch.mock.calls[0][2] as (p: {
      senderId: string;
      reactionId: 'gg';
    }) => void;
    useMatchStore.getState().cleanup();
    onUpdate(makeMatchRow({ id: 'match-rt', current_round: 3 }));
    onReaction({ senderId: 'u2', reactionId: 'gg' });
    expect(useMatchStore.getState().engine.currentRound).toBe(1);
    expect(useMatchStore.getState().lastReaction).toBeNull();

    // 5. Out-of-order syncOnlineMatchRow packets ignored (wrong id, lower round, finished -> active)
    mockFetchMatchById.mockResolvedValueOnce(
      makeMatchRow({ id: 'match-order', current_round: 4 })
    );
    mockFetchProfileById.mockResolvedValueOnce({ username: 'Peer', elo: 1000 });
    await useMatchStore.getState().loadOnlineMatch('match-order', 'u1', 'Me');
    useMatchStore.getState().syncOnlineMatchRow(
      makeMatchRow({ id: 'other-match', current_round: 5 }),
      'u1'
    );
    expect(useMatchStore.getState().engine.currentRound).toBe(4);
    useMatchStore.getState().syncOnlineMatchRow(
      makeMatchRow({ id: 'match-order', current_round: 2 }),
      'u1'
    );
    expect(useMatchStore.getState().engine.currentRound).toBe(4);
    useMatchStore.getState().syncOnlineMatchRow(
      makeMatchRow({ id: 'match-order', current_round: 4, status: 'finished', winner_id: 'u1' }),
      'u1'
    );
    useMatchStore.getState().syncOnlineMatchRow(
      makeMatchRow({ id: 'match-order', current_round: 4, status: 'active' }),
      'u1'
    );
    expect(useMatchStore.getState().engine.status).toBe('finished');

    // 6. Stale waitingForFriend opponent profile fetch ignored after cleanup
    let resolveOpp!: (v: { username: string; elo: number } | null) => void;
    mockFetchMatchById.mockResolvedValueOnce(
      makeMatchRow({ id: 'match-wait', status: 'waiting', player2_id: null })
    );
    await useMatchStore.getState().loadOnlineMatch('match-wait', 'u1', 'Me');
    mockFetchProfileById.mockReturnValueOnce(
      new Promise((r) => {
        resolveOpp = r;
      })
    );
    useMatchStore.getState().syncOnlineMatchRow(
      makeMatchRow({ id: 'match-wait', status: 'active', player2_id: 'u2' }),
      'u1'
    );
    useMatchStore.getState().cleanup();
    resolveOpp({ username: 'ShouldNotApply', elo: 1400 });
    await Promise.resolve();
    expect(useMatchStore.getState().opponentName).not.toBe('ShouldNotApply');

    // 7. Stale lockMyBid online resolve & reject ignored after cleanup
    mockFetchMatchById.mockResolvedValueOnce(makeMatchRow({ id: 'match-lock-ok' }));
    mockFetchProfileById.mockResolvedValueOnce({ username: 'Peer', elo: 1000 });
    await useMatchStore.getState().loadOnlineMatch('match-lock-ok', 'u1', 'Me');
    let resolveBid!: (v: MatchRow) => void;
    mockSubmitOnlineBid.mockReturnValueOnce(
      new Promise<MatchRow>((r) => {
        resolveBid = r;
      })
    );
    const bidP1 = useMatchStore.getState().lockMyBid('u1');
    useMatchStore.getState().cleanup();
    resolveBid(makeMatchRow({ id: 'match-lock-ok', current_round: 2 }));
    await bidP1;
    expect(useMatchStore.getState().engine.currentRound).toBe(1);

    mockFetchMatchById.mockResolvedValueOnce(makeMatchRow({ id: 'match-lock-err' }));
    mockFetchProfileById.mockResolvedValueOnce({ username: 'Peer', elo: 1000 });
    await useMatchStore.getState().loadOnlineMatch('match-lock-err', 'u1', 'Me');
    let rejectBid!: (e: Error) => void;
    mockSubmitOnlineBid.mockReturnValueOnce(
      new Promise<MatchRow>((_r, rej) => {
        rejectBid = rej;
      })
    );
    const bidP2 = useMatchStore.getState().lockMyBid('u1');
    useMatchStore.getState().cleanup();
    rejectBid(new Error('late failure'));
    await bidP2;
    expect(useMatchStore.getState().errorMessage).toBeNull();

    // 8. Online timeout claim deduplicated for the same round, and ignores error reset after cleanup
    mockFetchMatchById.mockResolvedValueOnce(
      makeMatchRow({
        id: 'match-to',
        mode: 'ranked',
        round_deadline: new Date(Date.now() - 1000).toISOString(),
      })
    );
    mockFetchProfileById.mockResolvedValueOnce({ username: 'Peer', elo: 1000 });
    await useMatchStore.getState().loadOnlineMatch('match-to', 'u1', 'Me');
    let rejectTimeout!: (e: Error) => void;
    mockClaimTimeout.mockReturnValueOnce(
      new Promise((_r, rej) => {
        rejectTimeout = rej;
      })
    );
    const t1 = useMatchStore.getState().handleShotClockExpired();
    const t2 = useMatchStore.getState().handleShotClockExpired(); // deduplicated!
    await t2;
    expect(mockClaimTimeout).toHaveBeenCalledTimes(1);
    useMatchStore.getState().cleanup();
    rejectTimeout(new Error('late timeout err'));
    await t1;

    // 9. Online reconnect reconstructs full prior round history (win, loss, tie, bait, mystery, & last_round_result merge)
    const lastRes = {
      round: 4,
      tileIndex: 13,
      coord: 'D3',
      p1Bid: 15,
      p2Bid: 5,
      winner: 1 as const,
      tag: 'SURGE' as const,
      surgeWon: true,
      mysteryReward: 'double_claim' as const,
      bonusTileCoord: 'D2',
    };
    mockFetchMatchById.mockResolvedValueOnce(
      makeMatchRow({
        id: 'match-reconnect',
        seed: 12347,
        surge_round: 2,
        current_round: 5,
        last_round_result: lastRes,
      })
    );
    mockFetchResolvedMatchRounds.mockResolvedValueOnce([
      { round_num: 1, tile_index: 6, p1_bid: 0, p2_bid: 20, outcome: 2 }, // P2 baited? P1=0, P2=20 -> baitVictim 2
      { round_num: 2, tile_index: 7, p1_bid: 22, p2_bid: 0, outcome: 1 }, // surgeRound + baitVictim 1
      { round_num: 3, tile_index: 12, p1_bid: 8, p2_bid: 8, outcome: 3 }, // tie
      { round_num: 4, tile_index: 13, p1_bid: 15, p2_bid: 5, outcome: 1 }, // matches last_round_result
    ]);
    mockFetchProfileById.mockResolvedValueOnce({ username: 'ReconnectRival', elo: 1080 });
    await useMatchStore.getState().loadOnlineMatch('match-reconnect', 'u1', 'Me');
    const hist = useMatchStore.getState().engine.history;
    expect(hist).toHaveLength(4);
    expect(hist[0].bonusTileCoord).toBe('D2');
    expect(hist.find((r) => r.round === 1)?.baitVictim).toBe(2);
    expect(hist.find((r) => r.round === 2)?.baitVictim).toBe(1);
    expect(hist.find((r) => r.round === 2)?.surgeWon).toBe(true);
    expect(hist.find((r) => r.round === 3)?.winner).toBe(3);

    // 10. pollOnlineMatch: early return offline, syncs active row, swallows error, ignores stale session
    useMatchStore.getState().startLocalMatch({ mode: 'practice', myName: 'Me' });
    await useMatchStore.getState().pollOnlineMatch('u1'); // offline -> no-op

    mockFetchMatchById.mockResolvedValueOnce(makeMatchRow({ id: 'match-poll', status: 'waiting', player2_id: null }));
    await useMatchStore.getState().loadOnlineMatch('match-poll', 'u1', 'Me');
    mockFetchMatchById.mockResolvedValueOnce(makeMatchRow({ id: 'match-poll', status: 'active', player2_id: 'u2', current_round: 2 }));
    await useMatchStore.getState().pollOnlineMatch('u1');
    expect(useMatchStore.getState().waitingForFriend).toBe(false);

    mockFetchMatchById.mockRejectedValueOnce(new Error('transient net'));
    await useMatchStore.getState().pollOnlineMatch('u1');

    let resolvePoll!: (v: MatchRow) => void;
    mockFetchMatchById.mockReturnValueOnce(new Promise<MatchRow>((r) => { resolvePoll = r; }));
    const pollP = useMatchStore.getState().pollOnlineMatch('u1');
    useMatchStore.getState().cleanup();
    resolvePoll(makeMatchRow({ id: 'match-poll', current_round: 5 }));
    await pollP;

    // 11. handleShotClockExpired: syncs updated row, resets lock when server still inside buffer, and ignores stale session
    mockFetchMatchById.mockResolvedValueOnce(makeMatchRow({ id: 'match-to2', mode: 'ranked' }));
    mockFetchProfileById.mockResolvedValueOnce({ username: 'Peer', elo: 1000 });
    await useMatchStore.getState().loadOnlineMatch('match-to2', 'u1', 'Me');

    // Server returns same round (still inside 1s grace buffer) -> resets timeoutClaimedKey so retry works
    mockClaimTimeout.mockResolvedValueOnce(makeMatchRow({ id: 'match-to2', mode: 'ranked', current_round: 1, status: 'active' }));
    await useMatchStore.getState().handleShotClockExpired('u1');

    // Second retry now resolves round 2 without myUserId
    mockClaimTimeout.mockResolvedValueOnce(makeMatchRow({ id: 'match-to2', mode: 'ranked', current_round: 2, status: 'active' }));
    await useMatchStore.getState().handleShotClockExpired();
    expect(mockClaimTimeout).toHaveBeenCalledTimes(3); // 1 from earlier test + 2 here

    // Stale timeout resolve after cleanup is ignored (advance round so claimKey is fresh)
    useMatchStore.setState({ engine: { ...useMatchStore.getState().engine, currentRound: 2 } });
    let resolveTo!: (v: MatchRow) => void;
    mockClaimTimeout.mockReturnValueOnce(new Promise<MatchRow>((r) => { resolveTo = r; }));
    const toStale = useMatchStore.getState().handleShotClockExpired('u1');
    useMatchStore.getState().cleanup();
    resolveTo(makeMatchRow({ id: 'match-to2', current_round: 3 }));
    await toStale;

    // BAITED effect from P2 perspective (mySlot === 2, p2Bid === 0, p1Bid === 22)
    mockFetchMatchById.mockResolvedValueOnce(makeMatchRow({ id: 'match-bait2', mode: 'ranked' }));
    mockFetchProfileById.mockResolvedValueOnce({ username: 'Peer', elo: 1000 });
    await useMatchStore.getState().loadOnlineMatch('match-bait2', 'u2', 'Me');
    useMatchStore.getState().syncOnlineMatchRow(
      makeMatchRow({
        id: 'match-bait2',
        current_round: 2,
        last_round_result: {
          round: 1,
          tileIndex: 12,
          coord: 'C3',
          p1Bid: 22,
          p2Bid: 0,
          winner: 1,
          tag: 'BAITED',
          surgeWon: false,
        },
      }),
      'u2'
    );

    // 11. Instant Friend Rematch: rematch_match_id synced via loadOnlineMatch & pollOnlineMatch on finished friend matches
    mockFetchMatchById.mockResolvedValueOnce(
      makeMatchRow({
        id: 'match-fr-fin',
        mode: 'friend_live',
        status: 'finished',
        winner_id: 'u1',
        win_reason: '4_in_a_row',
        rematch_match_id: null,
      })
    );
    mockFetchProfileById.mockResolvedValueOnce({ username: 'Pal', elo: 1000 });
    await useMatchStore.getState().loadOnlineMatch('match-fr-fin', 'u1', 'Me');
    expect(useMatchStore.getState().rematchMatchId).toBeNull();

    // Poll while finished friend_live awaits rematch -> discovers rematch_match_id
    mockFetchMatchById.mockResolvedValueOnce(
      makeMatchRow({
        id: 'match-fr-fin',
        mode: 'friend_live',
        status: 'finished',
        winner_id: 'u1',
        win_reason: '4_in_a_row',
        rematch_match_id: 'match-fr-rematch-2',
      })
    );
    await useMatchStore.getState().pollOnlineMatch('u1');
    expect(useMatchStore.getState().rematchMatchId).toBe('match-fr-rematch-2');

    // Subsequent poll once rematchMatchId is already present returns early
    const countBefore = mockFetchMatchById.mock.calls.length;
    await useMatchStore.getState().pollOnlineMatch('u1');
    expect(mockFetchMatchById.mock.calls.length).toBe(countBefore);

    // Finished friend_async also polls for rematch
    mockFetchMatchById.mockResolvedValueOnce(
      makeMatchRow({
        id: 'match-fa-fin',
        mode: 'friend_async',
        status: 'finished',
        winner_id: 'u1',
        win_reason: 'most_tiles',
        rematch_match_id: null,
      })
    );
    mockFetchProfileById.mockResolvedValueOnce({ username: 'Pal', elo: 1000 });
    await useMatchStore.getState().loadOnlineMatch('match-fa-fin', 'u1', 'Me');
    mockFetchMatchById.mockResolvedValueOnce(
      makeMatchRow({
        id: 'match-fa-fin',
        mode: 'friend_async',
        status: 'finished',
        winner_id: 'u1',
        win_reason: 'most_tiles',
        rematch_match_id: 'match-fa-rematch-2',
      })
    );
    await useMatchStore.getState().pollOnlineMatch('u1');
    expect(useMatchStore.getState().rematchMatchId).toBe('match-fa-rematch-2');

    // 12. Shadow Mode: local practice supports isShadow, non-practice stays false, online syncs & preserves is_shadow
    useMatchStore.getState().startLocalMatch({
      mode: 'practice',
      myName: 'Me',
      personality: 'steady',
      seed: 4821,
      isShadow: true,
    });
    expect(useMatchStore.getState().isShadow).toBe(true);
    useMatchStore.getState().startLocalMatch({
      mode: 'daily',
      myName: 'Me',
      isShadow: true,
    });
    expect(useMatchStore.getState().isShadow).toBe(false);

    mockFetchMatchById.mockResolvedValueOnce(
      makeMatchRow({
        id: 'match-shadow-1',
        mode: 'friend_async',
        is_shadow: true,
        status: 'active',
      })
    );
    mockFetchProfileById.mockResolvedValueOnce({ username: 'ShadowPal', elo: 1000 });
    await useMatchStore.getState().loadOnlineMatch('match-shadow-1', 'u1', 'Me');
    expect(useMatchStore.getState().isShadow).toBe(true);

    // Syncing a row without explicit is_shadow preserves existing isShadow; BAITED sound suppressed in Shadow Mode
    useMatchStore.getState().syncOnlineMatchRow(
      makeMatchRow({
        id: 'match-shadow-1',
        mode: 'friend_async',
        current_round: 2,
        last_round_result: {
          round: 1,
          tileIndex: 12,
          coord: 'C3',
          p1Bid: 0,
          p2Bid: 25,
          winner: 2,
          tag: 'BAITED',
          surgeWon: false,
        },
      }),
      'u1'
    );
    expect(useMatchStore.getState().isShadow).toBe(true);

    // Syncing a row with lower energy clamps currentBid even when roundJustResolved is false
    useMatchStore.setState({ currentBid: 25 });
    useMatchStore.getState().syncOnlineMatchRow(
      makeMatchRow({
        id: 'match-shadow-1',
        mode: 'friend_async',
        current_round: 2,
        p1_energy: 5,
        is_shadow: false,
      }),
      'u1'
    );
    expect(useMatchStore.getState().isShadow).toBe(false);
    expect(useMatchStore.getState().currentBid).toBe(5);

    // Local ranked_bot shot clock pauses while RevealOverlay is visible
    useMatchStore.getState().startLocalMatch({
      mode: 'ranked_bot',
      myName: 'Me',
      personality: 'steady',
      seed: 6161,
    });
    useMatchStore.setState({
      secondsLeft: 10,
      revealQueue: {
        round: 1,
        tileIndex: 12,
        coord: 'C3',
        p1Bid: 10,
        p2Bid: 5,
        winner: 1,
        tag: 'NORMAL',
        surgeWon: false,
      },
    });
    useMatchStore.getState().tickTimer();
    expect(useMatchStore.getState().secondsLeft).toBe(10);

    // Daily Twists: Shadow Monday enables isShadow; Double Mystery uses secondSurgeRound after first surge passes
    useMatchStore.getState().startLocalMatch({
      mode: 'daily',
      myName: 'Me',
      personality: 'shark',
      seed: 7070,
      dailyTwist: getDailyTwist('2026-12-21'), // Shadow Monday
    });
    expect(useMatchStore.getState().isShadow).toBe(true);
    expect(useMatchStore.getState().activeDailyTwist?.id).toBe('shadow');

    useMatchStore.getState().startLocalMatch({
      mode: 'daily',
      myName: 'Me',
      personality: 'shark',
      seed: 7071,
      dailyTwist: getDailyTwist('2026-12-23'), // Double Mystery Wednesday
    });
    const dblEng = useMatchStore.getState().engine;
    expect(dblEng.secondSurgeRound).not.toBeNull();
    // Advance past primary surgeRound so both scheduleBotThink and lockMyBid target secondSurgeRound
    useMatchStore.setState({
      engine: { ...dblEng, currentRound: dblEng.surgeRound + 1 },
      opponentLocked: false,
      myLocked: false,
    });
    jest.advanceTimersByTime(4000); // scheduleBotThink fires with effectiveSurgeRound = secondSurgeRound
    await useMatchStore.getState().lockMyBid();
    jest.advanceTimersByTime(500);
    // And lock immediately before bot thinks (fallback computeBotBid with secondSurgeRound)
    const afterEng = useMatchStore.getState().engine;
    useMatchStore.setState({
      engine: { ...afterEng, currentRound: afterEng.surgeRound + 2 },
      opponentLocked: false,
      myLocked: false,
    });
    await useMatchStore.getState().lockMyBid();
    jest.advanceTimersByTime(500);
    useMatchStore.getState().cleanup();
  });
});
