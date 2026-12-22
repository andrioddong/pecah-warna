import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent,
} from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Crosshair,
  Lock,
  Maximize2,
  Minus,
  Plus,
  RotateCcw,
  Undo2,
  Unlock,
} from 'lucide-react';
import {
  computeArtboardBounds,
  getClosestCrossPairAxis,
  getCrossStrokeForBg,
  inferDirectionForPoint,
  reflectCrossPoint,
  renderCrossMarkSvg,
} from '../lib/crossMarks';
import {
  cropSvgToBounds,
  prepareSvgForInlinePreview,
  svgStringToDataUrl,
} from '../lib/svgProcessor';
import type {
  CrossConfig,
  CrossPairAxis,
  CrossPoint,
  CrossPreset,
  DesignRecord,
} from '../types';

const SHIRT_SWATCHES = ['#FFFFFF', '#171717', '#1E3A5F', '#6D1A22', '#1D3A2A', '#E9DFC9'];
const MAX_CROSS_HISTORY = 30;
const MM_PER_PT = 25.4 / 72;
const MIN_STROKE_MM = 0.15;
const MAX_STROKE_MM = 1.0;

function isValidCrossSize(raw: string) {
  if (raw.trim() === '') return false;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0.5 || value > 2.2) return false;
  return Math.abs((value - 0.5) / 0.1 - Math.round((value - 0.5) / 0.1)) < 1e-7;
}

function isValidPrintDimension(raw: string) {
  if (raw.trim() === '') return false;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 1 && value <= 120;
}

function isValidStrokePt(raw: string) {
  if (raw.trim() === '') return false;
  const value = Number(raw);
  if (!Number.isFinite(value)) return false;
  if (Math.abs(value * 100 - Math.round(value * 100)) >= 1e-7) return false;
  const strokeMm = value * MM_PER_PT;
  return strokeMm >= MIN_STROKE_MM && strokeMm <= MAX_STROKE_MM;
}

function CrossSizeField({
  sizeCm,
  onChange,
}: {
  sizeCm: number;
  onChange: (sizeCm: number) => void;
}) {
  const [draft, setDraft] = useState(sizeCm.toFixed(1));

  return (
    <div className="slider-row">
      <label className="field-label" htmlFor="cross-size-cm">
        Ukuran Cross
      </label>
      <div className="input-unit-wrap">
        <input
          id="cross-size-cm"
          type="number"
          min="0.5"
          max="2.2"
          step="0.1"
          className="input"
          value={draft}
          aria-invalid={!isValidCrossSize(draft)}
          aria-describedby={!isValidCrossSize(draft) ? 'cross-size-error' : undefined}
          onChange={(e) => {
            const raw = e.target.value;
            setDraft(raw);
            if (!isValidCrossSize(raw)) return;
            onChange(Number(Number(raw).toFixed(1)));
          }}
        />
        <span className="input-unit">cm</span>
      </div>
      {!isValidCrossSize(draft) && (
        <p id="cross-size-error" className="field-error">
          Masukkan ukuran 0,5–2,2 cm dengan kelipatan 0,1 cm.
        </p>
      )}
    </div>
  );
}

function CrossStrokeField({
  strokeMm,
  onChange,
}: {
  strokeMm: number;
  onChange: (strokeMm: number) => void;
}) {
  const [draft, setDraft] = useState((strokeMm / MM_PER_PT).toFixed(2));

  return (
    <div className="slider-row">
      <label className="field-label" htmlFor="cross-stroke-pt">
        Tebal Garis Cross
      </label>
      <div className="input-unit-wrap">
        <input
          id="cross-stroke-pt"
          type="number"
          min="0.43"
          max="2.83"
          step="0.01"
          className="input"
          value={draft}
          aria-invalid={!isValidStrokePt(draft)}
          aria-describedby={!isValidStrokePt(draft) ? 'cross-stroke-error' : undefined}
          onChange={(e) => {
            const raw = e.target.value;
            setDraft(raw);
            if (!isValidStrokePt(raw)) return;
            onChange(Number((Number(raw) * MM_PER_PT).toFixed(6)));
          }}
        />
        <span className="input-unit">pt</span>
      </div>
      {!isValidStrokePt(draft) && (
        <p id="cross-stroke-error" className="field-error">
          Masukkan tebal garis 0,43–2,83 pt.
        </p>
      )}
    </div>
  );
}

interface CrossStateSnapshot {
  preset: CrossPreset;
  customMode: CrossConfig['customMode'];
  points: CrossPoint[];
  selectedPointId: string | null;
  focusedPointId: string | null;
}

interface CrossHistoryEntry {
  before: CrossStateSnapshot;
  action: 'place' | 'move' | 'mode' | 'delete';
  restoreFocusId?: string;
  deletedPointCount?: number;
}

interface ConfigureViewProps {
  design: DesignRecord;
  viewBox: { x: number; y: number; width: number; height: number };
  designWidthCm: number;
  designHeightCm: number;
  lockRatio: boolean;
  crossConfig: CrossConfig;
  shirtBgColor: string;
  onChangeSize: (widthCm: number, heightCm: number) => void;
  onToggleLockRatio: () => void;
  onChangeCrossConfig: (next: CrossConfig) => void;
  onChangeShirtBg: (hex: string) => void;
  onBackToGallery: () => void;
  onProcess: () => void;
}

