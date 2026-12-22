jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(),
  setItem: jest.fn(),
  removeItem: jest.fn(),
}));

const mockGetSession = jest.fn();
const mockSignInAnonymously = jest.fn();
const mockSignInWithIdToken = jest.fn();
const mockSignOut = jest.fn();
const mockRpc = jest.fn();
const mockFrom = jest.fn();
const mockChannelOn = jest.fn();
const mockChannelSubscribe = jest.fn();
const mockChannelSend = jest.fn();
const mockChannelTrack = jest.fn();
const mockChannelPresenceState = jest.fn();
const mockChannel = jest.fn();

jest.mock('@supabase/supabase-js', () => ({
  createClient: jest.fn(() => ({
    auth: {
      getSession: (...args: unknown[]) => mockGetSession(...args),
      signInAnonymously: (...args: unknown[]) => mockSignInAnonymously(...args),
      signInWithIdToken: (...args: unknown[]) => mockSignInWithIdToken(...args),
      signOut: (...args: unknown[]) => mockSignOut(...args),
    },
    rpc: (...args: unknown[]) => mockRpc(...args),
    from: (...args: unknown[]) => mockFrom(...args),
    channel: (...args: unknown[]) => mockChannel(...args),
  })),
}));

import {
  claimRoundTimeout,
  createFriendRoom,
  deleteMyAccount,
  fetchActiveOnlineMatches,
  fetchDailyLeaderboard,
  fetchFinishedOnlineMatches,
  fetchMatchById,
  fetchProfileById,
  fetchResolvedMatchRounds,
  findRecentMatchedRankedGame,
  hasCompletedDailyRun,
  joinFriendRoom,
  joinMatchmaking,
  leaveFriendMatch,
  leaveMatchmaking,
  recordBotRankedResult,
  requestFriendRematch,
  sendMatchReaction,
  signInAnonymouslyOrRestore,
  signInWithAppleIdToken,
  submitDailyRun,
  submitOnlineBid,
  subscribeToMatch,
  subscribeToNewMatchedGame,
  subscribeToOnlinePresence,
  updateProfileFields,
} from '../../src/services/supabase';

