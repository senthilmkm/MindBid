const mockUpdateProfileFields = jest.fn();
const mockSetHandler = jest.fn();
const mockGetPermissions = jest.fn();
const mockRequestPermissions = jest.fn();
const mockGetExpoPushToken = jest.fn();

let mockPlatformOS = 'ios';
const mockConstants: {
  appOwnership: string | null;
  executionEnvironment: string | null;
  expoConfig: { extra?: { eas?: { projectId?: string } } } | null;
  easConfig: { projectId?: string } | null;
} = {
  appOwnership: null,
  executionEnvironment: 'standalone',
  expoConfig: { extra: { eas: { projectId: 'proj-123' } } },
  easConfig: null,
};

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

jest.mock('expo-notifications', () => ({
  setNotificationHandler: (...args: unknown[]) => mockSetHandler(...args),
  getPermissionsAsync: () => mockGetPermissions(),
  requestPermissionsAsync: () => mockRequestPermissions(),
  getExpoPushTokenAsync: (...args: unknown[]) => mockGetExpoPushToken(...args),
}));

jest.mock('../../src/services/supabase', () => ({
  updateProfileFields: (...args: unknown[]) => mockUpdateProfileFields(...args),
}));

import { registerForPushNotifications } from '../../src/services/notifications';

describe('MindBid Notifications Service Regression (100% Coverage)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPlatformOS = 'ios';
    mockConstants.appOwnership = null;
    mockConstants.executionEnvironment = 'standalone';
    mockConstants.expoConfig = { extra: { eas: { projectId: 'proj-123' } } };
    mockConstants.easConfig = null;
  });

  test('skips registration on web and inside Expo Go', async () => {
    mockPlatformOS = 'web';
    expect(await registerForPushNotifications('u1')).toBeNull();

    mockPlatformOS = 'ios';
    mockConstants.appOwnership = 'expo';
    expect(await registerForPushNotifications('u1')).toBeNull();

    mockConstants.appOwnership = null;
    mockConstants.executionEnvironment = 'storeClient';
    expect(await registerForPushNotifications('u1')).toBeNull();
  });

  test('registers token when already granted and invokes notification handler', async () => {
    mockGetPermissions.mockResolvedValueOnce({ status: 'granted' });
    mockGetExpoPushToken.mockResolvedValueOnce({ data: 'ExponentPushToken[abc]' });

    const token = await registerForPushNotifications('u1');
    expect(token).toBe('ExponentPushToken[abc]');
    expect(mockUpdateProfileFields).toHaveBeenCalledWith('u1', {
      expo_push_token: 'ExponentPushToken[abc]',
    });

    // Exercise the registered notification handler callback
    const handlerObj = mockSetHandler.mock.calls[0][0] as {
      handleNotification: () => Promise<Record<string, boolean>>;
    };
    const res = await handlerObj.handleNotification();
    expect(res.shouldShowAlert).toBe(true);
  });

  test('requests permission when undetermined, handles denial, missing projectId, empty token, and throws', async () => {
    // Denied after request
    mockGetPermissions.mockResolvedValueOnce({ status: 'undetermined' });
    mockRequestPermissions.mockResolvedValueOnce({ status: 'denied' });
    expect(await registerForPushNotifications('u1')).toBeNull();

    // Granted after request + fallback easConfig.projectId + empty token
    mockGetPermissions.mockResolvedValueOnce({ status: 'undetermined' });
    mockRequestPermissions.mockResolvedValueOnce({ status: 'granted' });
    mockConstants.expoConfig = null;
    mockConstants.easConfig = { projectId: 'eas-456' };
    mockGetExpoPushToken.mockResolvedValueOnce({ data: '' });
    expect(await registerForPushNotifications('u1')).toBe('');
    expect(mockUpdateProfileFields).not.toHaveBeenCalled();

    // Missing projectId completely
    mockGetPermissions.mockResolvedValueOnce({ status: 'granted' });
    mockConstants.easConfig = null;
    expect(await registerForPushNotifications('u1')).toBeNull();

    // Runtime exception safely caught
    mockGetPermissions.mockRejectedValueOnce(new Error('APNs error'));
    expect(await registerForPushNotifications('u1')).toBeNull();
  });
});
