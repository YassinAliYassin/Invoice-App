import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';

const DISMISS_KEY = 'ziminvoice_install_dismissed';

function isStandalone(): boolean {
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return window.matchMedia('(display-mode: standalone)').matches || nav.standalone === true;
}

function isIos(): boolean {
  return /iphone|ipad|ipod/i.test(window.navigator.userAgent);
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export const InstallBanner: React.FC = () => {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [visible, setVisible] = useState(false);
  const [iosHint, setIosHint] = useState(false);

  useEffect(() => {
    if (isStandalone()) return;
    try {
      if (localStorage.getItem(DISMISS_KEY) === '1') return;
    } catch {
      /* private mode still gets the banner */
    }

    const onPrompt = (event: Event) => {
      event.preventDefault();
      setDeferred(event as BeforeInstallPromptEvent);
      setVisible(true);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);

    if (isIos() && window.matchMedia('(max-width: 720px)').matches) {
      setIosHint(true);
      setVisible(true);
    }

    return () => window.removeEventListener('beforeinstallprompt', onPrompt);
  }, []);

  if (!visible) return null;

  const dismiss = () => {
    setVisible(false);
    try {
      localStorage.setItem(DISMISS_KEY, '1');
    } catch {
      /* ignore */
    }
  };

  const install = async () => {
    if (!deferred) return;
    await deferred.prompt();
    await deferred.userChoice.catch(() => undefined);
    setDeferred(null);
    dismiss();
  };

  return (
    <div className="install-banner">
      <div className="min-w-0">
        <p className="m-0 text-sm font-bold text-[#10243a]">Use ZimInvoice as an app</p>
        <p className="m-0 mt-0.5 text-[11px] leading-snug text-[#718096]">
          {iosHint && !deferred
            ? 'On iPhone, tap Share, then Add to Home Screen.'
            : 'Add it to your home screen for a full-screen billing app.'}
        </p>
      </div>
      <div className="flex items-center gap-1 shrink-0">
        {deferred && (
          <button type="button" className="btn-primary !min-h-10 !px-3" onClick={() => void install()}>
            Install
          </button>
        )}
        <button
          type="button"
          onClick={dismiss}
          aria-label="Dismiss install tip"
          className="min-h-10 min-w-10 grid place-items-center text-[#718096] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
