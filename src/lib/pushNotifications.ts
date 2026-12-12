import { apiRequest } from './api';

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function isWebPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export function getBrowserNotificationPermission(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function registerNotificationServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }
  try {
    return await navigator.serviceWorker.register('/sw.js', { scope: '/' });
  } catch {
    return null;
  }
}

export async function enableBrowserPushNotifications(lang = 'en'): Promise<{
  ok: boolean;
  permission: NotificationPermission | 'unsupported';
  message: string;
}> {
  const isHi = lang === 'hi';
  if (!isWebPushSupported()) {
    return {
      ok: false,
      permission: 'unsupported',
      message: isHi
        ? 'इस डिवाइस पर ब्राउज़र पुश नोटिफिकेशन उपलब्ध नहीं हैं; इन-ऐप सूचनाएं सक्रिय रहेंगी।'
        : 'Browser push notifications are unavailable on this device. Verified in-app notifications remain active.',
    };
  }

  let permission = Notification.permission;
  if (permission === 'default') {
    permission = await Notification.requestPermission();
  }

  if (permission !== 'granted') {
    await apiRequest('/api/notifications/preferences', {
      method: 'PUT',
      auth: 'player',
      body: { permissionState: permission === 'denied' ? 'denied' : 'default', dismissPrompt: true },
    }).catch(() => {});
    return {
      ok: false,
      permission,
      message:
        permission === 'denied'
          ? isHi
            ? 'ब्राउज़र सेटिंग्स में पुश नोटिफिकेशन अवरुद्ध हैं। इन-ऐप सूचनाएं सक्रिय रहेंगी।'
            : 'Push notifications are blocked in your browser settings. Verified in-app notifications remain active.'
          : isHi
          ? 'नोटिफिकेशन अनुमति प्रदान नहीं की गई।'
          : 'Notification permission was not granted.',
    };
  }

  const registration = await registerNotificationServiceWorker();
  if (!registration) {
    return {
      ok: false,
      permission,
      message: isHi
        ? 'बैकग्राउंड नोटिफिकेशन सेवा पंजीकृत नहीं की जा सकी।'
        : 'Unable to register background notification service worker.',
    };
  }

  try {
    const vapidRes = await apiRequest<{ enabled?: boolean; publicKey?: string | null }>(
      '/api/notifications/vapid-public-key',
      {
        auth: 'player',
      }
    );

    if (!vapidRes.enabled || !vapidRes.publicKey) {
      return {
        ok: false,
        permission,
        message: isHi
          ? 'इस सर्वर पर ब्राउज़र पुश सक्रिय नहीं है। इन-ऐप सूचनाएं सामान्य रूप से प्राप्त होती रहेंगी।'
          : 'Browser push delivery is not configured on this server. Verified in-app notifications remain active.',
      };
    }

    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidRes.publicKey) as unknown as BufferSource,
      });
    }

    await apiRequest('/api/notifications/subscribe', {
      method: 'POST',
      auth: 'player',
      body: { subscription: subscription.toJSON() },
    });

    return {
      ok: true,
      permission: 'granted',
      message: isHi
        ? 'बाज़ार समय, आधिकारिक परिणाम, सुरक्षा और वॉलेट अपडेट के लिए पुश नोटिफिकेशन सक्रिय हो गए हैं।'
        : 'Push notifications are enabled for Market timings, Official Results, Account Security, and Wallet updates.',
    };
  } catch (err) {
    return {
      ok: false,
      permission,
      message:
        err instanceof Error
          ? err.message
          : isHi
          ? 'इस ब्राउज़र पर पुश नोटिफिकेशन सक्रिय नहीं किया जा सका।'
          : 'Unable to activate push subscription on this browser.',
    };
  }
}

/**
 * Quietly ensures an active server push subscription exists whenever browser permission
 * is already granted and the user has notifications enabled (opt-in by default).
 */
export async function syncPushSubscriptionIfGranted(): Promise<boolean> {
  if (!isWebPushSupported() || Notification.permission !== 'granted') {
    return false;
  }
  try {
    const registration = await registerNotificationServiceWorker();
    if (!registration) return false;
    const vapidRes = await apiRequest<{ enabled?: boolean; publicKey?: string | null }>(
      '/api/notifications/vapid-public-key',
      { auth: 'player' }
    );
    if (!vapidRes.enabled || !vapidRes.publicKey) return false;

    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidRes.publicKey) as unknown as BufferSource,
      });
    }
    await apiRequest('/api/notifications/subscribe', {
      method: 'POST',
      auth: 'player',
      body: { subscription: subscription.toJSON() },
    });
    return true;
  } catch {
    return false;
  }
}

export async function disableBrowserPushNotifications(): Promise<void> {
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration('/');
      const sub = await reg?.pushManager?.getSubscription();
      if (sub) {
        const endpoint = sub.endpoint;
        await sub.unsubscribe().catch(() => {});
        await apiRequest('/api/notifications/unsubscribe', {
          method: 'POST',
          auth: 'player',
          body: { endpoint },
        }).catch(() => {});
        return;
      }
    }
    await apiRequest('/api/notifications/unsubscribe', {
      method: 'POST',
      auth: 'player',
      body: {},
    }).catch(() => {});
  } catch {
    // ignore
  }
}
