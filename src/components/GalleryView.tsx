import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Circle,
  Clock3,
  Grid2X2,
  Layers3,
  List,
  Palette,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { svgStringToDataUrl } from '../lib/svgUtils';
import type { AuthSessionState, DesignCatalogFilter, DesignRecord } from '../types';

interface GalleryViewProps {
  designs: DesignRecord[];
  totalDesigns: number;
  loading: boolean;
  loadingDesignId: string | null;
  auth: AuthSessionState;
  refreshKey: number;
  onFetchPage: (
    offset: number,
    search: string,
    filter: DesignCatalogFilter,
  ) => Promise<{ designs: DesignRecord[]; total: number }>;
  onReplaceDesigns: (designs: DesignRecord[]) => void;
  onAppendDesigns: (designs: DesignRecord[]) => void;
  onTotalChange: (total: number) => void;
  onLoadingChange: (loading: boolean) => void;
  onSelectDesign: (design: DesignRecord) => void;
  onPrefetchDesign: () => void;
  onOpenUpload: () => void;
  onDeleteDesign: (design: DesignRecord) => Promise<void>;
  onResetSamples: () => Promise<void>;
}

type GalleryLayout = 'grid' | 'list';

export function GalleryView({
  designs,
  totalDesigns,
  loading,
  loadingDesignId,
  auth,
  refreshKey,
  onFetchPage,
  onReplaceDesigns,
  onAppendDesigns,
  onTotalChange,
  onLoadingChange,
  onSelectDesign,
  onPrefetchDesign,
  onOpenUpload,
  onDeleteDesign,
  onResetSamples,
}: GalleryViewProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<DesignCatalogFilter>('newest');
  const [layout, setLayout] = useState<GalleryLayout>('grid');
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [pageError, setPageError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);
  const requestId = useRef(0);

  useEffect(() => {
    const request = ++requestId.current;
    let active = true;
    const timer = window.setTimeout(() => {
      onLoadingChange(true);
      setPageError(null);
      void onFetchPage(0, query.trim(), filter)
        .then((page) => {
          if (!active || request !== requestId.current) return;
          onReplaceDesigns(page.designs);
          onTotalChange(page.total);
        })
        .catch((err: unknown) => {
          if (!active || request !== requestId.current) return;
          setPageError(err instanceof Error ? err.message : 'Gagal memuat katalog desain.');
        })
        .finally(() => {
          if (active && request === requestId.current) onLoadingChange(false);
        });
    }, query ? 250 : 0);

    return () => {
      active = false;
      requestId.current += 1;
      window.clearTimeout(timer);
    };
  }, [
    filter,
    onFetchPage,
    onLoadingChange,
    onReplaceDesigns,
    onTotalChange,
    query,
    retryKey,
    refreshKey,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const results = designs.filter((design) => {
      const matchesQuery =
        !q || design.title.toLowerCase().includes(q) || design.fileName.toLowerCase().includes(q);
      const matchesColorFilter =
        filter === 'black-and-white'
          ? design.colorCount === 1
          : filter === 'color'
            ? design.colorCount > 1
            : true;

      return matchesQuery && matchesColorFilter;
    });

    if (filter === 'newest') {
      return results.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    }
    return results.sort((a, b) => a.title.localeCompare(b.title, 'id', { numeric: true }));
  }, [designs, filter, query]);
  const handleDelete = async (design: DesignRecord) => {
    if (!window.confirm(`Hapus desain "${design.title}" dari galeri?`)) return;
    setDeletingId(design.id);
    try {
      await onDeleteDesign(design);
    } finally {
      setDeletingId(null);
    }
  };

  const clearFilters = () => {
    setQuery('');
    setFilter('newest');
  };

  const handleLoadMore = async () => {
    const request = requestId.current;
    setLoadingMore(true);
    setPageError(null);
    try {
      const page = await onFetchPage(designs.length, query.trim(), filter);
      if (request !== requestId.current) return;
      onAppendDesigns(page.designs);
      onTotalChange(page.total);
    } catch (err) {
      if (request === requestId.current) {
        setPageError(err instanceof Error ? err.message : 'Gagal memuat desain berikutnya.');
      }
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <section className="gallery-page" aria-labelledby="gallery-title">
      <section className="gallery-hero" aria-label="Cari desain untuk proyek sablon">
        <div className="gallery-hero-copy">
          <p className="gallery-kicker"><span aria-hidden="true">✳</span> RUANG KERJA SVG</p>
          <h1 className="page-title" id="gallery-title">Pilih desain, <span>mulai mencetak.</span></h1>
          <div className="gallery-hero-actions">
            <div className="search-box" role="search">
              <Search size={19} aria-hidden="true" />
              <label className="sr-only" htmlFor="gallery-search-input">
                Cari desain berdasarkan nama atau file SVG
              </label>
              <input
                id="gallery-search-input"
                type="search"
                className="input"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Cari desain atau file SVG..."
                autoComplete="off"
              />
              {query && (
                <button
                  type="button"
                  className="search-clear"
                  aria-label="Hapus pencarian"
                  onClick={() => setQuery('')}
                >
                  <X size={17} aria-hidden="true" />
                </button>
              )}
            </div>
            {auth.isAdmin && (
              <button
                id="gallery-upload-btn"
                type="button"
                className="btn btn-primary gallery-upload-btn"
                onClick={onOpenUpload}
              >
                <Upload size={17} aria-hidden="true" />
                <span>Tambah SVG</span>
              </button>
            )}
          </div>
        </div>
        <div className="gallery-hero-art" aria-hidden="true">
          <svg viewBox="0 0 360 230" role="presentation">
            <path className="hero-blob" d="M270 25c30 2 44 14 49 37 34 8 45 29 39 61-5 24-25 34-48 38-9 29-34 40-68 31-23 23-58 24-80 2-23 2-42-9-46-29-28-2-41-22-35-49 5-24 23-37 47-38 7-34 32-48 68-37 22-18 50-23 74-16Z" fill="#b9d5ff" opacity=".8" />
            <g className="hero-screen">
              <rect x="82" y="44" width="206" height="143" rx="17" transform="rotate(-8 82 44)" fill="#155eef" />
              <rect x="97" y="54" width="178" height="118" rx="10" transform="rotate(-8 97 54)" fill="#f8fbff" />
              <path d="M126 82 181 66l54 68-102 18-21-46 14-24Z" fill="#d5e6ff" />
              <path d="m110 147 27-36 22 17 20-30 38 38-91 16-16-5Z" fill="#76a9ff" />
              <path d="m159 59 44-7-11 34-44 8 11-35Z" fill="#ffbd4a" />
              <path d="m174 52 15-3-7 22-15 3 7-22Z" fill="#fff" opacity=".9" />
              <path d="M112 190h148" stroke="#155eef" strokeWidth="8" strokeLinecap="round" opacity=".28" />
            </g>
            <circle className="hero-spark hero-spark-one" cx="70" cy="60" r="9" fill="#ffb84d" />
            <circle className="hero-spark hero-spark-two" cx="316" cy="173" r="13" fill="#ff826e" />
            <path className="hero-spark hero-spark-three" d="m69 171 10-19 10 19-10 15-10-15Z" fill="#fff" />
            <path className="hero-spark hero-spark-four" d="m296 47 5-13 5 13 13 5-13 5-5 13-5-13-13-5 13-5Z" fill="#fff" />
          </svg>
        </div>
      </section>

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
            <RotateCcw size={15} aria-hidden="true" />
            Pulihkan Contoh Bawaan
          </button>
        </div>
      )}

      <div className="gallery-toolbar">
        <div className="gallery-filters" role="group" aria-label="Filter galeri">
          <button
            type="button"
            className={`filter-chip ${filter === 'all' ? 'active' : ''}`}
            aria-pressed={filter === 'all'}
            onClick={() => setFilter('all')}
          >
            <Layers3 size={17} aria-hidden="true" /> Gambar Semua
          </button>
          <button
            type="button"
            className={`filter-chip ${filter === 'newest' ? 'active' : ''}`}
            aria-pressed={filter === 'newest'}
            onClick={() => setFilter('newest')}
          >
            <Clock3 size={17} aria-hidden="true" /> Gambar Terbaru
          </button>
          <button
            type="button"
            className={`filter-chip ${filter === 'black-and-white' ? 'active' : ''}`}
            aria-pressed={filter === 'black-and-white'}
            onClick={() => setFilter('black-and-white')}
          >
            <Circle size={17} aria-hidden="true" /> Gambar Hitam Putih
          </button>
          <button
            type="button"
            className={`filter-chip ${filter === 'color' ? 'active' : ''}`}
            aria-pressed={filter === 'color'}
            onClick={() => setFilter('color')}
          >
            <Palette size={17} aria-hidden="true" /> Gambar Berwarna
          </button>
        </div>

        <div className="gallery-toolbar-side">
          <span className="gallery-result-count" aria-live="polite">
            {loading
              ? 'Memuat desain…'
              : `Menampilkan ${designs.length} dari ${totalDesigns} desain`}
          </span>
          <div className="gallery-view-toggle" role="group" aria-label="Tampilan galeri">
            <button
              type="button"
              className={`view-toggle-btn ${layout === 'grid' ? 'active' : ''}`}
              aria-label="Tampilan kisi"
              aria-pressed={layout === 'grid'}
              onClick={() => setLayout('grid')}
            >
              <Grid2X2 size={18} aria-hidden="true" />
            </button>
            <button
              type="button"
              className={`view-toggle-btn ${layout === 'list' ? 'active' : ''}`}
              aria-label="Tampilan daftar"
              aria-pressed={layout === 'list'}
              onClick={() => setLayout('list')}
            >
              <List size={19} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {loading ? (
        <div className={`gallery-grid ${layout === 'list' ? 'list-view' : ''}`} aria-label="Memuat desain" aria-busy="true">
          {Array.from({ length: 5 }, (_, index) => (
            <div className="design-card skeleton-card" key={`skeleton-${index}`} aria-hidden="true">
              <div className="skeleton-thumb" />
              <div className="skeleton-card-lines">
                <span />
                <span />
                <span />
              </div>
            </div>
          ))}
        </div>
      ) : pageError ? (
        <div className="empty-state gallery-empty-state" role="alert">
          <span className="empty-state-icon" aria-hidden="true"><Search size={25} /></span>
          <h2>Katalog tidak dapat dimuat</h2>
          <p>{pageError}</p>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setRetryKey((current) => current + 1)}
          >
            Coba lagi
          </button>
        </div>
      ) : designs.length === 0 ? (
        <div className="empty-state gallery-empty-state" role="status">
          <span className="empty-state-icon" aria-hidden="true"><Search size={25} /></span>
          <h2>Belum ada desain yang cocok</h2>
          <p>
            {query
              ? 'Coba kata kunci lain atau tampilkan kembali semua desain.'
              : filter === 'black-and-white'
                ? 'Belum ada desain dengan satu warna.'
                : filter === 'color'
                  ? 'Belum ada desain dengan lebih dari satu warna.'
              : auth.isAdmin
                ? 'Tambahkan SVG ke galeri untuk mulai memilih desain.'
                : 'Desain SVG akan ditambahkan oleh admin.'}
          </p>
          <div className="gallery-empty-actions">
            {(query || filter !== 'all') && (
              <button type="button" className="btn btn-secondary" onClick={clearFilters}>
                Tampilkan semua desain
              </button>
            )}
            {auth.isAdmin && (
              <button type="button" className="btn btn-primary" onClick={onOpenUpload}>
                <Upload size={16} aria-hidden="true" />
                Upload SVG
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className={`gallery-grid ${layout === 'list' ? 'list-view' : ''}`}>
          {filtered.map((design) => {
            const isDeleting = deletingId === design.id;
            const isLoading = loadingDesignId === design.id;
            const fileNameTitle = design.fileName.replace(/\.svg$/i, '');
            const showFileName = fileNameTitle.toLowerCase() !== design.title.toLowerCase();
            return (
              <article
                key={design.id}
                className={`design-card ${isDeleting ? 'is-deleting' : ''} ${isLoading ? 'is-loading' : ''}`}
                aria-busy={isDeleting || isLoading}
              >
                <div className="design-thumb-container">
                  <button
                    type="button"
                    className="design-thumb-wrap"
                    onClick={() => onSelectDesign(design)}
                    onPointerEnter={onPrefetchDesign}
                    onFocus={onPrefetchDesign}
                    disabled={loadingDesignId !== null}
                    aria-label={`Pilih desain ${design.title}`}
                  >
                    {design.isSample && <span className="design-sample-tag">Contoh</span>}
                    <img
                      key={`${design.id}-${design.previewUrl}`}
                      src={design.previewUrl || svgStringToDataUrl(design.svgContent)}
                      alt={`Pratinjau desain ${design.title}`}
                      loading="lazy"
                      decoding="async"
                      onLoad={(event) => {
                        event.currentTarget.style.visibility = '';
                      }}
                      onError={(event) => {
                        const image = event.currentTarget;
                        const fallbackUrl = design.previewFallbackUrl;
                        if (fallbackUrl && image.dataset.fallback !== 'used') {
                          image.dataset.fallback = 'used';
                          image.src = fallbackUrl;
                        } else {
                          image.style.visibility = 'hidden';
                        }
                      }}
                    />
                  </button>
                  {isLoading && (
                    <div className="design-loading-indicator" role="status">
                      <span className="workflow-loading-spinner" aria-hidden="true" />
                      <span>Memuat SVG…</span>
                    </div>
                  )}
                  {auth.isAdmin && (
                    <button
                      type="button"
                      className="design-card-delete"
                      aria-label={`Hapus ${design.title}`}
                      title="Hapus desain"
                      disabled={isDeleting}
                      onClick={() => void handleDelete(design)}
                    >
                      <Trash2 size={16} aria-hidden="true" />
                    </button>
                  )}
                </div>

                <div className="design-card-body">
                  <div className="design-card-heading">
                    <h2 className="design-title">{design.title}</h2>
                    <div className="design-file-meta">
                      {showFileName && (
                        <span className="design-file-name" title={design.fileName}>
                          {design.fileName}
                        </span>
                      )}
                      <span className="mono">{design.colorCount} warna</span>
                    </div>
                  </div>

                  <div className="design-card-details">
                    <div className="palette-dots" role="img" aria-label={`Palet ${design.colorCount} warna`}>
                      {design.palette.slice(0, 8).map((hex, index) => (
                        <span
                          key={`${design.id}-${hex}-${index}`}
                          className="palette-dot"
                          style={{ background: hex }}
                          aria-hidden="true"
                        />
                      ))}
                      {design.colorCount > 8 && (
                        <span className="palette-more">+{design.colorCount - 8}</span>
                      )}
                    </div>
                    <span className="color-count-tag"><Layers3 size={13} aria-hidden="true" /> warna</span>
                  </div>

                  <div className="design-card-footer">
                    <button
                      id={`select-design-${design.id}`}
                      type="button"
                      className="btn btn-primary btn-sm btn-full"
                      onClick={() => onSelectDesign(design)}
                      onPointerEnter={onPrefetchDesign}
                      onFocus={onPrefetchDesign}
                      disabled={loadingDesignId !== null}
                    >
                      Pilih desain
                      <ArrowRight size={15} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
      {!loading && designs.length < totalDesigns && (
        <div className="gallery-load-more">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => void handleLoadMore()}
            disabled={loadingMore}
          >
            {loadingMore ? 'Memuat desain…' : `Muat ${Math.min(24, totalDesigns - designs.length)} desain lagi`}
          </button>
        </div>
      )}
    </section>
  );
}
