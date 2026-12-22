import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { svgStringToDataUrl } from '../lib/svgProcessor';
import type { AuthSessionState, DesignRecord } from '../types';

interface GalleryViewProps {
  designs: DesignRecord[];
  loading: boolean;
  auth: AuthSessionState;
  onSelectDesign: (design: DesignRecord) => void;
  onOpenUpload: () => void;
  onDeleteDesign: (design: DesignRecord) => Promise<void>;
  onResetSamples: () => Promise<void>;
}

export function GalleryView({
  designs,
  loading,
  auth,
  onSelectDesign,
  onOpenUpload,
  onDeleteDesign,
  onResetSamples,
}: GalleryViewProps) {
  const [query, setQuery] = useState('');
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return designs;
    return designs.filter(
      (d) => d.title.toLowerCase().includes(q) || d.fileName.toLowerCase().includes(q)
    );
  }, [designs, query]);

  const handleDelete = async (design: DesignRecord) => {
    if (!window.confirm(`Hapus desain "${design.title}" dari galeri?`)) return;
    setDeletingId(design.id);
    try {
      await onDeleteDesign(design);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <section>
      <div className="page-intro">
        <div>
          <h1 className="page-title">Galeri Desain SVG</h1>
        </div>

        <div className="gallery-intro-actions">
          <div className="search-box">
            <Search size={16} />
            <input
              id="gallery-search-input"
              type="search"
              className="input"
              aria-label="Cari nama desain atau file SVG"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari nama desain atau file SVG..."
            />
          </div>
          {auth.isAdmin && (
            <button
              id="gallery-upload-btn"
              type="button"
              className="btn btn-primary btn-lg"
              onClick={onOpenUpload}
            >
              <Upload size={16} />
              Upload SVG Trace
            </button>
          )}
          {query && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setQuery('')}>
              Hapus pencarian
            </button>
          )}
        </div>
      </div>

      {auth.mode === 'demo' && auth.isAdmin && (
        <div className="admin-notice-bar">
          <div className="admin-notice-text">
            <span>
              Mode Demo Lokal aktif. File SVG yang diupload tersimpan di browser ini dan dapat
              dihapus kapan saja.
            </span>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => void onResetSamples()}
          >
            <RotateCcw size={13} />
            Pulihkan Contoh Bawaan
          </button>
        </div>
      )}

      {loading ? (
        <div className="gallery-grid" aria-label="Memuat desain" aria-busy="true">
          {Array.from({ length: 5 }, (_, index) => (
            <div className="gallery-skeleton" key={`gallery-loading-${index}`} aria-hidden="true">
              <div className="gallery-skeleton-thumb" />
              <div className="gallery-skeleton-lines">
                <span />
                <span />
              </div>
            </div>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="empty-state">
          <Plus size={28} color="var(--ink-muted)" />
          <h3>{query ? 'Tidak ada hasil pencarian' : 'Belum ada desain'}</h3>
          <p style={{ margin: '0 auto 16px', maxWidth: 380 }}>
            {query
              ? `Tidak ada desain yang cocok dengan “${query}”. Hapus pencarian untuk melihat semua desain.`
              : auth.isAdmin
                ? 'Upload file SVG hasil trace pertama Anda melalui tombol Upload SVG.'
                : 'Desain SVG akan ditambahkan oleh Admin.'}
          </p>
          {query && (
            <button type="button" className="btn btn-secondary" onClick={() => setQuery('')}>
              Hapus pencarian
            </button>
          )}
          {auth.isAdmin && (
            <button type="button" className="btn btn-primary" onClick={onOpenUpload}>
              <Upload size={15} />
              Upload SVG Sekarang
            </button>
          )}
        </div>
      ) : (
        <div className="gallery-grid">
          {filtered.map((design) => (
            <article key={design.id} className="design-card">
              <div className="design-thumb-container">
                <div
                  className="design-thumb-wrap"
                  onClick={() => onSelectDesign(design)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectDesign(design);
                    }
                  }}
                  aria-label={`Pilih desain ${design.title}`}
                >
                  {design.isSample && <span className="design-sample-tag">Contoh</span>}
                  <img
                    src={svgStringToDataUrl(design.svgContent)}
                    alt={design.title}
                    loading="lazy"
                  />
                </div>
                {auth.isAdmin && (
                  <button
                    type="button"
                    className="design-card-delete"
                    aria-label={`Hapus ${design.title}`}
                    title="Hapus desain"
                    disabled={deletingId === design.id}
                    onClick={() => void handleDelete(design)}
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </div>

              <div className="design-card-body">
                <div>
                  <h2 className="design-title">{design.title}</h2>
                  <div className="design-file-meta">
                    <span>{design.fileName}</span>
                    <span className="mono">{design.colorCount} warna</span>
                  </div>
                </div>

                <div className="palette-dots" title="Palet warna terdeteksi">
                  {design.palette.slice(0, 8).map((hex, i) => (
                    <span
                      key={`${design.id}-${hex}-${i}`}
                      className="palette-dot"
                      style={{ background: hex }}
                    />
                  ))}
                  {design.colorCount > 8 && (
                    <span style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
                      +{design.colorCount - 8}
                    </span>
                  )}
                </div>

                <div className="design-card-footer">
                  <button
                    id={`select-design-${design.id}`}
                    type="button"
                    className="btn btn-dark btn-sm btn-full"
                    onClick={() => onSelectDesign(design)}
                  >
                    Pilih &amp; Atur Sablon
                    <ArrowRight size={14} />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
