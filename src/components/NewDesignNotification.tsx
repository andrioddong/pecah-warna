import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { getDesignDisplayName } from '../lib/designLabels';
import type { DesignRecord } from '../types';

interface NewDesignNotificationProps {
  /** Designs inserted by the admin after this session opened the app. */
  newDesigns: DesignRecord[];
  /** Called when the user clicks a thumbnail to open that design. */
  onOpenDesign: (design: DesignRecord) => void;
  /** Called when the banner is dismissed (X button, swipe, or timeout). */
  onDismiss: () => void;
}

const AUTO_DISMISS_MS = 15_000;
/** Horizontal drag distance (px) beyond which releasing dismisses the banner. */
const SWIPE_DISMISS_THRESHOLD = 72;
/** Single row of at most 4 columns; extras beyond the first 3 fold into a "+N" tile. */
const MAX_COLUMNS = 4;

/** Preview image URL for a design, if one is available. */
function designPreviewUrl(design: DesignRecord): string | undefined {
  return design.previewUrl ?? design.previewFallbackUrl;
}

interface SwipeState {
  pointerId: number;
  startX: number;
  startY: number;
  moved: boolean;
}

/**
 * Compact in-app banner for freshly uploaded designs: a single row of up
 * to 4 thumbnail tiles (newest first) with only a short heading line of
 * text. Tapping a tile opens that design. Dismiss with the X button, by
 * swiping the banner sideways, or automatically after a timeout. The
 * accompanying browser Notification is handled in App.
 */
export function NewDesignNotification({
  newDesigns,
  onOpenDesign,
  onDismiss,
}: NewDesignNotificationProps) {
  const [visible, setVisible] = useState(false);
  const [dragX, setDragX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const dismissTimer = useRef<number | null>(null);
  const swipeRef = useRef<SwipeState | null>(null);
  const suppressClickRef = useRef(false);

  useEffect(() => {
    if (newDesigns.length === 0) {
      setVisible(false);
      setDragX(0);
      setIsDragging(false);
      return;
    }
    setVisible(true);
    setDragX(0);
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

  const dismiss = () => {
    setVisible(false);
    setDragX(0);
    onDismiss();
  };

  const open = (design: DesignRecord) => {
    // A swipe that ends over a tile should dismiss, not open the design.
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    setVisible(false);
    onOpenDesign(design);
    onDismiss();
  };

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    swipeRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      moved: false,
    };
    suppressClickRef.current = false;
  };

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const swipe = swipeRef.current;
    if (!swipe || event.pointerId !== swipe.pointerId) return;
    const dx = event.clientX - swipe.startX;
    const dy = event.clientY - swipe.startY;
    if (!swipe.moved && Math.abs(dx) > 6 && Math.abs(dx) > Math.abs(dy)) {
      swipe.moved = true;
      setIsDragging(true);
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        // Pointer capture is a progressive enhancement for swiping.
      }
    }
    if (swipe.moved) {
      suppressClickRef.current = true;
      setDragX(dx);
    }
  };

  const endSwipe = (event: React.PointerEvent<HTMLDivElement>) => {
    const swipe = swipeRef.current;
    if (!swipe || event.pointerId !== swipe.pointerId) return;
    swipeRef.current = null;
    setIsDragging(false);
    if (swipe.moved && Math.abs(dragX) >= SWIPE_DISMISS_THRESHOLD) {
      dismiss();
    } else {
      setDragX(0);
    }
    // Keep suppressClickRef set briefly so the click that follows a swipe
    // release does not open a design; cleared on the next pointerdown.
    if (swipe.moved) {
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 250);
    }
  };

  // Newest first, single row of at most MAX_COLUMNS: when there are more
  // designs than columns, the 4th tile becomes a "+N" summary.
  const ordered = [...newDesigns].reverse();
  const hasMore = ordered.length > MAX_COLUMNS;
  const tiles = hasMore ? ordered.slice(0, MAX_COLUMNS - 1) : ordered;
  const hiddenCount = hasMore ? ordered.length - tiles.length : 0;
  const heading =
    newDesigns.length > 1 ? `${newDesigns.length} desain baru` : 'Desain baru';

  return (
    <div
      className={`new-design-notification ${isDragging ? 'is-dragging' : ''}`}
      role="status"
      aria-live="polite"
      style={{
        transform: `translateX(calc(-50% + ${dragX}px))`,
        opacity: dragX === 0 ? undefined : Math.max(0.35, 1 - Math.abs(dragX) / 320),
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endSwipe}
      onPointerCancel={endSwipe}
    >
      <div className="new-design-notification-head">
        <span className="new-design-notification-heading">{heading}</span>
        <button
          type="button"
          className="btn btn-ghost btn-sm new-design-notification-dismiss"
          aria-label="Tutup notifikasi desain baru"
          onClick={dismiss}
        >
          <X size={15} aria-hidden="true" />
        </button>
      </div>

      <div className="new-design-notification-grid">
        {tiles.map((design) => {
          const previewUrl = designPreviewUrl(design);
          const name = getDesignDisplayName(design);
          return (
            <button
              key={design.id}
              type="button"
              className="new-design-notification-tile"
              onClick={() => open(design)}
              aria-label={`Buka desain baru ${name}`}
              title={name}
            >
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
                  {name.slice(0, 1).toUpperCase()}
                </span>
              )}
              <span className="new-design-notification-tile-label">{name}</span>
            </button>
          );
        })}
        {hiddenCount > 0 && (
          <span className="new-design-notification-tile new-design-notification-more" aria-hidden="true">
            +{hiddenCount}
          </span>
        )}
      </div>
    </div>
  );
}
