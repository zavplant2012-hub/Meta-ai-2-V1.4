import { useEffect, useState } from 'react';
import { Download, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { Meta2Avatar } from './Meta2Avatar';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isNativeShell, isIOS, questDevice, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  useEffect(() => {
    if (!showGuide) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowGuide(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showGuide]);

  // Inside Android APK / WebView or standalone installed app, never show browser install chrome.
  if (isInstalled || isNativeShell) {
    return null;
  }

  if (!isInstallable && !isIOS && !questDevice) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (!accepted && (questDevice || isIOS)) {
        setShowGuide(true);
      }
      return;
    }
    setShowGuide(true);
  };

  const buttonLabel = questDevice ? 'Add to Quest' : isInstallable ? 'Install App' : 'Install';

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        aria-label={buttonLabel}
        className="min-h-[40px] px-2.5 sm:px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
      >
        <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span className="sm:hidden">{questDevice ? 'Quest' : 'Install'}</span>
        <span className="hidden sm:inline">{buttonLabel}</span>
      </button>

      {showGuide ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="install-app-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-[2px] p-4"
        >
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-xl text-slate-900 dark:text-slate-100">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <Meta2Avatar size="md" />
                <div>
                  <h2 id="install-app-title" className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
                    {questDevice
                      ? `Install Meta Ai 2 on ${questDevice}`
                      : isIOS
                        ? 'Install Meta Ai 2 on iPhone / iPad'
                        : 'Install Meta Ai 2 App'}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {questDevice
                      ? 'Launch Meta Ai 2 as its own 2D window in Horizon OS'
                      : 'Add Meta Ai 2 to your home screen for standalone app mode'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close install instructions"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-indigo-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-5 space-y-3 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
              {questDevice ? (
                <ol className="list-decimal pl-5 space-y-2">
                  <li>
                    Open the <strong>Install</strong> button or <strong>⋮ menu</strong> on your{' '}
                    <strong>{questDevice}</strong> and choose <strong>Add to App Library</strong>.
                  </li>
                  <li>
                    Launch Meta Ai 2 anytime from your <strong>Quest App Library</strong> and pin the
                    window in Passthrough!
                  </li>
                </ol>
              ) : (
                <ol className="list-decimal pl-5 space-y-2">
                  <li>
                    Tap the <strong>Share</strong> button in your browser toolbar.
                  </li>
                  <li>
                    Scroll down and tap <strong>Add to Home Screen</strong>.
                  </li>
                </ol>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-6 w-full min-h-[44px] py-2.5 px-4 rounded-xl meta-accent-btn text-sm font-medium transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
            >
              Got it
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}
