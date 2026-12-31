import {
  createElement,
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
  ArrowRight,
  Crosshair,
  Eye,
  EyeOff,
  Hand,
  Lock,
  Maximize2,
  MousePointer2,
  RotateCcw,
  Trash2,
  Undo2,
  Unlock,
  ZoomIn,
  ZoomOut,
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
  buildContourInspectionPrimitives,
  buildLayerContourPrimitives,
} from '../lib/svgProcessor';
import { SHIRT_COLORS } from '../lib/shirtColors';
import {
  BUILTIN_PRESETS,
  applyPresetToCrossConfig,
  createPresetFromConfig,
  loadPresets,
  savePresets,
  type SizeCrossPreset,
} from '../lib/presets';
import { buildPresetPoints } from '../lib/crossMarks';
import type {
  ColorLayer,
  CrossConfig,
  CrossPoint,
  CrossPreset,
} from '../types';
import { TRANSPARENT_BACKGROUND } from '../types';
import { ConfigureLayerPanel } from './ConfigureLayerPanel';

const MAX_CROSS_HISTORY = 30;
const MM_PER_PT = 25.4 / 72;
const MIN_STROKE_MM = 0.15;
const MAX_STROKE_MM = 1.0;
type PreviewTool = 'crosshair' | 'cursor' | 'hand';
type ConfigureContourResult = {
  contourMm: number;
  sourceLayer: ColorLayer;
  sourcePrimitives: ColorLayer['primitives'];
  geometryKey: string;
  primitives: ColorLayer['primitives'];
  error?: string;
};
type ContourInspectionResult = {
  layerId: string;
  contourMm: number;
  sourcePrimitives: ColorLayer['primitives'];
  coveringLayerIds: string[];
  coveringContourMm: (number | undefined)[];
  coveringSourcePrimitives: ColorLayer['primitives'][];
  geometryKey: string;
  primitives: ColorLayer['primitives'];
  error?: string;
};
type ContourInspectionInput = {
  layers: ColorLayer[];
  viewBox: { x: number; y: number; width: number; height: number };
  designWidthCm: number;
  designHeightCm: number;
  contourGeometryKey: string;
  focusedLayerId: string | null;
};

function isValidCrossSize(raw: string) {
  if (raw.trim() === '') return false;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0.5 || value > 2.2) return false;
  return Math.abs((value - 0.5) / 0.1 - Math.round((value - 0.5) / 0.1)) < 1e-7;
}

function isValidStrokePt(raw: string) {
  if (raw.trim() === '') return false;
  const value = Number(raw);
  if (!Number.isFinite(value)) return false;
  if (Math.abs(value * 100 - Math.round(value * 100)) >= 1e-7) return false;
  const strokeMm = value * MM_PER_PT;
  return strokeMm >= MIN_STROKE_MM && strokeMm <= MAX_STROKE_MM;
}

function toReactSvgAttributes(attributes: Record<string, string>) {
  return Object.fromEntries(
    Object.entries(attributes).map(([name, value]) => [
      name.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase()),
      value,
    ]),
  );
}

function CrossSizeField({
  sizeCm,
  onChange,
  disabled,
}: {
  sizeCm: number;
  onChange: (sizeCm: number) => void;
  disabled: boolean;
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
          disabled={disabled}
          aria-invalid={!isValidCrossSize(draft)}
          onChange={(e) => {
            const raw = e.target.value;
            setDraft(raw);
            if (!isValidCrossSize(raw)) return;
            onChange(Number(Number(raw).toFixed(1)));
          }}
        />
        <span className="input-unit">cm</span>
      </div>
    </div>
  );
}

