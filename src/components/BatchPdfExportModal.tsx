import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { ArrowRight, Undo2, X } from 'lucide-react';
import { LoadingAnimation } from './LoadingAnimation';
import {
  mergeColorLayersWithKnockout,
  renderColorLayersMarkup,
  renderLayerPrimitivesMarkup,
} from '../lib/svgProcessor';
import { isPureWhiteColor } from '../lib/colorNames';
import { svgStringToDataUrl } from '../lib/svgUtils';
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

interface BatchPdfExportViewProps {
  designs: DesignRecord[];
  onExported: (fileName: string, designs: DesignRecord[]) => void;
  onDownloadReady: (handler: (() => void) | null) => void;
}

async function mapWithConcurrency<T, R>(
  values: T[],
  concurrency: number,
  mapper: (value: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(values.length);
  let nextIndex = 0;

  const worker = async () => {
    while (nextIndex < values.length) {
      const index = nextIndex++;
      results[index] = await mapper(values[index], index);
    }
  };

  await Promise.all(
    Array.from({ length: Math.min(Math.max(concurrency, 1), values.length) }, () => worker()),
  );
  return results;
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
  const [blockErrors, setBlockErrors] = useState<Record<string, string>>({});
  const [contourDrafts, setContourDrafts] = useState<Record<string, string>>({});
  const [updatingBlockIds, setUpdatingBlockIds] = useState<string[]>([]);
  const [activeDesignId, setActiveDesignId] = useState<string | null>(null);
  const [selectedLayerIds, setSelectedLayerIds] = useState<Record<string, string[]>>({});
  const [focusedLayerIds, setFocusedLayerIds] = useState<Record<string, string | null>>({});
  const [layerUndoHistory, setLayerUndoHistory] = useState<Record<string, ColorLayer[][]>>({});
  const [mergingDesignIds, setMergingDesignIds] = useState<string[]>([]);
  const downloadHandlerRef = useRef<() => void>(() => undefined);
  const hasMultiColorDesigns = items.some((item) => item.sourceLayers.length > 1);
  const exportDesigns = useMemo(
    () =>
      items.map(({ design: _design, aspectRatio: _aspectRatio, ...item }) => ({
        ...item,
        sourceLayers:
          includeSourceArtwork && item.sourceLayers.length > 1
            ? item.sourceLayers
            : [],
        layers: item.layers.filter(
          (layer) => layer.visible && !isPureWhiteColor(layer.color),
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
            const separated = svgProcessor.separateSvgColors(design.svgContent);
            const baseBlockDisabled = svgProcessor.isBaseBlockDisabled(design.svgContent);
            const viewBox = svgProcessor.getSvgArtworkBounds(
              design.svgContent,
              separated.viewBox,
            );
            const aspectRatio = viewBox.width / viewBox.height;
            const defaultWidthCm = 20;
            const layers: ColorLayer[] =
              separated.layers.length > 1 && !baseBlockDisabled
                ? [
                    await svgProcessor.buildBaseBlockLayer(
                      separated.layers,
                      viewBox,
                      defaultWidthCm,
                      Number((defaultWidthCm / aspectRatio).toFixed(2)),
                    ),
                    ...separated.layers,
                  ]
                : separated.layers;
            return {
              design,
              previewSrc: svgStringToDataUrl(design.svgContent),
              title: design.title,
              fileName: design.fileName,
              sourceLayers: separated.layers,
              layers,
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

  const updateWidth = (index: number, nextWidth: number) => {
    if (!Number.isFinite(nextWidth) || nextWidth < 1 || nextWidth > 120) return;
    setItems((current) =>
      current.map((item, itemIndex) =>
        itemIndex === index
          ? {
              ...item,
              designWidthCm: nextWidth,
              designHeightCm: Number((nextWidth / item.aspectRatio).toFixed(2)),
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

  const toggleBaseBlockFillHoles = async (designId: string, fillHoles: boolean) => {
    const item = items.find((entry) => entry.design.id === designId);
    if (!item) return;

    setUpdatingBlockIds((current) => [...current, designId]);
    setBlockErrors((current) => ({ ...current, [designId]: '' }));
    try {
      const { buildBaseBlockLayer } = await import('../lib/svgProcessor');
      const currentBlock = item.layers.find((layer) => layer.kind === 'base-block');
      const sourceLayers = item.layers.filter((layer) => layer.kind !== 'base-block');
      const rebuiltBlock = await buildBaseBlockLayer(
        sourceLayers.length > 0 ? sourceLayers : currentBlock ? [currentBlock] : [],
        item.viewBox,
        item.designWidthCm,
        item.designHeightCm,
        currentBlock?.color ?? '#f0f0f0',
        fillHoles,
      );
      setItems((current) =>
        current.map((entry) =>
          entry.design.id === designId
            ? {
                ...entry,
                layers: entry.layers.map((layer) =>
                  layer.kind === 'base-block'
                    ? { ...layer, fillHoles, primitives: rebuiltBlock.primitives }
                    : layer,
                ),
              }
            : entry,
        ),
      );
    } catch (blockError) {
      setBlockErrors((current) => ({
        ...current,
        [designId]:
          blockError instanceof Error ? blockError.message : 'Gagal memperbarui BLOK.',
      }));
    } finally {
      setUpdatingBlockIds((current) => current.filter((id) => id !== designId));
    }
  };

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
  };

  const toggleLayerFocus = (designId: string, layerId: string) => {
    setFocusedLayerIds((current) => ({
      ...current,
      [designId]: current[designId] === layerId ? null : layerId,
    }));
  };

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
        [designId]: [...(current[designId] ?? []), item.layers],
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

  const undoLastMerge = (designId: string) => {
    const history = layerUndoHistory[designId] ?? [];
    const previousLayers = history[history.length - 1];
    if (!previousLayers) return;

    setItems((current) =>
      current.map((item) =>
        item.design.id === designId ? { ...item, layers: previousLayers } : item,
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
      const result = await exportBatchMonochromePdf(
        exportDesigns,
        gapCm,
        includeFileNames,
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
    updatingBlockIds.length === 0 &&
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
                          title={item.title}
                          onClick={() => setActiveDesignId(item.design.id)}
                          onKeyDown={(event) => handleSheetKeyDown(event, index)}
                        >
                          <span className="batch-pdf-sheet-number">{index + 1}</span>
                          <span className="batch-pdf-sheet-title">{item.title}</span>
                        </button>
                        <button
                          type="button"
                          className="batch-pdf-sheet-remove"
                          aria-label={`Hapus sheet ${item.title} dari PDF massal`}
                          title={`Hapus ${item.title}`}
                          onClick={() => removeSheet(item.design.id)}
                          disabled={
                            exporting ||
                            updatingBlockIds.includes(item.design.id) ||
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
                const focusedLayerId = focusedLayerIds[item.design.id];
                const editorLayers = item.layers.filter(
                  (layer) => !isPureWhiteColor(layer.color),
                );
                const focusedLayer = editorLayers.find((layer) => layer.id === focusedLayerId);
                const selectedEditorLayers = editorLayers.filter((layer) =>
                  (selectedLayerIds[item.design.id] ?? []).includes(layer.id),
                );
                const dominantSelectedLayer = [...selectedEditorLayers].sort(
                  (left, right) => right.primitives.length - left.primitives.length,
                )[0];
                const combinedPreviewLayers = dominantSelectedLayer
                  ? selectedEditorLayers.map((layer) => ({
                      ...layer,
                      color: dominantSelectedLayer.color,
                    }))
                  : [];
                const combinedPreview = !focusedLayer && combinedPreviewLayers.length >= 2;
                const hasMergeUndo = (layerUndoHistory[item.design.id] ?? []).length > 0;
                const mergedStatePreview =
                  !focusedLayer && !combinedPreview && hasMergeUndo
                    ? renderColorLayersMarkup(
                        editorLayers.filter(
                          (layer) => layer.visible && layer.kind !== 'base-block',
                        ),
                      )
                    : null;
                const previewMarkup = focusedLayer
                  ? renderLayerPrimitivesMarkup(focusedLayer, 'color')
                  : combinedPreview
                    ? renderColorLayersMarkup(combinedPreviewLayers)
                    : mergedStatePreview;
                const previewSrc = previewMarkup
                  ? svgStringToDataUrl(
                      `<svg xmlns="http://www.w3.org/2000/svg" width="${item.viewBox.width}" height="${item.viewBox.height}" viewBox="${item.viewBox.x} ${item.viewBox.y} ${item.viewBox.width} ${item.viewBox.height}">${previewMarkup}</svg>`,
                    )
                  : item.previewSrc;
                const isMerging = mergingDesignIds.includes(item.design.id);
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
                        className={`batch-pdf-design-preview ${focusedLayer || combinedPreview || mergedStatePreview ? 'is-color-focused' : ''}`}
                        role="img"
                        aria-label={
                          focusedLayer
                            ? `Preview ${item.title}, fokus warna ${focusedLayer.name}`
                            : combinedPreview
                              ? `Preview ${item.title}, gabungan ${selectedEditorLayers.length} warna`
                              : mergedStatePreview
                                ? `Preview ${item.title}, hasil penggabungan warna`
                            : `Preview desain ${item.title}`
                        }
                      >
                        <img src={previewSrc} alt="" />
                      </div>
                      <div className="batch-pdf-design-details">
                        <div className="batch-pdf-design-info-row">
                          <div className="batch-pdf-design-info">
                            <span className="batch-pdf-design-number">{index + 1}</span>
                            <div>
                              <strong>{item.title}</strong>
                              <span>{editorLayers.length} pecahan warna</span>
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
                                aria-label={`Lebar ${item.title} dalam sentimeter`}
                                onChange={(event) => updateWidth(index, Number(event.target.value))}
                              />
                              <span className="input-unit">cm</span>
                            </span>
                          </label>
                          <div className="batch-pdf-height">
                            Tinggi <strong>{item.designHeightCm.toFixed(1)} cm</strong>
                          </div>
                        </div>
                        {item.layers.find((layer) => layer.kind === 'base-block') && (
                          <>
                            <label className="batch-pdf-block-contour">
                              <span>Kontur BLOK (mm)</span>
                              <input
                                type="number"
                                step="0.1"
                                className="input layer-contour-input"
                                value={contourDrafts[item.design.id] ??
                                  item.layers.find((layer) => layer.kind === 'base-block')
                                    ?.contourMm ?? 0}
                                aria-label={`Kontur BLOK ${item.title} dalam milimeter`}
                                disabled={exporting || isMerging}
                                onFocus={() => {
                                  const baseBlock = item.layers.find(
                                    (layer) => layer.kind === 'base-block',
                                  );
                                  setContourDrafts((current) => ({
                                    ...current,
                                    [item.design.id]: String(baseBlock?.contourMm ?? 0),
                                  }));
                                }}
                                onBlur={() => {
                                  setContourDrafts((current) => {
                                    const { [item.design.id]: _draft, ...remaining } = current;
                                    return remaining;
                                  });
                                }}
                                onChange={(event) => {
                                  const value = event.target.value;
                                  setContourDrafts((current) => ({
                                    ...current,
                                    [item.design.id]: value,
                                  }));
                                  if (value.trim() === '') return;
                                  const contourMm = Number(value);
                                  if (Number.isFinite(contourMm)) {
                                    updateLayerContour(item.design.id, 'base-block', contourMm);
                                  }
                                }}
                              />
                            </label>
                            <label className="batch-pdf-fill-holes">
                              <input
                                type="checkbox"
                                checked={
                                  item.layers.find((layer) => layer.kind === 'base-block')
                                    ?.fillHoles ?? false
                                }
                                disabled={
                                  exporting ||
                                  updatingBlockIds.includes(item.design.id) ||
                                  isMerging
                                }
                                onChange={(event) =>
                                  void toggleBaseBlockFillHoles(
                                    item.design.id,
                                    event.target.checked,
                                  )
                                }
                              />
                              <span>Tutup lubang di dalam bentuk BLOK</span>
                            </label>
                          </>
                        )}
                        <div
                          className={`batch-pdf-layer-editor ${editorLayers.length >= 7 ? 'has-two-columns' : ''}`}
                        >
                            <div className="batch-pdf-layer-editor-heading">
                              <strong>Edit pecahan warna</strong>
                              <div className="batch-pdf-layer-editor-actions">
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
                                  onClick={() => undoLastMerge(item.design.id)}
                                  disabled={!hasMergeUndo || exporting || isMerging}
                                  aria-label={`Urungkan penggabungan warna terakhir pada ${item.title}`}
                                  title={
                                    hasMergeUndo
                                      ? 'Urungkan penggabungan warna terakhir'
                                      : 'Belum ada penggabungan warna yang dapat diurungkan'
                                  }
                                >
                                  <Undo2 size={14} aria-hidden="true" />
                                  Undo gabung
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
                            <div className="batch-pdf-layer-list">
                              {(editorLayers.length >= 7
                                ? [editorLayers.slice(0, 6), editorLayers.slice(6)]
                                : [editorLayers]
                              ).map((layers, columnIndex) => (
                                <div className="batch-pdf-layer-column" key={columnIndex}>
                                  {layers.map((layer, layerIndex) => {
                                    const colorIndex = columnIndex === 0 ? layerIndex : layerIndex + 6;

                                    return (
                                      <div className="batch-pdf-layer-row" key={layer.id}>
                                        <label className="batch-pdf-layer-check">
                                          <input
                                            type="checkbox"
                                            checked={(selectedLayerIds[item.design.id] ?? []).includes(layer.id)}
                                            onChange={() => toggleLayerSelection(item.design.id, layer.id)}
                                            aria-label={`Pilih warna ${layer.name} untuk digabung di ${item.title}`}
                                            disabled={exporting || isMerging}
                                          />
                                        </label>
                                        <button
                                          type="button"
                                          className={`batch-pdf-layer-swatch ${focusedLayerId === layer.id ? 'is-focused' : ''}`}
                                          style={{ background: layer.color }}
                                          aria-label={`${focusedLayerId === layer.id ? 'Batalkan fokus' : 'Fokus'} preview warna ${layer.name} pada ${item.title}`}
                                          aria-pressed={focusedLayerId === layer.id}
                                          title={`Fokus preview: ${layer.name}`}
                                          onClick={() => toggleLayerFocus(item.design.id, layer.id)}
                                          disabled={exporting || isMerging}
                                        />
                                        <input
                                          className="input batch-pdf-layer-name"
                                          value={layer.name}
                                          aria-label={`Nama pecahan warna ${colorIndex + 1} pada ${item.title}`}
                                          onChange={(event) =>
                                            updateLayerName(item.design.id, layer.id, event.target.value)
                                          }
                                          disabled={exporting}
                                        />
                                      </div>
                                    );
                                  })}
                                </div>
                              ))}
                            </div>
                            {blockErrors[item.design.id] && (
                              <p className="layer-contour-error" role="alert">
                                BLOK: {blockErrors[item.design.id]}
                              </p>
                            )}
                            <p className="batch-pdf-layer-help">
                              Klik swatch untuk fokus preview. Centang minimal dua warna untuk
                              melihat pratinjau gabungan, lalu gabungkan warna di PDF ini.
                            </p>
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
