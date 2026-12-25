import { useEffect, useMemo, useState } from 'react';
import { Download, X } from 'lucide-react';
import { mergeColorLayers } from '../lib/svgProcessor';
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

interface BatchPdfExportModalProps {
  designs: DesignRecord[];
  onClose: () => void;
  onExported: (fileName: string, designs: DesignRecord[]) => void;
}

export function BatchPdfExportModal({
  designs,
  onClose,
  onExported,
}: BatchPdfExportModalProps) {
  const [items, setItems] = useState<BatchDesignSetup[]>([]);
  const [gapCm, setGapCm] = useState(1);
  const [includeFileNames, setIncludeFileNames] = useState(true);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expandedDesignIds, setExpandedDesignIds] = useState<string[]>([]);
  const [selectedLayerIds, setSelectedLayerIds] = useState<Record<string, string[]>>({});
  const exportDesigns = useMemo(
    () =>
      items.map(({ design: _design, aspectRatio: _aspectRatio, ...item }) => item),
    [items],
  );
  const layoutSummary = useMemo(
    () => calculateBatchPdfLayout(exportDesigns, gapCm, includeFileNames),
    [exportDesigns, gapCm, includeFileNames],
  );

  useEffect(() => {
    let active = true;
    void Promise.all([
      import('../lib/designStore'),
      import('../lib/svgProcessor'),
    ])
      .then(async ([designStore, svgProcessor]) => {
        const prepared = await Promise.all(
          designs.map(async (catalogDesign): Promise<BatchDesignSetup> => {
            const design = await designStore.fetchDesignSvg(catalogDesign);
            const separated = svgProcessor.separateSvgColors(design.svgContent);
            const viewBox = svgProcessor.getSvgArtworkBounds(
              design.svgContent,
              separated.viewBox,
            );
            const aspectRatio = viewBox.width / viewBox.height;
            const defaultWidthCm = 20;
            const layers: ColorLayer[] = separated.layers.map((layer, index) =>
              index === 0 ? { ...layer, name: 'Blok', color: '#000000' } : layer,
            );
            return {
              design,
              previewSrc: svgStringToDataUrl(design.svgContent),
              title: design.title,
              fileName: design.fileName,
              layers,
              viewBox,
              designWidthCm: defaultWidthCm,
              designHeightCm: Number((defaultWidthCm / aspectRatio).toFixed(2)),
              aspectRatio,
            };
          }),
        );
        if (active) setItems(prepared);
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
  };

  const mergeSelectedLayers = (designId: string) => {
    const selectedIds = selectedLayerIds[designId] ?? [];
    if (selectedIds.length < 2) return;
    setItems((current) =>
      current.map((item) =>
        item.design.id === designId
          ? { ...item, layers: mergeColorLayers(item.layers, selectedIds) }
          : item,
      ),
    );
    setSelectedLayerIds((current) => ({ ...current, [designId]: [] }));
  };

  const toggleDesignEditor = (designId: string) => {
    setExpandedDesignIds((current) =>
      current.includes(designId)
        ? current.filter((id) => id !== designId)
        : [...current, designId],
    );
    setSelectedLayerIds((current) => ({ ...current, [designId]: [] }));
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
      onClose();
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
    items.length >= 2 &&
    items.every((item) => item.layers.length > 0);

  return (
    <div className="modal-backdrop" onClick={() => !exporting && onClose()}>
      <div
        className="modal-card wide batch-pdf-modal"
        onClick={(event) => event.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="batch-pdf-title"
      >
        <div className="modal-header">
          <div>
            <h2 className="modal-title" id="batch-pdf-title">
              PDF Massal Hitam-Putih
            </h2>
            <p className="batch-pdf-description">
              Atur lebar tiap desain. Pecahan warna tersusun ke samping, dan setiap desain
              mendapat baris baru pada satu halaman PDF.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={onClose}
            aria-label="Tutup"
            disabled={exporting}
          >
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          {error && <div className="alert-box alert-error" role="alert">{error}</div>}
          {loading ? (
            <div className="workflow-loading" role="status">
              <span className="workflow-loading-spinner" aria-hidden="true" />
              <span>Memuat dan memecah warna desain…</span>
            </div>
          ) : (
            <>
              <div className="batch-pdf-cross-note">
                Cross otomatis: sepasang di kiri dan kanan, dengan jarak 0,5 cm di atas setiap
                pecahan warna.
              </div>
              <div className="batch-pdf-design-grid">
                {items.map((item, index) => (
                  <div className="batch-pdf-design-row" key={item.design.id}>
                    <div
                      className="batch-pdf-design-preview"
                      role="img"
                      aria-label={`Preview desain ${item.title}`}
                    >
                      <img src={item.previewSrc} alt="" />
                    </div>
                    <div className="batch-pdf-design-details">
                      <div className="batch-pdf-design-info">
                        <span className="batch-pdf-design-number">{index + 1}</span>
                        <div>
                          <strong>{item.title}</strong>
                          <span>{item.layers.length} pecahan warna</span>
                        </div>
                      </div>
                      <div className="batch-pdf-design-controls">
                        <label className="batch-pdf-width">
                          <span>Lebar desain</span>
                          <span className="input-unit-wrap">
                            <input
                              className="input"
                              type="number"
                              min="1"
                              max="120"
                              step="0.1"
                              value={item.designWidthCm}
                              aria-label={`Lebar desain ${item.title} dalam sentimeter`}
                              onChange={(event) => updateWidth(index, Number(event.target.value))}
                            />
                            <span className="input-unit">cm</span>
                          </span>
                        </label>
                        <div className="batch-pdf-height">
                          Tinggi otomatis <strong>{item.designHeightCm.toFixed(1)} cm</strong>
                        </div>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm batch-pdf-edit-button"
                          aria-expanded={expandedDesignIds.includes(item.design.id)}
                          onClick={() => toggleDesignEditor(item.design.id)}
                          disabled={exporting}
                        >
                          {expandedDesignIds.includes(item.design.id) ? 'Tutup edit' : 'Edit warna'}
                        </button>
                      </div>
                    </div>
                    {expandedDesignIds.includes(item.design.id) && (
                      <div className="batch-pdf-layer-editor">
                        <div className="batch-pdf-layer-editor-heading">
                          <strong>Edit pecahan warna</strong>
                          {(selectedLayerIds[item.design.id] ?? []).length >= 2 && (
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              onClick={() => mergeSelectedLayers(item.design.id)}
                              disabled={exporting}
                            >
                              Gabung {(selectedLayerIds[item.design.id] ?? []).length} warna
                            </button>
                          )}
                        </div>
                        {item.layers.map((layer, layerIndex) => (
                          <div className="batch-pdf-layer-row" key={layer.id}>
                            <label className="batch-pdf-layer-check">
                              <input
                                type="checkbox"
                                checked={(selectedLayerIds[item.design.id] ?? []).includes(layer.id)}
                                onChange={() => toggleLayerSelection(item.design.id, layer.id)}
                                aria-label={`Pilih warna ${layer.name} untuk digabung di ${item.title}`}
                                disabled={exporting}
                              />
                            </label>
                            <span
                              className="batch-pdf-layer-swatch"
                              style={{ background: layer.color }}
                              aria-hidden="true"
                            />
                            <input
                              className="input batch-pdf-layer-name"
                              value={layer.name}
                              aria-label={`Nama pecahan warna ${layerIndex + 1} pada ${item.title}`}
                              onChange={(event) =>
                                updateLayerName(item.design.id, layer.id, event.target.value)
                              }
                              disabled={exporting}
                            />
                          </div>
                        ))}
                        <p className="batch-pdf-layer-help">
                          Centang minimal dua warna untuk menggabungkannya. Penggabungan ini hanya
                          berlaku pada PDF massal ini.
                        </p>
                      </div>
                    )}
                  </div>
                ))}
              </div>

              <div className="batch-pdf-summary">
                <strong>
                  {items.length} desain · {layoutSummary.totalLayers} pecahan warna
                </strong>
                <span>
                  Satu halaman PDF vektor · {layoutSummary.pageWidthCm.toFixed(1)} ×{' '}
                  {layoutSummary.pageHeightCm.toFixed(1)} cm
                </span>
              </div>

              <label className="batch-pdf-option">
                <input
                  type="checkbox"
                  checked={includeFileNames}
                  onChange={(event) => setIncludeFileNames(event.target.checked)}
                />
                <span>Sertakan nama file di atas setiap baris gambar</span>
              </label>

              <div>
                <div className="slider-head">
                  <span>Jarak antar pecahan dan baris gambar</span>
                  <span className="mono">{gapCm.toFixed(1)} cm</span>
                </div>
                <input
                  type="range"
                  min="0.5"
                  max="3"
                  step="0.5"
                  className="range-input"
                  value={gapCm}
                  onChange={(event) => setGapCm(Number(event.target.value))}
                  aria-label="Jarak antar pecahan warna dan baris gambar"
                />
              </div>
            </>
          )}
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={exporting}>
            Batal
          </button>
          <button
            type="button"
            className="btn btn-primary btn-lg"
            disabled={!canExport}
            onClick={() => void handleDownload()}
          >
            <Download size={16} />
            {exporting ? 'Membuat PDF…' : 'Unduh PDF Satu Halaman'}
          </button>
        </div>
      </div>
    </div>
  );
}
