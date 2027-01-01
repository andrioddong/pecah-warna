import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { getDesignDisplayName } from '../lib/designLabels';
import type { DesignRecord } from '../types';

interface NewDesignNotificationProps {
  /** Designs inserted by the admin after this session opened the app. */
  newDesigns: DesignRecord[];
  /** Called when the user clicks a notification to open that design. */
  onOpenDesign: (design: DesignRecord) => void;
  /** Called when the banner is dismissed (X button or timeout). */
  onDismiss: () => void;
}

const AUTO_DISMISS_MS = 12_000;

/** Small preview image URL for a design, if one is available. */
function designPreviewUrl(design: DesignRecord): string | undefined {
  return design.previewUrl ?? design.previewFallbackUrl;
}

/**
 * In-app banner for freshly uploaded designs. It is always rendered (phones
 * and desktops) while the app is open; the accompanying browser Notification
 * is handled in App. Shows a small thumbnail preview of the newest design;
 * clicking the banner opens the design in the editor.
 */
export function NewDesignNotification({
  newDesigns,
  onOpenDesign,
  onDismiss,
}: NewDesignNotificationProps) {
  const [visible, setVisible] = useState(false);
  const dismissTimer = useRef<number | null>(null);

  useEffect(() => {
    if (newDesigns.length === 0) {
      setVisible(false);
      return;
    }
    setVisible(true);
    if (dismissTimer.current) window.clearTimeout(dismissTimer.current);
    dismissTimer.current = window.setTimeout(() => {
      setVisible(false);
      onDismiss();
    }, AUTO_DISMISS_MS);
    return () => {
      if (dismissTimer.current) window.clearTimeout(dismissTimer.current);
    };
  }, [newDesigns, onDismiss]);

  if (!visible || newDesigns.length === 0) return null;

  const latest = newDesigns[newDesigns.length - 1];
  const extra = newDesigns.length - 1;
  const title =
    extra > 0
      ? `${newDesigns.length} desain baru ditambahkan`
      : 'Desain baru ditambahkan';
  const body =
    extra > 0
      ? `Terbaru: ${getDesignDisplayName(latest)}`
      : getDesignDisplayName(latest);

  const open = () => {
    setVisible(false);
    onOpenDesign(latest);
    onDismiss();
  };

  const previewUrl = designPreviewUrl(latest);

  return (
    <div className="new-design-notification" role="status" aria-live="polite">
      <button
        type="button"
        className="new-design-notification-main"
        onClick={open}
        aria-label={`${title}: ${body}. Ketuk untuk membuka.`}
      >
        <span className="new-design-notification-thumb" aria-hidden="true">
          {previewUrl ? (
            <img
              src={previewUrl}
              alt=""
              loading="lazy"
              decoding="async"
              onError={(event) => {
                event.currentTarget.style.visibility = 'hidden';
              }}
            />
          ) : (
            <span className="new-design-notification-thumb-fallback">
              {getDesignDisplayName(latest).slice(0, 1).toUpperCase()}
            </span>
          )}
        </span>
        <span className="new-design-notification-copy">
          <strong>{title}</strong>
          <span>{body}</span>
        </span>
      </button>
      <button
        type="button"
        className="btn btn-ghost btn-sm new-design-notification-dismiss"
        aria-label="Tutup notifikasi desain baru"
        onClick={() => {
          setVisible(false);
          onDismiss();
        }}
      >
        <X size={15} aria-hidden="true" />
      </button>
    </div>
  );
}