function CrossStrokeField({
  strokeMm,
  onChange,
  disabled,
}: {
  strokeMm: number;
  onChange: (strokeMm: number) => void;
  disabled: boolean;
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
          disabled={disabled}
          aria-invalid={!isValidStrokePt(draft)}
          onChange={(e) => {
            const raw = e.target.value;
            setDraft(raw);
            if (!isValidStrokePt(raw)) return;
            onChange(Number((Number(raw) * MM_PER_PT).toFixed(6)));
          }}
        />
        <span className="input-unit">pt</span>
      </div>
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
  kind: 'cross';
  before: CrossStateSnapshot;
  action: 'place' | 'move' | 'mode' | 'delete';
  restoreFocusId?: string;
  deletedPointCount?: number;
}

interface LayerDeleteHistoryEntry {
  kind: 'layer-delete';
  beforeLayers: ColorLayer[];
  selectedLayerIds: string[];
  focusedLayerId: string | null;
}

type UndoHistoryEntry = CrossHistoryEntry | LayerDeleteHistoryEntry;

interface ConfigureViewProps {
  viewBox: { x: number; y: number; width: number; height: number };
  designWidthCm: number;
  designHeightCm: number;
  lockRatio: boolean;
  isSingleColorDesign: boolean;
  crossConfig: CrossConfig;
  layers: ColorLayer[];
  isAdmin: boolean;
  hasUnsavedColorChanges: boolean;
  isSavingColorChanges: boolean;
  shirtBgColor: string;
  onChangeSize: (widthCm: number, heightCm: number) => void;
  onToggleLockRatio: () => void;
  onChangeCrossConfig: (next: CrossConfig) => void;
  onChangeLayers: (next: ColorLayer[]) => void;
  onPersistableLayerChange: (next: ColorLayer[]) => void;
  onDeleteLayers: (deletedLayers: ColorLayer[], nextLayers: ColorLayer[]) => void;
  onMergeSelected: (ids: string[]) => void;
  onResetLayers: () => void;
  onSaveColorChanges: () => void;
  onChangeShirtBg: (hex: string) => void;
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
  onProcess: () => void | Promise<void>;
  isProcessing: boolean;
}

export function ConfigureView({
  viewBox,
  designWidthCm,
  designHeightCm,
  lockRatio,
  isSingleColorDesign,
  crossConfig,
  layers,
  isAdmin,
  hasUnsavedColorChanges,
  isSavingColorChanges,
  shirtBgColor,
  onChangeSize,
  onToggleLockRatio,
  onChangeCrossConfig,
  onChangeLayers,
  onPersistableLayerChange,
  onDeleteLayers,
  onMergeSelected,
  onResetLayers,
  onSaveColorChanges,
  onChangeShirtBg,
  canUndo = false,
  canRedo = false,
  onUndo,
  onRedo,
  onProcess,
  isProcessing,
}: ConfigureViewProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const [zoom, setZoom] = useState(100);
  const zoomRef = useRef(100);
  const [previewTool, setPreviewTool] = useState<PreviewTool>('cursor');
  const previewToolRef = useRef<PreviewTool>('cursor');
  const [isPanning, setIsPanning] = useState(false);
  const [viewportSize, setViewportSize] = useState({ width: 0, height: 0 });
  const touchPointersRef = useRef(new Map<number, { x: number; y: number }>());
  const pointerInteractionRef = useRef(false);
  const pinchRef = useRef<{ startDistance: number; startZoom: number } | null>(null);
  const spacePanActiveRef = useRef(false);
  const spacePanRestorePendingRef = useRef(false);
  const spacePanRestoreToolRef = useRef<PreviewTool>('cursor');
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
  const [selectedLayerIds, setSelectedLayerIds] = useState<string[]>([]);
  const [focusedLayerId, setFocusedLayerId] = useState<string | null>(null);
  const [userPresets, setUserPresets] = useState<SizeCrossPreset[]>(() => loadPresets());
  const [presetName, setPresetName] = useState('');
  const [presetMessage, setPresetMessage] = useState<string | null>(null);

  const applyPreset = (preset: SizeCrossPreset) => {
    onChangeSize(preset.widthCm, preset.heightCm);
    const nextCross = applyPresetToCrossConfig(crossConfig, preset);
    onChangeCrossConfig({
      ...nextCross,
      points:
        nextCross.preset === 'custom'
          ? nextCross.points
          : buildPresetPoints(nextCross.preset, preset.widthCm, preset.heightCm, nextCross.offsetCm),
    });
    setPresetMessage(`Preset “${preset.name}” diterapkan.`);
  };

  const saveCurrentAsPreset = () => {
    const preset = createPresetFromConfig(presetName, {
      widthCm: designWidthCm,
      heightCm: designHeightCm,
      lockRatio,
      crossConfig,
    });
    const next = [...userPresets, preset].slice(-24);
    setUserPresets(next);
    savePresets(next);
    setPresetName('');
    setPresetMessage(`Preset “${preset.name}” disimpan di perangkat ini.`);
  };

  const deleteUserPreset = (id: string) => {
    const next = userPresets.filter((preset) => preset.id !== id);
    setUserPresets(next);
    savePresets(next);
    setPresetMessage('Preset dihapus.');
  };

  const [isContourInspection, setIsContourInspection] = useState(false);
  const [focusedPointId, setFocusedPointId] = useState<string | null>(null);
  const [crossHoverHint, setCrossHoverHint] = useState<{ id: string; left: number; top: number } | null>(null);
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
  const [contourInspectionRequest, setContourInspectionRequest] = useState(0);
  const [contourInspectionInput, setContourInspectionInput] =
    useState<ContourInspectionInput | null>(null);
  const [contourInspectionResult, setContourInspectionResult] =
    useState<ContourInspectionResult | null>(null);
  const [contourPreviewResults, setContourPreviewResults] = useState<
    Record<string, ConfigureContourResult>
  >({});
  const contourPreviewResultsRef = useRef(contourPreviewResults);
  const contourPreviewRequestRef = useRef(0);
  const contourInspectionRequestRef = useRef(0);
  const historyRef = useRef<UndoHistoryEntry[]>([]);
  const [undoCount, setUndoCount] = useState(0);
  const dragRef = useRef<{
    before: CrossStateSnapshot;
    pointerId: number;
    captureElement: SVGGElement;
  } | null>(null);
  const aspectRatio = viewBox.width / viewBox.height;
  const contourGeometryKey = JSON.stringify([
    viewBox.x,
    viewBox.y,
    viewBox.width,
    viewBox.height,
    designWidthCm,
    designHeightCm,
  ]);
  useEffect(() => {
    const clearLayerFocusOutsideControls = (event: globalThis.PointerEvent) => {
      const target = event.target;
      if (
        target instanceof Element &&
        target.closest(
          '.configure-layer-panel, .canvas-zoom-controls, [data-configure-layer-id]',
        )
      ) {
        return;
      }
      setFocusedLayerId(null);
    };

    document.addEventListener('pointerdown', clearLayerFocusOutsideControls);
    return () =>
      document.removeEventListener('pointerdown', clearLayerFocusOutsideControls);
  }, []);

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

  useEffect(() => {
    const requestId = ++contourPreviewRequestRef.current;
    const timer = window.setTimeout(() => {
      const pending = layers.filter((layer) => {
        const result = contourPreviewResultsRef.current[layer.id];
        return layer.contourMm &&
          (result?.contourMm !== layer.contourMm ||
            result.sourceLayer !== layer ||
            result.sourcePrimitives !== layer.primitives ||
            result.geometryKey !== contourGeometryKey);
      });
      void Promise.all(
        pending.map(async (layer) => {
          const contourMm = layer.contourMm ?? 0;
          let result: ConfigureContourResult;
          try {
            const primitives = await buildLayerContourPrimitives(
              layer,
              viewBox,
              designWidthCm,
              designHeightCm,
              contourMm,
            );
            result = {
              contourMm,
              sourceLayer: layer,
              sourcePrimitives: layer.primitives,
              geometryKey: contourGeometryKey,
              primitives,
            };
          } catch (error) {
            result = {
              contourMm,
              sourceLayer: layer,
              sourcePrimitives: layer.primitives,
              geometryKey: contourGeometryKey,
              primitives: layer.primitives,
              error: error instanceof Error
                ? error.message
                : 'Gagal membuat kontur preview.',
            };
          }
          if (requestId !== contourPreviewRequestRef.current) return;
          setContourPreviewResults((current) => {
            const next = { ...current, [layer.id]: result };
            contourPreviewResultsRef.current = next;
            return next;
          });
        }),
      );
    }, 80);
    return () => {
      window.clearTimeout(timer);
      contourPreviewRequestRef.current += 1;
    };
  }, [
    contourGeometryKey,
    designHeightCm,
    designWidthCm,
    layers,
    viewBox,
  ]);

  useEffect(() => {
    if (contourInspectionRequest === 0 || !contourInspectionInput) return;
    const requestId = ++contourInspectionRequestRef.current;
    const {
      layers: currentLayers,
      viewBox: currentViewBox,
      designWidthCm: currentDesignWidthCm,
      designHeightCm: currentDesignHeightCm,
      contourGeometryKey: currentGeometryKey,
      focusedLayerId: currentFocusedLayerId,
    } = contourInspectionInput;
    const layerIndex = currentLayers.findIndex(
      (layer) => layer.id === currentFocusedLayerId,
    );
    const layer = currentLayers[layerIndex];
    if (!isContourInspection || !layer || !layer.visible || !layer.contourMm) return;
    const layerContourMm = layer.contourMm;

    const coveringLayers = currentLayers.slice(layerIndex + 1);
    const coveringLayerIds = coveringLayers.map((coveringLayer) => coveringLayer.id);
    const coveringContourMm = coveringLayers.map((coveringLayer) => coveringLayer.contourMm);
    const coveringSourcePrimitives = coveringLayers.map(
      (coveringLayer) => coveringLayer.primitives,
    );
    const getCachedContourPrimitives = (candidate: ColorLayer) => {
      const result = contourPreviewResultsRef.current[candidate.id];
      return result &&
        result.contourMm === candidate.contourMm &&
        result.sourceLayer === candidate &&
        result.sourcePrimitives === candidate.primitives &&
        result.geometryKey === currentGeometryKey &&
        !result.error
        ? result.primitives
        : undefined;
    };
    void (async () => {
      const cachedFocusedPrimitives = getCachedContourPrimitives(layer);
      const contourPrimitives = cachedFocusedPrimitives ??
        await buildLayerContourPrimitives(
          layer,
          currentViewBox,
          currentDesignWidthCm,
          currentDesignHeightCm,
          layerContourMm,
        );
      const effectiveCoveringLayers = await Promise.all(
        coveringLayers.map(async (coveringLayer) => {
          if (!coveringLayer.contourMm) return coveringLayer;
          const cachedPrimitives = getCachedContourPrimitives(coveringLayer);
          return {
            ...coveringLayer,
            primitives: cachedPrimitives ?? await buildLayerContourPrimitives(
              coveringLayer,
              currentViewBox,
              currentDesignWidthCm,
              currentDesignHeightCm,
              coveringLayer.contourMm,
            ),
          };
        }),
      );
      return buildContourInspectionPrimitives(
        layer,
        contourPrimitives,
        effectiveCoveringLayers,
        currentViewBox,
        currentDesignWidthCm,
        currentDesignHeightCm,
        layerContourMm,
      );
    })()
      .then((primitives) => {
        if (requestId !== contourInspectionRequestRef.current) return;
        setContourInspectionResult({
          layerId: layer.id,
          contourMm: layer.contourMm ?? 0,
          sourcePrimitives: layer.primitives,
          coveringLayerIds,
          coveringContourMm,
          coveringSourcePrimitives,
          geometryKey: currentGeometryKey,
          primitives,
        });
      })
      .catch((error: unknown) => {
        if (requestId !== contourInspectionRequestRef.current) return;
        setContourInspectionResult({
          layerId: layer.id,
          contourMm: layer.contourMm ?? 0,
          sourcePrimitives: layer.primitives,
          coveringLayerIds,
          coveringContourMm,
          coveringSourcePrimitives,
          geometryKey: currentGeometryKey,
          primitives: [],
          error: error instanceof Error
            ? error.message
            : 'Gagal menghitung area kontur yang tertutup.',
        });
      });

    return () => {
      contourInspectionRequestRef.current += 1;
    };
  }, [contourInspectionInput, contourInspectionRequest, isContourInspection]);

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
  const workspaceWidth = Math.max(previewWidth, renderedWidth);
  const workspaceHeight = Math.max(previewHeight, renderedHeight);

  const updateViewportSize = () => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const style = window.getComputedStyle(viewport);
    const nextSize = {
      width: Math.max(
        0,
        viewport.clientWidth -
          Number.parseFloat(style.paddingLeft) -
          Number.parseFloat(style.paddingRight),
      ),
      height: Math.max(
        0,
        viewport.clientHeight -
          Number.parseFloat(style.paddingTop) -
          Number.parseFloat(style.paddingBottom),
      ),
    };
    setViewportSize((current) =>
      current.width === nextSize.width && current.height === nextSize.height ? current : nextSize,
    );
  };

  useLayoutEffect(() => {
    updateViewportSize();
  });

  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const frameId = window.requestAnimationFrame(updateViewportSize);
    const observer = new ResizeObserver(updateViewportSize);
    observer.observe(viewport);
    if (viewport.parentElement) observer.observe(viewport.parentElement);
    window.addEventListener('resize', updateViewportSize);
    return () => {
      window.cancelAnimationFrame(frameId);
      window.removeEventListener('resize', updateViewportSize);
      observer.disconnect();
    };
  }, []);

  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    viewport.scrollLeft = Math.max(0, (viewport.scrollWidth - viewport.clientWidth) / 2);
    viewport.scrollTop = Math.max(0, (viewport.scrollHeight - viewport.clientHeight) / 2);
  }, [zoom, workspaceWidth, workspaceHeight]);

  const setZoomAroundPoint = (nextZoom: number) => {
    const next = Math.max(50, Math.min(300, Math.round(nextZoom)));
    if (next === zoomRef.current) return;
    zoomRef.current = next;
    setZoom(next);
  };

  const resetPreviewZoom = () => {
    zoomRef.current = 100;
    setZoom(100);
  };

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const handleWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey || e.deltaY === 0) return;
      e.preventDefault();
      setZoomAroundPoint(zoomRef.current + (e.deltaY < 0 ? 25 : -25));
    };
    viewport.addEventListener('wheel', handleWheel, { passive: false });
    return () => viewport.removeEventListener('wheel', handleWheel);
  }, []);

  const handlePreviewPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    pointerInteractionRef.current = true;
    setKeyboardPlacementActive(false);
    setFocusedPointId(null);
    if (previewToolRef.current === 'hand' && e.button === 0) {
      const viewport = viewportRef.current;
      if (viewport) {
        panRef.current = {
          pointerId: e.pointerId,
          startX: e.clientX,
          startY: e.clientY,
          scrollLeft: viewport.scrollLeft,
          scrollTop: viewport.scrollTop,
        };
        setIsPanning(true);
        viewport.setPointerCapture(e.pointerId);
        e.preventDefault();
      }
    }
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
        const distance = Math.hypot(second.x - first.x, second.y - first.y);
        setZoomAroundPoint(
          pinchRef.current.startZoom * (distance / pinchRef.current.startDistance),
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

  const restoreSpacePan = () => {
    if (!spacePanActiveRef.current) return;
    spacePanActiveRef.current = false;
    spacePanRestorePendingRef.current = false;
    previewToolRef.current = spacePanRestoreToolRef.current;
    setPreviewTool(spacePanRestoreToolRef.current);
  };

  const restoreSpacePanAfterDrag = () => {
    if (spacePanRestorePendingRef.current && !panRef.current) restoreSpacePan();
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
      restoreSpacePanAfterDrag();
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
    restoreSpacePanAfterDrag();
    pinchRef.current = null;
    touchPointersRef.current.clear();
  };

  // Actual tight export bounds (without extra custom workspace padding)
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
    const entry: CrossHistoryEntry = {
      kind: 'cross',
      before,
      action,
      ...(restoreFocusId ? { restoreFocusId } : {}),
      ...(deletedPointCount ? { deletedPointCount } : {}),
    };
    historyRef.current = [
      ...historyRef.current,
      entry,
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

  const undoLastAction = () => {
    const entry = historyRef.current.pop();
    if (!entry) return;
    setUndoCount(historyRef.current.length);
    if (entry.kind === 'layer-delete') {
      onPersistableLayerChange(entry.beforeLayers.map((layer) => ({ ...layer })));
      setSelectedLayerIds(entry.selectedLayerIds);
      setFocusedLayerId(entry.focusedLayerId);
      announceCrossAction('Warna yang dihapus dipulihkan.');
      return;
    }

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
    undoLastAction();
  };

  const handleWidthInput = (raw: string) => {
    const val = parseFloat(raw);
    if (!Number.isFinite(val) || val <= 0) return;
    const clampedW = Math.min(120, Math.max(1, val));
    const nextH = lockRatio ? Number((clampedW / aspectRatio).toFixed(2)) : designHeightCm;
    onChangeSize(Number(clampedW.toFixed(2)), nextH);
  };

  const handleHeightInput = (raw: string) => {
    const val = parseFloat(raw);
    if (!Number.isFinite(val) || val <= 0) return;
    const clampedH = Math.min(120, Math.max(1, val));
    const nextW = lockRatio ? Number((clampedH * aspectRatio).toFixed(2)) : designWidthCm;
    onChangeSize(nextW, Number(clampedH.toFixed(2)));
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
    if (isSingleColorDesign) return;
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
    const target = e.target;
    const layerElement =
      target instanceof Element
        ? target.closest<SVGElement>('[data-configure-layer-id]')
        : null;
    if (layerElement) {
      const layerId = layerElement.getAttribute('data-configure-layer-id');
      if (layerId) setFocusedLayerId(layerId);
      setAlignmentGuides({});
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (previewToolRef.current === 'cursor') {
      setAlignmentGuides({});
      return;
    }
    if (previewToolRef.current === 'hand') {
      setAlignmentGuides({});
      return;
    }
    if (isSingleColorDesign) return;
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
    if (isSingleColorDesign) return;
    if (
      previewToolRef.current !== 'crosshair' ||
      e.defaultPrevented ||
      (e.target as Element).closest('[data-cross-point="true"]')
    )
      return;
    pointerInteractionRef.current = false;
    const increments: Record<string, [number, number]> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    };
    const movement = increments[e.key];
    if (movement) {
      e.preventDefault();
      setKeyboardPlacementActive(true);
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
    if (e.key === 'Enter') {
      e.preventDefault();
      placeCustomPoint(keyboardPlacement);
    }
  };

  const handlePointPointerDown = (e: PointerEvent<SVGGElement>, ptId: string) => {
    if (previewToolRef.current !== 'crosshair') return;
    e.stopPropagation();
    setCrossHoverHint(null);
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

  const handlePointPointerEnter = (e: PointerEvent<SVGGElement>, ptId: string) => {
    if (e.pointerType === 'touch' || previewToolRef.current !== 'crosshair') return;
    const viewport = viewportRef.current;
    if (!viewport) return;
    const viewportRect = viewport.getBoundingClientRect();
    const left = Math.min(
      e.clientX - viewportRect.left + viewport.scrollLeft + 12,
      viewport.scrollLeft + viewport.clientWidth - 190,
    );
    const top = Math.max(
      e.clientY - viewportRect.top + viewport.scrollTop - 38,
      viewport.scrollTop + 8,
    );
    setCrossHoverHint({ id: ptId, left, top });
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

  const selectPreviewTool = (nextTool: PreviewTool) => {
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
    setCrossHoverHint(null);
    previewToolRef.current = nextTool;
    setPreviewTool(nextTool);
  };

  useEffect(() => {
    if (isSingleColorDesign) return;

    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (
        event.code !== 'Space' ||
        event.repeat ||
        spacePanActiveRef.current ||
        previewToolRef.current === 'hand' ||
        (event.target instanceof Element &&
          event.target.closest('input, textarea, select, button, a, [contenteditable="true"]'))
      ) {
        return;
      }

      event.preventDefault();
      spacePanActiveRef.current = true;
      spacePanRestorePendingRef.current = false;
      spacePanRestoreToolRef.current = previewToolRef.current;
      setAlignmentGuides({});
      setCrossHoverHint(null);
      previewToolRef.current = 'hand';
      setPreviewTool('hand');
    };

    const restoreCrosshair = () => {
      if (!spacePanActiveRef.current) return;
      if (panRef.current) {
        spacePanRestorePendingRef.current = true;
        return;
      }
      restoreSpacePan();
    };

    const handleKeyUp = (event: globalThis.KeyboardEvent) => {
      if (event.code === 'Space') restoreCrosshair();
    };

    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', restoreCrosshair);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', restoreCrosshair);
    };
  }, [isSingleColorDesign]);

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
    pointerInteractionRef.current = false;
    setFocusedPointId(id);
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

  const resetCrosses = () => {
    clearCrossHistory();
    setSelectedPointId(null);
    setFocusedPointId(null);
    setAlignmentGuides({});
    setLiveAnnouncement('Warna dan cross direset.');
    onChangeCrossConfig({
      ...crossConfig,
      shape: 'crosshair',
      preset: 'custom',
      customMode: 'mirror',
      points: [],
    });
  };

  const deleteSelectedLayers = () => {
    const selectedLayers = layers.filter((layer) => selectedLayerIds.includes(layer.id));
    const layersToDelete =
      selectedLayers.length > 0
        ? selectedLayers
        : focusedLayer
          ? [focusedLayer]
          : [];
    if (layersToDelete.length === 0) return;

    const confirmation =
      layersToDelete.length === 1
        ? `Hapus warna "${layersToDelete[0].name}" dari preview dan PDF?`
        : `Hapus ${layersToDelete.length} warna terpilih dari preview dan PDF?`;
    if (!window.confirm(confirmation)) return;

    const historyEntry: LayerDeleteHistoryEntry = {
      kind: 'layer-delete',
      beforeLayers: layers.map((layer) => ({ ...layer })),
      selectedLayerIds: [...selectedLayerIds],
      focusedLayerId,
    };
    historyRef.current = [
      ...historyRef.current,
      historyEntry,
    ].slice(-MAX_CROSS_HISTORY);
    setUndoCount(historyRef.current.length);

    const deletedIds = new Set(layersToDelete.map((layer) => layer.id));
    onDeleteLayers(
      layersToDelete,
      layers.filter((layer) => !deletedIds.has(layer.id)),
    );
    setSelectedLayerIds((ids) => ids.filter((id) => !deletedIds.has(id)));
    if (focusedLayerId && deletedIds.has(focusedLayerId)) setFocusedLayerId(null);
  };

  const focusedLayer = layers.find((layer) => layer.id === focusedLayerId);

  const toggleFocusedLayerVisibility = () => {
    if (!focusedLayer) return;
    onChangeLayers(
      layers.map((layer) =>
        layer.id === focusedLayer.id ? { ...layer, visible: !layer.visible } : layer,
      ),
    );
  };

  const focusedLayerIndex = layers.findIndex((layer) => layer.id === focusedLayerId);
  const coveringLayers = focusedLayerIndex >= 0 ? layers.slice(focusedLayerIndex + 1) : [];
  const inspectionMatchesFocusedLayer =
    Boolean(focusedLayer) &&
    contourInspectionResult !== null &&
    contourInspectionResult.layerId === focusedLayer?.id &&
    contourInspectionResult.contourMm === focusedLayer?.contourMm &&
    contourInspectionResult.sourcePrimitives === focusedLayer?.primitives &&
    contourInspectionResult.coveringLayerIds.join('|') ===
      coveringLayers.map((layer) => layer.id).join('|') &&
    contourInspectionResult.coveringContourMm?.every(
      (contourMm, index) => contourMm === coveringLayers[index]?.contourMm,
    ) === true &&
    contourInspectionResult.coveringSourcePrimitives.every(
      (primitives, index) => primitives === coveringLayers[index]?.primitives,
    ) &&
    contourInspectionResult.geometryKey === contourGeometryKey;
  const contourInspectionPrimitives = inspectionMatchesFocusedLayer && contourInspectionResult
    ? contourInspectionResult.primitives
    : [];
  const contourPreviewErrors = layers.flatMap((layer) => {
    const result = contourPreviewResults[layer.id];
    return layer.contourMm &&
      result?.contourMm === layer.contourMm &&
      result.sourceLayer === layer &&
      result.sourcePrimitives === layer.primitives &&
      result.geometryKey === contourGeometryKey &&
      result.error
      ? [`${layer.name}: ${result.error}`]
      : [];
  });
  const orderedVisibleLayerPrimitives = useMemo(() => {
    const ordered = new Map<string, ColorLayer['primitives']>();
    layers.forEach((layer) => {
      if (!layer.visible) return;
      const result = contourPreviewResults[layer.id];
      const primitives =
        layer.contourMm &&
        result?.contourMm === layer.contourMm &&
        result.sourceLayer === layer &&
        result.sourcePrimitives === layer.primitives &&
        result.geometryKey === contourGeometryKey &&
        !result.error
          ? result.primitives
          : layer.primitives;
      ordered.set(
        layer.id,
        [...primitives].sort((a, b) => a.order - b.order),
      );
    });
    return ordered;
  }, [contourGeometryKey, contourPreviewResults, layers]);
  const previewScaleX = designWidthCm / viewBox.width;
  const previewScaleY = designHeightCm / viewBox.height;

  return (
    <section onKeyDown={handleUndoShortcut}>
      <div className="workbench">
        {/* Left Control Rail */}
        <aside className="panel-rail">
          <div className="panel-card configure-settings-card">
            <div className="panel-card-header">
              <h2 className="panel-title">Ukuran Cetak (cm)</h2>
              <span className="configure-color-count">
                {layers.length} warna
              </span>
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
                    value={designWidthCm}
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
                    value={designHeightCm}
                    onChange={(e) => handleHeightInput(e.target.value)}
                  />
                  <span className="input-unit">cm</span>
                </div>
              </div>
            </div>

            <span className="sr-only" aria-live="polite">
              {liveAnnouncement}
            </span>

            <div className="cross-size-fields">
              <CrossSizeField
                key={crossConfig.sizeCm}
                sizeCm={crossConfig.sizeCm}
                disabled={isSingleColorDesign}
                onChange={(sizeCm) => onChangeCrossConfig({ ...crossConfig, sizeCm })}
              />

              <CrossStrokeField
                key={crossConfig.strokeMm}
                strokeMm={crossConfig.strokeMm}
                disabled={isSingleColorDesign}
                onChange={(strokeMm) => onChangeCrossConfig({ ...crossConfig, strokeMm })}
              />
            </div>
            {selectedPointId && crossConfig.points.some((point) => point.id === selectedPointId) && (
              <button
                type="button"
                className="btn btn-danger-ghost btn-sm mobile-cross-delete"
                onClick={() => removePoint(selectedPointId)}
              >
                <Trash2 size={14} />
                Hapus cross terpilih
              </button>
            )}

            <div className="preset-panel">
              <div className="preset-panel-header">
                <span className="field-label">Preset ukuran &amp; cross</span>
              </div>
              <div className="preset-chips" role="group" aria-label="Preset ukuran">
                {BUILTIN_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    className="btn btn-secondary btn-sm preset-chip"
                    title={`${preset.widthCm}×${preset.heightCm} cm · cross ${preset.crossSizeCm} cm`}
                    onClick={() => applyPreset(preset)}
                  >
                    {preset.name}
                  </button>
                ))}
                {userPresets.map((preset) => (
                  <span key={preset.id} className="preset-chip-wrap">
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm preset-chip"
                      title={`${preset.widthCm}×${preset.heightCm} cm · cross ${preset.crossSizeCm} cm`}
                      onClick={() => applyPreset(preset)}
                    >
                      {preset.name}
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm preset-chip-delete"
                      aria-label={`Hapus preset ${preset.name}`}
                      onClick={() => deleteUserPreset(preset.id)}
                    >
                      <Trash2 size={12} />
                    </button>
                  </span>
                ))}
              </div>
              <div className="preset-save-row">
                <input
                  type="text"
                  className="input preset-name-input"
                  value={presetName}
                  placeholder="Nama preset baru…"
                  aria-label="Nama preset baru"
                  maxLength={40}
                  onChange={(event) => setPresetName(event.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={saveCurrentAsPreset}
                >
                  Simpan preset
                </button>
              </div>
              {presetMessage && (
                <p className="preset-message" role="status">
                  {presetMessage}
                </p>
              )}
            </div>
          </div>

          <ConfigureLayerPanel
            layers={layers}
            isSingleColorDesign={isSingleColorDesign}
            isAdmin={isAdmin}
            hasUnsavedColorChanges={hasUnsavedColorChanges}
            isSavingColorChanges={isSavingColorChanges}
            selectedLayerIds={selectedLayerIds}
            onSelectedLayerIdsChange={setSelectedLayerIds}
            focusedLayerId={focusedLayerId}
            onFocusedLayerChange={setFocusedLayerId}
            onChangeLayers={onChangeLayers}
            onPersistableLayerChange={onPersistableLayerChange}
            onMergeSelected={onMergeSelected}
            onSaveColorChanges={onSaveColorChanges}
          />

        </aside>

        {/* Right Live Artboard */}
        <div className="canvas-stage-card">
          {contourPreviewErrors.length > 0 && (
            <div className="alert-box alert-error" role="alert">
              Gagal memperbarui kontur preview: {contourPreviewErrors.join('; ')}
            </div>
          )}
          <div className="canvas-zoom-bar">
            <div className="shirt-picker" role="group" aria-label="Warna latar pratinjau">
              <span>Warna kain:</span>
              {SHIRT_COLORS.map(({ name, hex }) => (
                <button
                  key={hex}
                  type="button"
                  className={`shirt-swatch ${shirtBgColor.toUpperCase() === hex ? 'active' : ''}`}
                  style={{ background: hex }}
                  title={name}
                  aria-label={name}
                  aria-pressed={shirtBgColor.toUpperCase() === hex}
                  onClick={() => onChangeShirtBg(hex)}
                />
              ))}
              <button
                type="button"
                className={`shirt-swatch shirt-swatch-transparent ${shirtBgColor === TRANSPARENT_BACKGROUND ? 'active' : ''}`}
                title="Transparan"
                aria-label="Transparan"
                aria-pressed={shirtBgColor === TRANSPARENT_BACKGROUND}
                onClick={() => onChangeShirtBg(TRANSPARENT_BACKGROUND)}
              />
              <input
                type="color"
                className="shirt-color-input"
                value={shirtBgColor === TRANSPARENT_BACKGROUND ? '#FFFFFF' : shirtBgColor}
                title="Warna custom"
                aria-label="Warna custom"
                onChange={(e) => onChangeShirtBg(e.target.value.toUpperCase())}
              />
            </div>
            <div className="canvas-preview-actions">
              <div className="canvas-zoom-controls" role="group" aria-label="Kontrol preview">
                <div className="preview-action-controls" role="group" aria-label="Aksi warna">
                <button
                  type="button"
                  className="btn btn-sm preview-tool-button preview-action-button"
                  aria-label="Undo"
                  data-tooltip="Undo (Ctrl+Z)"
                  title="Urungkan perubahan terakhir (Ctrl+Z)"
                  disabled={undoCount === 0 && (!canUndo || !onUndo)}
                  onClick={() => {
                    // One merged Undo button: first drain ConfigureView's own
                    // history (cross placement / layer delete), then App's
                    // editor history (size, layers, shirt color).
                    if (undoCount > 0) {
                      undoLastAction();
                      return;
                    }
                    onUndo?.();
                  }}
                >
                  <Undo2 size={15} />
                </button>
                <button
                  type="button"
                  className="btn btn-sm preview-tool-button preview-action-button"
                  aria-label="Ulangi perubahan"
                  title="Ulangi (Ctrl+Shift+Z)"
                  disabled={!canRedo || !onRedo}
                  onClick={() => onRedo?.()}
                >
                  <RotateCcw size={15} />
                </button>
                <span className="preview-tool-divider" aria-hidden="true" />
                <button
                  type="button"
                  className={`btn btn-sm preview-tool-button preview-action-button ${isContourInspection ? 'btn-primary' : 'btn-secondary'}`}
                  aria-label="Inspeksi kontur"
                  data-tooltip="Tampilkan bagian kontur yang terbuka dan tertutup"
                  aria-pressed={isContourInspection}
                  disabled={!focusedLayer || !focusedLayer.visible}
                  onClick={() => {
                    if (isContourInspection) {
                      setIsContourInspection(false);
                      return;
                    }
                    setContourInspectionInput({
                      layers,
                      viewBox,
                      designWidthCm,
                      designHeightCm,
                      contourGeometryKey,
                      focusedLayerId,
                    });
                    setContourInspectionResult(null);
                    setContourInspectionRequest((request) => request + 1);
                    setIsContourInspection(true);
                  }}
                >
                  <Eye size={15} />
                </button>
                <span className="preview-tool-divider" aria-hidden="true" />
                <button
                  type="button"
                  className="btn btn-sm preview-tool-button preview-action-button preview-tool-danger"
                  aria-label={
                    selectedLayerIds.length > 0
                      ? `Hapus ${selectedLayerIds.length} warna terpilih`
                      : focusedLayer
                        ? `Hapus warna ${focusedLayer.name}`
                        : 'Fokuskan warna untuk menghapus'
                  }
                  data-tooltip={
                    selectedLayerIds.length > 0
                      ? `Hapus ${selectedLayerIds.length} warna terpilih`
                      : focusedLayer
                        ? `Hapus warna ${focusedLayer.name}`
                        : 'Fokuskan warna untuk menghapus'
                  }
                  disabled={(selectedLayerIds.length === 0 && !focusedLayer) || isSavingColorChanges}
                  onClick={deleteSelectedLayers}
                >
                  <Trash2 size={15} />
                </button>
                <button
                  type="button"
                  className="btn btn-sm preview-tool-button preview-action-button preview-tool-danger"
                  aria-label="Reset warna dan cross"
                  data-tooltip="Reset semua warna dan cross"
                  onClick={() => {
                    resetCrosses();
                    onResetLayers();
                  }}
                >
                  <RotateCcw size={15} />
                </button>
                <span className="preview-tool-divider" aria-hidden="true" />
                <button
                  type="button"
                  className="btn btn-sm btn-secondary preview-tool-button preview-action-button"
                  aria-label={
                    focusedLayer
                      ? focusedLayer.visible
                        ? `Sembunyikan ${focusedLayer.name}`
                        : `Tampilkan ${focusedLayer.name}`
                      : 'Fokuskan warna untuk mengubah tampilannya'
                  }
                  data-tooltip={
                    focusedLayer
                      ? focusedLayer.visible
                        ? `Sembunyikan ${focusedLayer.name}`
                        : `Tampilkan ${focusedLayer.name}`
                      : 'Fokuskan warna untuk mengubah tampilannya'
                  }
                  disabled={!focusedLayer}
                  onClick={toggleFocusedLayerVisibility}
                >
                  {focusedLayer?.visible ? <Eye size={15} /> : <EyeOff size={15} />}
                </button>
                </div>
                <span className="preview-tool-divider" aria-hidden="true" />
                <div className="preview-tool-controls" role="group" aria-label="Alat pratinjau">
                  <button
                    id="preview-tool-crosshair"
                    type="button"
                    className={`btn btn-sm preview-tool-button preview-tool-cross ${previewTool === 'crosshair' ? 'btn-primary' : 'btn-secondary'}`}
                    aria-label="Alat Crosshair"
                    data-tooltip="Pasang cross pada preview"
                    aria-pressed={previewTool === 'crosshair'}
                    disabled={isSingleColorDesign}
                    onClick={() => selectPreviewTool('crosshair')}
                  >
                    <Crosshair size={15} />
                  </button>
                  <button
                    id="preview-tool-hand"
                    type="button"
                    className={`btn btn-sm preview-tool-button ${previewTool === 'hand' ? 'btn-primary' : 'btn-secondary'}`}
                    aria-label="Alat tangan: geser layar"
                    data-tooltip="Tahan Spasi untuk menggeser layar"
                    aria-pressed={previewTool === 'hand'}
                    disabled={isSingleColorDesign}
                    onClick={() => selectPreviewTool('hand')}
                  >
                    <Hand size={15} />
                  </button>
                  <button
                    id="preview-tool-cursor"
                    type="button"
                    className={`btn btn-sm preview-tool-button ${previewTool === 'cursor' ? 'btn-primary' : 'btn-secondary'}`}
                    aria-label="Alat kursor"
                    data-tooltip="Klik warna pada preview untuk memilih"
                    aria-pressed={previewTool === 'cursor'}
                    onClick={() => selectPreviewTool('cursor')}
                  >
                    <MousePointer2 size={15} />
                  </button>
                </div>
                <span className="preview-tool-divider" aria-hidden="true" />
                <div className="preview-zoom-controls" role="group" aria-label="Zoom preview">
                  <button
                    type="button"
                    className="btn btn-sm btn-secondary preview-tool-button preview-action-button"
                    aria-label="Perkecil preview"
                    data-tooltip="Perkecil preview"
                    disabled={zoom <= 50}
                    onClick={(event) => {
                      setZoomAroundPoint(zoomRef.current - 25);
                      event.currentTarget.blur();
                    }}
                  >
                    <ZoomOut size={15} />
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-secondary preview-tool-button preview-action-button"
                    aria-label="Perbesar preview"
                    data-tooltip="Perbesar preview"
                    disabled={zoom >= 300}
                    onClick={(event) => {
                      setZoomAroundPoint(zoomRef.current + 25);
                      event.currentTarget.blur();
                    }}
                  >
                    <ZoomIn size={15} />
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-secondary preview-tool-button preview-action-button"
                    aria-label="Sesuaikan preview"
                    data-tooltip="Sesuaikan preview"
                    disabled={zoom === 100}
                    onClick={(event) => {
                      resetPreviewZoom();
                      event.currentTarget.blur();
                    }}
                  >
                    <Maximize2 size={14} />
                  </button>
                </div>
              {isContourInspection && (
                <div className="contour-inspection-legend" role="status">
                  {inspectionMatchesFocusedLayer && contourInspectionResult?.error ? (
                    <span className="contour-inspection-error">
                      {contourInspectionResult?.error}
                    </span>
                  ) : !focusedLayer ? (
                    <span>Pilih layer warna untuk diperiksa</span>
                  ) : !focusedLayer.contourMm ? (
                    <span>Layer ini belum memiliki kontur</span>
                  ) : !inspectionMatchesFocusedLayer ? (
                    <span>
                      {contourInspectionResult
                        ? 'Pengaturan berubah. Aktifkan ulang inspeksi untuk memperbarui.'
                        : 'Menghitung area kontur…'}
                    </span>
                  ) : (
                    <>
                      <span>
                        <i className="contour-inspection-swatch contour-inspection-swatch--exposed" />
                        Kontur terbuka
                      </span>
                      <span>
                        <i className="contour-inspection-swatch contour-inspection-swatch--covered" />
                        Tertutup layer atas
                      </span>
                    </>
                  )}
                </div>
              )}
              </div>
              <button
                id="process-separation-btn"
                type="button"
                className="btn btn-lg process-separation-btn"
                onClick={onProcess}
                disabled={isProcessing}
                aria-busy={isProcessing}
              >
                {isProcessing ? 'Menyiapkan layer…' : 'Proses Pecah Warna'}
                <ArrowRight size={17} />
              </button>
            </div>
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
                className="artboard-zoom-frame"
                style={{
                  width: renderedWidth,
                  height: renderedHeight,
                }}
              >
                <div
                className={`artboard-sheet ${shirtBgColor === TRANSPARENT_BACKGROUND ? 'transparent-preview' : ''}`}
                style={{
                  width: fitWidth,
                  height: fitHeight,
                  transform: `scale(${zoom / 100})`,
                  backgroundColor:
                    shirtBgColor === TRANSPARENT_BACKGROUND ? 'transparent' : shirtBgColor,
                }}
              >
              <svg
                ref={svgRef}
                className={`artboard-svg ${previewTool === 'crosshair' ? 'crosshair-cursor' : previewTool === 'cursor' ? 'cursor-tool' : 'hand-cursor'} ${isPanning ? 'is-panning' : ''}`}
                viewBox={`${bounds.minX} ${bounds.minY} ${bounds.widthCm} ${bounds.heightCm}`}
                tabIndex={crossConfig.preset === 'custom' && previewTool === 'crosshair' ? 0 : -1}
                aria-label={
                  crossConfig.preset === 'custom' && previewTool === 'crosshair'
                    ? 'Kanvas penempatan cross. Gunakan tombol panah untuk memilih posisi, lalu Enter atau Spasi untuk memasang.'
                    : undefined
                }
                onFocus={(e) => {
                  if (
                    previewToolRef.current === 'crosshair' &&
                    e.target === e.currentTarget &&
                    !pointerInteractionRef.current
                  ) {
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

                <g
                  transform={`translate(${-viewBox.x * previewScaleX}, ${-viewBox.y * previewScaleY}) scale(${previewScaleX}, ${previewScaleY})`}
                >
                  {layers.map((layer, layerIndex) => {
                    if (!layer.visible) return null;
                    const dimInspectionLayer =
                      isContourInspection && layer.id !== focusedLayerId;
                    const layerOpacity = dimInspectionLayer
                      ? layerIndex > focusedLayerIndex ? 0.18 : 0.08
                      : focusedLayerId && focusedLayerId !== layer.id
                        ? 0.16
                        : undefined;
                    const orderedPrimitives =
                      orderedVisibleLayerPrimitives.get(layer.id) ?? [];
                    return (
                      <g key={layer.id} opacity={layerOpacity}>
                        {orderedPrimitives.map((primitive) =>
                          createElement(primitive.tagName, {
                            ...toReactSvgAttributes(primitive.attributes),
                            key: primitive.id,
                            'data-configure-layer-id': layer.id,
                            fill:
                              primitive.paintType === 'fill' ? layer.color : 'none',
                            stroke:
                              primitive.paintType === 'stroke' ? layer.color : 'none',
                            style: { cursor: 'pointer' },
                          }),
                        )}
                      </g>
                    );
                  })}
                  {isContourInspection &&
                    inspectionMatchesFocusedLayer &&
                    contourInspectionPrimitives.map((primitive) =>
                      createElement(primitive.tagName, {
                        ...toReactSvgAttributes(primitive.attributes),
                        key: primitive.id,
                        'data-configure-layer-id': focusedLayerId,
                        fill: primitive.attributes.fill,
                        stroke: 'none',
                        opacity: 0.88,
                        pointerEvents: 'none',
                      }),
                    )}
                </g>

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
                    isSelected ? '#C83E2B' : crossColor,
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
                        setSelectedPointId(pt.id);
                        setFocusedPointId(
                          pointerInteractionRef.current ? null : pt.id,
                        );
                      }}
                      onBlur={() => setFocusedPointId(null)}
                      onKeyDown={(e) => handlePointKeyDown(e, pt.id)}
                      onPointerDown={(e) => handlePointPointerDown(e, pt.id)}
                      onContextMenu={(e) => handlePointContextMenu(e, pt.id)}
                      onPointerEnter={(e) => handlePointPointerEnter(e, pt.id)}
                      onPointerLeave={() =>
                        setCrossHoverHint((current) => current?.id === pt.id ? null : current)
                      }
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
                          stroke="#C83E2B"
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
              {crossHoverHint && previewTool === 'crosshair' && !draggingId && (
                <div
                  className="cross-hover-hint"
                  role="tooltip"
                  aria-hidden="true"
                  style={{ left: crossHoverHint.left, top: crossHoverHint.top }}
                >
                  Klik kanan untuk menghapus
                </div>
              )}
            </div>
          </div>

        </div>
      </div>
    </section>
  );
}
