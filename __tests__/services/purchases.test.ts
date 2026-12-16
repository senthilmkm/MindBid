let mockPlatformOS = 'ios';
const mockConstants: {
  appOwnership: string | null;
  executionEnvironment: string | null;
} = {
  appOwnership: null,
  executionEnvironment: 'standalone',
};

const mockConfigure = jest.fn();
const mockLogIn = jest.fn();
const mockGetCustomerInfo = jest.fn();
const mockGetOfferings = jest.fn();
const mockPurchasePackage = jest.fn();
const mockRestorePurchases = jest.fn();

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

jest.mock('react-native-purchases', () => ({
  __esModule: true,
  default: {
    configure: (...args: unknown[]) => mockConfigure(...args),
    logIn: (...args: unknown[]) => mockLogIn(...args),
    getCustomerInfo: () => mockGetCustomerInfo(),
    getOfferings: () => mockGetOfferings(),
    purchasePackage: (...args: unknown[]) => mockPurchasePackage(...args),
    restorePurchases: () => mockRestorePurchases(),
  },
}));

import {
  checkLifetimeEntitlement,
  DEFAULT_LIFETIME_PRICE,
  fetchLifetimePriceString,
  initPurchases,
  LIFETIME_PRODUCT_ID,
  purchaseLifetimePass,
  resetPurchasesStateForTests,
  restoreLifetimePurchases,
} from '../../src/services/purchases';