export function ConfigureView({
  design,
  viewBox,
  designWidthCm,
  designHeightCm,
  lockRatio,
  crossConfig,
  shirtBgColor,
  onChangeSize,
  onToggleLockRatio,
  onChangeCrossConfig,
  onChangeShirtBg,
  onBackToGallery,
  onProcess,
}: ConfigureViewProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const [widthDraft, setWidthDraft] = useState(String(designWidthCm));
  const [heightDraft, setHeightDraft] = useState(String(designHeightCm));
  const [dimensionError, setDimensionError] = useState('');
  const [zoom, setZoom] = useState(100);
  const zoomRef = useRef(100);
  const [previewTool, setPreviewTool] = useState<'crosshair' | 'hand'>('crosshair');
  const previewToolRef = useRef<'crosshair' | 'hand'>('crosshair');
  const [isPanning, setIsPanning] = useState(false);
  const [viewportSize, setViewportSize] = useState({ width: 0, height: 0 });
  const pendingZoomAnchorRef = useRef<{
    clientX: number;
    clientY: number;
    xRatio: number;
    yRatio: number;
  } | null>(null);
  const touchPointersRef = useRef(new Map<number, { x: number; y: number }>());
  const pinchRef = useRef<{ startDistance: number; startZoom: number } | null>(null);
  const pendingTouchPlacementRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
  } | null>(null);
  const panRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    scrollLeft: number;
    scrollTop: number;
  } | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [selectedPointId, setSelectedPointId] = useState<string | null>(null);
  const [focusedPointId, setFocusedPointId] = useState<string | null>(null);
  const [keyboardPlacement, setKeyboardPlacement] = useState(() => ({
    xCm: designWidthCm / 2,
    yCm: designHeightCm / 2,
  }));
  const [keyboardPlacementActive, setKeyboardPlacementActive] = useState(false);
  const [alignmentGuides, setAlignmentGuides] = useState<{
    x?: number;
    y?: number;
  }>({});
  const [liveAnnouncement, setLiveAnnouncement] = useState('');
  const historyRef = useRef<CrossHistoryEntry[]>([]);
  const [undoCount, setUndoCount] = useState(0);
  const dragRef = useRef<{
    before: CrossStateSnapshot;
    pointerId: number;
    captureElement: SVGGElement;
  } | null>(null);
  const aspectRatio = viewBox.width / viewBox.height;

  useEffect(() => {
    const needsCustomPreset = crossConfig.preset !== 'custom';
    if (crossConfig.shape === 'crosshair' && !needsCustomPreset) return;
    onChangeCrossConfig({
      ...crossConfig,
      shape: 'crosshair',
      preset: 'custom',
      ...(needsCustomPreset ? { customMode: 'mirror' as const, points: [] } : {}),
    });
  }, [crossConfig, onChangeCrossConfig]);

  // Keep the custom canvas viewBox independent of cross positions so dragging marks
  // never zooms or shifts the artwork preview.
  const canvasPadding = Math.max(4, crossConfig.sizeCm / 2 + 1.2);
  const bounds = useMemo(
    () =>
      crossConfig.preset === 'custom'
        ? {
            minX: -canvasPadding,
            minY: -canvasPadding,
            maxX: designWidthCm + canvasPadding,
            maxY: designHeightCm + canvasPadding,
            widthCm: designWidthCm + canvasPadding * 2,
            heightCm: designHeightCm + canvasPadding * 2,
          }
        : computeArtboardBounds(designWidthCm, designHeightCm, crossConfig, canvasPadding),
    [designWidthCm, designHeightCm, crossConfig, canvasPadding],
  );
  const previewAspectRatio = bounds.widthCm / bounds.heightCm;
  const previewWidth = viewportSize.width || 540;
  const previewHeight = viewportSize.height || 400;
  const fitWidth = Math.max(
    1,
    Math.min(previewWidth, previewHeight * previewAspectRatio),
  );
  const fitHeight = fitWidth / previewAspectRatio;
  const renderedWidth = fitWidth * (zoom / 100);
  const renderedHeight = fitHeight * (zoom / 100);
  const panMarginX =
    zoom > 100 ? (previewWidth - fitWidth) / 2 : zoom < 100 ? (fitWidth - renderedWidth) / 2 : 0;
  const panMarginY =
    zoom > 100 ? (previewHeight - fitHeight) / 2 : zoom < 100 ? (fitHeight - renderedHeight) / 2 : 0;
  const workspaceWidth = Math.max(previewWidth, renderedWidth) + panMarginX * 2;
  const workspaceHeight = Math.max(previewHeight, renderedHeight) + panMarginY * 2;

  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const updateSize = () => {
      const style = window.getComputedStyle(viewport);
      const nextSize = {
        width:
          viewport.offsetWidth -
          Number.parseFloat(style.borderLeftWidth) -
          Number.parseFloat(style.borderRightWidth) -
          Number.parseFloat(style.paddingLeft) -
          Number.parseFloat(style.paddingRight),
        height:
          viewport.offsetHeight -
          Number.parseFloat(style.borderTopWidth) -
          Number.parseFloat(style.borderBottomWidth) -
          Number.parseFloat(style.paddingTop) -
          Number.parseFloat(style.paddingBottom),
      };
      setViewportSize((current) =>
        current.width === nextSize.width && current.height === nextSize.height ? current : nextSize,
      );
    };
    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(viewport);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    const anchor = pendingZoomAnchorRef.current;
    const viewport = viewportRef.current;
    const sheet = sheetRef.current;
    if (!anchor || !viewport || !sheet) return;
    const viewportRect = viewport.getBoundingClientRect();
    const sheetRect = sheet.getBoundingClientRect();
    const contentLeft =
      sheetRect.left - viewportRect.left - viewport.clientLeft + viewport.scrollLeft;
    const contentTop =
      sheetRect.top - viewportRect.top - viewport.clientTop + viewport.scrollTop;
    viewport.scrollLeft =
      contentLeft + anchor.xRatio * sheetRect.width -
      (anchor.clientX - viewportRect.left - viewport.clientLeft);
    viewport.scrollTop =
      contentTop + anchor.yRatio * sheetRect.height -
      (anchor.clientY - viewportRect.top - viewport.clientTop);
    pendingZoomAnchorRef.current = null;
  }, [zoom, renderedWidth, renderedHeight]);

  const setZoomAroundPoint = (nextZoom: number, clientX?: number, clientY?: number) => {
    const next = Math.max(50, Math.min(300, Math.round(nextZoom)));
    if (next === zoomRef.current) return;
    if (next === 100) {
      pendingZoomAnchorRef.current = null;
      zoomRef.current = 100;
      setZoom(100);
      viewportRef.current?.scrollTo({ left: 0, top: 0 });
      return;
    }
    const viewport = viewportRef.current;
    const sheet = sheetRef.current;
    if (viewport && sheet) {
      const viewportRect = viewport.getBoundingClientRect();
      const sheetRect = sheet.getBoundingClientRect();
      const anchorX = clientX ?? viewportRect.left + viewport.clientLeft + viewport.clientWidth / 2;
      const anchorY = clientY ?? viewportRect.top + viewport.clientTop + viewport.clientHeight / 2;
      pendingZoomAnchorRef.current = {
        clientX: anchorX,
        clientY: anchorY,
        xRatio: Math.max(0, Math.min(1, (anchorX - sheetRect.left) / sheetRect.width)),
        yRatio: Math.max(0, Math.min(1, (anchorY - sheetRect.top) / sheetRect.height)),
      };
    }
    zoomRef.current = next;
    setZoom(next);
  };

  const resetPreviewZoom = () => {
    pendingZoomAnchorRef.current = null;
    zoomRef.current = 100;
    setZoom(100);
    viewportRef.current?.scrollTo({ left: 0, top: 0 });
  };

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const handleWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey || e.deltaY === 0) return;
      e.preventDefault();
      setZoomAroundPoint(zoomRef.current + (e.deltaY < 0 ? 25 : -25), e.clientX, e.clientY);
    };
    viewport.addEventListener('wheel', handleWheel, { passive: false });
    return () => viewport.removeEventListener('wheel', handleWheel);
  }, []);

  const handlePreviewPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'touch') return;
    const touches = touchPointersRef.current;
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touches.size >= 2 && !dragRef.current) {
      pendingTouchPlacementRef.current = null;
      panRef.current = null;
      setIsPanning(false);
      const [first, second] = Array.from(touches.values());
      pinchRef.current = {
        startDistance: Math.max(1, Math.hypot(second.x - first.x, second.y - first.y)),
        startZoom: zoomRef.current,
      };
    }
  };

  const handlePreviewPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') {
      const touches = touchPointersRef.current;
      if (touches.has(e.pointerId)) touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touches.size >= 2 && pinchRef.current && !dragRef.current) {
        const [first, second] = Array.from(touches.values());
        const midpointX = (first.x + second.x) / 2;
        const midpointY = (first.y + second.y) / 2;
        const distance = Math.hypot(second.x - first.x, second.y - first.y);
        setZoomAroundPoint(
          pinchRef.current.startZoom * (distance / pinchRef.current.startDistance),
          midpointX,
          midpointY,
        );
      }
      const pendingPlacement = pendingTouchPlacementRef.current;
      if (
        zoomRef.current > 100 &&
        previewToolRef.current === 'crosshair' &&
        pendingPlacement?.pointerId === e.pointerId &&
        Math.hypot(e.clientX - pendingPlacement.startX, e.clientY - pendingPlacement.startY) >= 8
      ) {
        const viewport = viewportRef.current;
        pendingTouchPlacementRef.current = null;
        if (viewport) {
          panRef.current = {
            pointerId: e.pointerId,
            startX: pendingPlacement.startX,
            startY: pendingPlacement.startY,
            scrollLeft: viewport.scrollLeft,
            scrollTop: viewport.scrollTop,
          };
          setIsPanning(true);
        }
      }
    }

    const pan = touchPointersRef.current.size >= 2 ? null : panRef.current;
    if (pan?.pointerId === e.pointerId) {
      const viewport = viewportRef.current;
      if (!viewport) return;
      viewport.scrollLeft = pan.scrollLeft - (e.clientX - pan.startX);
      viewport.scrollTop = pan.scrollTop - (e.clientY - pan.startY);
    }
  };

  const handlePreviewPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    const pendingPlacement = pendingTouchPlacementRef.current;
    if (pendingPlacement?.pointerId === e.pointerId) {
      pendingTouchPlacementRef.current = null;
      if (
        previewToolRef.current === 'crosshair' &&
        !pinchRef.current &&
        Math.hypot(e.clientX - pendingPlacement.startX, e.clientY - pendingPlacement.startY) < 8
      ) {
        const pos = clientToSvgCm(e.clientX, e.clientY);
        if (pos) placeCustomPoint(pos);
      }
    }
    if (panRef.current?.pointerId === e.pointerId) {
      panRef.current = null;
      setIsPanning(false);
    }
    if (e.pointerType === 'touch') {
      touchPointersRef.current.delete(e.pointerId);
      if (touchPointersRef.current.size === 0) pinchRef.current = null;
    }
  };

  const handlePreviewPointerCancel = () => {
    pendingTouchPlacementRef.current = null;
    panRef.current = null;
    setIsPanning(false);
    pinchRef.current = null;
    touchPointersRef.current.clear();
  };

  // Actual tight export bounds (without extra custom workspace padding)
  const exportBounds = useMemo(
    () => computeArtboardBounds(designWidthCm, designHeightCm, crossConfig, 0.25),
    [designWidthCm, designHeightCm, crossConfig],
  );

  const crossColor = getCrossStrokeForBg(shirtBgColor);
  const guideStroke = crossColor === '#FFFFFF' ? 'rgba(255,255,255,0.28)' : 'rgba(22,22,20,0.2)';

  const captureCrossState = (selectionId = selectedPointId): CrossStateSnapshot => ({
    preset: crossConfig.preset,
    customMode: crossConfig.customMode,
    points: crossConfig.points.map((point) => ({ ...point })),
    selectedPointId: selectionId,
    focusedPointId,
  });

  const sameCrossState = (a: CrossStateSnapshot, b: CrossStateSnapshot) =>
    a.preset === b.preset &&
    a.customMode === b.customMode &&
    JSON.stringify(a.points) === JSON.stringify(b.points);

  const recordCrossAction = (
    before: CrossStateSnapshot,
    action: CrossHistoryEntry['action'],
    restoreFocusId?: string,
    deletedPointCount?: number,
  ) => {
    historyRef.current = [
      ...historyRef.current,
      {
        before,
        action,
        ...(restoreFocusId ? { restoreFocusId } : {}),
        ...(deletedPointCount ? { deletedPointCount } : {}),
      },
    ].slice(-MAX_CROSS_HISTORY);
    setUndoCount(historyRef.current.length);
  };

  const clearCrossHistory = () => {
    historyRef.current = [];
    setUndoCount(0);
  };

  const announceCrossAction = (message: string) => {
    setLiveAnnouncement('');
    requestAnimationFrame(() => setLiveAnnouncement(message));
  };

  const focusCrossPoint = (id: string | null) => {
    requestAnimationFrame(() => {
      if (!id) {
        svgRef.current?.focus();
        return;
      }
      const pointElement = Array.from(
        svgRef.current?.querySelectorAll<SVGGElement>('[data-cross-point-id]') ?? [],
      ).find((element) => element.getAttribute('data-cross-point-id') === id);
      (pointElement ?? svgRef.current)?.focus();
    });
  };

  const undoCrossAction = () => {
    const entry = historyRef.current.pop();
    if (!entry) return;
    setUndoCount(historyRef.current.length);
    onChangeCrossConfig({
      ...crossConfig,
      shape: 'crosshair',
      preset: entry.before.preset,
      customMode: entry.before.customMode,
      points: entry.before.points.map((point) => ({ ...point })),
    });
    const restoredId =
      entry.restoreFocusId && entry.before.points.some((point) => point.id === entry.restoreFocusId)
        ? entry.restoreFocusId
        : entry.before.selectedPointId &&
            entry.before.points.some((point) => point.id === entry.before.selectedPointId)
          ? entry.before.selectedPointId
          : null;
    setSelectedPointId(restoredId);
    setFocusedPointId(null);
    if (entry.action === 'delete') {
      focusCrossPoint(restoredId);
      announceCrossAction(
        entry.deletedPointCount && entry.deletedPointCount > 1
          ? 'Pasangan cross dipulihkan.'
          : 'Cross dipulihkan.',
      );
    } else if (entry.action === 'place') {
      announceCrossAction('Penempatan cross dibatalkan.');
    } else if (entry.action === 'mode') {
      announceCrossAction('Mode pasangan cross dipulihkan.');
    } else {
      announceCrossAction('Posisi cross dipulihkan.');
    }
  };

  const handleUndoShortcut = (e: KeyboardEvent<Element>) => {
    if (
      crossConfig.preset !== 'custom' ||
      !(e.ctrlKey || e.metaKey) ||
      e.shiftKey ||
      e.altKey ||
      e.key.toLowerCase() !== 'z'
    ) {
      return;
    }
    const target = e.target;
    if (
      target instanceof Element &&
      target.closest('input, textarea, select, [contenteditable="true"]')
    ) {
      return;
    }
    if (historyRef.current.length === 0) return;
    e.preventDefault();
    undoCrossAction();
  };

  const handleWidthInput = (raw: string) => {
    setWidthDraft(raw);
    if (!isValidPrintDimension(raw)) {
      setDimensionError('Lebar dan tinggi harus antara 1 dan 120 cm.');
      return;
    }
    const width = Number(Number(raw).toFixed(2));
    const nextHeight = lockRatio ? Number((width / aspectRatio).toFixed(2)) : designHeightCm;
    if (!isValidPrintDimension(String(nextHeight))) {
      setDimensionError('Ukuran hasil rasio harus tetap antara 1 dan 120 cm.');
      return;
    }
    setDimensionError('');
    setHeightDraft(String(nextHeight));
    onChangeSize(width, nextHeight);
  };

  const handleHeightInput = (raw: string) => {
    setHeightDraft(raw);
    if (!isValidPrintDimension(raw)) {
      setDimensionError('Lebar dan tinggi harus antara 1 dan 120 cm.');
      return;
    }
    const height = Number(Number(raw).toFixed(2));
    const nextWidth = lockRatio ? Number((height * aspectRatio).toFixed(2)) : designWidthCm;
    if (!isValidPrintDimension(String(nextWidth))) {
      setDimensionError('Ukuran hasil rasio harus tetap antara 1 dan 120 cm.');
      return;
    }
    setDimensionError('');
    setWidthDraft(String(nextWidth));
    onChangeSize(nextWidth, height);
  };

  const clientToSvgCm = (clientX: number, clientY: number) => {
    const svgEl = svgRef.current;
    if (!svgEl) return null;
    const ctm = svgEl.getScreenCTM();
    if (!ctm) return null;
    const pt = svgEl.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    const res = pt.matrixTransform(ctm.inverse());
    return {
      xCm: Number(res.x.toFixed(2)),
      yCm: Number(res.y.toFixed(2)),
    };
  };

  const alignPointToGuides = (
    pos: { xCm: number; yCm: number },
    excludeIds: Set<string> = new Set(),
  ) => {
    const thresholdCm = 0.25;
    let nearestX: number | undefined;
    let nearestY: number | undefined;
    let deltaX = thresholdCm;
    let deltaY = thresholdCm;

    crossConfig.points.forEach((point) => {
      if (excludeIds.has(point.id)) return;
      const xDistance = Math.abs(pos.xCm - point.xCm);
      const yDistance = Math.abs(pos.yCm - point.yCm);
      if (xDistance < deltaX) {
        nearestX = point.xCm;
        deltaX = xDistance;
      }
      if (yDistance < deltaY) {
        nearestY = point.yCm;
        deltaY = yDistance;
      }
    });

    return {
      point: {
        ...pos,
        xCm: nearestX ?? pos.xCm,
        yCm: nearestY ?? pos.yCm,
      },
      guides: {
        x: nearestX ?? pos.xCm,
        y: nearestY ?? pos.yCm,
      },
    };
  };

  const placeCustomPoint = (pos: { xCm: number; yCm: number }) => {
    const before = captureCrossState();
    const aligned = alignPointToGuides(pos);
    const newPt: CrossPoint = {
      id: `custom-${crypto.randomUUID()}`,
      xCm: aligned.point.xCm,
      yCm: aligned.point.yCm,
      direction: inferDirectionForPoint(
        aligned.point.xCm,
        aligned.point.yCm,
        designWidthCm,
        designHeightCm,
      ),
    };
    const points = [...crossConfig.points, newPt];
    if (crossConfig.customMode === 'mirror') {
      const axis = getClosestCrossPairAxis(
        aligned.point.xCm,
        designWidthCm,
      );
      const reflected = reflectCrossPoint(newPt, axis, designWidthCm, designHeightCm);
      const isOnCenterline =
        Math.abs(reflected.xCm - newPt.xCm) < 0.01 && Math.abs(reflected.yCm - newPt.yCm) < 0.01;
      if (!isOnCenterline) {
        const pairId = `pair-${crypto.randomUUID()}`;
        const anchor = { ...newPt, pairId, pairAxis: axis, pairAnchor: true };
        const partner: CrossPoint = {
          ...newPt,
          id: `custom-${crypto.randomUUID()}`,
          ...reflected,
          direction: inferDirectionForPoint(
            reflected.xCm,
            reflected.yCm,
            designWidthCm,
            designHeightCm,
          ),
          pairId,
          pairAxis: axis,
          pairAnchor: false,
        };
        points.splice(points.length - 1, 1, anchor, partner);
        setLiveAnnouncement('Pasangan cross cermin ditambahkan.');
      } else {
        setLiveAnnouncement('Cross ditambahkan di garis tengah.');
      }
    } else {
      setLiveAnnouncement('Cross ditambahkan.');
    }
    setAlignmentGuides(aligned.guides);
    setSelectedPointId(newPt.id);
    onChangeCrossConfig({
      ...crossConfig,
      preset: 'custom',
      points,
    });
    recordCrossAction(before, 'place');
  };

  const handleCanvasPointerMove = (e: PointerEvent<SVGSVGElement>) => {
    if (
      previewToolRef.current !== 'crosshair' ||
      crossConfig.preset !== 'custom' ||
      draggingId ||
      panRef.current ||
      touchPointersRef.current.size > 1
    )
      return;
    const pos = clientToSvgCm(e.clientX, e.clientY);
    if (!pos) return;
    setAlignmentGuides(alignPointToGuides(pos).guides);
  };

  const handleCanvasPointerDown = (e: PointerEvent<SVGSVGElement>) => {
    if (previewToolRef.current === 'hand') {
      if (e.button !== 0) return;
      if (e.pointerType === 'touch' && touchPointersRef.current.size > 1) return;
      const viewport = viewportRef.current;
      if (!viewport) return;
      panRef.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        scrollLeft: viewport.scrollLeft,
        scrollTop: viewport.scrollTop,
      };
      setAlignmentGuides({});
      setIsPanning(true);
      viewport.setPointerCapture(e.pointerId);
      e.preventDefault();
      return;
    }
    if ((e.target as Element).closest('[data-cross-point="true"]')) return;
    if (zoom > 100 && e.pointerType !== 'touch' && e.button === 1) {
      const viewport = viewportRef.current;
      if (!viewport) return;
      panRef.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        scrollLeft: viewport.scrollLeft,
        scrollTop: viewport.scrollTop,
      };
      setAlignmentGuides({});
      viewport.setPointerCapture(e.pointerId);
      e.preventDefault();
      return;
    }
    if (e.button !== 0) return;
    if (e.pointerType === 'touch' && touchPointersRef.current.size > 1) return;
    if (crossConfig.preset !== 'custom') return;
    if (e.pointerType === 'touch') {
      pendingTouchPlacementRef.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
      };
      return;
    }
    const pos = clientToSvgCm(e.clientX, e.clientY);
    if (!pos) return;
    placeCustomPoint(pos);
  };

  const handleCanvasKeyDown = (e: KeyboardEvent<SVGSVGElement>) => {
    if (
      previewToolRef.current !== 'crosshair' ||
      e.defaultPrevented ||
      (e.target as Element).closest('[data-cross-point="true"]')
    )
      return;
    const increments: Record<string, [number, number]> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    };
    const movement = increments[e.key];
    if (movement) {
      e.preventDefault();
      const step = e.shiftKey ? 1 : 0.1;
      setKeyboardPlacement((current) => ({
        xCm: Number(
          Math.max(bounds.minX, Math.min(bounds.maxX, current.xCm + movement[0] * step)).toFixed(2),
        ),
        yCm: Number(
          Math.max(bounds.minY, Math.min(bounds.maxY, current.yCm + movement[1] * step)).toFixed(2),
        ),
      }));
      return;
    }
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      placeCustomPoint(keyboardPlacement);
    }
  };

  const handlePointPointerDown = (e: PointerEvent<SVGGElement>, ptId: string) => {
    if (previewToolRef.current !== 'crosshair') return;
    e.stopPropagation();
    setSelectedPointId(ptId);
    if (e.button !== 0) return;
    setDraggingId(ptId);
    dragRef.current = {
      before: captureCrossState(ptId),
      pointerId: e.pointerId,
      captureElement: e.currentTarget,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointContextMenu = (e: ReactMouseEvent<SVGGElement>, ptId: string) => {
    if (previewToolRef.current !== 'crosshair') return;
    e.preventDefault();
    e.stopPropagation();
    setSelectedPointId(ptId);
    removePoint(ptId);
  };

  const handlePointPointerMove = (e: PointerEvent<SVGGElement>) => {
    if (previewToolRef.current !== 'crosshair' || !draggingId) return;
    const pos = clientToSvgCm(e.clientX, e.clientY);
    if (!pos) return;
    const selected = crossConfig.points.find((point) => point.id === draggingId);
    const excludedIds = new Set([draggingId]);
    if (selected?.pairId) {
      crossConfig.points
        .filter((point) => point.pairId === selected.pairId)
        .forEach((point) => excludedIds.add(point.id));
    }
    const aligned = alignPointToGuides(pos, excludedIds);
    setAlignmentGuides(aligned.guides);
    updatePointPosition(draggingId, aligned.point.xCm, aligned.point.yCm);
  };

  const finishPointDrag = (pointerId: number) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== pointerId) return;
    dragRef.current = null;
    const after = captureCrossState(drag.before.selectedPointId);
    if (!sameCrossState(drag.before, after)) {
      recordCrossAction(drag.before, 'move');
      const selected = crossConfig.points.find((point) => point.id === drag.before.selectedPointId);
      if (selected?.pairId) setLiveAnnouncement('Pasangan cross cermin dipindahkan.');
      else setLiveAnnouncement('Cross dipindahkan.');
    }
    setDraggingId(null);
    setAlignmentGuides({});
  };

  const cancelPointDrag = (pointerId: number) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== pointerId) return;
    dragRef.current = null;
    onChangeCrossConfig({
      ...crossConfig,
      preset: drag.before.preset,
      customMode: drag.before.customMode,
      points: drag.before.points.map((point) => ({ ...point })),
    });
    setSelectedPointId(drag.before.selectedPointId);
    setFocusedPointId(drag.before.focusedPointId);
    setDraggingId(null);
    setAlignmentGuides({});
  };

  const selectPreviewTool = (nextTool: 'crosshair' | 'hand') => {
    const activeDrag = dragRef.current;
    if (activeDrag) {
      finishPointDrag(activeDrag.pointerId);
      if (activeDrag.captureElement.hasPointerCapture(activeDrag.pointerId)) {
        activeDrag.captureElement.releasePointerCapture(activeDrag.pointerId);
      }
    }

    const activePan = panRef.current;
    const viewport = viewportRef.current;
    if (activePan && viewport?.hasPointerCapture(activePan.pointerId)) {
      viewport.releasePointerCapture(activePan.pointerId);
    }
    pendingTouchPlacementRef.current = null;
    panRef.current = null;
    setIsPanning(false);
    pinchRef.current = null;
    touchPointersRef.current.clear();
    setAlignmentGuides({});
    previewToolRef.current = nextTool;
    setPreviewTool(nextTool);
  };

  const removePoint = (id: string) => {
    const point = crossConfig.points.find((item) => item.id === id);
    if (!point) return;
    const before = captureCrossState(id);
    const removeIds = new Set([id]);
    if (crossConfig.customMode === 'mirror' && point?.pairId) {
      crossConfig.points
        .filter((item) => item.pairId === point.pairId)
        .forEach((item) => removeIds.add(item.id));
    }
    const pointIndex = crossConfig.points.findIndex((item) => item.id === id);
    const points = crossConfig.points.filter((pt) => !removeIds.has(pt.id));
    const nextPoint = points[Math.min(pointIndex, points.length - 1)] ?? null;
    const restoredAnchor =
      point.pairId && crossConfig.customMode === 'mirror'
        ? (crossConfig.points.find((item) => item.pairId === point.pairId && item.pairAnchor) ??
          point)
        : point;
    onChangeCrossConfig({
      ...crossConfig,
      preset: 'custom',
      points,
    });
    setSelectedPointId(nextPoint?.id ?? null);
    setFocusedPointId(null);
    setAlignmentGuides({});
    if (nextPoint) {
      focusCrossPoint(nextPoint.id);
    } else {
      setKeyboardPlacementActive(false);
    }
    recordCrossAction(before, 'delete', restoredAnchor.id, removeIds.size);
    announceCrossAction(removeIds.size > 1 ? 'Pasangan cross dihapus.' : 'Cross dihapus.');
  };

  const updatePointPosition = (id: string, xCm: number, yCm: number) => {
    if (!Number.isFinite(xCm) || !Number.isFinite(yCm)) return;
    xCm = Number(xCm.toFixed(2));
    yCm = Number(yCm.toFixed(2));
    const source = crossConfig.points.find((point) => point.id === id);
    if (!source) return;
    const points = crossConfig.points.map((point) => {
      if (point.id !== id && (!source.pairId || point.pairId !== source.pairId)) return point;
      const isSource = point.id === id;
      const next = isSource
        ? { ...point, xCm, yCm }
        : source.pairAxis
          ? {
              ...point,
              ...reflectCrossPoint(
                { ...source, xCm, yCm },
                source.pairAxis,
                designWidthCm,
                designHeightCm,
              ),
            }
          : point;
      return {
        ...next,
        ...(source.pairId ? { pairAnchor: isSource } : {}),
        direction: inferDirectionForPoint(next.xCm, next.yCm, designWidthCm, designHeightCm),
      };
    });
    onChangeCrossConfig({ ...crossConfig, preset: 'custom', points });
  };

  const getPointSide = (point: CrossPoint) => {
    const distances = [
      { side: 'kiri', distance: Math.abs(point.xCm) },
      { side: 'kanan', distance: Math.abs(designWidthCm - point.xCm) },
      { side: 'atas', distance: Math.abs(point.yCm) },
      { side: 'bawah', distance: Math.abs(designHeightCm - point.yCm) },
    ];
    return distances.reduce((nearest, current) =>
      current.distance < nearest.distance ? current : nearest,
    ).side;
  };

  const handlePointKeyDown = (e: KeyboardEvent<SVGGElement>, id: string) => {
    if (previewToolRef.current !== 'crosshair') return;
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      removePoint(id);
      return;
    }
    const increments: Record<string, [number, number]> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    };
    const movement = increments[e.key];
    if (!movement) return;
    e.preventDefault();
    const point = crossConfig.points.find((item) => item.id === id);
    if (!point) return;
    const step = e.shiftKey ? 1 : 0.1;
    recordCrossAction(captureCrossState(id), 'move');
    updatePointPosition(
      id,
      Number((point.xCm + movement[0] * step).toFixed(2)),
      Number((point.yCm + movement[1] * step).toFixed(2)),
    );
    setSelectedPointId(id);
    setLiveAnnouncement(point.pairId ? 'Pasangan cross cermin dipindahkan.' : 'Cross dipindahkan.');
  };

  const changeCustomMode = (mode: CrossConfig['customMode']) => {
    if (mode === crossConfig.customMode) return;
    const before = captureCrossState();
    let points = crossConfig.points;
    if (mode === 'manual') {
      points = points.map(
        ({ pairId: _pairId, pairAxis: _pairAxis, pairAnchor: _pairAnchor, ...point }) => point,
      );
    } else {
      const used = new Set<string>();
      const links = new Map<string, { pairId: string; axis: CrossPairAxis; anchor: boolean }>();
      points.forEach((point, index) => {
        if (point.pairId || used.has(point.id)) return;
        const axis = getClosestCrossPairAxis(point.xCm, designWidthCm);
        const reflected = reflectCrossPoint(point, axis, designWidthCm, designHeightCm);
        if (
          Math.abs(point.xCm - reflected.xCm) < 0.01 &&
          Math.abs(point.yCm - reflected.yCm) < 0.01
        )
          return;
        const partner = points.find(
          (candidate, candidateIndex) =>
            candidateIndex !== index &&
            !candidate.pairId &&
            !used.has(candidate.id) &&
            Math.abs(candidate.xCm - reflected.xCm) < 0.001 &&
            Math.abs(candidate.yCm - reflected.yCm) < 0.001,
        );
        if (!partner) return;
        const pairId = `pair-${crypto.randomUUID()}`;
        used.add(point.id);
        used.add(partner.id);
        links.set(point.id, { pairId, axis, anchor: true });
        links.set(partner.id, { pairId, axis, anchor: false });
      });
      points = points.map((point) => {
        const link = links.get(point.id);
        return link
          ? {
              ...point,
              pairId: link.pairId,
              pairAxis: link.axis,
              pairAnchor: link.anchor,
            }
          : point;
      });
    }
    onChangeCrossConfig({ ...crossConfig, customMode: mode, points });
    recordCrossAction(before, 'mode');
    setLiveAnnouncement(mode === 'mirror' ? 'Mode Cermin aktif.' : 'Mode Manual aktif.');
  };

  const resetCrosses = () => {
    clearCrossHistory();
    setSelectedPointId(null);
    setFocusedPointId(null);
    setAlignmentGuides({});
    setLiveAnnouncement('Cross direset. Klik preview untuk memasang cross baru.');
    onChangeCrossConfig({
      ...crossConfig,
      shape: 'crosshair',
      preset: 'custom',
      customMode: 'mirror',
      points: [],
    });
  };

  const croppedDesignSvg = useMemo(
    () =>
      cropSvgToBounds(design.svgContent, {
        x: viewBox.x,
        y: viewBox.y,
        width: viewBox.width,
        height: viewBox.height,
      }),
    [design.svgContent, viewBox],
  );
  const designDataUrl = useMemo(
    () => svgStringToDataUrl(croppedDesignSvg),
    [croppedDesignSvg],
  );
  const inlineDesignSvg = useMemo(
    () => prepareSvgForInlinePreview(croppedDesignSvg, designWidthCm, designHeightCm),
    [croppedDesignSvg, designWidthCm, designHeightCm],
  );

  return (
    <section onKeyDown={handleUndoShortcut}>
      <div className="workbench">
        {/* Left Control Rail */}
        <aside className="panel-rail">
          <div className="panel-card">
            <div className="selected-design-mini">
              <div className="mini-thumb">
                <img src={designDataUrl} alt={design.title} />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 700, fontSize: 13.5, lineHeight: 1.25 }}>
                  {design.title}
                </div>
                <div
                  style={{
                    fontSize: 11.5,
                    color: 'var(--ink-muted)',
                    marginTop: 2,
                  }}
                >
                  <span className="mono">{design.colorCount}</span> warna · rasio{' '}
                  <span className="mono">{aspectRatio.toFixed(2)}</span>
                </div>
              </div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={onBackToGallery}>
                <ArrowLeft size={13} />
                Ganti
              </button>
            </div>
          </div>

          <div className="panel-card">
            <div className="panel-card-header">
              <h2 className="panel-title">Ukuran Cetak (cm)</h2>
            </div>

            <div className="dim-grid">
              <div>
                <label className="field-label" htmlFor="design-width-cm">
                  Lebar
                </label>
                <div className="input-unit-wrap">
                  <input
                    id="design-width-cm"
                    type="number"
                    min="1"
                    max="120"
                    step="0.5"
                    className="input"
                    value={widthDraft}
                    aria-invalid={Boolean(dimensionError)}
                    aria-describedby={dimensionError ? 'dimension-error' : undefined}
                    onChange={(e) => handleWidthInput(e.target.value)}
                  />
                  <span className="input-unit">cm</span>
                </div>
              </div>

              <button
                id="lock-ratio-btn"
                type="button"
                className={`lock-ratio-btn ${lockRatio ? 'active' : ''}`}
                title={
                  lockRatio ? 'Rasio terkunci (klik untuk lepas)' : 'Rasio bebas (klik untuk kunci)'
                }
                onClick={onToggleLockRatio}
              >
                {lockRatio ? <Lock size={14} /> : <Unlock size={14} />}
              </button>

              <div>
                <label className="field-label" htmlFor="design-height-cm">
                  Tinggi
                </label>
                <div className="input-unit-wrap">
                  <input
                    id="design-height-cm"
                    type="number"
                    min="1"
                    max="120"
                    step="0.5"
                    className="input"
                    value={heightDraft}
                    aria-invalid={Boolean(dimensionError)}
                    aria-describedby={dimensionError ? 'dimension-error' : undefined}
                    onChange={(e) => handleHeightInput(e.target.value)}
                  />
                  <span className="input-unit">cm</span>
                </div>
              </div>
              {dimensionError && (
                <p id="dimension-error" className="field-error" role="status">
                  {dimensionError}
                </p>
              )}
            </div>
          </div>

          <div className="panel-card cross-config-card">
            <div className="panel-card-header">
              <h2 className="panel-title">Penempatan Cross</h2>
            </div>

            <div className="cross-tool-row">
              <span className="field-label">Alat</span>
              <button
                id="preview-tool-toggle"
                type="button"
                className={`btn btn-sm crosshair-tool ${previewTool === 'crosshair' ? 'btn-primary' : 'btn-secondary'}`}
                aria-label={`Alat pratinjau: ${previewTool === 'crosshair' ? 'Crosshair' : 'Tangan'}`}
                aria-pressed={previewTool === 'crosshair'}
                onClick={() => selectPreviewTool(previewTool === 'crosshair' ? 'hand' : 'crosshair')}
              >
                <Crosshair size={15} />
                Crosshair
              </button>
            </div>

            <div className="cross-mode-row" role="group" aria-label="Mode penempatan cross">
              <button
                type="button"
                className={`btn btn-sm ${crossConfig.customMode === 'mirror' ? 'btn-primary' : 'btn-secondary'}`}
                aria-pressed={crossConfig.customMode === 'mirror'}
                onClick={() => changeCustomMode('mirror')}
              >
                Cermin
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={resetCrosses}
              >
                <RotateCcw size={12} />
                Reset
              </button>
            </div>

            <span className="sr-only" aria-live="polite">
              {liveAnnouncement}
            </span>

            <div className="cross-size-fields">
              <CrossSizeField
                key={crossConfig.sizeCm}
                sizeCm={crossConfig.sizeCm}
                onChange={(sizeCm) => onChangeCrossConfig({ ...crossConfig, sizeCm })}
              />

              <CrossStrokeField
                key={crossConfig.strokeMm}
                strokeMm={crossConfig.strokeMm}
                onChange={(strokeMm) => onChangeCrossConfig({ ...crossConfig, strokeMm })}
              />
            </div>
          </div>

          <button
            id="process-separation-btn"
            type="button"
            className="btn btn-primary btn-lg btn-full"
            onClick={onProcess}
          >
            Proses Pecah Warna
            <ArrowRight size={17} />
          </button>
        </aside>

        {/* Right Live Artboard */}
        <div className="canvas-stage-card">
          <div className="canvas-topbar">
            <div className="canvas-stats">
              <span>
                Desain:{' '}
                <strong>
                  {designWidthCm.toFixed(1)} × {designHeightCm.toFixed(1)} cm
                </strong>
              </span>
              <span>
                Area + Cross:{' '}
                <strong>
                  {exportBounds.widthCm.toFixed(1)} × {exportBounds.heightCm.toFixed(1)} cm
                </strong>
              </span>
              <span>
                Cross: <strong>{crossConfig.points.length} titik</strong>
              </span>
            </div>

            <div className="shirt-picker">
              <span>Warna Kain:</span>
              {SHIRT_SWATCHES.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  className={`shirt-swatch ${shirtBgColor.toUpperCase() === hex ? 'active' : ''}`}
                  style={{ background: hex }}
                  aria-label={`Pratinjau warna kain ${hex}`}
                  aria-pressed={shirtBgColor.toUpperCase() === hex}
                  title={`Pratinjau warna kain ${hex}`}
                  onClick={() => onChangeShirtBg(hex)}
                />
              ))}
              <input
                type="color"
                className="shirt-color-input"
                aria-label="Pilih warna kain custom"
                value={shirtBgColor}
                title="Pilih warna kain custom"
                onChange={(e) => onChangeShirtBg(e.target.value.toUpperCase())}
              />
            </div>
          </div>

          <div className="canvas-zoom-bar" role="group" aria-label="Kontrol zoom preview">
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              aria-label="Undo"
              disabled={undoCount === 0}
              onClick={undoCrossAction}
            >
              <Undo2 size={12} />
              Undo
            </button>
            <span className="zoom-indicator" aria-label={`Skala preview: ${zoom}%`}>
              {zoom}%
            </span>
            <button
              type="button"
              className="btn btn-ghost btn-icon"
              aria-label="Perkecil preview"
              title="Perkecil preview"
              disabled={zoom <= 50}
              onClick={() => setZoomAroundPoint(zoomRef.current - 25)}
            >
              <Minus size={16} />
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-icon"
              aria-label="Perbesar preview"
              title="Perbesar preview"
              disabled={zoom >= 300}
              onClick={() => setZoomAroundPoint(zoomRef.current + 25)}
            >
              <Plus size={16} />
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              aria-label="Sesuaikan preview"
              title="Sesuaikan preview"
              disabled={zoom === 100}
              onClick={resetPreviewZoom}
            >
              <Maximize2 size={14} />
              Sesuaikan
            </button>
          </div>

          <div
            ref={viewportRef}
            className={`canvas-viewport ${previewTool === 'hand' ? 'hand-tool' : ''} ${isPanning ? 'is-panning' : ''}`}
            tabIndex={0}
            aria-label="Pratinjau artboard. Gunakan tombol Tangan untuk menggeser tampilan."
            onPointerDownCapture={handlePreviewPointerDown}
            onPointerMove={handlePreviewPointerMove}
            onPointerUp={handlePreviewPointerUp}
            onPointerCancel={handlePreviewPointerCancel}
          >
            <div
              className="canvas-workspace"
              style={{ width: workspaceWidth, height: workspaceHeight }}
            >
              <div
                ref={sheetRef}
                className="artboard-sheet"
                style={{ width: renderedWidth, backgroundColor: shirtBgColor }}
              >
              <svg
                ref={svgRef}
                className={`artboard-svg ${previewTool === 'crosshair' ? 'crosshair-cursor' : 'hand-cursor'} ${isPanning ? 'is-panning' : ''}`}
                viewBox={`${bounds.minX} ${bounds.minY} ${bounds.widthCm} ${bounds.heightCm}`}
                tabIndex={crossConfig.preset === 'custom' && previewTool === 'crosshair' ? 0 : -1}
                aria-label={
                  crossConfig.preset === 'custom' && previewTool === 'crosshair'
                    ? 'Kanvas penempatan cross. Gunakan tombol panah untuk memilih posisi, lalu Enter atau Spasi untuk memasang.'
                    : undefined
                }
                onFocus={(e) => {
                  if (previewToolRef.current === 'crosshair' && e.target === e.currentTarget) {
                    setKeyboardPlacementActive(true);
                  }
                }}
                onBlur={(e) => {
                  if (e.target === e.currentTarget) setKeyboardPlacementActive(false);
                }}
                onKeyDown={handleCanvasKeyDown}
                onPointerDown={handleCanvasPointerDown}
                onPointerEnter={handleCanvasPointerMove}
                onPointerMove={handleCanvasPointerMove}
                onPointerLeave={() => !dragRef.current && setAlignmentGuides({})}
              >
                {/* Dashed guide around design bounding box */}
                <rect
                  x={0}
                  y={0}
                  width={designWidthCm}
                  height={designHeightCm}
                  fill="none"
                  stroke={guideStroke}
                  strokeWidth={Math.max(0.03, bounds.widthCm * 0.0025)}
                  strokeDasharray={`${bounds.widthCm * 0.015} ${bounds.widthCm * 0.012}`}
                />

                {/* Keep artwork in the SVG scene as vectors to avoid bitmap compositing seams at zoom. */}
                <g
                  style={{ pointerEvents: 'none' }}
                  dangerouslySetInnerHTML={{ __html: inlineDesignSvg }}
                />

                {alignmentGuides.y !== undefined && (
                  <line
                    x1={bounds.minX}
                    y1={alignmentGuides.y}
                    x2={bounds.maxX}
                    y2={alignmentGuides.y}
                    stroke={crossColor}
                    strokeWidth={Math.max(0.025, bounds.widthCm * 0.0015)}
                    strokeDasharray={`${bounds.widthCm * 0.012} ${bounds.widthCm * 0.01}`}
                    pointerEvents="none"
                  />
                )}
                {alignmentGuides.x !== undefined && (
                  <line
                    x1={alignmentGuides.x}
                    y1={bounds.minY}
                    x2={alignmentGuides.x}
                    y2={bounds.maxY}
                    stroke={crossColor}
                    strokeWidth={Math.max(0.025, bounds.widthCm * 0.0015)}
                    strokeDasharray={`${bounds.widthCm * 0.012} ${bounds.widthCm * 0.01}`}
                    pointerEvents="none"
                  />
                )}

                {keyboardPlacementActive && (
                  <g
                    aria-hidden="true"
                    pointerEvents="none"
                    opacity="0.7"
                    dangerouslySetInnerHTML={{
                      __html: renderCrossMarkSvg(
                        {
                          id: 'keyboard-placement',
                          ...keyboardPlacement,
                          direction: inferDirectionForPoint(
                            keyboardPlacement.xCm,
                            keyboardPlacement.yCm,
                            designWidthCm,
                            designHeightCm,
                          ),
                        },
                        'crosshair',
                        crossConfig.sizeCm,
                        crossConfig.strokeMm,
                        crossColor,
                      ),
                    }}
                  />
                )}

                {/* Interactive Cross Marks */}
                {crossConfig.points.map((pt) => {
                  const isSelected = selectedPointId === pt.id || draggingId === pt.id;
                  const markup = renderCrossMarkSvg(
                    pt,
                    'crosshair',
                    crossConfig.sizeCm,
                    crossConfig.strokeMm,
                    isSelected ? '#B83B28' : crossColor,
                  );
                  return (
                    <g
                      key={pt.id}
                      data-cross-point="true"
                      data-cross-point-id={pt.id}
                      className="cross-hit-group"
                      role="button"
                      tabIndex={previewTool === 'crosshair' ? 0 : -1}
                      aria-label={`Cross ${crossConfig.points.indexOf(pt) + 1}, ${getPointSide(pt)}, X ${pt.xCm.toFixed(2)} cm, Y ${pt.yCm.toFixed(2)} cm`}
                      aria-pressed={isSelected}
                      aria-disabled={previewTool === 'hand'}
                      style={{ pointerEvents: previewTool === 'hand' ? 'none' : undefined }}
                      onFocus={() => {
                        if (previewToolRef.current !== 'crosshair') return;
                        setFocusedPointId(pt.id);
                        setSelectedPointId(pt.id);
                      }}
                      onBlur={() => setFocusedPointId(null)}
                      onKeyDown={(e) => handlePointKeyDown(e, pt.id)}
                      onPointerDown={(e) => handlePointPointerDown(e, pt.id)}
                      onContextMenu={(e) => handlePointContextMenu(e, pt.id)}
                      onPointerMove={handlePointPointerMove}
                      onPointerUp={(e) => finishPointDrag(e.pointerId)}
                      onPointerCancel={(e) => cancelPointDrag(e.pointerId)}
                      onLostPointerCapture={(e) => cancelPointDrag(e.pointerId)}
                    >
                      {focusedPointId === pt.id && (
                        <circle
                          cx={pt.xCm}
                          cy={pt.yCm}
                          r={Math.max(crossConfig.sizeCm * 1.15, 1.1)}
                          fill="none"
                          stroke="#B83B28"
                          strokeWidth={0.06}
                          strokeDasharray="0.12 0.08"
                          pointerEvents="none"
                        />
                      )}
                      <circle
                        cx={pt.xCm}
                        cy={pt.yCm}
                        r={Math.max(crossConfig.sizeCm * 0.9, 0.9)}
                        fill="transparent"
                      />
                      <g dangerouslySetInnerHTML={{ __html: markup }} />
                    </g>
                  );
                })}
              </svg>
              </div>
            </div>
          </div>

        </div>
      </div>
    </section>
  );
}
