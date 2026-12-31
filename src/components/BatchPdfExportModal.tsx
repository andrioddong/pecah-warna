import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { ArrowRight, Eye, GripVertical, RotateCcw, Trash2, Undo2, X, ZoomIn, ZoomOut } from 'lucide-react';
import { LoadingAnimation } from './LoadingAnimation';
import { mapWithConcurrency } from '../lib/async';
import { getDesignDisplayName } from '../lib/designLabels';
import { svgStringToDataUrl } from '../lib/svgUtils';
import {
  buildContourInspectionPrimitives,
  buildLayerContourPrimitives,
  mergeColorLayersWithKnockout,
  renderLayerPrimitivesMarkup,
} from '../lib/svgProcessor';
import {
  getDefaultWhiteUnderbaseContourMm,
  isWhiteColor,
  normalizeWhiteUnderbaseLayers,
  restoreWhiteUnderbaseColorReference,
} from '../lib/colorNames';
import {
  calculateBatchPdfLayout,
  exportBatchMonochromePdf,
  triggerBlobDownload,
  type BatchPdfDesign,
} from '../lib/pdfExporter';
import type { ColorLayer, DesignRecord } from '../types';

interface BatchDesignSetup extends BatchPdfDesign {
  design: DesignRecord;
  aspectRatio: number;
  previewSrc: string;
}

interface BatchContourResult {
  contourMm: number;
  sourcePrimitives: ColorLayer['primitives'];
  designWidthCm: number;
  designHeightCm: number;
  primitives: ColorLayer['primitives'];
  error?: string;
}

interface BatchInspectionResult {
  designId: string;
  layerId: string;
  contourMm: number;
  sourcePrimitives: ColorLayer['primitives'];
  coveringLayerIds: string[];
  coveringContourMm: (number | undefined)[];
  coveringSourcePrimitives: ColorLayer['primitives'][];
  designWidthCm: number;
  designHeightCm: number;
  primitives: ColorLayer['primitives'];
  error?: string;
}

interface BatchLayerUndoEntry {
  layers: ColorLayer[];
  action: 'delete' | 'merge';
}

function getContourDraftKey(designId: string, layerId: string) {
  return `${designId}:${layerId}`;
}

function clampPreviewPan(
  pan: { x: number; y: number },
  preview: HTMLDivElement,
  zoom: number,
) {
  const image = preview.querySelector('img');
  const availableWidth = Math.max(0, preview.clientWidth - 20);
  const availableHeight = Math.max(0, preview.clientHeight - 20);
  const aspectRatio = image?.naturalWidth && image.naturalHeight
    ? image.naturalWidth / image.naturalHeight
    : availableWidth / Math.max(availableHeight, 1);
  const fitRatio = Math.min(
    availableWidth / Math.max(aspectRatio, 1),
    availableHeight,
  );
  const imageWidth = aspectRatio * fitRatio;
  const imageHeight = fitRatio;
  const scaleOverflow = Math.max(0, zoom / 100 - 1);

  return {
    x: Math.max(-imageWidth * scaleOverflow / 2, Math.min(imageWidth * scaleOverflow / 2, pan.x)),
    y: Math.max(-imageHeight * scaleOverflow / 2, Math.min(imageHeight * scaleOverflow / 2, pan.y)),
  };
}

interface BatchPdfExportViewProps {
  designs: DesignRecord[];
  onExported: (fileName: string, designs: DesignRecord[]) => void;
  onDownloadReady: (handler: (() => void) | null) => void;
}