describe('MindBid Supabase Service Regression (100% Coverage)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    const chObj = {
      on: mockChannelOn,
      subscribe: mockChannelSubscribe,
      send: mockChannelSend,
      track: mockChannelTrack,
      presenceState: mockChannelPresenceState,
    };
    mockChannelOn.mockReturnValue(chObj);
    mockChannelSubscribe.mockReturnValue(chObj);
    mockChannelTrack.mockResolvedValue('ok');
    mockChannelPresenceState.mockReturnValue({});
    mockChannel.mockReturnValue(chObj);
  });

  test('signInAnonymouslyOrRestore handles existing session, fresh anon auth, and errors', async () => {
    // 1. Existing session (Apple-linked via identities)
    mockGetSession.mockResolvedValueOnce({
      data: {
        session: {
          user: { id: 'u1', app_metadata: {}, identities: [{ provider: 'apple' }] },
        },
      },
    });
    mockRpc.mockResolvedValueOnce({ data: { id: 'u1', username: 'Alpha' }, error: null });
    const res1 = await signInAnonymouslyOrRestore();
    expect(res1.userId).toBe('u1');
    expect(res1.isAppleLinked).toBe(true);
    expect(mockSignInAnonymously).not.toHaveBeenCalled();

    // 2. Fresh anonymous sign-in (provider apple false)
    mockGetSession.mockResolvedValueOnce({ data: { session: null } });
    mockSignInAnonymously.mockResolvedValueOnce({
      data: { user: { id: 'u2', app_metadata: { provider: 'anonymous' } } },
      error: null,
    });
    mockRpc.mockResolvedValueOnce({ data: { id: 'u2', username: 'Beta' }, error: null });
    const res2 = await signInAnonymouslyOrRestore();
    expect(res2.userId).toBe('u2');
    expect(res2.isAppleLinked).toBe(false);

    // 2b. Apple provider via app_metadata
    mockGetSession.mockResolvedValueOnce({
      data: { session: { user: { id: 'u3', app_metadata: { provider: 'apple' } } } },
    });
    mockRpc.mockResolvedValueOnce({ data: { id: 'u3', username: 'Gamma' }, error: null });
    expect((await signInAnonymouslyOrRestore()).isAppleLinked).toBe(true);

    // 3. Anon sign-in failure with message & without message
    mockGetSession.mockResolvedValueOnce({ data: { session: null } });
    mockSignInAnonymously.mockResolvedValueOnce({ data: { user: null }, error: { message: 'disabled' } });
    await expect(signInAnonymouslyOrRestore()).rejects.toThrow('disabled');

    mockGetSession.mockResolvedValueOnce({ data: { session: null } });
    mockSignInAnonymously.mockResolvedValueOnce({ data: { user: null }, error: null });
    await expect(signInAnonymouslyOrRestore()).rejects.toThrow('Anonymous sign-in failed');

    // 4. ensure_profile failure with & without message
    mockGetSession.mockResolvedValueOnce({ data: { session: { user: { id: 'u1' } } } });
    mockRpc.mockResolvedValueOnce({ data: null, error: { message: 'db err' } });
    await expect(signInAnonymouslyOrRestore()).rejects.toThrow('db err');

    mockGetSession.mockResolvedValueOnce({ data: { session: { user: { id: 'u1' } } } });
    mockRpc.mockResolvedValueOnce({ data: null, error: null });
    await expect(signInAnonymouslyOrRestore()).rejects.toThrow('Failed to initialize profile');

    // 5. signInWithAppleIdToken success & error paths
    mockSignInWithIdToken.mockResolvedValueOnce({ data: { user: { id: 'u-app' } }, error: null });
    mockRpc.mockResolvedValueOnce({ data: { id: 'u-app', username: 'AppleUser' }, error: null });
    expect((await signInWithAppleIdToken('tok')).userId).toBe('u-app');

    mockSignInWithIdToken.mockResolvedValueOnce({ data: { user: null }, error: { message: 'bad tok' } });
    await expect(signInWithAppleIdToken('tok')).rejects.toThrow('bad tok');

    mockSignInWithIdToken.mockResolvedValueOnce({ data: { user: null }, error: null });
    await expect(signInWithAppleIdToken('tok')).rejects.toThrow('Apple sign-in failed');

    mockSignInWithIdToken.mockResolvedValueOnce({ data: { user: { id: 'u-app' } }, error: null });
    mockRpc.mockResolvedValueOnce({ data: null, error: { message: 'p err' } });
    await expect(signInWithAppleIdToken('tok')).rejects.toThrow('p err');

    mockSignInWithIdToken.mockResolvedValueOnce({ data: { user: { id: 'u-app' } }, error: null });
    mockRpc.mockResolvedValueOnce({ data: null, error: null });
    await expect(signInWithAppleIdToken('tok')).rejects.toThrow('Failed to load profile after Apple sign-in');

    // 6. deleteMyAccount success & error
    mockRpc.mockResolvedValueOnce({ error: null });
    mockSignOut.mockResolvedValueOnce({});
    await deleteMyAccount();
    expect(mockSignOut).toHaveBeenCalled();

    mockRpc.mockResolvedValueOnce({ error: { message: 'delete failed' } });
    await expect(deleteMyAccount()).rejects.toThrow('delete failed');
  });

  test('RPC wrappers handle success and errors across room, matchmaking, bid, timeout, daily, and bot result', async () => {
    // createFriendRoom default (friend_async / No Timer), explicit Blitz, Shadow, & errors
    mockRpc.mockResolvedValueOnce({ data: { id: 'm1', room_code: 'ABCD' }, error: null });
    expect((await createFriendRoom()).room_code).toBe('ABCD');
    expect(mockRpc).toHaveBeenLastCalledWith('create_friend_room', { p_mode: 'friend_async' });
    mockRpc.mockResolvedValueOnce({ data: { id: 'm2', room_code: 'BLTZ' }, error: null });
    expect((await createFriendRoom('friend_live')).room_code).toBe('BLTZ');
    expect(mockRpc).toHaveBeenLastCalledWith('create_friend_room', { p_mode: 'friend_live' });
    mockRpc.mockResolvedValueOnce({ data: { id: 'm3', room_code: 'SHDW', is_shadow: true }, error: null });
    expect((await createFriendRoom('friend_async', true)).is_shadow).toBe(true);
    expect(mockRpc).toHaveBeenLastCalledWith('create_friend_room', { p_mode: 'friend_async', p_is_shadow: true });
    mockRpc.mockResolvedValueOnce({ data: null, error: { message: 'room err' } });
    await expect(createFriendRoom('friend_async')).rejects.toThrow('room err');
    mockRpc.mockResolvedValueOnce({ data: null, error: null });
    await expect(createFriendRoom()).rejects.toThrow('Could not create room');

    // joinFriendRoom
    mockRpc.mockResolvedValueOnce({ data: { id: 'm1' }, error: null });
    expect((await joinFriendRoom(' abcd ')).id).toBe('m1');
    mockRpc.mockResolvedValueOnce({ data: null, error: { message: 'full' } });
    await expect(joinFriendRoom('ABCD')).rejects.toThrow('full');
    mockRpc.mockResolvedValueOnce({ data: null, error: null });
    await expect(joinFriendRoom('ABCD')).rejects.toThrow('Room not found or full');

    // requestFriendRematch
    mockRpc.mockResolvedValueOnce({ data: { id: 'm-rematch', room_code: 'RMCH' }, error: null });
    expect((await requestFriendRematch('m1')).id).toBe('m-rematch');
    mockRpc.mockResolvedValueOnce({ data: null, error: { message: 'not finished' } });
    await expect(requestFriendRematch('m1')).rejects.toThrow('not finished');
    mockRpc.mockResolvedValueOnce({ data: null, error: null });
    await expect(requestFriendRematch('m1')).rejects.toThrow('Could not start rematch');

    // leaveFriendMatch
    mockRpc.mockResolvedValueOnce({ data: { id: 'm1', status: 'abandoned' }, error: null });
    expect((await leaveFriendMatch('m1')).status).toBe('abandoned');
    mockRpc.mockResolvedValueOnce({ data: null, error: { message: 'not friend room' } });
    await expect(leaveFriendMatch('m1')).rejects.toThrow('not friend room');
    mockRpc.mockResolvedValueOnce({ data: null, error: null });
    await expect(leaveFriendMatch('m1')).rejects.toThrow('Could not leave room');

    // joinMatchmaking & leaveMatchmaking
    mockRpc.mockResolvedValueOnce({ data: { status: 'queued' }, error: null });
    expect((await joinMatchmaking()).status).toBe('queued');
    mockRpc.mockResolvedValueOnce({ data: null, error: { message: 'q err' } });
    await expect(joinMatchmaking()).rejects.toThrow('q err');
    mockRpc.mockResolvedValueOnce({ data: null, error: null });
    await expect(joinMatchmaking()).rejects.toThrow('Matchmaking unavailable');
    mockRpc.mockResolvedValueOnce({ error: null });
    await leaveMatchmaking();

    // submitOnlineBid
    mockRpc.mockResolvedValueOnce({ data: { id: 'm1' }, error: null });
    expect((await submitOnlineBid('m1', 1, 10)).id).toBe('m1');
    mockRpc.mockResolvedValueOnce({ data: null, error: { message: 'bad bid' } });
    await expect(submitOnlineBid('m1', 1, 10)).rejects.toThrow('bad bid');
    mockRpc.mockResolvedValueOnce({ data: null, error: null });
    await expect(submitOnlineBid('m1', 1, 10)).rejects.toThrow('Bid submission failed');

    // claimRoundTimeout
    mockRpc.mockResolvedValueOnce({ data: { id: 'm1' }, error: null });
    expect((await claimRoundTimeout('m1', 1)).id).toBe('m1');
    mockRpc.mockResolvedValueOnce({ data: null, error: { message: 'early' } });
    await expect(claimRoundTimeout('m1', 1)).rejects.toThrow('early');
    mockRpc.mockResolvedValueOnce({ data: null, error: null });
    await expect(claimRoundTimeout('m1', 1)).rejects.toThrow('Timeout claim failed');

    // submitDailyRun
    mockRpc.mockResolvedValueOnce({ error: null });
    await submitDailyRun({
      dayKey: '2026-12-15',
      won: true,
      tilesOwned: 8,
      energyLeft: 30,
      roundsPlayed: 9,
    });

    // recordBotRankedResult
    mockRpc.mockResolvedValueOnce({ data: { id: 'u1', elo: 1016 }, error: null });
    expect((await recordBotRankedResult({ won: true, draw: false, opponentElo: 1000, bestBait: 15 }))?.elo).toBe(1016);
    mockRpc.mockResolvedValueOnce({ data: null, error: { message: 'fail' } });
    expect(await recordBotRankedResult({ won: true, draw: false, opponentElo: 1000, bestBait: 0 })).toBeNull();
    mockRpc.mockResolvedValueOnce({ data: null, error: null });
    expect(await recordBotRankedResult({ won: true, draw: false, opponentElo: 1000, bestBait: 0 })).toBeNull();
  });

  test('table query helpers handle success, empty/null data, and errors', async () => {
    // fetchMatchById
    mockFrom.mockReturnValueOnce({
      select: () => ({ eq: () => ({ single: async () => ({ data: { id: 'm1' }, error: null }) }) }),
    });
    expect((await fetchMatchById('m1')).id).toBe('m1');

    mockFrom.mockReturnValueOnce({
      select: () => ({ eq: () => ({ single: async () => ({ data: null, error: { message: 'missing' } }) }) }),
    });
    await expect(fetchMatchById('m1')).rejects.toThrow('missing');

    mockFrom.mockReturnValueOnce({
      select: () => ({ eq: () => ({ single: async () => ({ data: null, error: null }) }) }),
    });
    await expect(fetchMatchById('m1')).rejects.toThrow('Match not found');

    // fetchResolvedMatchRounds
    mockFrom.mockReturnValueOnce({
      select: () => ({
        eq: () => ({
          not: () => ({
            order: async () => ({
              data: [{ round_num: 1, tile_index: 12, p1_bid: 10, p2_bid: 5, outcome: 1 }],
              error: null,
            }),
          }),
        }),
      }),
    });
    expect(await fetchResolvedMatchRounds('m1')).toHaveLength(1);

    mockFrom.mockReturnValueOnce({
      select: () => ({
        eq: () => ({ not: () => ({ order: async () => ({ data: null, error: { message: 'e' } }) }) }),
      }),
    });
    expect(await fetchResolvedMatchRounds('m1')).toEqual([]);

    // fetchActiveOnlineMatches
    mockFrom.mockReturnValueOnce({
      select: () => ({
        or: () => ({ in: () => ({ order: () => ({ limit: async () => ({ data: [{ id: 'm1' }], error: null }) }) }) }),
      }),
    });
    expect(await fetchActiveOnlineMatches('u1')).toHaveLength(1);

    mockFrom.mockReturnValueOnce({
      select: () => ({
        or: () => ({ in: () => ({ order: () => ({ limit: async () => ({ data: null, error: null }) }) }) }),
      }),
    });
    expect(await fetchActiveOnlineMatches('u1')).toEqual([]);

    mockFrom.mockReturnValueOnce({
      select: () => ({
        or: () => ({ in: () => ({ order: () => ({ limit: async () => ({ data: null, error: { message: 'e' } }) }) }) }),
      }),
    });
    expect(await fetchActiveOnlineMatches('u1')).toEqual([]);

    // findRecentMatchedRankedGame (found, empty, error)
    const makeRecentChain = (res: unknown) => ({
      select: () => ({
        eq: () => ({
          eq: () => ({
            or: () => ({
              gte: () => ({
                order: () => ({
                  limit: async () => res,
                }),
              }),
            }),
          }),
        }),
      }),
    });
    mockFrom.mockReturnValueOnce(makeRecentChain({ data: [{ id: 'ranked-live-1' }], error: null }));
    expect((await findRecentMatchedRankedGame('u1', '2026-12-16T00:00:00Z'))?.id).toBe('ranked-live-1');
    mockFrom.mockReturnValueOnce(makeRecentChain({ data: [], error: null }));
    expect(await findRecentMatchedRankedGame('u1', '2026-12-16T00:00:00Z')).toBeNull();
    mockFrom.mockReturnValueOnce(makeRecentChain({ data: null, error: { message: 'err' } }));
    expect(await findRecentMatchedRankedGame('u1', '2026-12-16T00:00:00Z')).toBeNull();

    // fetchFinishedOnlineMatches
    mockFrom.mockReturnValueOnce({
      select: () => ({
        or: () => ({ eq: () => ({ order: () => ({ limit: async () => ({ data: [{ id: 'f1' }], error: null }) }) }) }),
      }),
    });
    expect(await fetchFinishedOnlineMatches('u1')).toHaveLength(1);

    mockFrom.mockReturnValueOnce({
      select: () => ({
        or: () => ({ eq: () => ({ order: () => ({ limit: async () => ({ data: null, error: null }) }) }) }),
      }),
    });
    expect(await fetchFinishedOnlineMatches('u1')).toEqual([]);

    mockFrom.mockReturnValueOnce({
      select: () => ({
        or: () => ({ eq: () => ({ order: () => ({ limit: async () => ({ data: null, error: { message: 'e' } }) }) }) }),
      }),
    });
    expect(await fetchFinishedOnlineMatches('u1')).toEqual([]);

    // fetchProfileById
    mockFrom.mockReturnValueOnce({
      select: () => ({ eq: () => ({ single: async () => ({ data: { id: 'u1' } }) }) }),
    });
    expect((await fetchProfileById('u1'))?.id).toBe('u1');

    mockFrom.mockReturnValueOnce({
      select: () => ({ eq: () => ({ single: async () => ({ data: null }) }) }),
    });
    expect(await fetchProfileById('u1')).toBeNull();

    // updateProfileFields
    mockFrom.mockReturnValueOnce({
      update: () => ({ eq: () => ({ select: () => ({ single: async () => ({ data: { id: 'u1', username: 'New' }, error: null }) }) }) }),
    });
    expect((await updateProfileFields('u1', { username: 'New' }))?.username).toBe('New');

    mockFrom.mockReturnValueOnce({
      update: () => ({ eq: () => ({ select: () => ({ single: async () => ({ data: null, error: null }) }) }) }),
    });
    expect(await updateProfileFields('u1', { theme_id: 'neon' })).toBeNull();

    mockFrom.mockReturnValueOnce({
      update: () => ({ eq: () => ({ select: () => ({ single: async () => ({ data: null, error: { message: 'dup' } }) }) }) }),
    });
    await expect(updateProfileFields('u1', { username: 'Taken' })).rejects.toThrow('dup');

    // fetchDailyLeaderboard
    mockFrom.mockReturnValueOnce({
      select: () => ({
        eq: () => ({
          order: () => ({ order: () => ({ order: () => ({ limit: async () => ({ data: [{ id: 1 }], error: null }) }) }) }),
        }),
      }),
    });
    expect(await fetchDailyLeaderboard('2026-12-15')).toHaveLength(1);

    mockFrom.mockReturnValueOnce({
      select: () => ({
        eq: () => ({
          order: () => ({ order: () => ({ order: () => ({ limit: async () => ({ data: null, error: null }) }) }) }),
        }),
      }),
    });
    expect(await fetchDailyLeaderboard('2026-12-15')).toEqual([]);

    mockFrom.mockReturnValueOnce({
      select: () => ({
        eq: () => ({
          order: () => ({ order: () => ({ order: () => ({ limit: async () => ({ data: null, error: { message: 'err' } }) }) }) }),
        }),
      }),
    });
    expect(await fetchDailyLeaderboard('2026-12-15')).toEqual([]);

    // hasCompletedDailyRun
    mockFrom.mockReturnValueOnce({
      select: () => ({
        eq: () => ({ eq: () => ({ limit: async () => ({ data: [{ id: 7 }], error: null }) }) }),
      }),
    });
    expect(await hasCompletedDailyRun('u1', '2026-12-16')).toBe(true);

    mockFrom.mockReturnValueOnce({
      select: () => ({
        eq: () => ({ eq: () => ({ limit: async () => ({ data: [], error: null }) }) }),
      }),
    });
    expect(await hasCompletedDailyRun('u1', '2026-12-16')).toBe(false);

    mockFrom.mockReturnValueOnce({
      select: () => ({
        eq: () => ({ eq: () => ({ limit: async () => ({ data: null, error: { message: 'err' } }) }) }),
      }),
    });
    expect(await hasCompletedDailyRun('u1', '2026-12-16')).toBe(false);
  });

  test('realtime subscriptions and reaction broadcast fire callbacks cleanly', async () => {
    const onUpdate = jest.fn();
    const onReaction = jest.fn();
    const ch = subscribeToMatch('m1', onUpdate, onReaction);

    // Invoke registered postgres_changes and broadcast callbacks
    const pgCb = mockChannelOn.mock.calls[0][2] as (p: { new?: unknown }) => void;
    pgCb({ new: { id: 'm1' } });
    pgCb({});
    expect(onUpdate).toHaveBeenCalledTimes(1);

    const bcCb = mockChannelOn.mock.calls[1][2] as (p: { payload?: unknown }) => void;
    bcCb({ payload: { senderId: 'u2', reactionId: 'bluff' } });
    bcCb({ payload: {} });
    expect(onReaction).toHaveBeenCalledTimes(1);

    await sendMatchReaction(null, 'u1', 'gg');
    expect(mockChannelSend).not.toHaveBeenCalled();

    await sendMatchReaction(ch, 'u1', 'gg');
    expect(mockChannelSend).toHaveBeenCalledWith({
      type: 'broadcast',
      event: 'reaction',
      payload: { senderId: 'u1', reactionId: 'gg' },
    });

    // Queue subscription
    const onMatched = jest.fn();
    subscribeToNewMatchedGame('u1', onMatched);
    const qCb = mockChannelOn.mock.calls[2][2] as (p: { new?: unknown }) => void;
    qCb({ new: { id: 'm2', mode: 'ranked', status: 'active' } });
    qCb({ new: { id: 'm3', mode: 'friend_live', status: 'waiting' } });
    expect(onMatched).toHaveBeenCalledTimes(1);

    // Online Presence subscription (sync count + SUBSCRIBED track success & error + non-SUBSCRIBED no-op)
    const onCount = jest.fn();
    subscribeToOnlinePresence('u1', onCount);
    const syncCb = mockChannelOn.mock.calls[3][2] as () => void;
    mockChannelPresenceState.mockReturnValueOnce({ u1: [{}], u2: [{}], u3: [{}] });
    syncCb();
    expect(onCount).toHaveBeenCalledWith(3);

    const subStatusCb = mockChannelSubscribe.mock.calls[2][0] as (status: string) => void;
    subStatusCb('CLOSED');
    expect(mockChannelTrack).not.toHaveBeenCalled();

    mockChannelTrack.mockRejectedValueOnce(new Error('transient'));
    subStatusCb('SUBSCRIBED');
    await Promise.resolve();
    expect(mockChannelTrack).toHaveBeenCalledTimes(1);
  });
});
