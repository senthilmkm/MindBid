import { encodeBoardChallenge } from '@engine';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockSupabaseFns = vi.hoisted(() => ({
  signInAnonymouslyOrRestore: vi.fn(),
  createFriendRoom: vi.fn(),
  joinFriendRoom: vi.fn(),
  leaveFriendMatch: vi.fn(),
  requestFriendRematch: vi.fn(),
  joinMatchmaking: vi.fn(),
  leaveMatchmaking: vi.fn(),
  submitOnlineBid: vi.fn(),
  claimRoundTimeout: vi.fn(),
  fetchMatchById: vi.fn(),
  fetchResolvedMatchRounds: vi.fn(),
  fetchActiveOnlineMatches: vi.fn(),
  findRecentMatchedRankedGame: vi.fn(),
  fetchFinishedOnlineMatches: vi.fn(),
  updateProfileFields: vi.fn(),
  submitDailyRun: vi.fn(),
  fetchDailyLeaderboard: vi.fn(),
  hasCompletedDailyRun: vi.fn(),
  recordBotRankedResult: vi.fn(),
  subscribeToMatch: vi.fn(),
  sendMatchReaction: vi.fn(),
  subscribeToNewMatchedGame: vi.fn(),
  subscribeToOnlinePresence: vi.fn(),
  removeChannel: vi.fn(),
}));

vi.mock('../src/services/supabase', () => ({
  WEB_PLAY_URL: 'https://senthilmkm.github.io/MindBid/play/',
  supabase: { removeChannel: mockSupabaseFns.removeChannel },
  ...mockSupabaseFns,
}));

import { App } from '../src/App';
import { useWebStore } from '../src/store/useWebStore';

const BASE_PROFILE = {
  id: 'user-web-1',
  username: 'WebAce',
  avatar_color: '#38BDF8',
  theme_id: 'midnight',
  elo: 1140,
  matches_played: 10,
  wins: 7,
  losses: 3,
  draws: 0,
  best_bait_amount: 26,
  is_lifetime: false,
  daily_online_matches: 0,
  daily_reset_date: '2026-12-26',
  expo_push_token: null,
  created_at: '2026-12-20T00:00:00Z',
};

