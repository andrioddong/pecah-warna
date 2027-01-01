import {
  createElement,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import {
  ArrowLeft,
  ImageDown,
  MousePointer2,
  Redo2,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { isLightColor } from '../lib/colorNames';
import {
  computeArtboardBounds,
  getCrossStrokeForBg,
  renderCrossMarkSvg,
} from '../lib/crossMarks';
import { getDesignDisplayName } from '../lib/designLabels';
import { calculatePdfLayout, COLOR_REFERENCE_GAP_CM } from '../lib/pdfExporter';
import {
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
import { DownloadCloudIcon } from './DownloadCloudIcon';

interface ReviewViewProps {
  design: DesignRecord;
  viewBox: { x: number; y: number; width: number; height: number };
  designWidthCm: number;
  designHeightCm: number;
  crossConfig: CrossConfig;
  isSingleColorDesign: boolean;
  shirtBgColor: string;
  sourceLayers: ColorLayer[];
  layers: ColorLayer[];
  enableObjectEditing: boolean;
  onChangeLayers: (next: ColorLayer[]) => void;
  onBackToConfigure: () => void;
  onOpenPdfModal: () => void;
  onPrefetchPdfModal: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
}

type ReviewViewFilter = 'both' | 'bw';
type LayerContourResult = {
  contourMm: number;
  sourcePrimitives: ColorLayer['primitives'];
  geometryKey: string;
  primitives: ColorLayer['primitives'];
  error?: string;
};
export function ReviewView({
  design,
  viewBox,
  designWidthCm,
  designHeightCm,
  crossConfig,
  isSingleColorDesign,
  shirtBgColor,
  sourceLayers,
  layers,
  enableObjectEditing,
  onChangeLayers,
  onBackToConfigure,
  onOpenPdfModal,
  onPrefetchPdfModal,
  canUndo = false,
  canRedo = false,
  onUndo,
  onRedo,
}: ReviewViewProps) {
  const designDisplayName = getDesignDisplayName(design);
  const [viewFilter, setViewFilter] = useState<ReviewViewFilter>(
    isSingleColorDesign ? 'bw' : 'both',
  );
  const [exportingPng, setExportingPng] = useState(false);
  const [pngError, setPngError] = useState<string | null>(null);
  const [objectSelectionMode, setObjectSelectionMode] = useState<'single' | 'multiple'>('single');
  const [showSourcePreview, setShowSourcePreview] = useState(false);
  const [selectedPrimitiveIds, setSelectedPrimitiveIds] = useState<string[]>([]);
  const [targetLayerId, setTargetLayerId] = useState('');
  const [selectionBox, setSelectionBox] = useState<{ x: number; y: number; width: number; height: number } | null>(null);
  const [contourResults, setContourResults] = useState<Record<string, LayerContourResult>>({});
  const contourResultsRef = useRef(contourResults);
  const contourRequestRef = useRef(0);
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
  const colorReferenceLayers = useMemo(
    () => (sourceLayers.length > 1 ? sourceLayers : []),
    [sourceLayers],
  );
  const hasMergedLayers = layers.some((layer) => layer.originalColors.length > 1);
  const contourGeometryKey = JSON.stringify([
    viewBox.x,
    viewBox.y,
    viewBox.width,
    viewBox.height,
    designWidthCm,
    designHeightCm,
  ]);
  const previewReferenceLayers = hasMergedLayers
    ? layers.filter((layer) => layer.kind !== 'white-underbase')
    : colorReferenceLayers;
  const layersWithContours = useMemo(
    () =>
      layers.map((layer) => {
        const result = contourResults[layer.id];
        return layer.contourMm &&
          result?.contourMm === layer.contourMm &&
          result.sourcePrimitives === layer.primitives &&
          result.geometryKey === contourGeometryKey &&
          !result.error
          ? { ...layer, primitives: result.primitives }
          : layer;
      }),
    [contourGeometryKey, contourResults, layers],
  );
  const objectTargetLayers = useMemo(
    () => layers.filter((layer) => layer.kind !== 'white-underbase'),
    [layers],
  );
  const effectiveTargetLayerId = objectTargetLayers.some((layer) => layer.id === targetLayerId)
    ? targetLayerId
    : objectTargetLayers[0]?.id ?? '';
  const selectedPrimitiveIdSet = useMemo(
    () => new Set(selectedPrimitiveIds),
    [selectedPrimitiveIds],
  );
  const selectedPrimitives = useMemo(
    () =>
      layers.flatMap((layer) =>
        layer.primitives
          .filter((primitive) => selectedPrimitiveIdSet.has(primitive.id))
          .map((primitive) => ({ layer, primitive })),
      ),
    [layers, selectedPrimitiveIdSet],
  );
  const orderedPrimitives = useMemo(
    () =>
      layers
        .flatMap((layer, layerIndex) =>
          layer.kind === 'white-underbase'
            ? []
            : layer.primitives.map((primitive) => ({ layer, layerIndex, primitive })),
        )
        .sort(
          (a, b) =>
            a.layerIndex - b.layerIndex || a.primitive.order - b.primitive.order,
        ),
    [layers],
  );
  const finalLayers = useMemo(
    () => layersWithContours.filter((layer) => layer.visible),
    [layersWithContours],
  );
  const pendingContourLayers = layers.filter((layer) => {
    const result = contourResults[layer.id];
    return layer.contourMm &&
      (result?.contourMm !== layer.contourMm ||
        result.sourcePrimitives !== layer.primitives ||
        result.geometryKey !== contourGeometryKey);
  });
  const contourErrors = layers.flatMap((layer) => {
    const result = contourResults[layer.id];
    return layer.contourMm &&
      result?.contourMm === layer.contourMm &&
      result.sourcePrimitives === layer.primitives &&
      result.geometryKey === contourGeometryKey &&
      result.error
      ? [`${layer.name}: ${result.error}`]
      : [];
  });

  useEffect(() => {
    const requestId = ++contourRequestRef.current;
    const timer = window.setTimeout(() => {
      const pending = layers.filter((layer) => {
        const result = contourResultsRef.current[layer.id];
        return layer.contourMm &&
          (result?.contourMm !== layer.contourMm ||
            result.sourcePrimitives !== layer.primitives ||
            result.geometryKey !== contourGeometryKey);
      });
      void Promise.all(
        pending.map(async (layer) => {
          const contourMm = layer.contourMm ?? 0;
          let result: LayerContourResult;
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
              sourcePrimitives: layer.primitives,
              geometryKey: contourGeometryKey,
              primitives,
            };
          } catch (error) {
            result = {
              contourMm,
              sourcePrimitives: layer.primitives,
              geometryKey: contourGeometryKey,
              primitives: layer.primitives,
              error: error instanceof Error ? error.message : 'Gagal membuat kontur.',
            };
          }
          if (requestId !== contourRequestRef.current) return;
          setContourResults((current) => {
            const next = { ...current, [layer.id]: result };
            contourResultsRef.current = next;
            return next;
          });
        }),
      );
    }, 80);

    return () => {
      window.clearTimeout(timer);
      contourRequestRef.current += 1;
    };
  }, [contourGeometryKey, designHeightCm, designWidthCm, layers, viewBox]);

  const contourPadCm =
    Math.max(0, ...layers.map((layer) => layer.contourMm ?? 0)) / 10;
  const bounds = useMemo(
    () => computeArtboardBounds(designWidthCm, designHeightCm, crossConfig, 0.25 + contourPadCm),
    [contourPadCm, designHeightCm, designWidthCm, crossConfig],
  );

  const previewLayoutOptions: PdfExportOptions = useMemo(
    () => ({
      mode: isSingleColorDesign ? 'bw' : 'both',
      gapCm: 1.0,
      marginCm: 0.6,
      includeLabels: !isSingleColorDesign,
      includeShirtBgOnColor: false,
      shirtBgColor,
      designWidthCm,
      designHeightCm,
      fileName: `${designDisplayName}.svg`,
    }),
    [designDisplayName, designHeightCm, designWidthCm, isSingleColorDesign, shirtBgColor]
  );

  const pdfSingleRowLayout = useMemo(
    () =>
      calculatePdfLayout(finalLayers.length, crossConfig, {
        ...previewLayoutOptions,
        mode: 'color',
      }, Math.max(0, ...finalLayers.map((layer) => layer.contourMm ?? 0)), colorReferenceLayers.length > 0),
    [colorReferenceLayers.length, crossConfig, finalLayers, previewLayoutOptions]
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
      if (layer.kind === 'white-underbase') return layer;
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
    }).filter((layer) => layer.kind === 'white-underbase' || layer.primitives.length > 0);
    onChangeLayers(nextLayers);
    setSelectedPrimitiveIds([]);
  };

  const deleteSelectedPrimitives = useCallback(() => {
    if (!selectedPrimitiveIds.length) return;
    const remaining = layers
      .filter((layer) => layer.kind !== 'white-underbase')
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

  const plateMarkupById = useMemo(
    () =>
      new Map(
        finalLayers.map((layer) => [
          layer.id,
          {
            color: `<g transform="translate(${-viewBox.x * scaleX}, ${-viewBox.y * scaleY}) scale(${scaleX}, ${scaleY})">${renderLayerPrimitivesMarkup(layer, 'color')}</g><g>${crossColorSvg}</g>`,
            bw: `<g transform="translate(${-viewBox.x * scaleX}, ${-viewBox.y * scaleY}) scale(${scaleX}, ${scaleY})">${renderLayerPrimitivesMarkup(layer, 'bw')}</g><g>${crossBwSvg}</g>`,
          },
        ]),
      ),
    [crossBwSvg, crossColorSvg, finalLayers, scaleX, scaleY, viewBox.x, viewBox.y],
  );
  const colorReferenceSvgMarkup = useMemo(
    () =>
      `<g transform="translate(${-viewBox.x * scaleX}, ${-viewBox.y * scaleY}) scale(${scaleX}, ${scaleY})">${renderColorLayersMarkup(previewReferenceLayers)}</g><g>${crossColorSvg}</g>`,
    [
      crossColorSvg,
      previewReferenceLayers,
      scaleX,
      scaleY,
      viewBox.x,
      viewBox.y,
    ],
  );

  const handlePrimitiveKeyDown = (
    event: KeyboardEvent<SVGElement>,
    primitiveId: string,
  ) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    selectPrimitive(primitiveId);
  };

  const handleExportPng = async () => {
    if (exportingPng || finalLayers.length === 0) return;
    setExportingPng(true);
    setPngError(null);
    try {
      const { exportPreviewPng } = await import('../lib/pngExporter');
      const result = await exportPreviewPng(finalLayers, viewBox, crossConfig, {
        designWidthCm,
        designHeightCm,
        backgroundColor: shirtBgColor,
        maxDimensionPx: 2048,
      });
      const objectUrl = URL.createObjectURL(result.blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = `${designDisplayName}-pratinjau.png`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    } catch (error) {
      setPngError(
        error instanceof Error ? error.message : 'Gagal membuat PNG pratinjau.',
      );
    } finally {
      setExportingPng(false);
    }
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
              {isSingleColorDesign ? 'Ubah Ukuran' : 'Ubah Ukuran/Cross'}
            </button>
            <h1 className="review-summary-title">{designDisplayName}</h1>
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
          </div>
        </div>

        <div className="review-controls">
          <div className="segmented" role="group" aria-label="Filter tampilan">
            <button
              type="button"
              className={`seg-btn ${viewFilter === 'both' ? 'active' : ''}`}
              disabled={isSingleColorDesign}
              onClick={() => setViewFilter('both')}
            >
              Warna + H/P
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
            className="btn btn-primary btn-lg review-pdf-export-btn"
            disabled={
              finalLayers.length === 0 ||
              pendingContourLayers.length > 0 ||
              contourErrors.length > 0
            }
            onPointerEnter={onPrefetchPdfModal}
            onFocus={onPrefetchPdfModal}
            onClick={onOpenPdfModal}
          >
            <DownloadCloudIcon size={16} />
            Download PDF Vektor
          </button>

          <button
            type="button"
            className="btn btn-secondary btn-lg review-png-export-btn"
            disabled={
              exportingPng ||
              finalLayers.length === 0 ||
              pendingContourLayers.length > 0 ||
              contourErrors.length > 0
            }
            onClick={() => void handleExportPng()}
          >
            <ImageDown size={16} />
            {exportingPng ? 'Membuat PNG…' : 'Unduh PNG'}
          </button>

          <div className="review-history-controls" role="group" aria-label="Urungkan / Ulangi">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              aria-label="Urungkan perubahan terakhir"
              title="Urungkan (Ctrl+Z)"
              disabled={!canUndo || !onUndo}
              onClick={() => onUndo?.()}
            >
              <Undo2 size={14} />
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              aria-label="Redo: ulangi perubahan"
              title="Ulangi (Ctrl+Shift+Z)"
              disabled={!canRedo || !onRedo}
              onClick={() => onRedo?.()}
            >
              <Redo2 size={14} />
              <span>Redo</span>
            </button>
          </div>
        </div>
        {pngError && (
          <p className="review-png-error" role="alert">
            {pngError}
          </p>
        )}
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
            {selectedPrimitiveIds.length > 0 && layers.some((layer) => layer.kind === 'white-underbase') &&
              ' Jika objek dihapus, layer putih gabungan tetap mempertahankan bentuknya.'}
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

          <div className="strip-scroll">
            {colorReferenceLayers.length > 0 && (
              <div className="strip-column" key="strip-source-color">
                <button
                  type="button"
                  className="strip-source-preview-button"
                  aria-label={`Buka pratinjau gambar asli ${designDisplayName}`}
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
                        dangerouslySetInnerHTML={{ __html: colorReferenceSvgMarkup }}
                      />
                    </div>
                    <div className="strip-item-label">
                      <span className="palette-dot" style={{ background: '#8b5cf6', width: 10, height: 10 }} />
                      <span>{hasMergedLayers ? 'Master' : 'Warna Asli'}</span>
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
              >
                <div className="strip-item">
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
                        __html: plateMarkupById.get(layer.id)?.[
                          viewFilter === 'bw' ? 'bw' : 'color'
                        ] ?? '',
                      }}
                    />
                  </div>
                  <div className="strip-item-label">
                    <span
                      className="palette-dot"
                      style={{ background: viewFilter === 'bw' ? '#000' : layer.color, width: 10, height: 10 }}
                    />
                    {!isSingleColorDesign && (
                      <>
                        <span>{idx + 1}.</span>
                        <span>{layer.name}</span>
                      </>
                    )}
                  </div>
                </div>
                {idx < finalLayers.length - 1 && (
                  <span className="strip-gap-indicator">1 cm</span>
                )}
              </div>
            ))}
          </div>
          {(pendingContourLayers.length > 0 || contourErrors.length > 0) && (
            <div className="contour-status-summary">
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
            </div>
          )}
        </div>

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
                const colorSvgMarkup = plateMarkupById.get(layer.id)?.color ?? '';
                const bwSvgMarkup = plateMarkupById.get(layer.id)?.bw ?? '';

                return (
                  <article key={`plate-${layer.id}`} className="plate-card">
                    <div className="plate-header">
                      <div className="plate-header-left">
                        <span className="plate-order-badge">#{idx + 1}</span>
                        <span className="plate-swatch" style={{ background: isSingleColorDesign ? '#000000' : layer.color }} />
                        {!isSingleColorDesign && <span className="plate-name">{layer.name}</span>}
                        {!isSingleColorDesign && layer.originalColors.length > 1 && (
                          <span className="plate-merged-badge">
                            Gabungan {layer.originalColors.length} warna
                          </span>
                        )}
                      </div>
                      {!isSingleColorDesign && <div style={{ fontSize: 12, color: 'var(--ink-muted)' }} className="mono">
                        {layer.color.toUpperCase()} · {designWidthCm.toFixed(1)}×{designHeightCm.toFixed(1)} cm
                      </div>}
                    </div>

                    <div className={`plate-body ${viewFilter === 'both' ? 'cols-2' : 'cols-1'}`}>
                      {viewFilter === 'both' && (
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
                          {!isSingleColorDesign && (
                            <div className="plate-caption">
                              <div className="plate-caption-left">
                                <span className="palette-dot" style={{ background: layer.color }} />
                                <span>{layer.name}</span>
                              </div>
                              <span className="mono" style={{ color: 'var(--ink-muted)', fontSize: 11 }}>
                                + {crossConfig.points.length} cross
                              </span>
                            </div>
                          )}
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
                          {!isSingleColorDesign && (
                            <div className="plate-caption">
                              <div className="plate-caption-left">
                                <span className="palette-dot" style={{ background: '#000000' }} />
                                <span>{layer.name} — Film</span>
                              </div>
                              <span className="mono" style={{ color: 'var(--ink-muted)', fontSize: 11 }}>
                                + {crossConfig.points.length} cross
                              </span>
                            </div>
                          )}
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
                Pratinjau {hasMergedLayers ? 'Master' : 'Warna Asli'} — {designDisplayName}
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
                aria-label={`Gambar asli ${designDisplayName}`}
                dangerouslySetInnerHTML={{ __html: colorReferenceSvgMarkup }}
              />
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
