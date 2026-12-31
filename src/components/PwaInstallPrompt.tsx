import { useEffect, useState } from 'react';
import { Download, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const DISMISS_KEY = 'pecah-warna-pwa-prompt-dismissed-at';
const DISMISS_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/** Polite, dismissible "install app" prompt (shown at most once per 30 days). */
export function PwaInstallPrompt() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const dismissedAt = Number(window.localStorage.getItem(DISMISS_KEY) ?? 0);
    if (dismissedAt && Date.now() - dismissedAt < DISMISS_TTL_MS) return;

    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (isStandalone) return;

    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
      // Small delay so the prompt does not fight the first paint.
      window.setTimeout(() => setVisible(true), 4000);
    };
    const onInstalled = () => {
      setVisible(false);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (!visible || !deferredPrompt) return null;

  const dismiss = () => {
    try {
      window.localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      // Ignore storage failures; the prompt simply stays dismissible.
    }
    setVisible(false);
  };

  const install = async () => {
    try {
      await deferredPrompt.prompt();
      await deferredPrompt.userChoice;
    } catch {
      // The browser may refuse if shown too soon; keep the prompt hidden.
    }
    setVisible(false);
    setDeferredPrompt(null);
  };

  return (
    <div className="pwa-install-prompt" role="dialog" aria-label="Instal aplikasi PecahWarna">
      <div className="pwa-install-copy">
        <strong>Instal PecahWarna</strong>
        <span>Buka lebih cepat dan tetap bisa dibuka saat offline.</span>
      </div>
      <button type="button" className="btn btn-primary btn-sm" onClick={() => void install()}>
        <Download size={14} />
        Instal
      </button>
      <button
        type="button"
        className="btn btn-ghost btn-sm pwa-install-dismiss"
        aria-label="Tutup tawaran instalasi"
        onClick={dismiss}
      >
        <X size={14} />
      </button>
    </div>
  );
}