describe('MindBid Web App — Full Feature Suite', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    window.history.replaceState({}, '', '/');

    mockSupabaseFns.signInAnonymouslyOrRestore.mockResolvedValue({
      userId: BASE_PROFILE.id,
      profile: BASE_PROFILE,
    });
    mockSupabaseFns.fetchActiveOnlineMatches.mockResolvedValue([]);
    mockSupabaseFns.fetchFinishedOnlineMatches.mockResolvedValue([]);
    mockSupabaseFns.fetchDailyLeaderboard.mockResolvedValue([
      {
        id: 1,
        day_key: '2026-12-26',
        user_id: 'other-1',
        won: true,
        tiles_owned: 8,
        energy_left: 44,
        rounds_played: 10,
        profiles: { username: 'SharkQueen', elo: 1350 },
      },
    ]);
    mockSupabaseFns.hasCompletedDailyRun.mockResolvedValue(false);
    mockSupabaseFns.subscribeToOnlinePresence.mockReturnValue({ id: 'ch-online' });
    mockSupabaseFns.subscribeToMatch.mockReturnValue({ id: 'ch-match' });
    mockSupabaseFns.subscribeToNewMatchedGame.mockReturnValue({ id: 'ch-queue' });
    mockSupabaseFns.updateProfileFields.mockImplementation(async (_id, fields) => ({
      ...BASE_PROFILE,
      ...fields,
    }));
    mockSupabaseFns.submitDailyRun.mockResolvedValue(undefined);
    mockSupabaseFns.leaveMatchmaking.mockResolvedValue(undefined);

    useWebStore.setState({
      profile: BASE_PROFILE,
      activeTab: 'play',
      isBooting: false,
      isOnlineReady: false,
      authError: null,
      liveOnlineCount: 0,
      themeId: 'midnight',
      soundEnabled: false,
      winStreak: 2,
      dailyStreak: { current: 0, best: 0, lastDateKey: null },
      completedDailyDateKey: null,
      officialDailyLockedDateKey: null,
      matchHistory: [],
      activeMatches: [],
      toast: null,
    });
  });

  it('renders Play tab, hides live counter below 10, and shows it at >= 10', async () => {
    render(<App />);
    expect(screen.getByText('Outthink. Outbluff. Connect 4.')).toBeInTheDocument();
    expect(screen.queryByTestId('play-live-pill')).not.toBeInTheDocument();

    act(() => {
      useWebStore.getState().setLiveOnlineCount(14);
    });
    await waitFor(() => {
      expect(screen.getByTestId('play-live-pill')).toHaveTextContent('14 Online');
    });
  });

  it('navigates across all 4 tabs (Play, Daily, Friends, Profile) and modals (Tutorial, FAQ, History)', async () => {
    render(<App />);

    // Daily Tab
    fireEvent.click(screen.getAllByRole('button', { name: /Daily/i })[0]);
    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: /Today’s Global Leaderboard/i })
      ).toBeInTheDocument();
      expect(screen.getByText(/SharkQueen/)).toBeInTheDocument();
    });

    // Friends Tab
    fireEvent.click(screen.getAllByRole('button', { name: /Friends/i })[0]);
    expect(screen.getByRole('heading', { name: /Create Private Room/i })).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/Code or invite link/i)).toBeInTheDocument();

    // Profile Tab
    fireEvent.click(screen.getAllByRole('button', { name: /Profile/i })[0]);
    expect(screen.getByText('Board Theme')).toBeInTheDocument();

    // Save button disabled until name changes
    const saveBtn = screen.getByRole('button', { name: 'Save' });
    expect(saveBtn).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/DISPLAY NAME/i), {
      target: { value: 'BluffMaster' },
    });
    expect(saveBtn).not.toBeDisabled();
    fireEvent.click(saveBtn);
    await waitFor(() => {
      expect(useWebStore.getState().profile.username).toBe('BluffMaster');
    });

    // Switch theme to Emerald Vault
    fireEvent.click(screen.getByRole('button', { name: /Emerald Vault/i }));
    expect(useWebStore.getState().themeId).toBe('emerald');

    // Open FAQ modal
    fireEvent.click(screen.getByRole('button', { name: /How to Play & FAQ/i }));
    expect(screen.getByRole('dialog', { name: /How to Play and FAQ/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));

    // Open History modal + Calendar
    fireEvent.click(screen.getByRole('button', { name: /View Match History/i }));
    expect(screen.getByRole('dialog', { name: /Match History/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '🗓️ Calendar' }));
    expect(screen.getByText('Su')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));

    // Open 30s Tutorial modal and step through
    fireEvent.click(screen.getByRole('button', { name: /Replay 30-Second Tutorial/i }));
    expect(screen.getByText(/Round 1 · Secret Bidding/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Try Bidding 15⚡/i }));
    expect(screen.getByText(/Next Lesson/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
  });

  it('plays a Shadow Mode Practice match, hides rival exact energy, and completes via Auto-Pass', async () => {
    render(<App />);

    // Select Easy AI + enable Shadow Mode
    fireEvent.click(screen.getByRole('radio', { name: /Easy/i }));
    fireEvent.click(screen.getByRole('switch', { name: 'Shadow Mode' }));
    fireEvent.click(screen.getByRole('button', { name: /Start Shadow Practice/i }));

    expect(screen.getByTestId('match-arena')).toBeInTheDocument();
    // In Shadow mode, rival shows HIGH gauge instead of "100⚡"
    expect(screen.getByTestId('rival-energy')).toHaveTextContent('HIGH');
    expect(screen.getByTestId('my-energy')).toHaveTextContent('100⚡');

    // Lock an All-In bid (100⚡) on Round 1 -> brings player to 0⚡ -> triggers Auto-Pass Rest
    fireEvent.click(screen.getByRole('button', { name: /All \(100\)/i }));
    fireEvent.click(screen.getByTestId('lock-bid-btn'));

    await waitFor(() => {
      expect(screen.getByTestId('reveal-banner')).toBeInTheDocument();
    });

    // If match isn't already over and Auto-Pass is available, finish it cleanly
    const autoPass = screen.queryByRole('button', { name: /Auto-Pass Rest/i });
    if (autoPass) {
      fireEvent.click(autoPass);
      await waitFor(() => {
        expect(screen.getByTestId('gameover-card')).toBeInTheDocument();
      });
      // Open Shadow Reveal Bids view
      const revealBtn = screen.getByRole('button', { name: /Reveal/i });
      fireEvent.click(revealBtn);
      expect(screen.getByTestId('board-review')).toBeInTheDocument();
    }
  });

  it('auto-launches a Board Dare straight from URL query (?dare=MB-...)', async () => {
    const code = encodeBoardChallenge({
      seed: 424242,
      personality: 'bluffer',
      targetEnergy: 28,
      targetRounds: 9,
      challengerName: 'Senthil',
      isShadow: false,
    });
    window.history.replaceState({}, '', `/?dare=${code}`);

    render(<App />);
    await waitFor(() => {
      expect(screen.getByTestId('match-arena')).toBeInTheDocument();
      expect(screen.getByText(/BOARD DARE: Beat Senthil’s 28⚡ left!/i)).toBeInTheDocument();
    });
  });

  it('creates a Private Friend Room with Shadow + 10s Timer switches and joins via Smart Join', async () => {
    const createdRoom = {
      id: 'match-room-1',
      room_code: 'W7KP',
      mode: 'friend_live' as const,
      status: 'waiting' as const,
      seed: 99999,
      auction_order: Array.from({ length: 25 }, (_, i) => i),
      surge_round: 5,
      player1_id: BASE_PROFILE.id,
      player2_id: null,
      p1_energy: 100,
      p2_energy: 100,
      p1_locked: false,
      p2_locked: false,
      board_state: Array(25).fill(0),
      current_round: 1,
      round_deadline: null,
      last_round_result: null,
      winner_id: null,
      win_reason: null,
      win_line: null,
      biggest_bluff: null,
      is_shadow: true,
      created_at: '2026-12-26T00:00:00Z',
      updated_at: '2026-12-26T00:00:00Z',
    };
    mockSupabaseFns.createFriendRoom.mockResolvedValue(createdRoom);

    render(<App />);
    await waitFor(() => {
      expect(useWebStore.getState().isOnlineReady).toBe(true);
    });

    fireEvent.click(screen.getAllByRole('button', { name: /Friends/i })[0]);
    fireEvent.click(screen.getByRole('switch', { name: 'Friend Shadow Mode' }));
    fireEvent.click(screen.getByRole('switch', { name: '10s Turn Timer' }));
    fireEvent.click(screen.getByRole('button', { name: /Create Shadow Room/i }));

    await waitFor(() => {
      expect(mockSupabaseFns.createFriendRoom).toHaveBeenCalledWith('friend_live', true);
      expect(screen.getByText('W7KP')).toBeInTheDocument();
      expect(screen.getByText(/WAITING FOR FRIEND TO JOIN/i)).toBeInTheDocument();
    });
  });

  it('locks official Daily Duel attempt if player exits mid-match after Round 1', async () => {
    render(<App />);
    fireEvent.click(screen.getAllByRole('button', { name: /Daily/i })[0]);
    fireEvent.click(screen.getByRole('button', { name: /Play Today’s Official Daily Duel/i }));

    expect(screen.getByTestId('match-arena')).toBeInTheDocument();
    // Play Round 1
    fireEvent.click(screen.getByTestId('lock-bid-btn'));
    // Exit on Round 2 -> anti-peek locks today's official attempt
    fireEvent.click(screen.getByRole('button', { name: /← Exit/i }));

    await waitFor(() => {
      expect(useWebStore.getState().officialDailyLockedDateKey).not.toBeNull();
      expect(mockSupabaseFns.submitDailyRun).toHaveBeenCalled();
    });
  });

  it('supports Matchmaking search + cancel and BidControls steppers/keyboard shortcuts', async () => {
    mockSupabaseFns.joinMatchmaking.mockResolvedValue({ status: 'queued' });
    mockSupabaseFns.findRecentMatchedRankedGame.mockResolvedValue(null);

    render(<App />);
    await waitFor(() => {
      expect(useWebStore.getState().isOnlineReady).toBe(true);
    });

    // Open Matchmaking modal & cancel
    fireEvent.click(screen.getByRole('button', { name: /Play Online Now/i }));
    expect(screen.getByRole('dialog', { name: /Matchmaking/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Cancel Search/i }));
    expect(screen.queryByRole('dialog', { name: /Matchmaking/i })).not.toBeInTheDocument();

    // Start Classic Practice and test bid steppers & keyboard arrows
    fireEvent.click(screen.getByRole('button', { name: /Start Practice Match/i }));
    expect(screen.getByTestId('bid-display')).toHaveTextContent('10⚡');
    fireEvent.click(screen.getByRole('button', { name: 'Increase bid by 5' }));
    expect(screen.getByTestId('bid-display')).toHaveTextContent('15⚡');
    fireEvent.click(screen.getByRole('button', { name: 'Decrease bid by 1' }));
    expect(screen.getByTestId('bid-display')).toHaveTextContent('14⚡');
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(screen.getByTestId('bid-display')).toHaveTextContent('15⚡');
  });

  it('cancels an active friend room from the Friends tab and joins a pasted Board Dare', async () => {
    const waitingRoom = {
      id: 'room-cancel-1',
      room_code: 'Z9QX',
      mode: 'friend_async' as const,
      status: 'waiting' as const,
      seed: 12345,
      auction_order: Array.from({ length: 25 }, (_, i) => i),
      surge_round: 6,
      player1_id: BASE_PROFILE.id,
      player2_id: null,
      p1_energy: 100,
      p2_energy: 100,
      p1_locked: false,
      p2_locked: false,
      board_state: Array(25).fill(0),
      current_round: 1,
      round_deadline: null,
      last_round_result: null,
      winner_id: null,
      win_reason: null,
      win_line: null,
      biggest_bluff: null,
      is_shadow: false,
      created_at: '2026-12-26T00:00:00Z',
      updated_at: '2026-12-26T00:00:00Z',
    };
    mockSupabaseFns.fetchActiveOnlineMatches
      .mockResolvedValueOnce([waitingRoom])
      .mockResolvedValueOnce([waitingRoom])
      .mockResolvedValue([]);
    mockSupabaseFns.leaveFriendMatch.mockResolvedValue({
      ...waitingRoom,
      status: 'abandoned',
    });

    render(<App />);
    await waitFor(() => {
      expect(useWebStore.getState().isOnlineReady).toBe(true);
    });

    fireEvent.click(screen.getAllByRole('button', { name: /Friends/i })[0]);
    await waitFor(() => {
      expect(screen.getByText('Z9QX')).toBeInTheDocument();
    });

    // Cancel room via X button
    fireEvent.click(screen.getByRole('button', { name: 'Cancel room Z9QX' }));
    await waitFor(() => {
      expect(mockSupabaseFns.leaveFriendMatch).toHaveBeenCalledWith('room-cancel-1');
    });

    // Paste a Board Dare code into Smart Join
    const dareCode = encodeBoardChallenge({
      seed: 55555,
      personality: 'shark',
      targetEnergy: 31,
      targetRounds: 8,
      challengerName: 'RivalPro',
      isShadow: true,
    });
    fireEvent.change(screen.getByLabelText(/Room Code or Board Dare/i), {
      target: { value: dareCode },
    });
    fireEvent.click(screen.getByRole('button', { name: /Join →/i }));

    await waitFor(() => {
      expect(screen.getByTestId('match-arena')).toBeInTheDocument();
      expect(screen.getByText(/BOARD DARE: Beat RivalPro’s 31⚡ left!/i)).toBeInTheDocument();
      expect(screen.getByTestId('rival-energy')).toHaveTextContent('HIGH');
    });
  });
});
