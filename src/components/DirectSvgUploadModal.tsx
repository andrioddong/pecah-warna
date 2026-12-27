import { useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { FileUp, FolderOpen, X } from 'lucide-react';

interface DirectSvgUploadModalProps {
  onClose: () => void;
  onSelectFile: (file: File) => Promise<void>;
}

export function DirectSvgUploadModal({
  onClose,
  onSelectFile,
}: DirectSvgUploadModalProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const processFile = async (file: File) => {
    setError(null);
    if (!file.name.toLowerCase().endsWith('.svg') && file.type !== 'image/svg+xml') {
      setError('Pilih file SVG untuk diproses langsung.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Ukuran file SVG maksimal 5 MB.');
      return;
    }

    setProcessing(true);
    try {
      await onSelectFile(file);
      onClose();
    } catch (selectionError) {
      setError(
        selectionError instanceof Error
          ? selectionError.message
          : 'Gagal memproses file SVG.',
      );
      setProcessing(false);
    }
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) void processFile(file);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files[0];
    if (file) void processFile(file);
  };

  return (
    <div
      className="modal-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget && !processing) onClose();
      }}
    >
      <div
        className="modal-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="direct-svg-upload-title"
      >
        <div className="modal-header">
          <h2 className="modal-title" id="direct-svg-upload-title">
            Pecah SVG langsung
          </h2>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            aria-label="Tutup"
            disabled={processing}
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          {error && (
            <div className="alert-box alert-error" role="alert">
              {error}
            </div>
          )}
          <div
            className={`dropzone ${dragging ? 'dragging' : ''}`}
            onDragOver={(event) => {
              event.preventDefault();
              if (!processing) setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
          >
            <FileUp size={34} color="var(--accent)" aria-hidden="true" />
            <div style={{ fontWeight: 700, fontSize: 14, marginTop: 10 }}>
              {processing ? 'Memproses SVG…' : 'Tarik dan lepas file SVG di sini'}
            </div>
            <div style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 6 }}>
              atau pilih file SVG dari folder di perangkat Anda
            </div>
            <input
              ref={inputRef}
              type="file"
              accept=".svg,image/svg+xml"
              aria-label="Pilih file SVG dari folder"
              hidden
              disabled={processing}
              onChange={handleFileChange}
            />
            <button
              type="button"
              className="btn btn-secondary"
              style={{ marginTop: 14 }}
              disabled={processing}
              onClick={() => inputRef.current?.click()}
            >
              <FolderOpen size={16} aria-hidden="true" />
              Pilih file dari folder
            </button>
            <div style={{ fontSize: 11, color: 'var(--ink-muted)', marginTop: 10 }}>
              Format SVG, maksimal 5 MB
            </div>
          </div>
          <div className="alert-box alert-info">
            File hasil pecah warna tidak di simpan
          </div>
        </div>
      </div>
    </div>
  );
}
