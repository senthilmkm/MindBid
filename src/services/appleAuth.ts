import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { signInWithAppleIdToken } from './supabase';

export interface AppleSignInOutcome {
  linked: boolean;
  cancelled?: boolean;
  userId?: string;
  message: string;
}

export async function isAppleSignInSupported(): Promise<boolean> {
  if (Platform.OS !== 'ios') return false;
  if (Constants.appOwnership === 'expo' || Constants.executionEnvironment === 'storeClient') {
    return false;
  }
  try {
    const AppleAuth = await import('expo-apple-authentication');
    return await AppleAuth.isAvailableAsync();
  } catch {
    return false;
  }
}

/**
 * Triggers native iOS Sign in with Apple and signs into Supabase using the Apple ID token.
 * Preserves progress & Lifetime Pass across reinstalls and new iPhones.
 */
export async function performAppleSignIn(): Promise<AppleSignInOutcome> {
  const supported = await isAppleSignInSupported();
  if (!supported) {
    return {
      linked: false,
      message:
        'Sign in with Apple is available in the App Store and TestFlight versions of MindBid.',
    };
  }

  try {
    const AppleAuth = await import('expo-apple-authentication');
    const credential = await AppleAuth.signInAsync({
      requestedScopes: [
        AppleAuth.AppleAuthenticationScope.FULL_NAME,
        AppleAuth.AppleAuthenticationScope.EMAIL,
      ],
    });

    if (!credential.identityToken) {
      return {
        linked: false,
        message: 'Apple did not return a valid identity token.',
      };
    }

    const { userId } = await signInWithAppleIdToken(credential.identityToken);
    return {
      linked: true,
      userId,
      message: 'Apple ID linked! Your Rating and Lifetime Pass are now backed up.',
    };
  } catch (err: unknown) {
    const typed = err as { code?: string; message?: string };
    if (typed?.code === 'ERR_REQUEST_CANCELED') {
      return { linked: false, cancelled: true, message: 'Apple Sign-In cancelled.' };
    }
    return {
      linked: false,
      message: typed?.message ?? 'Could not complete Sign in with Apple.',
    };
  }
}
