import { useMemo, useRef, useState } from 'react';
import { CheckCircle2, Download, X } from 'lucide-react';
import {
  calculatePdfLayout,
  exportVectorPdf,
  triggerBlobDownload,
} from '../lib/pdfExporter';
import type { ColorLayer, CrossConfig, PdfExportMode } from '../types';
import { useDialogFocus } from '../lib/useDialogFocus';

interface PdfExportModalProps {
  layers: ColorLayer[];
  viewBox: { x: number; y: number; width: number; height: number };
  designWidthCm: number;
  designHeightCm: number;
  crossConfig: CrossConfig;
  chokeMm: number;
  shirtBgColor: string;
  fileName: string;
  onClose: () => void;
  onExported: (exportedFileName: string) => void;
}

export function PdfExportModal({
  layers,
  viewBox,
  designWidthCm,
  designHeightCm,
  crossConfig,
  chokeMm,
  shirtBgColor,
  fileName,
  onClose,
  onExported,
}: PdfExportModalProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const [mode, setMode] = useState<PdfExportMode>('both');
  const [gapCm, setGapCm] = useState(1.0);
  const [includeLabels, setIncludeLabels] = useState(true);
  const [includeShirtBgOnColor, setIncludeShirtBgOnColor] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useDialogFocus(dialogRef, onClose, !exporting);

  const options = useMemo(
    () => ({
      mode,
      gapCm,
      marginCm: 0.6,
      includeLabels,
      includeShirtBgOnColor,
      shirtBgColor,
      designWidthCm,
      designHeightCm,
      fileName,
    }),
    [designHeightCm, designWidthCm, fileName, gapCm, includeLabels, includeShirtBgOnColor, mode, shirtBgColor]
  );

  const summary = useMemo(
    () => calculatePdfLayout(layers.length, crossConfig, options),
    [crossConfig, layers.length, options]
  );

  const handleDownload = async () => {
    setExporting(true);
    setError(null);
    try {
      const result = await exportVectorPdf(layers, viewBox, crossConfig, chokeMm, options);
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
    <div
      className="modal-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget && !exporting) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className="modal-card wide"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="pdf-dialog-title"
      >
        <div className="modal-header">
          <h2 id="pdf-dialog-title" className="modal-title">Ekspor PDF Vektor (1 Halaman)</h2>
          <button type="button" className="btn btn-ghost btn-icon" onClick={onClose} aria-label="Tutup" disabled={exporting}>
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          {error && <div className="alert-box alert-error">{error}</div>}

          <div>
            <label className="field-label">Pilih Isi Halaman PDF</label>
            <div className="pdf-mode-grid">
              <button
                id="pdf-mode-color"
                type="button"
                className={`pdf-mode-option ${mode === 'color' ? 'active' : ''}`}
                aria-pressed={mode === 'color'}
                onClick={() => setMode('color')}
              >
                <strong>Berwarna</strong>
                <span>1 baris semua layer warna asli + cross</span>
              </button>

              <button
                id="pdf-mode-bw"
                type="button"
                className={`pdf-mode-option ${mode === 'bw' ? 'active' : ''}`}
                aria-pressed={mode === 'bw'}
                onClick={() => setMode('bw')}
              >
                <strong>Hitam-Putih</strong>
                <span>1 baris film afdruk K=100% + cross</span>
              </button>

              <button
                id="pdf-mode-both"
                type="button"
                className={`pdf-mode-option ${mode === 'both' ? 'active' : ''}`}
                aria-pressed={mode === 'both'}
                onClick={() => setMode('both')}
              >
                <strong>Keduanya</strong>
                <span>Baris 1 Berwarna, Baris 2 Hitam-Putih</span>
              </button>
            </div>
          </div>

          <div className="spec-summary-grid">
            <div className="spec-cell">
              <label>Susunan</label>
              <strong>
                {summary.columns} kolom × {summary.rows} baris
              </strong>
            </div>
            <div className="spec-cell">
              <label>Ukuran Halaman</label>
              <strong>
                {summary.pageWidthCm} × {summary.pageHeightCm} cm
              </strong>
            </div>
            <div className="spec-cell">
              <label>Jarak Antar Gambar</label>
              <strong>{gapCm.toFixed(1)} cm</strong>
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

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13 }}>
              <input
                type="checkbox"
                checked={includeLabels}
                onChange={(e) => setIncludeLabels(e.target.checked)}
              />
              <span>Sertakan label nama warna, kode hex, dan ukuran di bawah tiap gambar</span>
            </label>

            {mode !== 'bw' && (
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13 }}>
                <input
                  type="checkbox"
                  checked={includeShirtBgOnColor}
                  onChange={(e) => setIncludeShirtBgOnColor(e.target.checked)}
                />
                <span>
                  Sertakan kotak warna kain ({shirtBgColor}) di belakang baris berwarna{' '}
                  <span style={{ color: 'var(--ink-muted)' }}>(matikan untuk objek bersih di CorelDRAW)</span>
                </span>
              </label>
            )}
          </div>

          <div className="alert-box alert-success">
            <CheckCircle2 size={17} style={{ flexShrink: 0, marginTop: 1 }} />
            <div>
              <strong>Vektor murni (bukan raster/PNG):</strong> semua bentuk, warna, tanda cross,
              dan teks diekspor sebagai objek vektor sehingga warnanya masih bisa diubah langsung di{' '}
              <strong>CorelDRAW / Adobe Illustrator</strong>.
            </div>
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={exporting}>
            Batal
          </button>
          <button
            id="pdf-download-confirm-btn"
            type="button"
            className="btn btn-primary btn-lg"
            disabled={exporting}
            onClick={() => void handleDownload()}
          >
            <Download size={16} />
            {exporting ? 'Membuat PDF Vektor...' : 'Ekspor PDF Sekarang'}
          </button>
        </div>
      </div>
    </div>
  );
}
