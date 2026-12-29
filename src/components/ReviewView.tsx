import {
  createElement,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import {
  ArrowLeft,
  Download,
  Eye,
  EyeOff,
  GripVertical,
  Merge,
  MousePointer2,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { isLightColor, isPureWhiteColor } from '../lib/colorNames';
import {
  computeArtboardBounds,
  getCrossStrokeForBg,
  renderCrossMarkSvg,
} from '../lib/crossMarks';
import { calculatePdfLayout, COLOR_REFERENCE_GAP_CM } from '../lib/pdfExporter';
import {
  autoMergeSimilarLayers,
  buildLayerContourPrimitives,
  renderColorLayersMarkup,
  renderLayerPrimitivesMarkup,
} from '../lib/svgProcessor';
import type {
  ColorLayer,
  CrossConfig,
  DesignRecord,
  PdfExportOptions,
} from '../types';
import { TRANSPARENT_BACKGROUND } from '../types';

interface ReviewViewProps {
  design: DesignRecord;
  viewBox: { x: number; y: number; width: number; height: number };
  designWidthCm: number;
  designHeightCm: number;
  crossConfig: CrossConfig;
  shirtBgColor: string;
  sourceLayers: ColorLayer[];
  layers: ColorLayer[];
  enableObjectEditing: boolean;
  isAdmin: boolean;
  hasUnsavedColorChanges: boolean;
  isSavingColorChanges: boolean;
  onChangeLayers: (next: ColorLayer[]) => void;
  onPersistableLayerChange: (next: ColorLayer[]) => void;
  onDeleteLayer: (layer: ColorLayer, nextLayers: ColorLayer[]) => void;
  onSaveColorChanges: () => void;
  onToggleBaseBlockFillHoles: (fillHoles: boolean) => Promise<void>;
  onMergeSelected: (ids: string[]) => void;
  onAutoMerge: (threshold: number) => void;
  onResetLayers: () => void;
  onBackToConfigure: () => void;
  onOpenPdfModal: () => void;
  onPrefetchPdfModal: () => void;
}

type ReviewViewFilter = 'both' | 'color' | 'bw';
type LayerContourResult = {
  contourMm: number;
  sourcePrimitives: ColorLayer['primitives'];
  primitives: ColorLayer['primitives'];
  error?: string;
};

export function ReviewView({
  design,
  viewBox,
  designWidthCm,
  designHeightCm,
  crossConfig,
  shirtBgColor,
  sourceLayers,
  layers,
  enableObjectEditing,
  isAdmin,
  hasUnsavedColorChanges,
  isSavingColorChanges,
  onChangeLayers,
  onPersistableLayerChange,
  onDeleteLayer,
  onSaveColorChanges,
  onToggleBaseBlockFillHoles,
  onMergeSelected,
  onAutoMerge,
  onResetLayers,
  onBackToConfigure,
  onOpenPdfModal,
  onPrefetchPdfModal,
}: ReviewViewProps) {
  const [viewFilter, setViewFilter] = useState<ReviewViewFilter>('both');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [autoThreshold, setAutoThreshold] = useState(48);
  const [contourResults, setContourResults] = useState<Record<string, LayerContourResult>>({});
  const [draggedLayerId, setDraggedLayerId] = useState<string | null>(null);
  const [dragOverLayerId, setDragOverLayerId] = useState<string | null>(null);
  const [focusedContourLayerId, setFocusedContourLayerId] = useState<string | null>(null);
  const [focusedLayerId, setFocusedLayerId] = useState<string | null>(null);
  const [objectSelectionMode, setObjectSelectionMode] = useState<'single' | 'multiple'>('single');
  const [contourDrafts, setContourDrafts] = useState<Record<string, string>>({});
  const [showSourcePreview, setShowSourcePreview] = useState(false);
  const [selectedPrimitiveIds, setSelectedPrimitiveIds] = useState<string[]>([]);
  const [targetLayerId, setTargetLayerId] = useState('');
  const [selectionBox, setSelectionBox] = useState<{ x: number; y: number; width: number; height: number } | null>(null);
  const [updatingBaseBlock, setUpdatingBaseBlock] = useState(false);
  const [baseBlockError, setBaseBlockError] = useState<string | null>(null);
  const contourRequestRef = useRef(0);
  const stripScrollRef = useRef<HTMLDivElement | null>(null);
  const selectionDragRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startSvgX: number;
    startSvgY: number;
    dragged: boolean;
    clickedPrimitiveId: string | null;
  } | null>(null);

  useEffect(() => {
    if (!showSourcePreview) return;
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') setShowSourcePreview(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showSourcePreview]);

  const scaleX = designWidthCm / viewBox.width;
  const scaleY = designHeightCm / viewBox.height;
  const colorReferenceLayers = sourceLayers.length > 1 ? sourceLayers : [];
  const hasMergedLayers = layers.some((layer) => layer.originalColors.length > 1);
  const previewReferenceLayers = hasMergedLayers
    ? layers.filter((layer) => layer.kind !== 'base-block')
    : colorReferenceLayers;
  const layersWithContours = useMemo(
    () =>
      layers.map((layer) => {
        const result = contourResults[layer.id];
        return layer.contourMm &&
          result?.contourMm === layer.contourMm &&
          result.sourcePrimitives === layer.primitives
          ? { ...layer, primitives: result.primitives }
          : layer;
      }),
    [contourResults, layers],
  );
  const listedLayers = layersWithContours.filter(
    (layer) => !isPureWhiteColor(layer.color),
  );
  const objectTargetLayers = layers.filter((layer) => layer.kind !== 'base-block');
  const effectiveTargetLayerId = objectTargetLayers.some((layer) => layer.id === targetLayerId)
    ? targetLayerId
    : objectTargetLayers[0]?.id ?? '';
  const selectedPrimitives = layers.flatMap((layer) =>
    layer.primitives
      .filter((primitive) => selectedPrimitiveIds.includes(primitive.id))
      .map((primitive) => ({ layer, primitive })),
  );
  const orderedPrimitives = layers
    .filter((layer) => layer.kind !== 'base-block')
    .flatMap((layer) =>
      layer.primitives.map((primitive) => ({ layer, primitive })),
    )
    .sort((a, b) => a.primitive.order - b.primitive.order);
  const finalLayers = useMemo(
    () => layersWithContours.filter(
      (layer) => layer.visible && !isPureWhiteColor(layer.color),
    ),
    [layersWithContours],
  );
  const pendingContourLayers = layers.filter(
    (layer) =>
      layer.contourMm &&
      (contourResults[layer.id]?.contourMm !== layer.contourMm ||
        contourResults[layer.id]?.sourcePrimitives !== layer.primitives),
  );
  const contourErrors = layers.flatMap((layer) => {
    const result = contourResults[layer.id];
    return layer.contourMm &&
      result?.contourMm === layer.contourMm &&
      result.sourcePrimitives === layer.primitives &&
      result.error
      ? [`${layer.name}: ${result.error}`]
      : [];
  });
  const contourPadCm =
    Math.max(0, ...layers.map((layer) => layer.contourMm ?? 0)) / 10;
  const bounds = useMemo(
    () => computeArtboardBounds(designWidthCm, designHeightCm, crossConfig, 0.25 + contourPadCm),
    [contourPadCm, designHeightCm, designWidthCm, crossConfig],
  );

  useEffect(() => {
    const requestId = ++contourRequestRef.current;
    const pending = layers.filter(
      (layer) =>
        layer.contourMm &&
        (contourResults[layer.id]?.contourMm !== layer.contourMm ||
          contourResults[layer.id]?.sourcePrimitives !== layer.primitives),
    );
    if (pending.length === 0) return;

    void Promise.all(
      pending.map(async (layer): Promise<[string, LayerContourResult]> => {
        const contourMm = layer.contourMm ?? 0;
        try {
          const primitives = await buildLayerContourPrimitives(
            layer,
            viewBox,
            designWidthCm,
            designHeightCm,
            contourMm,
          );
          return [layer.id, { contourMm, sourcePrimitives: layer.primitives, primitives }];
        } catch (error) {
          return [
            layer.id,
            {
              contourMm,
              sourcePrimitives: layer.primitives,
              primitives: layer.primitives,
              error: error instanceof Error ? error.message : 'Gagal membuat kontur.',
            },
          ];
        }
      }),
    ).then((results) => {
      if (requestId !== contourRequestRef.current) return;
      setContourResults((current) => ({
        ...current,
        ...Object.fromEntries(results),
      }));
    });

    return () => {
      contourRequestRef.current += 1;
    };
  }, [contourResults, designHeightCm, designWidthCm, layers, viewBox]);

  const previewLayoutOptions: PdfExportOptions = useMemo(
    () => ({
      mode: 'both',
      gapCm: 1.0,
      marginCm: 0.6,
      includeLabels: true,
      includeShirtBgOnColor: false,
      shirtBgColor,
      designWidthCm,
      designHeightCm,
      fileName: design.fileName,
    }),
    [design.fileName, designHeightCm, designWidthCm, shirtBgColor]
  );

  const pdfSingleRowLayout = useMemo(
    () =>
      calculatePdfLayout(finalLayers.length, crossConfig, {
        ...previewLayoutOptions,
        mode: 'color',
      }, Math.max(0, ...finalLayers.map((layer) => layer.contourMm ?? 0)), colorReferenceLayers.length > 0),
    [colorReferenceLayers.length, crossConfig, finalLayers, previewLayoutOptions]
  );

  const autoMergePreviewCount = useMemo(
    () =>
      autoMergeSimilarLayers(
        layers.filter((layer) => !isPureWhiteColor(layer.color)),
        autoThreshold,
      ).length,
    [autoThreshold, layers]
  );

  const selectPrimitive = (primitiveId: string) => {
    setSelectedPrimitiveIds((current) => {
      if (objectSelectionMode === 'single') return [primitiveId];
      return current.includes(primitiveId)
        ? current.filter((id) => id !== primitiveId)
        : [...current, primitiveId];
    });
  };

  const moveSelectedPrimitives = () => {
    if (!selectedPrimitiveIds.length || !effectiveTargetLayerId) return;
    const target = layers.find((layer) => layer.id === effectiveTargetLayerId);
    if (!target) return;

    const moving = layers.flatMap((layer) =>
      layer.id === effectiveTargetLayerId
        ? []
        : layer.primitives
            .filter((primitive) => selectedPrimitiveIds.includes(primitive.id))
            .map((primitive) => primitive),
    );
    if (moving.length === 0) return;

    const nextLayers = layers.map((layer) => {
      if (layer.kind === 'base-block') return layer;
      if (layer.id === effectiveTargetLayerId) {
        return {
          ...layer,
          primitives: [
            ...layer.primitives,
            ...moving,
          ].sort((a, b) => a.order - b.order),
          originalColors: Array.from(new Set([
            ...layer.primitives.map((primitive) => primitive.originalColor),
            ...moving.map((primitive) => primitive.originalColor),
          ])),
        };
      }
      const primitives = layer.primitives.filter(
        (primitive) => !selectedPrimitiveIds.includes(primitive.id),
      );
      return {
        ...layer,
        primitives,
        originalColors: Array.from(new Set(
          primitives.map((primitive) => primitive.originalColor),
        )),
      };
    }).filter((layer) => layer.kind === 'base-block' || layer.primitives.length > 0);
    onChangeLayers(nextLayers);
    setSelectedPrimitiveIds([]);
  };

  const deleteSelectedPrimitives = useCallback(() => {
    if (!selectedPrimitiveIds.length) return;
    const remaining = layers
      .filter((layer) => layer.kind !== 'base-block')
      .map((layer) => ({
        ...layer,
        primitives: layer.primitives.filter(
          (primitive) => !selectedPrimitiveIds.includes(primitive.id),
        ),
        originalColors: Array.from(new Set(
          layer.primitives
            .filter((primitive) => !selectedPrimitiveIds.includes(primitive.id))
            .map((primitive) => primitive.originalColor),
        )),
      }))
      .filter((layer) => layer.primitives.length > 0);
    onChangeLayers(remaining);
    setSelectedPrimitiveIds([]);
  }, [layers, onChangeLayers, selectedPrimitiveIds]);

  useEffect(() => {
    if (!enableObjectEditing || selectedPrimitiveIds.length === 0) return;

    const handleDeleteKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Delete' && event.key !== 'Backspace') return;
      const target = event.target;
      if (
        target instanceof Element &&
        target.closest('input, textarea, select, [contenteditable="true"]')
      ) {
        return;
      }

      event.preventDefault();
      deleteSelectedPrimitives();
    };

    window.addEventListener('keydown', handleDeleteKey);
    return () => window.removeEventListener('keydown', handleDeleteKey);
  }, [deleteSelectedPrimitives, enableObjectEditing, selectedPrimitiveIds.length]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleMergeClick = () => {
    if (selectedIds.length < 2) return;
    onMergeSelected(selectedIds);
    setSelectedIds([]);
  };

  const handleAutoMerge = () => {
    onAutoMerge(autoThreshold);
    setSelectedIds([]);
  };

  const updateLayer = (id: string, patch: Partial<ColorLayer>) => {
    const nextLayers = layers.map((layer) =>
      layer.id === id ? { ...layer, ...patch } : layer,
    );
    const changedLayer = layers.find((layer) => layer.id === id);
    if (
      patch.name !== undefined ||
      (patch.color !== undefined && changedLayer?.kind !== 'base-block')
    ) {
      onPersistableLayerChange(nextLayers);
    } else {
      onChangeLayers(nextLayers);
    }
  };

  const toggleBaseBlockFillHoles = async (fillHoles: boolean) => {
    setUpdatingBaseBlock(true);
    setBaseBlockError(null);
    try {
      await onToggleBaseBlockFillHoles(fillHoles);
    } catch (error) {
      setBaseBlockError(
        error instanceof Error ? error.message : 'Gagal memperbarui BLOK.',
      );
    } finally {
      setUpdatingBaseBlock(false);
    }
  };

  const focusPdfLayer = (id: string) => {
    const strip = stripScrollRef.current;
    const target = Array.from(
      strip?.querySelectorAll<HTMLElement>('[data-pdf-layer-id]') ?? [],
    ).find((item) => item.dataset.pdfLayerId === id);
    if (!strip || !target) return;

    setFocusedLayerId(id);
    const stripRect = strip.getBoundingClientRect();
    const targetRect = target.getBoundingClientRect();
    const targetLeft = strip.scrollLeft + targetRect.left - stripRect.left;
    strip.scrollTo({
      left: targetLeft - (strip.clientWidth - targetRect.width) / 2,
      behavior: 'smooth',
    });
  };

  const handleLayerDrop = (event: DragEvent<HTMLDivElement>, targetId: string) => {
    event.preventDefault();
    const sourceId = event.dataTransfer.getData('text/plain') || draggedLayerId;
    setDragOverLayerId(null);
    setDraggedLayerId(null);
    if (!sourceId || sourceId === targetId) return;

    const sourceIndex = layers.findIndex((layer) => layer.id === sourceId);
    const targetIndex = layers.findIndex((layer) => layer.id === targetId);
    if (sourceIndex < 0 || targetIndex < 0) return;

    const nextLayers = [...layers];
    [nextLayers[sourceIndex], nextLayers[targetIndex]] = [
      nextLayers[targetIndex],
      nextLayers[sourceIndex],
    ];
    onChangeLayers(nextLayers);
  };

  const deleteLayer = (layer: ColorLayer) => {
    if (!window.confirm(`Hapus warna "${layer.name}" dari preview dan PDF?`)) return;
    onDeleteLayer(layer, layers.filter((item) => item.id !== layer.id));
    setSelectedIds((prev) => prev.filter((id) => id !== layer.id));
  };

  const colorCrossStroke = getCrossStrokeForBg(shirtBgColor);
  const crossColorSvg = useMemo(
    () =>
      crossConfig.points
        .map((pt) =>
          renderCrossMarkSvg(
            pt,
            crossConfig.shape,
            crossConfig.sizeCm,
            crossConfig.strokeMm,
            colorCrossStroke
          )
        )
        .join(''),
    [colorCrossStroke, crossConfig]
  );
  const crossBwSvg = useMemo(
    () =>
      crossConfig.points
        .map((pt) =>
          renderCrossMarkSvg(pt, crossConfig.shape, crossConfig.sizeCm, crossConfig.strokeMm, '#000000')
        )
        .join(''),
    [crossConfig]
  );

  const renderPlateSvg = (layer: ColorLayer, mode: 'color' | 'bw') => {
    const layerMarkup = renderLayerPrimitivesMarkup(layer, mode);
    const crosses = mode === 'bw' ? crossBwSvg : crossColorSvg;
    return `<g transform="translate(${-viewBox.x * scaleX}, ${-viewBox.y * scaleY}) scale(${scaleX}, ${scaleY})">${layerMarkup}</g><g>${crosses}</g>`;
  };

  const renderColorReferenceSvg = () =>
    `<g transform="translate(${-viewBox.x * scaleX}, ${-viewBox.y * scaleY}) scale(${scaleX}, ${scaleY})">${renderColorLayersMarkup(previewReferenceLayers)}</g><g>${crossColorSvg}</g>`;

  const handlePrimitiveKeyDown = (
    event: KeyboardEvent<SVGElement>,
    primitiveId: string,
  ) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    selectPrimitive(primitiveId);
  };

  const getSvgPoint = (svg: SVGSVGElement, clientX: number, clientY: number) => {
    const matrix = svg.getScreenCTM();
    if (!matrix) return null;
    const point = svg.createSVGPoint();
    point.x = clientX;
    point.y = clientY;
    return point.matrixTransform(matrix.inverse());
  };

  const handleSelectionPointerDown = (event: PointerEvent<SVGSVGElement>) => {
    if (event.button !== 0 || !event.isPrimary || event.pointerType !== 'mouse') return;
    const svg = event.currentTarget;
    const point = getSvgPoint(svg, event.clientX, event.clientY);
    if (!point) return;
    const target = event.target;
    const shape = target instanceof Element
      ? target.closest<SVGElement>('[data-primitive-id]')
      : null;

    selectionDragRef.current = {
      pointerId: event.pointerId,
      startClientX: event.clientX,
      startClientY: event.clientY,
      startSvgX: point.x,
      startSvgY: point.y,
      dragged: false,
      clickedPrimitiveId: shape?.dataset.primitiveId ?? null,
    };
    svg.setPointerCapture(event.pointerId);
  };

  const handleSelectionPointerMove = (event: PointerEvent<SVGSVGElement>) => {
    const drag = selectionDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const point = getSvgPoint(event.currentTarget, event.clientX, event.clientY);
    if (!point) return;

    if (!drag.dragged) {
      const distance = Math.hypot(
        event.clientX - drag.startClientX,
        event.clientY - drag.startClientY,
      );
      if (distance < 4) return;
      drag.dragged = true;
      setSelectedPrimitiveIds([]);
    }

    setSelectionBox({
      x: Math.min(drag.startSvgX, point.x),
      y: Math.min(drag.startSvgY, point.y),
      width: Math.abs(point.x - drag.startSvgX),
      height: Math.abs(point.y - drag.startSvgY),
    });
  };

  const handleSelectionPointerUp = (event: PointerEvent<SVGSVGElement>) => {
    const drag = selectionDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    selectionDragRef.current = null;
    setSelectionBox(null);

    if (!drag.dragged) {
      if (drag.clickedPrimitiveId) selectPrimitive(drag.clickedPrimitiveId);
      else setSelectedPrimitiveIds([]);
      return;
    }

    const startX = Math.min(drag.startClientX, event.clientX);
    const startY = Math.min(drag.startClientY, event.clientY);
    const endX = Math.max(drag.startClientX, event.clientX);
    const endY = Math.max(drag.startClientY, event.clientY);
    const intersectedIds = Array.from(
      event.currentTarget.querySelectorAll<SVGElement>('[data-primitive-id]'),
    )
      .filter((shape) => {
        const bounds = shape.getBoundingClientRect();
        return (
          bounds.right >= startX &&
          bounds.left <= endX &&
          bounds.bottom >= startY &&
          bounds.top <= endY
        );
      })
      .map((shape) => shape.dataset.primitiveId)
      .filter((id): id is string => Boolean(id));
    setSelectedPrimitiveIds(
      objectSelectionMode === 'single' ? intersectedIds.slice(0, 1) : intersectedIds,
    );
  };

  const handleSelectionPointerCancel = () => {
    selectionDragRef.current = null;
    setSelectionBox(null);
  };

  return (
    <section>
      <div className="review-topbar">
        <div className="review-summary-info">
          <div className="review-title-row">
            <button
              type="button"
              className="btn btn-ghost btn-sm review-back-btn"
              onClick={onBackToConfigure}
            >
              <ArrowLeft size={14} />
              Ubah Ukuran/Cross
            </button>
            <h1 className="review-summary-title">{design.title}</h1>
          </div>
          <div className="review-summary-meta">
            <span>
              <strong className="mono">{layers.filter((l) => l.visible).length}</strong> warna aktif
            </span>
            <span>·</span>
            <span>
              Ukuran desain:{' '}
              <strong className="mono">
                {designWidthCm.toFixed(1)} × {designHeightCm.toFixed(1)} cm
              </strong>
            </span>
            <span>·</span>
            <span>
              1 baris PDF
              {colorReferenceLayers.length > 0
                ? ` (jarak referensi ${COLOR_REFERENCE_GAP_CM} cm): `
                : ': '}
              <strong className="mono">
                {pdfSingleRowLayout.pageWidthCm.toFixed(1)} × {pdfSingleRowLayout.pageHeightCm.toFixed(1)} cm
              </strong>
            </span>
          </div>
        </div>

        <div className="review-controls">
          <div className="segmented" role="group" aria-label="Filter tampilan">
            <button
              type="button"
              className={`seg-btn ${viewFilter === 'both' ? 'active' : ''}`}
              onClick={() => setViewFilter('both')}
            >
              Warna + H/P
            </button>
            <button
              type="button"
              className={`seg-btn ${viewFilter === 'color' ? 'active' : ''}`}
              onClick={() => setViewFilter('color')}
            >
              Berwarna
            </button>
            <button
              type="button"
              className={`seg-btn ${viewFilter === 'bw' ? 'active' : ''}`}
              onClick={() => setViewFilter('bw')}
            >
              Hitam-Putih
            </button>
          </div>

          <button
            id="open-pdf-export-btn"
            type="button"
            className="btn btn-primary btn-lg"
            disabled={finalLayers.length === 0 || pendingContourLayers.length > 0 || contourErrors.length > 0}
            onPointerEnter={onPrefetchPdfModal}
            onFocus={onPrefetchPdfModal}
            onClick={onOpenPdfModal}
          >
            <Download size={16} />
            Download PDF Vektor
          </button>
        </div>
      </div>

      {enableObjectEditing && (
        <section className="object-editor-card" aria-labelledby="object-editor-title">
          <div className="object-editor-heading">
            <div>
              <h2 id="object-editor-title">Edit objek SVG</h2>
              <p>Klik bagian gambar, lalu pindahkan ke warna lain atau hapus.</p>
            </div>
            <span className="object-selection-count">
              {selectedPrimitiveIds.length} objek dipilih
            </span>
          </div>
          <div className="object-editor-toolbar">
            <div className="segmented" role="group" aria-label="Mode pilihan objek">
              <button
                type="button"
                className={`seg-btn ${objectSelectionMode === 'single' ? 'active' : ''}`}
                aria-pressed={objectSelectionMode === 'single'}
                onClick={() => {
                  setObjectSelectionMode('single');
                  setSelectedPrimitiveIds((current) => current.slice(-1));
                }}
              >
                <MousePointer2 size={13} />
                Pilih satu
              </button>
              <button
                type="button"
                className={`seg-btn ${objectSelectionMode === 'multiple' ? 'active' : ''}`}
                aria-pressed={objectSelectionMode === 'multiple'}
                onClick={() => setObjectSelectionMode('multiple')}
              >
                Pilih beberapa
              </button>
            </div>
            <label className="object-target-control">
              Pindahkan ke warna
              <select
                value={effectiveTargetLayerId}
                onChange={(event) => setTargetLayerId(event.target.value)}
                disabled={objectTargetLayers.length < 2}
              >
                {objectTargetLayers.map((layer) => (
                  <option key={layer.id} value={layer.id}>{layer.name}</option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={moveSelectedPrimitives}
              disabled={
                selectedPrimitives.length === 0 ||
                !selectedPrimitives.some(({ layer }) => layer.id !== effectiveTargetLayerId)
              }
            >
              Pindahkan objek
            </button>
            <button
              type="button"
              className="btn btn-danger-ghost btn-sm"
              onClick={deleteSelectedPrimitives}
              disabled={selectedPrimitiveIds.length === 0}
            >
              <Trash2 size={13} />
              Hapus objek
            </button>
          </div>
          <div className="object-editor-preview">
            <svg
              viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.width} ${viewBox.height}`}
              role="group"
              aria-label="Pratinjau SVG, klik objek untuk memilih"
              onPointerDown={handleSelectionPointerDown}
              onPointerMove={handleSelectionPointerMove}
              onPointerUp={handleSelectionPointerUp}
              onPointerCancel={handleSelectionPointerCancel}
            >
              {orderedPrimitives.map(({ layer, primitive }) => {
                const isSelected = selectedPrimitiveIds.includes(primitive.id);
                const primitiveProps = {
                  ...primitive.attributes,
                  key: primitive.id,
                  'data-primitive-id': primitive.id,
                  fill: primitive.paintType === 'fill' ? layer.color : 'none',
                  stroke: primitive.paintType === 'stroke' ? layer.color : 'none',
                  onKeyDown: (event: KeyboardEvent<SVGElement>) =>
                    handlePrimitiveKeyDown(event, primitive.id),
                  role: 'button',
                  tabIndex: 0,
                  'aria-label': `Objek ${primitive.order + 1}, warna ${layer.name}`,
                  className: 'object-editor-shape',
                };
                return (
                  <g key={primitive.id}>
                    {createElement(primitive.tagName, primitiveProps)}
                    {isSelected && createElement(primitive.tagName, {
                      ...primitive.attributes,
                      key: `selected-${primitive.id}`,
                      fill: 'none',
                      stroke: '#ff8a00',
                      strokeWidth: '2.5',
                      vectorEffect: 'non-scaling-stroke',
                      pointerEvents: 'none',
                      'aria-hidden': true,
                    })}
                  </g>
                );
              })}
              {selectionBox && (
                <rect
                  x={selectionBox.x}
                  y={selectionBox.y}
                  width={selectionBox.width}
                  height={selectionBox.height}
                  className="object-selection-marquee"
                  pointerEvents="none"
                />
              )}
            </svg>
          </div>
          <p className="object-editor-note">
            Setiap bentuk atau path dapat dipilih sebagai satu objek. Bagian di dalam satu path
            gabungan belum dapat dipilih terpisah. Tahan klik kiri lalu seret untuk memilih area.
            Tekan Delete atau Backspace untuk menghapus pilihan.
            {selectedPrimitiveIds.length > 0 && layers.some((layer) => layer.kind === 'base-block') &&
              ' Jika objek dihapus, layer BLOK otomatis ikut dihapus agar bentuknya tidak tertinggal.'}
          </p>
        </section>
      )}

      <div className="workbench review-workbench">
        <div className="review-right-rail">
        {/* Horizontal 1-Page PDF Schematic Strip */}
        <div className="pdf-strip-card review-pdf-strip">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <strong style={{ fontSize: 13 }}>
              Skema Susunan PDF
            </strong>
            <span className="mono" style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
              {pdfSingleRowLayout.columns} kolom × {pdfSingleRowLayout.itemWidthCm.toFixed(1)} cm
            </span>
          </div>

          <div className="strip-scroll" ref={stripScrollRef}>
            {colorReferenceLayers.length > 0 && (
              <div className="strip-column" key="strip-source-color">
                <button
                  type="button"
                  className="strip-source-preview-button"
                  aria-label={`Buka pratinjau gambar asli ${design.title}`}
                  onClick={() => setShowSourcePreview(true)}
                >
                  <div className="strip-item">
                    <div
                      className="strip-item-canvas"
                      style={{
                        background:
                          shirtBgColor === TRANSPARENT_BACKGROUND
                            ? 'transparent'
                            : shirtBgColor,
                      }}
                    >
                      <svg
                        viewBox={`${bounds.minX} ${bounds.minY} ${bounds.widthCm} ${bounds.heightCm}`}
                        style={{ width: '100%', height: 'auto', display: 'block' }}
                        dangerouslySetInnerHTML={{ __html: renderColorReferenceSvg() }}
                      />
                    </div>
                    <div className="strip-item-label">
                      <span className="palette-dot" style={{ background: '#8b5cf6', width: 10, height: 10 }} />
                      <span>{hasMergedLayers ? 'Warna Gabungan' : 'Warna Asli'}</span>
                    </div>
                  </div>
                </button>
                {finalLayers.length > 0 && (
                  <span className="strip-gap-indicator">{COLOR_REFERENCE_GAP_CM} cm</span>
                )}
              </div>
            )}
            {finalLayers.map((layer, idx) => (
              <div
                key={`strip-${layer.id}`}
                className="strip-column"
                data-pdf-layer-id={layer.id}
                aria-current={focusedLayerId === layer.id ? 'true' : undefined}
              >
                <div className={`strip-item ${focusedLayerId === layer.id ? 'is-focused' : ''}`}>
                  <div
                    className="strip-item-canvas"
                    style={{
                      background:
                        viewFilter === 'bw'
                          ? '#FFFFFF'
                          : shirtBgColor === TRANSPARENT_BACKGROUND
                          ? 'transparent'
                          : isLightColor(layer.color) && shirtBgColor.toUpperCase() === '#FFFFFF'
                          ? 'transparent'
                          : shirtBgColor,
                    }}
                  >
                    <svg
                      viewBox={`${bounds.minX} ${bounds.minY} ${bounds.widthCm} ${bounds.heightCm}`}
                      style={{ width: '100%', height: 'auto', display: 'block' }}
                      dangerouslySetInnerHTML={{
                        __html: renderPlateSvg(layer, viewFilter === 'bw' ? 'bw' : 'color'),
                      }}
                    />
                  </div>
                  <div className="strip-item-label">
                    <span
                      className="palette-dot"
                      style={{ background: viewFilter === 'bw' ? '#000' : layer.color, width: 10, height: 10 }}
                    />
                    <span>{idx + 1}.</span>
                    <input
                      type="text"
                      className="strip-item-name-input"
                      value={layer.name}
                      aria-label={`Nama warna pecahan ${idx + 1}`}
                      title="Klik untuk mengubah nama warna"
                      onChange={(event) => updateLayer(layer.id, { name: event.target.value })}
                    />
                  </div>
                </div>
                {idx < finalLayers.length - 1 && (
                  <span className="strip-gap-indicator">1 cm</span>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Left layer controls */}
        <aside className="panel-rail review-layer-rail">
          {/* Layer Warna & Gabung Warna */}
          <div className="panel-card">
            <div className="panel-card-header">
              <h2 className="panel-title">Daftar Warna ({listedLayers.length})</h2>
              <div className="layer-header-actions">
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => {
                    setSelectedIds([]);
                    onResetLayers();
                  }}
                  title="Kembalikan warna asli SVG"
                >
                  <RotateCcw size={12} />
                  Reset
                </button>
                {isAdmin && hasUnsavedColorChanges && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={onSaveColorChanges}
                    disabled={isSavingColorChanges}
                  >
                    {isSavingColorChanges ? 'Menyimpan…' : 'Simpan ke galeri'}
                  </button>
                )}
              </div>
            </div>
            <div className="layer-list">
              {listedLayers.map((layer) => {
                const isSelected = selectedIds.includes(layer.id);
                return (
                  <div
                    key={layer.id}
                    className={`layer-row ${isSelected ? 'selected' : ''} ${focusedLayerId === layer.id ? 'pdf-focused' : ''} ${!layer.visible ? 'hidden-layer' : ''} ${draggedLayerId === layer.id ? 'dragging' : ''} ${dragOverLayerId === layer.id ? 'drag-over' : ''}`}
                    draggable={focusedContourLayerId !== layer.id}
                    onClick={(event) => {
                      const target = event.target;
                      if (
                        target instanceof Element &&
                        target.closest('button, input, select, textarea')
                      ) {
                        return;
                      }
                      focusPdfLayer(layer.id);
                    }}
                    onDragStart={(event) => {
                      const target = event.target;
                      if (
                        focusedContourLayerId === layer.id ||
                        !(target instanceof Element) ||
                        target.closest('button, input, select, textarea')
                      ) {
                        event.preventDefault();
                        return;
                      }

                      event.dataTransfer.effectAllowed = 'move';
                      event.dataTransfer.setData('text/plain', layer.id);
                      setDraggedLayerId(layer.id);
                    }}
                    onDragEnd={() => {
                      setDraggedLayerId(null);
                      setDragOverLayerId(null);
                    }}
                    onDragOver={(event) => {
                      event.preventDefault();
                      if (draggedLayerId && draggedLayerId !== layer.id) {
                        setDragOverLayerId(layer.id);
                      }
                    }}
                    onDrop={(event) => handleLayerDrop(event, layer.id)}
                  >
                    <div className="layer-row-top">
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon layer-drag-handle"
                        aria-label={`Seret untuk mengubah posisi ${layer.name}`}
                        title="Seret kartu ini atau ikon untuk mengubah posisi warna"
                      >
                        <GripVertical size={16} />
                      </button>
                      <input
                        id={`select-layer-${layer.id}`}
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelect(layer.id)}
                        title="Centang untuk gabung warna"
                      />
                      <div
                        className="layer-color-swatch"
                        style={{ background: layer.color }}
                        title="Klik untuk ubah warna"
                      >
                        <input
                          type="color"
                          value={layer.color}
                          onChange={(e) =>
                            updateLayer(layer.id, { color: e.target.value.toUpperCase() })
                          }
                        />
                      </div>
                      <input
                        type="text"
                        className="layer-name-input"
                        value={layer.name}
                        aria-label={`Nama warna ${layer.name}`}
                        onFocus={() => setFocusedContourLayerId(layer.id)}
                        onBlur={() => setFocusedContourLayerId(null)}
                        onChange={(e) => updateLayer(layer.id, { name: e.target.value })}
                      />
                      <div className="layer-row-actions">
                        <button
                          type="button"
                          className="btn btn-ghost btn-icon"
                          style={{ width: 28, height: 28 }}
                          title={layer.visible ? 'Sembunyikan layer' : 'Tampilkan layer'}
                          onClick={() => updateLayer(layer.id, { visible: !layer.visible })}
                        >
                          {layer.visible ? <Eye size={14} /> : <EyeOff size={14} />}
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-icon"
                          style={{ width: 28, height: 28, color: 'var(--danger)' }}
                          aria-label={`Hapus warna ${layer.name}`}
                          title={`Hapus warna ${layer.name}`}
                          onClick={() => deleteLayer(layer)}
                          disabled={isSavingColorChanges}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                    <label className="layer-contour-control">
                      <span>Kontur (mm)</span>
                      <input
                        type="number"
                        step="0.1"
                        className="input layer-contour-input"
                        value={contourDrafts[layer.id] ?? layer.contourMm ?? 0}
                        aria-label={`Kontur warna ${layer.name} dalam milimeter`}
                        onFocus={() => {
                          setFocusedContourLayerId(layer.id);
                          setContourDrafts((current) => ({
                            ...current,
                            [layer.id]: String(layer.contourMm ?? 0),
                          }));
                        }}
                        onBlur={() => {
                          setFocusedContourLayerId(null);
                          setContourDrafts((current) => {
                            const { [layer.id]: _draft, ...remaining } = current;
                            return remaining;
                          });
                        }}
                        onChange={(event) => {
                          const rawValue = event.target.value;
                          setContourDrafts((current) => ({
                            ...current,
                            [layer.id]: rawValue,
                          }));
                          if (rawValue.trim() === '') return;
                          const contourMm = Number(rawValue);
                          if (!Number.isFinite(contourMm)) return;
                          updateLayer(layer.id, { contourMm });
                        }}
                      />
                    </label>
                    {layer.kind === 'base-block' && (
                      <label className="layer-contour-control">
                        <input
                          type="checkbox"
                          checked={layer.fillHoles ?? false}
                          disabled={updatingBaseBlock}
                          onChange={(event) =>
                            void toggleBaseBlockFillHoles(event.target.checked)
                          }
                        />
                        <span>Tutup lubang di dalam bentuk</span>
                      </label>
                    )}
                    {contourResults[layer.id]?.contourMm === layer.contourMm &&
                      contourResults[layer.id]?.error && (
                        <p className="layer-contour-error" role="alert">
                          {contourResults[layer.id].error}
                        </p>
                      )}
                  </div>
                );
              })}
            </div>
            {baseBlockError && (
              <p className="layer-contour-error" role="alert">
                BLOK: {baseBlockError}
              </p>
            )}
            {pendingContourLayers.length > 0 && (
              <p className="layer-contour-status" role="status">
                Menghitung kontur vektor...
              </p>
            )}
            {contourErrors.length > 0 && (
              <div className="alert-box alert-error" role="alert">
                {contourErrors.join(' ')}
              </div>
            )}

            {selectedIds.length >= 2 && (
              <div className="merge-bar">
                <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--accent-hover)' }}>
                  {selectedIds.length} warna dipilih untuk digabung
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    id="merge-selected-btn"
                    type="button"
                    className="btn btn-primary btn-sm"
                    style={{ flex: 1 }}
                    onClick={handleMergeClick}
                  >
                    <Merge size={13} />
                    Gabung Warna
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setSelectedIds([])}
                  >
                    Batal
                  </button>
                </div>
              </div>
            )}

            <div className="auto-merge-box">
              <div className="slider-head">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <Sparkles size={13} color="var(--accent)" />
                  Gabung Otomatis Warna Mirip
                </span>
                <span className="mono">{autoThreshold}</span>
              </div>
              <input
                type="range"
                min="10"
                max="120"
                step="2"
                className="range-input"
                value={autoThreshold}
                onChange={(e) => setAutoThreshold(parseInt(e.target.value, 10))}
              />
              <button
                id="auto-merge-btn"
                type="button"
                className="btn btn-secondary btn-sm btn-full"
                style={{ marginTop: 8 }}
                disabled={autoMergePreviewCount >= layers.length}
                onClick={handleAutoMerge}
              >
                <Merge size={13} />
                {autoMergePreviewCount < layers.length
                  ? `Gabung Jadi ${autoMergePreviewCount} Warna`
                  : 'Tidak Ada Warna Mirip'}
              </button>
            </div>
          </div>

        </aside>

        {/* Right Review Panels */}
        <div className="review-detail-rail">
          {/* Detailed Plate Cards */}
          {finalLayers.length === 0 ? (
            <div className="empty-state">
              <h3>Semua layer disembunyikan</h3>
              <p>Tampilkan minimal satu warna di panel kiri untuk melihat hasil pecah warna.</p>
            </div>
          ) : (
            <div className="plates-list">
              {finalLayers.map((layer, idx) => {
                const useTransparentBackdrop =
                  shirtBgColor === TRANSPARENT_BACKGROUND ||
                  (isLightColor(layer.color) && shirtBgColor.toUpperCase() === '#FFFFFF');
                const colorPanelBg = useTransparentBackdrop ? 'transparent' : shirtBgColor;
                const colorPanelCross = getCrossStrokeForBg(shirtBgColor);
                const colorSvgMarkup = `<g transform="translate(${-viewBox.x * scaleX}, ${-viewBox.y * scaleY}) scale(${scaleX}, ${scaleY})">${renderLayerPrimitivesMarkup(
                  layer,
                  'color'
                )}</g><g>${crossConfig.points
                  .map((pt) =>
                    renderCrossMarkSvg(
                      pt,
                      crossConfig.shape,
                      crossConfig.sizeCm,
                      crossConfig.strokeMm,
                      colorPanelCross
                    )
                  )
                  .join('')}</g>`;

                const bwSvgMarkup = renderPlateSvg(layer, 'bw');

                return (
                  <article key={`plate-${layer.id}`} className="plate-card">
                    <div className="plate-header">
                      <div className="plate-header-left">
                        <span className="plate-order-badge">#{idx + 1}</span>
                        <span className="plate-swatch" style={{ background: layer.color }} />
                        <span className="plate-name">{layer.name}</span>
                        {layer.originalColors.length > 1 && (
                          <span className="plate-merged-badge">
                            Gabungan {layer.originalColors.length} warna
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--ink-muted)' }} className="mono">
                        {layer.color.toUpperCase()} · {designWidthCm.toFixed(1)}×{designHeightCm.toFixed(1)} cm
                      </div>
                    </div>

                    <div className={`plate-body ${viewFilter === 'both' ? 'cols-2' : 'cols-1'}`}>
                      {(viewFilter === 'both' || viewFilter === 'color') && (
                        <div className="plate-panel">
                          <div className="plate-panel-tag">
                            <span>Bagian Warna</span>
                            <span className="mono">{layer.color.toUpperCase()}</span>
                          </div>
                          <div className="plate-artboard" style={{ background: colorPanelBg }}>
                            <svg
                              viewBox={`${bounds.minX} ${bounds.minY} ${bounds.widthCm} ${bounds.heightCm}`}
                              dangerouslySetInnerHTML={{ __html: colorSvgMarkup }}
                            />
                          </div>
                          <div className="plate-caption">
                            <div className="plate-caption-left">
                              <span className="palette-dot" style={{ background: layer.color }} />
                              <span>{layer.name}</span>
                            </div>
                            <span className="mono" style={{ color: 'var(--ink-muted)', fontSize: 11 }}>
                              + {crossConfig.points.length} cross
                            </span>
                          </div>
                        </div>
                      )}

                      {(viewFilter === 'both' || viewFilter === 'bw') && (
                        <div className="plate-panel">
                          <div className="plate-panel-tag">
                            <span>Hitam-Putih (Film Afdruk)</span>
                            <span className="mono">K 100%</span>
                          </div>
                          <div className="plate-artboard" style={{ background: '#FFFFFF' }}>
                            <svg
                              viewBox={`${bounds.minX} ${bounds.minY} ${bounds.widthCm} ${bounds.heightCm}`}
                              dangerouslySetInnerHTML={{ __html: bwSvgMarkup }}
                            />
                          </div>
                          <div className="plate-caption">
                            <div className="plate-caption-left">
                              <span className="palette-dot" style={{ background: '#000000' }} />
                              <span>{layer.name} — Film</span>
                            </div>
                            <span className="mono" style={{ color: 'var(--ink-muted)', fontSize: 11 }}>
                              + {crossConfig.points.length} cross
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
        </div>
      </div>
      {showSourcePreview && (
        <div
          className="modal-backdrop"
          onClick={() => setShowSourcePreview(false)}
        >
          <div
            className="modal-card source-preview-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="source-preview-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="modal-header">
              <h2 className="modal-title" id="source-preview-title">
                Pratinjau {hasMergedLayers ? 'Warna Gabungan' : 'Warna Asli'} — {design.title}
              </h2>
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                onClick={() => setShowSourcePreview(false)}
                aria-label="Tutup pratinjau"
              >
                <X size={18} />
              </button>
            </div>
            <div
              className="source-preview-artboard"
              style={{
                background:
                  shirtBgColor === TRANSPARENT_BACKGROUND ? 'transparent' : shirtBgColor,
              }}
            >
              <svg
                viewBox={`${bounds.minX} ${bounds.minY} ${bounds.widthCm} ${bounds.heightCm}`}
                role="img"
                aria-label={`Gambar asli ${design.title}`}
                dangerouslySetInnerHTML={{ __html: renderColorReferenceSvg() }}
              />
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
