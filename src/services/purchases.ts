import Constants from 'expo-constants';
import { Platform } from 'react-native';

export const LIFETIME_ENTITLEMENT_ID = 'lifetime';
export const LIFETIME_PRODUCT_ID = 'mindbid_lifetime_pass';
export const DEFAULT_LIFETIME_PRICE = '$9.99';

export interface PurchaseOutcome {
  unlocked: boolean;
  cancelled?: boolean;
  sandboxRequired?: boolean;
  message: string;
}

let configured = false;
let configuredUserId: string | null = null;

function isNativePurchasesSupported(): boolean {
  if (Platform.OS !== 'ios') return false;
  if (Constants.appOwnership === 'expo' || Constants.executionEnvironment === 'storeClient') {
    return false;
  }
  const apiKey = process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY ?? '';
  return apiKey.trim().length > 0;
}

/**
 * Configures RevenueCat SDK linked to the player's Supabase userId.
 * Uses Purchases.logIn() when switching accounts (e.g. Sign in with Apple) instead of double-configuring.
 * Safely skips in Expo Go / web / missing API key so testing never crashes.
 */
export async function initPurchases(userId: string): Promise<boolean> {
  if (!isNativePurchasesSupported()) {
    configured = false;
    configuredUserId = null;
    return false;
  }

  try {
    const Purchases = (await import('react-native-purchases')).default;
    if (configured) {
      if (configuredUserId !== userId) {
        await Purchases.logIn(userId);
        configuredUserId = userId;
      }
      return true;
    }
    const apiKey = process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY!.trim();
    Purchases.configure({ apiKey, appUserID: userId });
    configured = true;
    configuredUserId = userId;
    return true;
  } catch {
    configured = false;
    configuredUserId = null;
    return false;
  }
}

export async function checkLifetimeEntitlement(): Promise<boolean> {
  if (!configured) return false;
  try {
    const Purchases = (await import('react-native-purchases')).default;
    const info = await Purchases.getCustomerInfo();
    return Boolean(info.entitlements.active[LIFETIME_ENTITLEMENT_ID]);
  } catch {
    return false;
  }
}

export async function fetchLifetimePriceString(): Promise<string> {
  if (!configured) return DEFAULT_LIFETIME_PRICE;
  try {
    const Purchases = (await import('react-native-purchases')).default;
    const offerings = await Purchases.getOfferings();
    const pkg =
      offerings.current?.lifetime ??
      offerings.current?.availablePackages.find(
        (p) => p.product.identifier === LIFETIME_PRODUCT_ID
      );
    return pkg?.product.priceString ?? DEFAULT_LIFETIME_PRICE;
  } catch {
    return DEFAULT_LIFETIME_PRICE;
  }
}

export async function purchaseLifetimePass(): Promise<PurchaseOutcome> {
  if (!configured) {
    return {
      unlocked: false,
      sandboxRequired: true,
      message:
        'In-app purchases are available in the App Store and TestFlight versions of MindBid.',
    };
  }

  try {
    const Purchases = (await import('react-native-purchases')).default;
    const offerings = await Purchases.getOfferings();
    const pkg =
      offerings.current?.lifetime ??
      offerings.current?.availablePackages.find(
        (p) => p.product.identifier === LIFETIME_PRODUCT_ID
      );

    if (!pkg) {
      return {
        unlocked: false,
        message: 'Lifetime Pass is temporarily unavailable. Please try again shortly.',
      };
    }

    const { customerInfo } = await Purchases.purchasePackage(pkg);
    const active = Boolean(customerInfo.entitlements.active[LIFETIME_ENTITLEMENT_ID]);
    return {
      unlocked: active,
      message: active
        ? 'Welcome to MindBid Lifetime! Unlimited play & all themes are unlocked forever.'
        : 'Purchase completed. Tap Restore Purchases if access does not appear immediately.',
    };
  } catch (err: unknown) {
    const typed = err as { userCancelled?: boolean; message?: string };
    if (typed?.userCancelled) {
      return { unlocked: false, cancelled: true, message: 'Purchase cancelled.' };
    }
    return {
      unlocked: false,
      message: typed?.message ?? 'Could not complete Apple purchase. Please try again.',
    };
  }
}

export async function restoreLifetimePurchases(): Promise<PurchaseOutcome> {
  if (!configured) {
    return {
      unlocked: false,
      sandboxRequired: true,
      message:
        'Restore Purchases is available in the App Store and TestFlight versions of MindBid.',
    };
  }

  try {
    const Purchases = (await import('react-native-purchases')).default;
    const customerInfo = await Purchases.restorePurchases();
    const active = Boolean(customerInfo.entitlements.active[LIFETIME_ENTITLEMENT_ID]);
    return {
      unlocked: active,
      message: active
        ? 'MindBid Lifetime Pass restored!'
        : 'No previous MindBid Lifetime Pass purchase was found for this Apple ID.',
    };
  } catch (err: unknown) {
    const typed = err as { message?: string };
    return {
      unlocked: false,
      message: typed?.message ?? 'Could not restore purchases. Please try again.',
    };
  }
}

export function resetPurchasesStateForTests(): void {
  configured = false;
  configuredUserId = null;
}
