import { useEffect, useState } from 'react';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export type InstallPromptOutcome = 'accepted' | 'dismissed' | 'unsupported';

interface PWAInstallSnapshot {
  deferredPrompt: BeforeInstallPromptEvent | null;
  isStandalone: boolean;
  isInstalled: boolean;
  isIOS: boolean;
  isAndroid: boolean;
  isOnline: boolean;
}

function detectStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false;
  const standaloneMedia =
    typeof window.matchMedia === 'function' &&
    (window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: window-controls-overlay)').matches);
  const iosStandalone =
    (window.navigator as unknown as { standalone?: boolean }).standalone === true;
  const androidTwa =
    typeof document !== 'undefined' && document.referrer.startsWith('android-app://');
  return Boolean(standaloneMedia || iosStandalone || androidTwa);
}

function detectPlatformFlags(): { isIOS: boolean; isAndroid: boolean } {
  if (typeof window === 'undefined') {
    return { isIOS: false, isAndroid: false };
  }
  const ua = (window.navigator.userAgent || '').toLowerCase();
  const isIPadOS =
    navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1;
  const isIOS = /iphone|ipad|ipod/.test(ua) || isIPadOS;
  const isAndroid = /android/.test(ua);
  return { isIOS, isAndroid };
}

// Module-level singleton store so beforeinstallprompt fired during Auth/Splash is NEVER missed
let initialized = false;
const listeners = new Set<() => void>();
let snapshot: PWAInstallSnapshot = {
  deferredPrompt: null,
  isStandalone: false,
  isInstalled: false,
  isIOS: false,
  isAndroid: false,
  isOnline: true,
};

function emitChange() {
  listeners.forEach((listener) => listener());
}

export function initPWAInstallListeners() {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  const standalone = detectStandaloneMode();
  const { isIOS, isAndroid } = detectPlatformFlags();

  snapshot = {
    ...snapshot,
    isStandalone: standalone,
    isInstalled: standalone,
    isIOS,
    isAndroid,
    isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
  };

  window.addEventListener('beforeinstallprompt', (e: Event) => {
    e.preventDefault();
    if (detectStandaloneMode()) return;
    snapshot = {
      ...snapshot,
      deferredPrompt: e as BeforeInstallPromptEvent,
    };
    emitChange();
  });

  window.addEventListener('appinstalled', () => {
    snapshot = {
      ...snapshot,
      deferredPrompt: null,
      isStandalone: true,
      isInstalled: true,
    };
    emitChange();
  });

  if (typeof window.matchMedia === 'function') {
    const mq = window.matchMedia('(display-mode: standalone)');
    const onDisplayModeChange = () => {
      const nextStandalone = detectStandaloneMode();
      snapshot = {
        ...snapshot,
        isStandalone: nextStandalone,
        isInstalled: nextStandalone || snapshot.isInstalled,
        deferredPrompt: nextStandalone ? null : snapshot.deferredPrompt,
      };
      emitChange();
    };
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', onDisplayModeChange);
    }
  }

  window.addEventListener('online', () => {
    snapshot = { ...snapshot, isOnline: true };
    emitChange();
  });

  window.addEventListener('offline', () => {
    snapshot = { ...snapshot, isOnline: false };
    emitChange();
  });
}

// Initialize immediately on module import so early beforeinstallprompt events are always captured
initPWAInstallListeners();

export async function triggerNativePWAInstall(): Promise<InstallPromptOutcome> {
  if (snapshot.isStandalone || snapshot.isInstalled) {
    return 'accepted';
  }
  const promptEvent = snapshot.deferredPrompt;
  if (!promptEvent) {
    return 'unsupported';
  }
  try {
    await promptEvent.prompt();
    const { outcome } = await promptEvent.userChoice;
    if (outcome === 'accepted') {
      snapshot = {
        ...snapshot,
        deferredPrompt: null,
        isStandalone: true,
        isInstalled: true,
      };
      emitChange();
      return 'accepted';
    }
    // Deferred prompt can only be used once per event; clear it until browser fires a fresh one
    snapshot = {
      ...snapshot,
      deferredPrompt: null,
    };
    emitChange();
    return 'dismissed';
  } catch {
    return 'unsupported';
  }
}

export function usePWAInstall() {
  const [state, setState] = useState<PWAInstallSnapshot>(() => {
    initPWAInstallListeners();
    return snapshot;
  });

  useEffect(() => {
    initPWAInstallListeners();
    setState(snapshot);
    const onUpdate = () => setState({ ...snapshot });
    listeners.add(onUpdate);
    return () => {
      listeners.delete(onUpdate);
    };
  }, []);

  const install = async (): Promise<boolean> => {
    const res = await triggerNativePWAInstall();
    return res === 'accepted';
  };

  return {
    isStandalone: state.isStandalone,
    isInstalled: state.isInstalled || state.isStandalone,
    isInstallable: Boolean(state.deferredPrompt) && !state.isInstalled && !state.isStandalone,
    isIOS: state.isIOS,
    isAndroid: state.isAndroid,
    isOnline: state.isOnline,
    deferredPrompt: state.deferredPrompt,
    install,
    promptInstall: triggerNativePWAInstall,
  };
}
