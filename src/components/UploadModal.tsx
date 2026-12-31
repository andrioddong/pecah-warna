import {
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import { FileUp, Upload, X } from 'lucide-react';
import { analyzeSvgMetadata, sanitizeSvg } from '../lib/svgProcessor';
import { svgStringToDataUrl } from '../lib/svgUtils';
import type { ParsedSvgMeta } from '../types';

interface UploadModalProps {
  onClose: () => void;
  nextDesignNumber: number;
  onUpload: (
    title: string,
    fileName: string,
    svgContent: string,
    meta: ParsedSvgMeta,
  ) => Promise<void>;
}

interface QueuedSvg {
  id: string;
  fileName: string;
  title: string;
  svgContent: string;
  meta: ParsedSvgMeta;
  error?: string;
}

const getSequentialTitle = (number: number) => `GMBR${String(number).padStart(2, '0')}`;

function QueuedSvgPreview({ file }: { file: QueuedSvg }) {
  const src = useMemo(
    () => svgStringToDataUrl(file.svgContent),
    [file.svgContent],
  );

  return (
    <img
      src={src}
      alt=""
      style={{ width: 42, height: 42, objectFit: 'contain', flexShrink: 0 }}
    />
  );
}

export function UploadModal({ onClose, nextDesignNumber, onUpload }: UploadModalProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const backdropMouseDown = useRef(false);
  const [dragging, setDragging] = useState(false);
  const [files, setFiles] = useState<QueuedSvg[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const addFiles = async (selectedFiles: File[]) => {
    setError(null);
    setProcessing(true);
    const accepted: QueuedSvg[] = [];
    const rejected: string[] = [];

    for (const file of selectedFiles) {
      if (!file.name.toLowerCase().endsWith('.svg') && file.type !== 'image/svg+xml') {
        rejected.push(`${file.name}: bukan file SVG.`);
        continue;
      }
      if (file.size > 5 * 1024 * 1024) {
        rejected.push(`${file.name}: ukuran melebihi 5 MB.`);
        continue;
      }

      try {
        const sanitized = sanitizeSvg(await file.text());
        const meta = analyzeSvgMetadata(sanitized);
        if (meta.colors.length === 0) {
          rejected.push(`${file.name}: tidak ditemukan warna solid (fill/stroke).`);
          continue;
        }
        accepted.push({
          id: `${file.name}-${file.size}-${file.lastModified}-${Math.random()}`,
          fileName: file.name,
          title: '',
          svgContent: sanitized,
          meta,
        });
      } catch (err) {
        rejected.push(
          `${file.name}: ${err instanceof Error ? err.message : 'gagal membaca file SVG.'}`
        );
      }
    }

    setFiles((current) => [
      ...current,
      ...accepted.map((file, index) => ({
        ...file,
        title: getSequentialTitle(nextDesignNumber + current.length + index),
      })),
    ]);
    if (rejected.length > 0) {
      setError(`Beberapa file tidak dapat ditambahkan:\n${rejected.join('\n')}`);
    }
    setProcessing(false);
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const selectedFiles = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (selectedFiles.length > 0) void addFiles(selectedFiles);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files.length > 0) {
      void addFiles(Array.from(e.dataTransfer.files));
    }
  };

  const handleSave = async () => {
    if (files.length === 0) return;
    if (files.some((file) => !file.title.trim())) {
      setError('Nama setiap desain harus diisi sebelum disimpan.');
      return;
    }
    setSubmitting(true);
    setError(null);
    const failed: QueuedSvg[] = [];

    for (const file of files) {
      try {
        await onUpload(file.title.trim(), file.fileName, file.svgContent, file.meta);
      } catch (err) {
        failed.push({
          ...file,
          error: err instanceof Error ? err.message : 'Gagal menyimpan SVG.',
        });
      }
    }

    if (failed.length === 0) {
      onClose();
    } else {
      setFiles(failed);
      setError(`${files.length - failed.length} file berhasil disimpan. Periksa file yang gagal, lalu coba lagi.`);
    }
    setSubmitting(false);
  };

  const closeModal = () => {
    if (!submitting && !processing) onClose();
  };

  const handleBackdropMouseDown = (event: ReactMouseEvent<HTMLDivElement>) => {
    backdropMouseDown.current = event.target === event.currentTarget;
  };

  const handleBackdropClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (event.target === event.currentTarget && backdropMouseDown.current) {
      closeModal();
    }
    backdropMouseDown.current = false;
  };

  return (
    <div
      className="modal-backdrop"
      onMouseDown={handleBackdropMouseDown}
      onMouseLeave={() => {
        backdropMouseDown.current = false;
      }}
      onClick={handleBackdropClick}
    >
      <div className="modal-card wide" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="modal-header">
          <h2 className="modal-title">Upload Desain SVG Hasil Trace</h2>
          <button type="button" className="btn btn-ghost btn-icon" onClick={closeModal} aria-label="Tutup">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          {error && (
            <div className="alert-box alert-error" style={{ whiteSpace: 'pre-line' }}>
              {error}
            </div>
          )}

          <div
            id="upload-svg-dropzone"
            className={`dropzone ${dragging ? 'dragging' : ''}`}
            onClick={() => {
              if (!processing && !submitting) inputRef.current?.click();
            }}
            onDragOver={(e) => {
              e.preventDefault();
              if (!processing && !submitting) setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
          >
            <input
              ref={inputRef}
              id="upload-svg-file-input"
              type="file"
              accept=".svg,image/svg+xml"
              multiple
              onChange={handleFileChange}
              style={{ display: 'none' }}
            />
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
              <FileUp size={32} color="var(--accent)" />
              <div style={{ fontWeight: 700, fontSize: 14 }}>
                {processing ? 'Memeriksa file SVG...' : 'Tarik beberapa file SVG ke sini atau klik untuk memilih'}
              </div>
              <div style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                Mendukung hasil trace CorelDRAW / Illustrator (.svg, masing-masing maks 5 MB)
              </div>
            </div>
          </div>

          {files.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ fontSize: 13, fontWeight: 700 }}>
                {files.length} file siap disimpan
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 240, overflowY: 'auto' }}>
                {files.map((file) => (
                  <div
                    key={file.id}
                    className="upload-queue-item"
                  >
                    <QueuedSvgPreview file={file} />
                    <div className="upload-queue-details">
                      <div className="upload-queue-filename">
                        {file.fileName}
                      </div>
                      <label className="upload-queue-title-label" htmlFor={`upload-title-${file.id}`}>
                        Nama di galeri
                      </label>
                      <input
                        id={`upload-title-${file.id}`}
                        type="text"
                        className="input upload-queue-title-input"
                        value={file.title}
                        disabled={submitting || processing}
                        onChange={(e) => {
                          const value = e.target.value;
                          setFiles((current) => current.map((item) =>
                            item.id === file.id ? { ...item, title: value } : item
                          ));
                        }}
                      />
                      <div className="palette-dots" style={{ marginTop: 4 }}>
                        {file.meta.colors.slice(0, 10).map((hex, index) => (
                          <span
                            key={`${hex}-${index}`}
                            className="palette-dot"
                            style={{ background: hex }}
                            title={hex}
                          />
                        ))}
                        <span style={{ fontSize: 11, marginLeft: 3 }}>
                          {file.meta.colors.length} warna
                        </span>
                      </div>
                      {file.error && (
                        <div style={{ color: 'var(--danger)', fontSize: 11, marginTop: 3 }}>
                          {file.error}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      className="btn btn-ghost btn-icon"
                      aria-label={`Hapus ${file.fileName} dari daftar`}
                      disabled={submitting || processing}
                      onClick={() => setFiles((current) => current.filter((item) => item.id !== file.id))}
                    >
                      <X size={16} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={closeModal} disabled={submitting || processing}>
            Batal
          </button>
          <button
            id="upload-svg-submit-btn"
            type="button"
            className="btn btn-primary"
            disabled={files.length === 0 || submitting || processing}
            onClick={handleSave}
          >
            <Upload size={15} />
            {submitting ? 'Menyimpan...' : `Simpan ${files.length || ''} ke Galeri`}
          </button>
        </div>
      </div>
    </div>
  );
}
