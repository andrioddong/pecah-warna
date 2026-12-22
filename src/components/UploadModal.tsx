import { useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { FileUp, Upload, X } from 'lucide-react';
import { analyzeSvgMetadata, sanitizeSvg, svgStringToDataUrl } from '../lib/svgProcessor';
import { useDialogFocus } from '../lib/useDialogFocus';

interface UploadModalProps {
  onClose: () => void;
  onUpload: (title: string, fileName: string, svgContent: string) => Promise<void>;
}

export function UploadModal({ onClose, onUpload }: UploadModalProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [title, setTitle] = useState('');
  const [fileName, setFileName] = useState('');
  const [svgContent, setSvgContent] = useState<string | null>(null);
  const [palette, setPalette] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  useDialogFocus(dialogRef, onClose, !submitting);

  const processFile = async (file: File) => {
    setError(null);
    if (!file.name.toLowerCase().endsWith('.svg') && file.type !== 'image/svg+xml') {
      setError('Mohon pilih file vektor berformat .SVG');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Ukuran file SVG maksimal 5 MB.');
      return;
    }

    try {
      const raw = await file.text();
      const sanitized = sanitizeSvg(raw);
      const meta = analyzeSvgMetadata(sanitized);
      if (meta.colors.length === 0) {
        setError('Tidak ditemukan warna solid (fill/stroke) di file SVG ini.');
        return;
      }
      setFileName(file.name);
      setSvgContent(sanitized);
      setPalette(meta.colors);
      if (!title.trim()) {
        setTitle(file.name.replace(/\.svg$/i, '').replace(/[-_]+/g, ' ').trim());
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membaca file SVG.');
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) void processFile(file);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void processFile(file);
  };

  const handleSave = async () => {
    if (!svgContent) return;
    setSubmitting(true);
    setError(null);
    try {
      await onUpload(title.trim() || fileName.replace(/\.svg$/i, ''), fileName, svgContent);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan SVG.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget && !submitting) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className="modal-card wide"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="upload-dialog-title"
      >
        <div className="modal-header">
          <h2 id="upload-dialog-title" className="modal-title">Upload Desain SVG Hasil Trace</h2>
          <button type="button" className="btn btn-ghost btn-icon" onClick={onClose} aria-label="Tutup" disabled={submitting}>
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          {error && <div className="alert-box alert-error">{error}</div>}

          <div
            id="upload-svg-dropzone"
            className={`dropzone ${dragging ? 'dragging' : ''}`}
            onClick={() => inputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
          >
            <input
              ref={inputRef}
              id="upload-svg-file-input"
              type="file"
              accept=".svg,image/svg+xml"
              onChange={handleFileChange}
              style={{ display: 'none' }}
            />
            {svgContent ? (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
                <img
                  src={svgStringToDataUrl(svgContent)}
                  alt="Preview SVG"
                  style={{ maxHeight: 170, maxWidth: '100%', objectFit: 'contain' }}
                />
                <div style={{ fontSize: 12.5, color: 'var(--ink-secondary)' }}>
                  <strong>{fileName}</strong> · Klik untuk ganti file
                </div>
                <div className="palette-dots" style={{ justifyContent: 'center' }}>
                  {palette.slice(0, 14).map((hex) => (
                    <span key={hex} className="palette-dot" style={{ background: hex }} title={hex} />
                  ))}
                  <span style={{ fontSize: 12, fontWeight: 600, marginLeft: 4 }}>
                    {palette.length} warna terdeteksi
                  </span>
                </div>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
                <FileUp size={32} color="var(--accent)" />
                <div style={{ fontWeight: 700, fontSize: 14 }}>
                  Tarik file SVG ke sini atau klik untuk memilih
                </div>
                <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                  Mendukung hasil trace CorelDRAW / Illustrator (.svg, maks 5 MB)
                </div>
              </div>
            )}
          </div>

          <div>
            <label className="field-label" htmlFor="upload-design-title">
              Nama / Judul Desain
            </label>
            <input
              id="upload-design-title"
              type="text"
              className="input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Contoh: Logo Garuda Retro"
            />
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={submitting}>
            Batal
          </button>
          <button
            id="upload-svg-submit-btn"
            type="button"
            className="btn btn-primary"
            disabled={!svgContent || submitting}
            onClick={handleSave}
          >
            <Upload size={15} />
            {submitting ? 'Menyimpan...' : 'Simpan ke Galeri'}
          </button>
        </div>
      </div>
    </div>
  );
}
