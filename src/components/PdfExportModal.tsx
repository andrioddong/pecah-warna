import { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { DownloadCloudIcon } from './DownloadCloudIcon';
import {
  exportVectorPdf,
  triggerBlobDownload,
} from '../lib/pdfExporter';
import type { ColorLayer, CrossConfig, PdfExportMode } from '../types';

interface PdfExportModalProps {
  sourceLayers: ColorLayer[];
  layers: ColorLayer[];
  viewBox: { x: number; y: number; width: number; height: number };
  designWidthCm: number;
  designHeightCm: number;
  crossConfig: CrossConfig;
  shirtBgColor: string;
  fileName: string;
  onClose: () => void;
  onExported: (exportedFileName: string) => void;
}

export function PdfExportModal({
  sourceLayers,
  layers,
  viewBox,
  designWidthCm,
  designHeightCm,
  crossConfig,
  shirtBgColor,
  fileName,
  onClose,
  onExported,
}: PdfExportModalProps) {
  const isSingleColorDesign = sourceLayers.length === 1;
  const [mode, setMode] = useState<PdfExportMode>(isSingleColorDesign ? 'bw' : 'both');
  const [gapCm, setGapCm] = useState(1.0);
  const [includeLabels, setIncludeLabels] = useState(!isSingleColorDesign);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const colorReferenceLayers = sourceLayers.length > 1 ? sourceLayers : [];

  const options = useMemo(
    () => ({
      mode,
      gapCm,
      marginCm: 0.6,
      includeLabels,
      includeShirtBgOnColor: false,
      shirtBgColor,
      designWidthCm,
      designHeightCm,
      fileName,
    }),
    [designHeightCm, designWidthCm, fileName, gapCm, includeLabels, mode, shirtBgColor]
  );

  const handleDownload = async () => {
    setExporting(true);
    setError(null);
    try {
      const result = await exportVectorPdf(
        layers,
        viewBox,
        crossConfig,
        options,
        colorReferenceLayers,
      );
      triggerBlobDownload(result.blob, result.fileName);
      onExported(result.fileName);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membuat file PDF vektor.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card wide" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="modal-header">
          <h2 className="modal-title">Download PDF Vektor (1 Halaman)</h2>
          <button type="button" className="btn btn-ghost btn-icon" onClick={onClose} aria-label="Tutup">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          {error && <div className="alert-box alert-error">{error}</div>}

          <div>
            <label className="field-label">Pilih Isi Halaman PDF</label>
            <div className="pdf-mode-grid">
              <button
                id="pdf-mode-bw"
                type="button"
                className={`pdf-mode-option ${mode === 'bw' ? 'active' : ''}`}
                onClick={() => setMode('bw')}
              >
                <strong>Hitam-Putih</strong>
                <span>
                  {isSingleColorDesign
                    ? 'Satu film hitam-putih, tanpa nama warna maupun cross'
                    : colorReferenceLayers.length > 0
                    ? 'Warna asli + semua film afdruk K=100% + cross'
                    : 'Semua film afdruk K=100% + cross'}
                </span>
              </button>

              {!isSingleColorDesign && (
                <button
                  id="pdf-mode-both"
                  type="button"
                  className={`pdf-mode-option ${mode === 'both' ? 'active' : ''}`}
                  onClick={() => setMode('both')}
                >
                  <strong>Keduanya</strong>
                  <span>
                    {colorReferenceLayers.length > 0
                      ? 'Warna asli di kiri pada setiap baris hasil'
                      : 'Semua hasil pecah warna dalam baris berwarna dan hitam-putih'}
                  </span>
                </button>
              )}
            </div>
          </div>

          <div>
            <div className="slider-head">
              <span>Jarak Antar Hasil Pecah Warna</span>
              <span className="mono">{gapCm.toFixed(1)} cm</span>
            </div>
            <input
              id="pdf-gap-slider"
              type="range"
              min="0.5"
              max="3.0"
              step="0.5"
              className="range-input"
              value={gapCm}
              onChange={(e) => setGapCm(parseFloat(e.target.value))}
            />
          </div>

          {!isSingleColorDesign && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13 }}>
                <input
                  type="checkbox"
                  checked={includeLabels}
                  onChange={(e) => setIncludeLabels(e.target.checked)}
                />
                <span>Sertakan nama warna di samping cross bagian atas</span>
              </label>
            </div>
          )}

        </div>

        <div className="modal-footer">
          <button
            id="pdf-download-confirm-btn"
            type="button"
            className="btn btn-primary btn-lg"
            disabled={exporting}
            onClick={() => void handleDownload()}
          >
            <DownloadCloudIcon size={16} />
            {exporting ? 'Membuat PDF Vektor...' : 'Unduh PDF Sekarang'}
          </button>
        </div>
      </div>
    </div>
  );
}
