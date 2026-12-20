import { useEffect, useState } from 'react';
import { QuestModel, detectQuestDevice } from '../lib/meta2Rules';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function detectNativeAppEnvironment(userAgent: string): boolean {
  if (!userAgent) return false;
  return /;\s*wv\)|\bwv\b|Meta2APK|Capacitor|Cordova/i.test(userAgent);
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isNativeShell, setIsNativeShell] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [questDevice, setQuestDevice] = useState<QuestModel | null>(null);

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: fullscreen)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    const userAgent = window.navigator.userAgent;
    const nativeShell = detectNativeAppEnvironment(userAgent);

    setIsNativeShell(nativeShell);
    setIsInstalled(isStandalone || nativeShell);
    setIsIOS(/iphone|ipad|ipod/i.test(userAgent));
    setQuestDevice(detectQuestDevice(userAgent));

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return {
    isInstallable: !!deferredPrompt,
    isInstalled,
    isNativeShell,
    isIOS,
    questDevice,
    install,
  };
}