export function BatchPdfExportView({
  designs,
  onExported,
  onDownloadReady,
}: BatchPdfExportViewProps) {
  const [items, setItems] = useState<BatchDesignSetup[]>([]);
  const gapCm = 1;
  const includeFileNames = false;
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [includeSourceArtwork, setIncludeSourceArtwork] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [contourDrafts, setContourDrafts] = useState<Record<string, string>>({});
  const [activeDesignId, setActiveDesignId] = useState<string | null>(null);
  const [selectedLayerIds, setSelectedLayerIds] = useState<Record<string, string[]>>({});
  const [focusedLayerIds, setFocusedLayerIds] = useState<Record<string, string | null>>({});
  const [inspectionDesignIds, setInspectionDesignIds] = useState<Record<string, boolean>>({});
  const [previewZooms, setPreviewZooms] = useState<Record<string, number>>({});
  const [previewPans, setPreviewPans] = useState<Record<string, { x: number; y: number }>>({});
  const [isPreviewPanning, setIsPreviewPanning] = useState(false);
  const [draggedLayerId, setDraggedLayerId] = useState<string | null>(null);
  const [dragOverLayerId, setDragOverLayerId] = useState<string | null>(null);
  const [dragPreview, setDragPreview] = useState<{
    designId: string;
    layerId: string;
    left: number;
    top: number;
    width: number;
  } | null>(null);
  const [contourResults, setContourResults] = useState<Record<string, BatchContourResult>>({});
  const [inspectionResult, setInspectionResult] = useState<BatchInspectionResult | null>(null);
  const [layerUndoHistory, setLayerUndoHistory] = useState<
    Record<string, BatchLayerUndoEntry[]>
  >({});
  const [mergingDesignIds, setMergingDesignIds] = useState<string[]>([]);
  const downloadHandlerRef = useRef<() => void>(() => undefined);
  const previewObjectUrlsRef = useRef(new Set<string>());
  const previewContainerRef = useRef<HTMLDivElement | null>(null);
  const previewPanRef = useRef<{
    pointerId: number;
    designId: string;
    startX: number;
    startY: number;
    startPanX: number;
    startPanY: number;
  } | null>(null);
  const contourResultsRef = useRef<Record<string, BatchContourResult>>({});
  const contourRenderRequestRef = useRef(0);
  const inspectionRequestRef = useRef(0);
  const layerDragRef = useRef<{
    pointerId: number;
    designId: string;
    sourceId: string;
    targetId: string;
    startX: number;
    startY: number;
    offsetX: number;
    offsetY: number;
    width: number;
    started: boolean;
  } | null>(null);
  useEffect(
    () => () => {
      previewObjectUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
      previewObjectUrlsRef.current.clear();
    },
    [],
  );
  useEffect(() => {
    const clearPreviewFocusOnPointerDown = (event: Event) => {
      if (
        event.target instanceof Element &&
        event.target.closest('[data-batch-focus-control]')
      ) {
        return;
      }
      setFocusedLayerIds({});
      setInspectionDesignIds({});
    };

    document.addEventListener('pointerdown', clearPreviewFocusOnPointerDown, true);
    return () =>
      document.removeEventListener('pointerdown', clearPreviewFocusOnPointerDown, true);
  }, []);
  const hasMultiColorDesigns = items.some((item) => item.sourceLayers.length > 1);
  const exportDesigns = useMemo(
    () =>
      items.map(({ design: _design, aspectRatio: _aspectRatio, ...item }) => ({
        ...item,
        sourceLayers: includeSourceArtwork && item.sourceLayers.length > 1
          ? restoreWhiteUnderbaseColorReference(item.sourceLayers)
          : [],
        layers: item.layers.filter(
          (layer) => layer.visible,
        ),
      })),
    [includeSourceArtwork, items],
  );
  const layoutSummary = useMemo(
    () => calculateBatchPdfLayout(exportDesigns, gapCm, includeFileNames),
    [exportDesigns, gapCm, includeFileNames],
  );
  const hasIncludedSourceArtwork = exportDesigns.some(
    (design) => design.sourceLayers.length > 0,
  );

  useEffect(() => {
    let active = true;
    void Promise.all([
      import('../lib/designStore'),
      import('../lib/svgProcessor'),
    ])
      .then(async ([designStore, svgProcessor]) => {
        const prepared = await mapWithConcurrency(
          designs,
          3,
          async (catalogDesign): Promise<BatchDesignSetup> => {
            const design = await designStore.fetchDesignSvg(catalogDesign);
            const parsed = svgProcessor.parseDesignSvgDocument(design.svgContent);
            const separated = svgProcessor.separateSvgColorsFromDocument(parsed);
            const whiteUnderbaseDisabled = parsed.whiteUnderbaseDisabled;
            const whiteLayerIndex = separated.layers.findIndex(
              (layer) =>
                layer.kind === 'white-underbase' || isWhiteColor(layer.color),
            );
            const viewBox = svgProcessor.getSvgArtworkBoundsFromElement(
              parsed.svg,
              separated.viewBox,
            );
            const aspectRatio = viewBox.width / viewBox.height;
            const defaultWidthCm = 20;
            const layers: ColorLayer[] = [...separated.layers];
            if (
              separated.layers.length > 1 &&
              whiteLayerIndex >= 0 &&
              !whiteUnderbaseDisabled
            ) {
              layers[whiteLayerIndex] =
                await svgProcessor.buildWhiteUnderbaseLayer(
                  separated.layers,
                  viewBox,
                  defaultWidthCm,
                  Number((defaultWidthCm / aspectRatio).toFixed(2)),
                );
            }
            const normalizedLayers = normalizeWhiteUnderbaseLayers(layers);
            return {
              design,
              previewSrc: (() => {
                const url = URL.createObjectURL(
                  new Blob([design.svgContent], { type: 'image/svg+xml' }),
                );
                previewObjectUrlsRef.current.add(url);
                return url;
              })(),
              title: design.title,
              fileName: design.fileName,
              catalogNumber: design.catalogNumber,
              sourceLayers: separated.layers,
              layers: normalizedLayers,
              viewBox,
              designWidthCm: defaultWidthCm,
              designHeightCm: Number((defaultWidthCm / aspectRatio).toFixed(2)),
              aspectRatio,
            };
          },
        );
        if (active) {
          setItems(prepared);
          setActiveDesignId(prepared[0]?.design.id ?? null);
        }
      })
      .catch((loadError: unknown) => {
        if (active) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : 'Gagal menyiapkan desain untuk PDF massal.',
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [designs]);

  useEffect(() => {
    const requestId = ++contourRenderRequestRef.current;
    const timer = window.setTimeout(() => {
      const jobs = items
        .filter((item) => item.design.id === activeDesignId)
        .flatMap((item) =>
        item.layers
          .filter((layer) => layer.contourMm)
          .map((layer) => ({ item, layer })),
      );
      void mapWithConcurrency(jobs, 2, async ({ item, layer }) => {
        if (requestId !== contourRenderRequestRef.current) return;
        const key = `${item.design.id}:${layer.id}`;
        const contourMm = layer.contourMm ?? 0;
        const cachedResult = contourResultsRef.current[key];
        if (
          cachedResult &&
          cachedResult.contourMm === contourMm &&
          cachedResult.sourcePrimitives === layer.primitives &&
          cachedResult.designWidthCm === item.designWidthCm &&
          cachedResult.designHeightCm === item.designHeightCm
        ) {
          return;
        }
        let result: BatchContourResult;
        try {
          result = {
            contourMm,
            sourcePrimitives: layer.primitives,
            designWidthCm: item.designWidthCm,
            designHeightCm: item.designHeightCm,
            primitives: await buildLayerContourPrimitives(
              layer,
              item.viewBox,
              item.designWidthCm,
              item.designHeightCm,
              contourMm,
            ),
          };
        } catch (renderError) {
          result = {
            contourMm,
            sourcePrimitives: layer.primitives,
            designWidthCm: item.designWidthCm,
            designHeightCm: item.designHeightCm,
            primitives: layer.primitives,
            error: renderError instanceof Error
              ? renderError.message
              : 'Gagal membuat kontur.',
          };
        }
        if (requestId !== contourRenderRequestRef.current) return;
        contourResultsRef.current = {
          ...contourResultsRef.current,
          [key]: result,
        };
        setContourResults((current) => ({ ...current, [key]: result }));
      });
    }, 90);

    return () => {
      window.clearTimeout(timer);
      contourRenderRequestRef.current += 1;
    };
  }, [activeDesignId, items]);

  const updateWidth = (index: number, nextWidth: number) => {
    if (!Number.isFinite(nextWidth) || nextWidth < 1 || nextWidth > 120) return;
    setItems((current) =>
      current.map((item, itemIndex) =>
        itemIndex === index
          ? {
              ...item,
              designWidthCm: nextWidth,
              designHeightCm: Number((nextWidth / item.aspectRatio).toFixed(2)),
              layers: item.layers.map((layer) =>
                layer.kind === 'white-underbase' ||
                layer.name.trim().toUpperCase() === 'BLOK'
                  ? {
                      ...layer,
                      contourMm: getDefaultWhiteUnderbaseContourMm(nextWidth),
                    }
                  : layer,
              ),
            }
          : item,
      ),
    );
  };

  const updateLayerName = (designId: string, layerId: string, name: string) => {
    setItems((current) =>
      current.map((item) =>
        item.design.id === designId
          ? {
              ...item,
              layers: item.layers.map((layer) =>
                layer.id === layerId ? { ...layer, name } : layer,
              ),
            }
          : item,
      ),
    );
  };

  const updateLayerContour = (
    designId: string,
    layerId: string,
    contourMm: number,
  ) => {
    if (!Number.isFinite(contourMm)) return;
    setItems((current) =>
      current.map((item) =>
        item.design.id === designId
          ? {
              ...item,
              layers: item.layers.map((layer) =>
                layer.id === layerId ? { ...layer, contourMm } : layer,
              ),
            }
          : item,
      ),
    );
  };

  const getContourEntry = useCallback((item: BatchDesignSetup, layer: ColorLayer) => {
    const result = contourResults[`${item.design.id}:${layer.id}`];
    return result &&
      result.contourMm === layer.contourMm &&
      result.sourcePrimitives === layer.primitives &&
      result.designWidthCm === item.designWidthCm &&
      result.designHeightCm === item.designHeightCm
      ? result
      : undefined;
  }, [contourResults]);

  const getContourResult = useCallback((item: BatchDesignSetup, layer: ColorLayer) => {
    const result = getContourEntry(item, layer);
    return result && !result.error ? result : undefined;
  }, [getContourEntry]);

  const getLatestPreviewContourResult = useCallback((item: BatchDesignSetup, layer: ColorLayer) => {
    const result = contourResults[`${item.design.id}:${layer.id}`];
    return result &&
      result.contourMm === layer.contourMm &&
      result.sourcePrimitives === layer.primitives &&
      result.designWidthCm === item.designWidthCm &&
      result.designHeightCm === item.designHeightCm &&
      !result.error
      ? result
      : undefined;
  }, [contourResults]);

  const getPreviewLayer = useCallback((item: BatchDesignSetup, layer: ColorLayer) => {
    const result = getLatestPreviewContourResult(item, layer);
    return result ? { ...layer, primitives: result.primitives } : layer;
  }, [getLatestPreviewContourResult]);

  const toggleLayerSelection = (designId: string, layerId: string) => {
    setSelectedLayerIds((current) => {
      const selected = current[designId] ?? [];
      return {
        ...current,
        [designId]: selected.includes(layerId)
          ? selected.filter((id) => id !== layerId)
          : [...selected, layerId],
      };
    });
    setFocusedLayerIds((current) => ({ ...current, [designId]: null }));
    setInspectionDesignIds((current) => ({ ...current, [designId]: false }));
  };

  const toggleLayerFocus = (designId: string, layerId: string) => {
    setFocusedLayerIds((current) => ({
      ...current,
      [designId]: current[designId] === layerId ? null : layerId,
    }));
    setInspectionDesignIds((current) => ({ ...current, [designId]: false }));
  };

  const updatePreviewZoom = (designId: string, zoom: number) => {
    const nextZoom = Math.max(50, Math.min(300, zoom));
    setPreviewZooms((current) => ({ ...current, [designId]: nextZoom }));
    const preview = previewContainerRef.current;
    if (preview && activeDesignId === designId) {
      setPreviewPans((current) => ({
        ...current,
        [designId]: clampPreviewPan(current[designId] ?? { x: 0, y: 0 }, preview, nextZoom),
      }));
    }
  };

  const handlePreviewPointerDown = (event: PointerEvent<HTMLDivElement>, designId: string) => {
    if (
      event.button !== 0 ||
      !(event.target instanceof Element) ||
      event.target.closest('.batch-pdf-preview-zoom')
    ) {
      return;
    }
    const pan = previewPans[designId] ?? { x: 0, y: 0 };
    previewPanRef.current = {
      pointerId: event.pointerId,
      designId,
      startX: event.clientX,
      startY: event.clientY,
      startPanX: pan.x,
      startPanY: pan.y,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
  };

  const handlePreviewPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const drag = previewPanRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const zoom = previewZooms[drag.designId] ?? 100;
    const nextPan = clampPreviewPan(
      {
        x: drag.startPanX + event.clientX - drag.startX,
        y: drag.startPanY + event.clientY - drag.startY,
      },
      event.currentTarget,
      zoom,
    );
    setPreviewPans((current) => ({ ...current, [drag.designId]: nextPan }));
    setIsPreviewPanning(true);
    event.preventDefault();
  };

  const finishPreviewPan = (event: PointerEvent<HTMLDivElement>) => {
    if (previewPanRef.current?.pointerId !== event.pointerId) return;
    previewPanRef.current = null;
    setIsPreviewPanning(false);
  };

  const handleLayerPointerDown = (
    event: PointerEvent<HTMLDivElement>,
    designId: string,
    layerId: string,
  ) => {
    if (event.button !== 0 || !(event.target instanceof Element) ||
      !event.target.closest('.batch-pdf-layer-drag-handle')) return;
    const row = event.currentTarget;
    const bounds = row.getBoundingClientRect();
    layerDragRef.current = {
      pointerId: event.pointerId,
      designId,
      sourceId: layerId,
      targetId: layerId,
      startX: event.clientX,
      startY: event.clientY,
      offsetX: event.clientX - bounds.left,
      offsetY: event.clientY - bounds.top,
      width: bounds.width,
      started: false,
    };
    row.setPointerCapture(event.pointerId);
  };

  const handleLayerPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const drag = layerDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (
      !drag.started &&
      Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 5
    ) {
      return;
    }

    const target = document
      .elementFromPoint(event.clientX, event.clientY)
      ?.closest<HTMLElement>('[data-batch-layer-id]');
    if (target?.dataset.batchDesignId === drag.designId) {
      drag.targetId = target.dataset.batchLayerId ?? drag.targetId;
    }
    drag.started = true;
    setDraggedLayerId(drag.sourceId);
    setDragOverLayerId(drag.targetId);
    setDragPreview({
      designId: drag.designId,
      layerId: drag.sourceId,
      left: event.clientX - drag.offsetX,
      top: event.clientY - 14,
      width: drag.width,
    });
    event.preventDefault();
  };

  const finishLayerDrag = (event: PointerEvent<HTMLDivElement>) => {
    const drag = layerDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (drag.started && drag.sourceId !== drag.targetId) {
      setItems((current) =>
        current.map((item) => {
          if (item.design.id !== drag.designId) return item;
          const sourceIndex = item.layers.findIndex((layer) => layer.id === drag.sourceId);
          const targetIndex = item.layers.findIndex((layer) => layer.id === drag.targetId);
          if (sourceIndex < 0 || targetIndex < 0) return item;
          const layers = [...item.layers];
          const [layer] = layers.splice(sourceIndex, 1);
          if (!layer) return item;
          layers.splice(targetIndex, 0, layer);
          return { ...item, layers };
        }),
      );
    }
    layerDragRef.current = null;
    setDraggedLayerId(null);
    setDragOverLayerId(null);
    setDragPreview(null);
  };

  const cancelLayerDrag = () => {
    layerDragRef.current = null;
    setDraggedLayerId(null);
    setDragOverLayerId(null);
    setDragPreview(null);
  };

  useEffect(() => {
    const requestId = ++inspectionRequestRef.current;
    const item = items.find((entry) => entry.design.id === activeDesignId);
    const focusedLayerId = activeDesignId ? focusedLayerIds[activeDesignId] : null;
    const layerIndex = item?.layers.findIndex((layer) => layer.id === focusedLayerId) ?? -1;
    const layer = item?.layers[layerIndex];
    if (
      !item ||
      !layer ||
      !inspectionDesignIds[item.design.id] ||
      !layer.contourMm
    ) {
      return;
    }

    const contourResult = getContourResult(item, layer);
    const coveringLayers = item.layers.slice(layerIndex + 1).map((coveringLayer) =>
      getPreviewLayer(item, coveringLayer),
    );
    const coveringLayerIds = coveringLayers.map((coveringLayer) => coveringLayer.id);
    const coveringContourMm = coveringLayers.map((coveringLayer) => coveringLayer.contourMm);
    const coveringSourcePrimitives = coveringLayers.map(
      (coveringLayer) => coveringLayer.primitives,
    );
    const contourPrimitives = contourResult
      ? Promise.resolve(contourResult.primitives)
      : buildLayerContourPrimitives(
          layer,
          item.viewBox,
          item.designWidthCm,
          item.designHeightCm,
          layer.contourMm,
        );
    void contourPrimitives
      .then((primitives) =>
        buildContourInspectionPrimitives(
          layer,
          primitives,
          coveringLayers,
          item.viewBox,
          item.designWidthCm,
          item.designHeightCm,
          layer.contourMm ?? 0,
        ),
      )
      .then((primitives) => {
        if (requestId !== inspectionRequestRef.current) return;
        setInspectionResult({
          designId: item.design.id,
          layerId: layer.id,
          contourMm: layer.contourMm ?? 0,
          sourcePrimitives: layer.primitives,
          coveringLayerIds,
          coveringContourMm,
          coveringSourcePrimitives,
          designWidthCm: item.designWidthCm,
          designHeightCm: item.designHeightCm,
          primitives,
        });
      })
      .catch((error: unknown) => {
        if (requestId !== inspectionRequestRef.current) return;
        setInspectionResult({
          designId: item.design.id,
          layerId: layer.id,
          contourMm: layer.contourMm ?? 0,
          sourcePrimitives: layer.primitives,
          coveringLayerIds,
          coveringContourMm,
          coveringSourcePrimitives,
          designWidthCm: item.designWidthCm,
          designHeightCm: item.designHeightCm,
          primitives: [],
          error: error instanceof Error ? error.message : 'Gagal menghitung inspeksi kontur.',
        });
      });

    return () => {
      inspectionRequestRef.current += 1;
    };
  }, [
    activeDesignId,
    contourResults,
    focusedLayerIds,
    getContourResult,
    getPreviewLayer,
    inspectionDesignIds,
    items,
  ]);

  const removeSheet = (designId: string) => {
    if (exporting) return;

    const removedIndex = items.findIndex((item) => item.design.id === designId);
    if (removedIndex === -1) return;

    const nextItems = items.filter((item) => item.design.id !== designId);
    setItems(nextItems);
    setSelectedLayerIds(({ [designId]: _removed, ...remaining }) => remaining);
    setFocusedLayerIds(({ [designId]: _removed, ...remaining }) => remaining);
    setLayerUndoHistory(({ [designId]: _removed, ...remaining }) => remaining);

    if (activeDesignId === designId) {
      setActiveDesignId(nextItems[Math.min(removedIndex, nextItems.length - 1)]?.design.id ?? null);
    }
  };

  const deleteLayer = (designId: string, layerId: string) => {
    if (exporting || mergingDesignIds.includes(designId)) return;
    const item = items.find((entry) => entry.design.id === designId);
    const layer = item?.layers.find((entry) => entry.id === layerId);
    if (!item || !layer || item.layers.length <= 1) return;
    if (!window.confirm(`Hapus warna "${layer.name}" dari preview dan PDF?`)) return;

    setLayerUndoHistory((current) => ({
      ...current,
      [designId]: [
        ...(current[designId] ?? []),
        { layers: item.layers, action: 'delete' },
      ],
    }));
    setItems((current) =>
      current.map((entry) =>
        entry.design.id === designId
          ? { ...entry, layers: entry.layers.filter((candidate) => candidate.id !== layerId) }
          : entry,
      ),
    );
    setSelectedLayerIds((current) => ({
      ...current,
      [designId]: (current[designId] ?? []).filter((id) => id !== layerId),
    }));
    setFocusedLayerIds((current) => ({
      ...current,
      [designId]: current[designId] === layerId ? null : current[designId],
    }));
    setInspectionDesignIds((current) => ({ ...current, [designId]: false }));
    setContourDrafts((current) => {
      const { [getContourDraftKey(designId, layerId)]: _removed, ...remaining } = current;
      return remaining;
    });
  };

  const mergeSelectedLayers = async (designId: string) => {
    const selectedIds = selectedLayerIds[designId] ?? [];
    if (selectedIds.length < 2) return;
    const item = items.find((entry) => entry.design.id === designId);
    if (!item) return;
    setMergingDesignIds((current) => [...current, designId]);
    try {
      const mergedLayers = await mergeColorLayersWithKnockout(
        item.layers,
        selectedIds,
        item.viewBox,
        item.designWidthCm,
        item.designHeightCm,
      );
      setLayerUndoHistory((current) => ({
        ...current,
        [designId]: [
          ...(current[designId] ?? []),
          { layers: item.layers, action: 'merge' },
        ],
      }));
      setItems((current) =>
        current.map((entry) =>
          entry.design.id === designId
            ? { ...entry, layers: mergedLayers }
            : entry,
        ),
      );
      setFocusedLayerIds((current) => ({ ...current, [designId]: null }));
      setSelectedLayerIds((current) => ({ ...current, [designId]: [] }));
    } catch (mergeError) {
      setError(
        mergeError instanceof Error
          ? mergeError.message
          : 'Gagal menggabungkan warna.',
      );
    } finally {
      setMergingDesignIds((current) => current.filter((id) => id !== designId));
    }
  };

  const undoLastLayerChange = (designId: string) => {
    const history = layerUndoHistory[designId] ?? [];
    const previousEntry = history[history.length - 1];
    if (!previousEntry) return;

    setItems((current) =>
      current.map((item) =>
        item.design.id === designId ? { ...item, layers: previousEntry.layers } : item,
      ),
    );
    setLayerUndoHistory((current) => ({
      ...current,
      [designId]: (current[designId] ?? []).slice(0, -1),
    }));
    setFocusedLayerIds((current) => ({ ...current, [designId]: null }));
    setSelectedLayerIds((current) => ({ ...current, [designId]: [] }));
  };

  const handleSheetKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let nextIndex = index;
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % items.length;
    else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + items.length) % items.length;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = items.length - 1;
    else return;

    event.preventDefault();
    const nextDesignId = items[nextIndex]?.design.id;
    if (nextDesignId) {
      setActiveDesignId(nextDesignId);
      document.getElementById(`batch-pdf-sheet-tab-${nextIndex}`)?.focus();
    }
  };

  const activeSheetIndex = items.findIndex((item) => item.design.id === activeDesignId);
  const nextSheet = items[activeSheetIndex + 1];

  const handleNextSheet = () => {
    if (nextSheet) setActiveDesignId(nextSheet.design.id);
  };

  const handleDownload = async () => {
    setExporting(true);
    setError(null);
    try {
      const renderedResults: Record<string, BatchContourResult> = {};
      const renderedItems = await mapWithConcurrency(items, 2, async (item) => {
        const layers = await Promise.all(item.layers.map(async (layer) => {
          const key = `${item.design.id}:${layer.id}`;
          const contourMm = layer.contourMm ?? 0;
          const cachedResult = contourResultsRef.current[key];
          const result = cachedResult &&
            cachedResult.contourMm === contourMm &&
            cachedResult.sourcePrimitives === layer.primitives &&
            cachedResult.designWidthCm === item.designWidthCm &&
            cachedResult.designHeightCm === item.designHeightCm
            ? cachedResult
            : {
                contourMm,
                sourcePrimitives: layer.primitives,
                designWidthCm: item.designWidthCm,
                designHeightCm: item.designHeightCm,
                primitives: await buildLayerContourPrimitives(
                  layer,
                  item.viewBox,
                  item.designWidthCm,
                  item.designHeightCm,
                  contourMm,
                ),
              };
          renderedResults[key] = result;
          return { ...layer, primitives: result.primitives };
        }));
        return { ...item, layers };
      });
      contourResultsRef.current = {
        ...contourResultsRef.current,
        ...renderedResults,
      };
      setContourResults((current) => ({ ...current, ...renderedResults }));

      const renderedExportDesigns = exportDesigns.map((design, index) => ({
        ...design,
        layers: renderedItems[index].layers.filter((layer) => layer.visible),
      }));
      const result = await exportBatchMonochromePdf(
        renderedExportDesigns,
        gapCm,
        includeFileNames,
        true,
      );
      triggerBlobDownload(result.blob, result.fileName);
      onExported(result.fileName, items.map((item) => item.design));
    } catch (exportError) {
      setError(
        exportError instanceof Error
          ? exportError.message
          : 'Gagal membuat PDF hitam-putih massal.',
      );
    } finally {
      setExporting(false);
    }
  };

  const canExport =
    !loading &&
    !exporting &&
    mergingDesignIds.length === 0 &&
    items.length >= 2 &&
    items.every((item) => item.layers.length > 0);

  useEffect(() => {
    downloadHandlerRef.current = () => {
      void handleDownload();
    };
  });

  useEffect(() => {
    onDownloadReady(canExport ? () => downloadHandlerRef.current() : null);
    return () => onDownloadReady(null);
  }, [canExport, onDownloadReady]);

  const activePreview = useMemo(() => {
    const item = items.find((entry) => entry.design.id === activeDesignId);
    if (!item) return null;

    const focusedLayerId = focusedLayerIds[item.design.id];
    const editorLayers = item.layers.filter(
      (layer) => layer.kind === 'white-underbase' || !isWhiteColor(layer.color),
    );
    const focusedSourceLayer = editorLayers.find((layer) => layer.id === focusedLayerId);
    const previewLayers = item.layers.map((layer) => getPreviewLayer(item, layer));
    const focusedLayer = previewLayers.find((layer) => layer.id === focusedLayerId);
    const selectedEditorLayers = editorLayers.filter((layer) =>
      (selectedLayerIds[item.design.id] ?? []).includes(layer.id),
    );
    const selectedPreviewLayers = selectedEditorLayers.map((layer) =>
      getPreviewLayer(item, layer),
    );
    const dominantSelectedLayer = [...selectedEditorLayers].sort(
      (left, right) => right.primitives.length - left.primitives.length,
    )[0];
    const combinedPreviewLayers = dominantSelectedLayer
      ? selectedPreviewLayers.map((layer) => ({
          ...layer,
          color: dominantSelectedLayer.color,
        }))
      : [];
    const combinedPreview = !focusedLayer && combinedPreviewLayers.length >= 2;
    const layerHistory = layerUndoHistory[item.design.id] ?? [];
    const hasLayerUndo = Boolean(layerHistory[layerHistory.length - 1]);
    const editedLayerPreview = !focusedLayer && !combinedPreview && hasLayerUndo;
    const allContourPreview =
      !focusedLayer &&
      !combinedPreview &&
      !editedLayerPreview &&
      item.layers.some((layer) => layer.contourMm);
    const isInspectionEnabled = Boolean(inspectionDesignIds[item.design.id]);
    const focusedLayerIndex = focusedSourceLayer
      ? item.layers.findIndex((layer) => layer.id === focusedSourceLayer.id)
      : -1;
    const coveringLayerIds = focusedSourceLayer
      ? item.layers
          .slice(focusedLayerIndex + 1)
          .map((layer) => layer.id)
      : [];
    const coveringPreviewLayers = item.layers
      .slice(focusedLayerIndex + 1)
      .map((layer) => getPreviewLayer(item, layer));
    const coveringContourMm = coveringPreviewLayers.map((layer) => layer.contourMm);
    const coveringSourcePrimitives = coveringPreviewLayers.map(
      (layer) => layer.primitives,
    );
    const inspectionResultForLayer = inspectionResult;
    const inspectionMatchesFocusedLayer = Boolean(
      inspectionResultForLayer &&
        focusedSourceLayer &&
        inspectionResultForLayer.designId === item.design.id &&
        inspectionResultForLayer.layerId === focusedSourceLayer.id &&
        inspectionResultForLayer.contourMm === focusedSourceLayer.contourMm &&
        inspectionResultForLayer.sourcePrimitives === focusedSourceLayer.primitives &&
        inspectionResultForLayer.coveringLayerIds.join('|') === coveringLayerIds.join('|') &&
        inspectionResultForLayer.coveringContourMm.every(
          (contourMm, layerIndex) => contourMm === coveringContourMm[layerIndex],
        ) &&
        inspectionResultForLayer.coveringSourcePrimitives.every(
          (primitives, layerIndex) =>
            primitives === coveringSourcePrimitives[layerIndex],
        ) &&
        inspectionResultForLayer.designWidthCm === item.designWidthCm &&
        inspectionResultForLayer.designHeightCm === item.designHeightCm,
    );
    const inspectionOverlay = inspectionMatchesFocusedLayer
      ? inspectionResultForLayer?.primitives ?? []
      : [];
    const inspectionBaseMarkup = isInspectionEnabled && focusedLayer
      ? previewLayers
          .filter((layer) => layer.visible)
          .map((layer) => {
            const layerIndex = item.layers.findIndex((entry) => entry.id === layer.id);
            const opacity = layer.id === focusedLayer.id
              ? 1
              : layerIndex > focusedLayerIndex
                ? 0.18
                : 0.08;
            return `<g opacity="${opacity}">${renderLayerPrimitivesMarkup(layer, 'color')}</g>`;
          })
          .join('')
      : null;
    const focusedPreviewMarkup = focusedLayer
      ? previewLayers
          .filter((layer) => layer.visible)
          .map((layer) => {
            const opacity = layer.id === focusedLayer.id ? 1 : 0.16;
            return `<g opacity="${opacity}">${renderLayerPrimitivesMarkup(layer, 'color')}</g>`;
          })
          .join('')
      : null;
    const previewMarkup = isInspectionEnabled && focusedLayer
      ? `${inspectionBaseMarkup ?? ''}${inspectionOverlay.map((primitive) => renderLayerPrimitivesMarkup({ ...focusedLayer, color: primitive.originalColor, primitives: [primitive] }, 'color')).join('')}`
      : focusedLayer
      ? focusedPreviewMarkup
      : combinedPreview
        ? combinedPreviewLayers
            .map((layer) => renderLayerPrimitivesMarkup(layer, 'color'))
            .join('')
        : editedLayerPreview
          ? previewLayers
              .filter((layer) => layer.visible)
              .map((layer) => renderLayerPrimitivesMarkup(layer, 'color'))
              .join('')
          : allContourPreview
            ? previewLayers
                .filter((layer) => layer.visible)
                .map((layer) => renderLayerPrimitivesMarkup(layer, 'color'))
                .join('')
            : null;
    const previewSrc = previewMarkup
      ? (() => {
          const contourPadCm =
            Math.max(
              0,
              ...item.layers
                .filter((layer) => layer.visible)
                .map((layer) => layer.contourMm ?? 0),
            ) / 10;
          const padX = contourPadCm * (item.viewBox.width / item.designWidthCm);
          const padY = contourPadCm * (item.viewBox.height / item.designHeightCm);
          const previewViewBox = {
            x: item.viewBox.x - padX,
            y: item.viewBox.y - padY,
            width: item.viewBox.width + padX * 2,
            height: item.viewBox.height + padY * 2,
          };
          return svgStringToDataUrl(
            `<svg xmlns="http://www.w3.org/2000/svg" width="${previewViewBox.width}" height="${previewViewBox.height}" viewBox="${previewViewBox.x} ${previewViewBox.y} ${previewViewBox.width} ${previewViewBox.height}">${previewMarkup}</svg>`,
          );
        })()
      : item.previewSrc;

    return {
      designId: item.design.id,
      previewSrc,
      inspectionMatchesFocusedLayer,
      inspectionOverlay,
    };
  }, [
    activeDesignId,
    focusedLayerIds,
    getPreviewLayer,
    inspectionDesignIds,
    inspectionResult,
    items,
    layerUndoHistory,
    selectedLayerIds,
  ]);

  return (
    <section className="batch-pdf-page" aria-label="PDF Massal Hitam-Putih">
      <div className="batch-pdf-page-card">
        <div className="modal-body">
          {error && <div className="alert-box alert-error" role="alert">{error}</div>}
          {loading ? (
            <div className="workflow-loading" role="status">
              <LoadingAnimation />
              <span>Memuat dan memecah warna desain…</span>
            </div>
          ) : (
            <>
              <div className="batch-pdf-sheet-workspace">
                <div
                  className={`batch-pdf-sheet-tabs ${items.length > 4 ? 'is-compact' : ''}`}
                  style={{ gridTemplateColumns: `repeat(${Math.min(items.length, 8)}, minmax(0, 1fr))` }}
                  role="tablist"
                  aria-label="Pilih desain PDF"
                >
                  {items.map((item, index) => {
                    const isActive = item.design.id === activeDesignId;
                    const sheetLabel = getDesignDisplayName(item.design);
                    return (
                      <div
                        className="batch-pdf-sheet-tab-item"
                        key={item.design.id}
                        role="presentation"
                      >
                        <button
                          type="button"
                          className={`batch-pdf-sheet-tab ${isActive ? 'is-active' : ''}`}
                          id={`batch-pdf-sheet-tab-${index}`}
                          role="tab"
                          aria-selected={isActive}
                          aria-controls="batch-pdf-sheet-panel"
                          tabIndex={isActive ? 0 : -1}
                          title={sheetLabel}
                          onClick={() => setActiveDesignId(item.design.id)}
                          onKeyDown={(event) => handleSheetKeyDown(event, index)}
                        >
                          <span className="batch-pdf-sheet-number">{index + 1}</span>
                          <span className="batch-pdf-sheet-title">{sheetLabel}</span>
                        </button>
                        <button
                          type="button"
                          className="batch-pdf-sheet-remove"
                          aria-label={`Hapus sheet ${sheetLabel} dari PDF massal`}
                          title={`Hapus ${sheetLabel}`}
                          onClick={() => removeSheet(item.design.id)}
                          disabled={
                            exporting ||
                            mergingDesignIds.includes(item.design.id)
                          }
                        >
                          <X size={12} aria-hidden="true" />
                        </button>
                      </div>
                    );
                  })}
                </div>
                {items.length === 0 && (
                  <div className="batch-pdf-empty" role="status">
                    Semua sheet telah dihapus dari PDF massal.
                  </div>
                )}
                {items.map((item, index) => {
                if (item.design.id !== activeDesignId) return null;
                const sheetLabel = getDesignDisplayName(item.design);
                const focusedLayerId = focusedLayerIds[item.design.id];
                const editorLayers = item.layers.filter(
                  (layer) =>
                    layer.kind === 'white-underbase' ||
                    !isWhiteColor(layer.color),
                );
                const focusedSourceLayer = editorLayers.find((layer) => layer.id === focusedLayerId);
                const previewLayers = item.layers.map((layer) => getPreviewLayer(item, layer));
                const focusedLayer = previewLayers.find((layer) => layer.id === focusedLayerId);
                const previewZoom = previewZooms[item.design.id] ?? 100;
                const previewPan = previewPans[item.design.id] ?? { x: 0, y: 0 };
                const selectedEditorLayers = editorLayers.filter((layer) =>
                  (selectedLayerIds[item.design.id] ?? []).includes(layer.id),
                );
                const selectedPreviewLayers = selectedEditorLayers.map((layer) =>
                  getPreviewLayer(item, layer),
                );
                const dominantSelectedLayer = [...selectedEditorLayers].sort(
                  (left, right) => right.primitives.length - left.primitives.length,
                )[0];
                const combinedPreviewLayers = dominantSelectedLayer
                  ? selectedPreviewLayers.map((layer) => ({
                      ...layer,
                      color: dominantSelectedLayer.color,
                    }))
                  : [];
                const combinedPreview = !focusedLayer && combinedPreviewLayers.length >= 2;
                const layerHistory = layerUndoHistory[item.design.id] ?? [];
                const latestLayerChange = layerHistory[layerHistory.length - 1];
                const hasLayerUndo = Boolean(latestLayerChange);
                const editedLayerPreview =
                  !focusedLayer && !combinedPreview && hasLayerUndo;
                const allContourPreview =
                  !focusedLayer &&
                  !combinedPreview &&
                  !editedLayerPreview &&
                  item.layers.some((layer) => layer.contourMm);
                const isInspectionEnabled = Boolean(inspectionDesignIds[item.design.id]);
                const previewSrc = activePreview?.designId === item.design.id
                  ? activePreview.previewSrc
                  : item.previewSrc;
                const inspectionMatchesFocusedLayer = Boolean(
                  activePreview?.designId === item.design.id &&
                    activePreview.inspectionMatchesFocusedLayer,
                );
                const inspectionOverlay = activePreview?.designId === item.design.id
                  ? activePreview.inspectionOverlay
                  : [];
                const isMerging = mergingDesignIds.includes(item.design.id);
                const contourCalculationErrors = item.layers.flatMap((layer) => {
                  const result = getContourEntry(item, layer);
                  return result?.error ? [`${layer.name}: ${result.error}`] : [];
                });
                return (
                  <div
                    className="batch-pdf-design-grid batch-pdf-sheet-panel"
                    id="batch-pdf-sheet-panel"
                    role="tabpanel"
                    aria-labelledby={`batch-pdf-sheet-tab-${index}`}
                    key={item.design.id}
                  >
                    <div className="batch-pdf-design-row">
                      <div
                        ref={previewContainerRef}
                        className={`batch-pdf-design-preview ${focusedLayer || combinedPreview || editedLayerPreview || allContourPreview || isInspectionEnabled ? 'is-color-focused' : ''} ${isPreviewPanning ? 'is-panning' : ''}`}
                        role="group"
                        aria-label={
                          focusedLayer
                            ? `Pratinjau ${sheetLabel}, fokus warna ${focusedLayer.name}`
                            : combinedPreview
                              ? `Pratinjau ${sheetLabel}, gabungan ${selectedEditorLayers.length} warna`
                              : editedLayerPreview
                                ? `Pratinjau ${sheetLabel}, hasil edit warna`
                            : `Pratinjau desain ${sheetLabel}`
                        }
                        onPointerDown={(event) => handlePreviewPointerDown(event, item.design.id)}
                        onPointerMove={handlePreviewPointerMove}
                        onPointerUp={finishPreviewPan}
                        onPointerCancel={finishPreviewPan}
                      >
                        <img
                          src={previewSrc}
                          alt=""
                          draggable={false}
                          style={{
                            transform: `translate(${previewPan.x}px, ${previewPan.y}px) scale(${previewZoom / 100})`,
                          }}
                        />
                        <div className="batch-pdf-preview-zoom" role="group" aria-label={`Zoom pratinjau ${sheetLabel}`}>
                          <button
                            type="button"
                            className="btn btn-sm btn-secondary"
                            aria-label="Perkecil pratinjau"
                            title="Perkecil pratinjau"
                            onClick={() => updatePreviewZoom(item.design.id, previewZoom - 25)}
                            disabled={previewZoom <= 50}
                          >
                            <ZoomOut size={15} aria-hidden="true" />
                          </button>
                          <span aria-live="polite">{previewZoom}%</span>
                          <button
                            type="button"
                            className="btn btn-sm btn-secondary"
                            aria-label="Perbesar pratinjau"
                            title="Perbesar pratinjau"
                            onClick={() => updatePreviewZoom(item.design.id, previewZoom + 25)}
                            disabled={previewZoom >= 300}
                          >
                            <ZoomIn size={15} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm btn-secondary"
                            aria-label="Reset zoom pratinjau"
                            title="Reset zoom"
                            onClick={() => updatePreviewZoom(item.design.id, 100)}
                            disabled={previewZoom === 100}
                          >
                            <RotateCcw size={14} aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                      <div className="batch-pdf-design-details">
                        <div className="batch-pdf-design-info-row">
                          <div className="batch-pdf-design-info">
                            <span className="batch-pdf-design-number">{index + 1}</span>
                            <div>
                              <strong>{sheetLabel}</strong>
                              <span>
                                {item.layers.filter((layer) => layer.visible).length} pecahan warna
                              </span>
                            </div>
                          </div>
                          <button
                            type="button"
                            className="batch-pdf-next-sheet"
                            onClick={handleNextSheet}
                            disabled={!nextSheet}
                            aria-label={nextSheet ? `Lanjut ke sheet ${activeSheetIndex + 2}` : 'Sudah di sheet terakhir'}
                          >
                            NEXT
                            <ArrowRight size={15} aria-hidden="true" />
                          </button>
                        </div>
                        <div className="batch-pdf-design-controls">
                          <label className="batch-pdf-width">
                            <span>Lebar</span>
                            <span className="input-unit-wrap">
                              <input
                                className="input"
                                type="number"
                                min="1"
                                max="120"
                                step="0.1"
                                value={item.designWidthCm}
                                aria-label={`Lebar ${sheetLabel} dalam sentimeter`}
                                onChange={(event) => updateWidth(index, Number(event.target.value))}
                              />
                              <span className="input-unit">cm</span>
                            </span>
                          </label>
                          <div className="batch-pdf-height">
                            Tinggi <strong>{item.designHeightCm.toFixed(1)} cm</strong>
                          </div>
                        </div>
                        <div
                          className={`batch-pdf-layer-editor ${editorLayers.length >= 7 ? 'has-two-columns' : ''}`}
                        >
                            <div className="batch-pdf-layer-editor-heading">
                              <strong>Edit pecahan warna</strong>
                              <div className="batch-pdf-layer-editor-actions">
                                {focusedSourceLayer && (
                                  <button
                                    type="button"
                                    className={`btn btn-sm ${isInspectionEnabled ? 'btn-primary' : 'btn-ghost'}`}
                                    data-batch-focus-control
                                    aria-label="Inspeksi kontur"
                                    aria-pressed={isInspectionEnabled}
                                    onClick={() => setInspectionDesignIds((current) => ({
                                      ...current,
                                      [item.design.id]: !current[item.design.id],
                                    }))}
                                    disabled={exporting || isMerging}
                                    title="Tampilkan bagian kontur yang terbuka dan tertutup"
                                  >
                                    <Eye size={14} aria-hidden="true" />
                                    Inspeksi kontur
                                  </button>
                                )}
                                {focusedLayer && (
                                  <button
                                    type="button"
                                    className="btn btn-ghost btn-sm"
                                    onClick={() => setFocusedLayerIds((current) => ({
                                      ...current,
                                      [item.design.id]: null,
                                    }))}
                                    disabled={exporting || isMerging}
                                  >
                                    Tampilkan semua
                                  </button>
                                )}
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  onClick={() => undoLastLayerChange(item.design.id)}
                                  disabled={!hasLayerUndo || exporting || isMerging}
                                  aria-label={`Urungkan ${latestLayerChange?.action === 'delete' ? 'penghapusan' : 'penggabungan'} warna terakhir pada ${sheetLabel}`}
                                  title={`Urungkan ${latestLayerChange?.action === 'delete' ? 'penghapusan' : 'penggabungan'} warna terakhir`}
                                >
                                  <Undo2 size={14} aria-hidden="true" />
                                  Undo warna
                                </button>
                                {(selectedLayerIds[item.design.id] ?? []).length >= 2 && (
                                  <button
                                    type="button"
                                    className="btn btn-primary btn-sm"
                                    onClick={() => mergeSelectedLayers(item.design.id)}
                                    disabled={exporting || isMerging}
                                  >
                                    Gabung {(selectedLayerIds[item.design.id] ?? []).length}
                                  </button>
                                )}
                              </div>
                            </div>
                            {isInspectionEnabled && focusedSourceLayer && (
                              <div className="contour-inspection-legend" role="status">
                                {inspectionMatchesFocusedLayer && inspectionResult?.error ? (
                                  <span className="contour-inspection-error">
                                    {inspectionResult.error}
                                  </span>
                                ) : getContourEntry(item, focusedSourceLayer)?.error ? (
                                  <span className="contour-inspection-error">
                                    {getContourEntry(item, focusedSourceLayer)?.error}
                                  </span>
                                ) : !focusedSourceLayer.contourMm ? (
                                  <span>Layer ini belum memiliki kontur</span>
                                ) : !getContourResult(item, focusedSourceLayer) ? (
                                  <span>Menghitung area kontur…</span>
                                ) : !inspectionMatchesFocusedLayer ? (
                                  <span>Menghitung area kontur…</span>
                                ) : inspectionOverlay.length === 0 ? (
                                  <span>Tidak ada area kontur yang berubah</span>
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
                            <div className="batch-pdf-layer-list">
                              {(editorLayers.length >= 7
                                ? [editorLayers.slice(0, 6), editorLayers.slice(6)]
                                : [editorLayers]
                              ).map((layers, columnIndex) => (
                                <div className="batch-pdf-layer-column" key={columnIndex}>
                                  {layers.map((layer, layerIndex) => {
                                    const colorIndex = columnIndex === 0 ? layerIndex : layerIndex + 6;

                                    return (
                                      <div
                                        className={`batch-pdf-layer-row ${draggedLayerId === layer.id ? 'is-dragging' : ''} ${dragOverLayerId === layer.id ? 'is-drag-over' : ''}`}
                                        key={layer.id}
                                        data-batch-layer-id={layer.id}
                                        data-batch-design-id={item.design.id}
                                        onPointerDown={(event) =>
                                          handleLayerPointerDown(event, item.design.id, layer.id)
                                        }
                                        onPointerMove={handleLayerPointerMove}
                                        onPointerUp={finishLayerDrag}
                                        onPointerCancel={cancelLayerDrag}
                                      >
                                        <span
                                          className="batch-pdf-layer-drag-handle"
                                          title="Seret untuk mengubah urutan layer"
                                          aria-hidden="true"
                                        >
                                          <GripVertical size={13} />
                                        </span>
                                        <label className="batch-pdf-layer-check">
                                          <input
                                            type="checkbox"
                                            checked={(selectedLayerIds[item.design.id] ?? []).includes(layer.id)}
                                            onChange={() => toggleLayerSelection(item.design.id, layer.id)}
                                            aria-label={
                                              layer.kind === 'white-underbase'
                                                ? `BLOK tidak dapat digabung dengan warna lain pada ${sheetLabel}`
                                                : `Pilih warna ${layer.name} untuk digabung di ${sheetLabel}`
                                            }
                                            disabled={
                                              layer.kind === 'white-underbase' ||
                                              exporting ||
                                              isMerging
                                            }
                                          />
                                        </label>
                                        <button
                                          type="button"
                                          className={`batch-pdf-layer-swatch ${focusedLayerId === layer.id ? 'is-focused' : ''}`}
                                          data-batch-focus-control
                                          style={{ background: layer.color }}
                                          aria-label={`${focusedLayerId === layer.id ? 'Batalkan fokus' : 'Fokus'} preview warna ${layer.name} pada ${sheetLabel}`}
                                          aria-pressed={focusedLayerId === layer.id}
                                          title={`Fokus preview: ${layer.name}`}
                                          onClick={() => toggleLayerFocus(item.design.id, layer.id)}
                                          disabled={exporting || isMerging}
                                        />
                                        <input
                                          className="input batch-pdf-layer-name"
                                          value={layer.name}
                                          aria-label={`Nama pecahan warna ${colorIndex + 1} pada ${sheetLabel}`}
                                          onChange={(event) =>
                                            updateLayerName(item.design.id, layer.id, event.target.value)
                                          }
                                          disabled={exporting || layer.kind === 'white-underbase'}
                                        />
                                        <input
                                          className="input batch-pdf-layer-contour"
                                          data-batch-focus-control
                                          type="number"
                                          step="0.1"
                                          value={contourDrafts[getContourDraftKey(item.design.id, layer.id)] ??
                                            layer.contourMm ?? 0}
                                          aria-label={`Kontur warna ${layer.name} pada ${sheetLabel} dalam milimeter`}
                                          onFocus={() => {
                                            setFocusedLayerIds((current) => ({
                                              ...current,
                                              [item.design.id]: layer.id,
                                            }));
                                            setInspectionDesignIds((current) => ({
                                              ...current,
                                              [item.design.id]: false,
                                            }));
                                            const key = getContourDraftKey(item.design.id, layer.id);
                                            setContourDrafts((current) => ({
                                              ...current,
                                              [key]: String(layer.contourMm ?? 0),
                                            }));
                                          }}
                                          onBlur={() => {
                                            const key = getContourDraftKey(item.design.id, layer.id);
                                            setContourDrafts((current) => {
                                              const { [key]: _draft, ...remaining } = current;
                                              return remaining;
                                            });
                                          }}
                                          onChange={(event) => {
                                            const value = event.target.value;
                                            const key = getContourDraftKey(item.design.id, layer.id);
                                            setContourDrafts((current) => ({
                                              ...current,
                                              [key]: value,
                                            }));
                                            if (value.trim() === '') return;
                                            const contourMm = Number(value);
                                            if (Number.isFinite(contourMm)) {
                                              updateLayerContour(item.design.id, layer.id, contourMm);
                                            }
                                          }}
                                          disabled={exporting || isMerging}
                                        />
                                        <button
                                          type="button"
                                          className="batch-pdf-layer-delete"
                                          aria-label={`Hapus warna ${layer.name} pada ${sheetLabel}`}
                                          title={
                                            item.layers.length > 1
                                              ? `Hapus warna ${layer.name}`
                                              : 'Sheet harus memiliki minimal satu warna'
                                          }
                                          onClick={() => deleteLayer(item.design.id, layer.id)}
                                          disabled={
                                            item.layers.length <= 1 ||
                                            exporting ||
                                            isMerging
                                          }
                                        >
                                          <Trash2 size={14} aria-hidden="true" />
                                        </button>
                                      </div>
                                    );
                                  })}
                                  {dragPreview && (
                                    <div
                                      className="batch-pdf-layer-row batch-pdf-layer-drag-preview"
                                      aria-hidden="true"
                                      style={{
                                        left: dragPreview.left,
                                        top: dragPreview.top,
                                        width: dragPreview.width,
                                      }}
                                    >
                                      {(() => {
                                        const layer = items
                                          .find((item) => item.design.id === dragPreview.designId)
                                          ?.layers.find((entry) => entry.id === dragPreview.layerId);
                                        return layer ? (
                                          <>
                                            <GripVertical size={13} />
                                            <span aria-hidden="true" />
                                            <span className="batch-pdf-layer-drag-swatch" style={{ background: layer.color }} />
                                            <span className="batch-pdf-layer-drag-name">{layer.name}</span>
                                            <span className="batch-pdf-layer-drag-contour">
                                              {layer.contourMm ?? 0}
                                            </span>
                                            <span aria-hidden="true" />
                                          </>
                                        ) : null;
                                      })()}
                                    </div>
                                  )}
                                </div>
                              ))}
                            </div>
                            {contourCalculationErrors.length > 0 && (
                              <div className="alert-box alert-error" role="alert">
                                {contourCalculationErrors.join(' ')}
                              </div>
                            )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
                })}
              </div>

              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '12px 14px',
                  borderTop: '1px solid var(--border-light)',
                  cursor: exporting ? 'not-allowed' : 'pointer',
                  fontSize: 13,
                  opacity: exporting ? 0.65 : 1,
                }}
              >
                <input
                  type="checkbox"
                  checked={includeSourceArtwork}
                  disabled={exporting || !hasMultiColorDesigns}
                  onChange={(event) => setIncludeSourceArtwork(event.target.checked)}
                />
                <span>Sertakan Gambar asli beserta cross di sebelah kiri hasil pecah warna</span>
              </label>

              <div className="batch-pdf-summary">
                <strong>
                  {items.length} desain · {layoutSummary.totalLayers} pecahan warna
                </strong>
                <span>
                  Satu halaman PDF vektor · {layoutSummary.pageWidthCm.toFixed(1)} ×{' '}
                  {layoutSummary.pageHeightCm.toFixed(1)} cm
                </span>
                <span>
                  {hasIncludedSourceArtwork
                    ? 'Warna asli desain multiwarna disertakan di sebelah kiri, lengkap dengan cross.'
                    : 'PDF hanya berisi hasil pecah warna beserta cross.'}
                </span>
              </div>

            </>
          )}
        </div>

      </div>
    </section>
  );
}
