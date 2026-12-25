import { useEffect, useMemo, useState } from 'react';
import { Download, X } from 'lucide-react';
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
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const exportDesigns = useMemo(
    () =>
      items.map(({ design: _design, aspectRatio: _aspectRatio, ...item }) => item),
    [items],
  );
  const layoutSummary = useMemo(
    () => calculateBatchPdfLayout(exportDesigns, gapCm),
    [exportDesigns, gapCm],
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

  const handleDownload = async () => {
    setExporting(true);
    setError(null);
    try {
      const result = await exportBatchMonochromePdf(
        exportDesigns,
        gapCm,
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
              <div className="batch-pdf-design-list">
                {items.map((item, index) => (
                  <div className="batch-pdf-design-row" key={item.design.id}>
                    <div className="batch-pdf-design-info">
                      <span className="batch-pdf-design-number">{index + 1}</span>
                      <div>
                        <strong>{item.title}</strong>
                        <span>{item.layers.length} pecahan warna</span>
                      </div>
                    </div>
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
