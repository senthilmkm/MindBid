let mockPlatformOS = 'ios';
const mockConstants: {
  appOwnership: string | null;
  executionEnvironment: string | null;
} = {
  appOwnership: null,
  executionEnvironment: 'standalone',
};

const mockIsAvailable = jest.fn();
const mockSignInAsync = jest.fn();
const mockSignInWithAppleIdToken = jest.fn();

jest.mock('react-native', () => ({
  Platform: {
    get OS() {
      return mockPlatformOS;
    },
  },
}));

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: mockConstants,
}));

jest.mock('expo-apple-authentication', () => ({
  AppleAuthenticationScope: { FULL_NAME: 0, EMAIL: 1 },
  isAvailableAsync: () => mockIsAvailable(),
  signInAsync: (...args: unknown[]) => mockSignInAsync(...args),
}));

jest.mock('../../src/services/supabase', () => ({
  signInWithAppleIdToken: (...args: unknown[]) => mockSignInWithAppleIdToken(...args),
}));

import {
  isAppleSignInSupported,
  performAppleSignIn,
} from '../../src/services/appleAuth';

describe('MindBid Phase 4 — Sign in with Apple Regression (100% Coverage)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPlatformOS = 'ios';
    mockConstants.appOwnership = null;
    mockConstants.executionEnvironment = 'standalone';
    mockIsAvailable.mockResolvedValue(true);
  });

  test('detects unsupported environments (Android, Expo Go, unavailable, throw)', async () => {
    mockPlatformOS = 'android';
    expect(await isAppleSignInSupported()).toBe(false);

    mockPlatformOS = 'ios';
    mockConstants.appOwnership = 'expo';
    expect(await isAppleSignInSupported()).toBe(false);

    mockConstants.appOwnership = null;
    mockConstants.executionEnvironment = 'storeClient';
    expect(await isAppleSignInSupported()).toBe(false);

    mockConstants.executionEnvironment = 'standalone';
    mockIsAvailable.mockRejectedValueOnce(new Error('not native'));
    expect(await isAppleSignInSupported()).toBe(false);

    mockIsAvailable.mockResolvedValueOnce(false);
    const res = await performAppleSignIn();
    expect(res.linked).toBe(false);
  });

  test('handles success, missing token, user cancel, and errors cleanly', async () => {
    // Success
    mockSignInAsync.mockResolvedValueOnce({ identityToken: 'apple-jwt-123' });
    mockSignInWithAppleIdToken.mockResolvedValueOnce({ userId: 'u-apple-1' });
    const ok = await performAppleSignIn();
    expect(ok.linked).toBe(true);
    expect(ok.userId).toBe('u-apple-1');

    // Missing identity token
    mockSignInAsync.mockResolvedValueOnce({ identityToken: null });
    expect((await performAppleSignIn()).linked).toBe(false);

    // User cancelled
    mockSignInAsync.mockRejectedValueOnce({ code: 'ERR_REQUEST_CANCELED' });
    expect((await performAppleSignIn()).cancelled).toBe(true);

    // Error with message and without message
    mockSignInAsync.mockRejectedValueOnce({ message: 'Auth failed' });
    expect((await performAppleSignIn()).message).toBe('Auth failed');

    mockSignInAsync.mockRejectedValueOnce({});
    expect((await performAppleSignIn()).message).toContain('Could not complete');
  });
});
