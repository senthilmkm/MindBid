import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { updateProfileFields } from './supabase';

/**
 * Requests push permissions on physical dev/production builds and stores the Expo push token
 * on the user's Supabase profile for Async Friend Mode turn alerts.
 * Safely skips expo-notifications inside Expo Go (SDK 53+ removed remote push from Expo Go).
 */
export async function registerForPushNotifications(userId: string): Promise<string | null> {
  if (Platform.OS === 'web') return null;

  // Skip completely inside Expo Go to prevent SDK 53+ unsupported module errors/warnings
  if (Constants.appOwnership === 'expo' || Constants.executionEnvironment === 'storeClient') {
    return null;
  }

  try {
    const Notifications = await import('expo-notifications');
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowAlert: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
        shouldShowBanner: true,
        shouldShowList: true,
      }),
    });

    const { status: existing } = await Notifications.getPermissionsAsync();
    let finalStatus = existing;
    if (existing !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }
    if (finalStatus !== 'granted') return null;

    const projectId =
      Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
    if (!projectId) return null;

    const tokenRes = await Notifications.getExpoPushTokenAsync({ projectId });
    const token = tokenRes.data;
    if (token) {
      await updateProfileFields(userId, { expo_push_token: token });
    }
    return token;
  } catch {
    return null;
  }
}