describe('MindBid Phase 4 — RevenueCat Purchases Service Regression (100% Coverage)', () => {
  const prevKey = process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY;

  beforeEach(() => {
    jest.clearAllMocks();
    resetPurchasesStateForTests();
    mockPlatformOS = 'ios';
    mockConstants.appOwnership = null;
    mockConstants.executionEnvironment = 'standalone';
    process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY = 'appl_test_key_123';
  });

  afterAll(() => {
    process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY = prevKey;
  });

  test('skips native init safely on Android/web, inside Expo Go, or when API key is missing', async () => {
    mockPlatformOS = 'android';
    expect(await initPurchases('u1')).toBe(false);

    mockPlatformOS = 'ios';
    mockConstants.appOwnership = 'expo';
    expect(await initPurchases('u1')).toBe(false);

    mockConstants.appOwnership = null;
    mockConstants.executionEnvironment = 'storeClient';
    expect(await initPurchases('u1')).toBe(false);

    mockConstants.executionEnvironment = 'standalone';
    delete process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY;
    expect(await initPurchases('u1')).toBe(false);

    // Unconfigured fallbacks
    expect(await checkLifetimeEntitlement()).toBe(false);
    expect(await fetchLifetimePriceString()).toBe(DEFAULT_LIFETIME_PRICE);
    expect((await purchaseLifetimePass()).sandboxRequired).toBe(true);
    expect((await restoreLifetimePurchases()).sandboxRequired).toBe(true);
  });

  test('initializes RevenueCat, checks entitlement, fetches localized price, and handles errors', async () => {
    mockConfigure.mockImplementationOnce(() => {
      throw new Error('bad key');
    });
    expect(await initPurchases('u1')).toBe(false);

    expect(await initPurchases('u1')).toBe(true);
    expect(mockConfigure).toHaveBeenLastCalledWith({
      apiKey: 'appl_test_key_123',
      appUserID: 'u1',
    });

    // Calling initPurchases with same userId is a no-op (no double configure or logIn)
    expect(await initPurchases('u1')).toBe(true);
    expect(mockConfigure).toHaveBeenCalledTimes(2); // 1 throwing + 1 success
    expect(mockLogIn).not.toHaveBeenCalled();

    // Switching userId (e.g. Sign in with Apple) uses Purchases.logIn instead of re-configuring
    mockLogIn.mockResolvedValueOnce({ customerInfo: {} });
    expect(await initPurchases('u-apple-2')).toBe(true);
    expect(mockLogIn).toHaveBeenCalledWith('u-apple-2');
    expect(mockConfigure).toHaveBeenCalledTimes(2);

    mockGetCustomerInfo.mockResolvedValueOnce({ entitlements: { active: { lifetime: {} } } });
    expect(await checkLifetimeEntitlement()).toBe(true);

    mockGetCustomerInfo.mockRejectedValueOnce(new Error('offline'));
    expect(await checkLifetimeEntitlement()).toBe(false);

    // Localized price from lifetime package, fallback availablePackages, fallback default, and error
    mockGetOfferings.mockResolvedValueOnce({
      current: { lifetime: { product: { priceString: '£9.99' } }, availablePackages: [] },
    });
    expect(await fetchLifetimePriceString()).toBe('£9.99');

    mockGetOfferings.mockResolvedValueOnce({
      current: {
        lifetime: null,
        availablePackages: [
          { product: { identifier: LIFETIME_PRODUCT_ID, priceString: '€9.99' } },
        ],
      },
    });
    expect(await fetchLifetimePriceString()).toBe('€9.99');

    mockGetOfferings.mockResolvedValueOnce({ current: null });
    expect(await fetchLifetimePriceString()).toBe(DEFAULT_LIFETIME_PRICE);

    mockGetOfferings.mockRejectedValueOnce(new Error('net'));
    expect(await fetchLifetimePriceString()).toBe(DEFAULT_LIFETIME_PRICE);
  });

  test('purchaseLifetimePass and restoreLifetimePurchases cover success, inactive, missing pkg, cancel, and errors', async () => {
    await initPurchases('u1');

    // Missing package
    mockGetOfferings.mockResolvedValueOnce({ current: { lifetime: null, availablePackages: [] } });
    expect((await purchaseLifetimePass()).unlocked).toBe(false);

    // Success via lifetime package
    const fakePkg = { product: { identifier: LIFETIME_PRODUCT_ID, priceString: '$9.99' } };
    mockGetOfferings.mockResolvedValueOnce({ current: { lifetime: fakePkg, availablePackages: [] } });
    mockPurchasePackage.mockResolvedValueOnce({
      customerInfo: { entitlements: { active: { lifetime: {} } } },
    });
    expect((await purchaseLifetimePass()).unlocked).toBe(true);

    // Completed without active entitlement yet (via availablePackages fallback)
    mockGetOfferings.mockResolvedValueOnce({
      current: { lifetime: null, availablePackages: [fakePkg] },
    });
    mockPurchasePackage.mockResolvedValueOnce({
      customerInfo: { entitlements: { active: {} } },
    });
    expect((await purchaseLifetimePass()).unlocked).toBe(false);

    // User cancelled
    mockGetOfferings.mockResolvedValueOnce({ current: { lifetime: fakePkg, availablePackages: [] } });
    mockPurchasePackage.mockRejectedValueOnce({ userCancelled: true });
    expect((await purchaseLifetimePass()).cancelled).toBe(true);

    // Error with message & without message
    mockGetOfferings.mockResolvedValueOnce({ current: { lifetime: fakePkg, availablePackages: [] } });
    mockPurchasePackage.mockRejectedValueOnce({ message: 'Store unavailable' });
    expect((await purchaseLifetimePass()).message).toBe('Store unavailable');

    mockGetOfferings.mockResolvedValueOnce({ current: { lifetime: fakePkg, availablePackages: [] } });
    mockPurchasePackage.mockRejectedValueOnce({});
    expect((await purchaseLifetimePass()).message).toContain('Could not complete');

    // Restore: active, none found, error with & without message
    mockRestorePurchases.mockResolvedValueOnce({ entitlements: { active: { lifetime: {} } } });
    expect((await restoreLifetimePurchases()).unlocked).toBe(true);

    mockRestorePurchases.mockResolvedValueOnce({ entitlements: { active: {} } });
    expect((await restoreLifetimePurchases()).unlocked).toBe(false);

    mockRestorePurchases.mockRejectedValueOnce({ message: 'Apple down' });
    expect((await restoreLifetimePurchases()).message).toBe('Apple down');

    mockRestorePurchases.mockRejectedValueOnce({});
    expect((await restoreLifetimePurchases()).message).toContain('Could not restore');
  });
});
