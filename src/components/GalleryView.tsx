import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Clock3,
  Grid2X2,
  Heart,
  Layers3,
  List,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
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

type GalleryFilter = 'all' | 'favorites' | 'newest' | 'popular';
type ColorCategory = 'all' | '1-3' | '4-6' | '7+';
type GalleryLayout = 'grid' | 'list';

function loadFavorites(): Set<string> {
  try {
    const saved = localStorage.getItem('pecahwarna-favorite-designs');
    const parsed: unknown = saved ? JSON.parse(saved) : [];
    return new Set(Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : []);
  } catch {
    return new Set();
  }
}

function matchesColorCategory(count: number, category: ColorCategory) {
  if (category === '1-3') return count <= 3;
  if (category === '4-6') return count >= 4 && count <= 6;
  if (category === '7+') return count >= 7;
  return true;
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
  const [filter, setFilter] = useState<GalleryFilter>('all');
  const [category, setCategory] = useState<ColorCategory>('all');
  const [layout, setLayout] = useState<GalleryLayout>('grid');
  const [favorites, setFavorites] = useState<Set<string>>(loadFavorites);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem('pecahwarna-favorite-designs', JSON.stringify([...favorites]));
    } catch {
      // Favorites remain available for the current page if browser storage is disabled.
    }
  }, [favorites]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const results = designs.filter((design) => {
      const matchesQuery = !q || design.title.toLowerCase().includes(q) || design.fileName.toLowerCase().includes(q);
      const matchesFilter = filter !== 'favorites' || favorites.has(design.id);
      return matchesQuery && matchesFilter && matchesColorCategory(design.colorCount, category);
    });

    if (filter === 'newest') {
      return results.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    }
    if (filter === 'popular') {
      return results.sort((a, b) => b.colorCount - a.colorCount || Date.parse(b.createdAt) - Date.parse(a.createdAt));
    }
    return results;
  }, [category, designs, favorites, filter, query]);

  const handleDelete = async (design: DesignRecord) => {
    if (!window.confirm(`Hapus desain "${design.title}" dari galeri?`)) return;
    setDeletingId(design.id);
    try {
      await onDeleteDesign(design);
    } finally {
      setDeletingId(null);
    }
  };

  const toggleFavorite = (id: string) => {
    setFavorites((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const clearFilters = () => {
    setQuery('');
    setFilter('all');
    setCategory('all');
  };

  return (
    <section className="gallery-page" aria-labelledby="gallery-title">
      <section className="gallery-hero" aria-label="Cari desain untuk proyek sablon">
        <div className="gallery-hero-copy">
          <p className="gallery-kicker"><span aria-hidden="true">✳</span> RUANG KERJA SVG</p>
          <h1 className="page-title" id="gallery-title">Pilih desain, <span>mulai mencetak.</span></h1>
          <p className="gallery-hero-description">
            Temukan karya untuk proyek sablon berikutnya, lalu siapkan warna dan ukurannya.
          </p>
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
        <div className="gallery-filters" role="group" aria-label="Filter galeri desain">
          <button
            type="button"
            className={`filter-chip ${filter === 'all' ? 'active' : ''}`}
            aria-pressed={filter === 'all'}
            onClick={() => setFilter('all')}
          >
            <Layers3 size={17} aria-hidden="true" /> Semua
          </button>
          <button
            type="button"
            className={`filter-chip ${filter === 'favorites' ? 'active' : ''}`}
            aria-pressed={filter === 'favorites'}
            onClick={() => setFilter('favorites')}
          >
            <Heart size={17} aria-hidden="true" /> Favorit
          </button>
          <button
            type="button"
            className={`filter-chip ${filter === 'newest' ? 'active' : ''}`}
            aria-pressed={filter === 'newest'}
            onClick={() => setFilter('newest')}
          >
            <Clock3 size={17} aria-hidden="true" /> Terbaru
          </button>
          <button
            type="button"
            className={`filter-chip ${filter === 'popular' ? 'active' : ''}`}
            aria-pressed={filter === 'popular'}
            title="Urutkan dari desain dengan palet warna terbanyak"
            onClick={() => setFilter('popular')}
          >
            <Sparkles size={17} aria-hidden="true" /> Populer
          </button>
          <label className="category-filter">
            <span className="sr-only">Kategori jumlah warna</span>
            <select
              className="gallery-category-select"
              value={category}
              aria-label="Kategori jumlah warna"
              onChange={(event) => setCategory(event.target.value as ColorCategory)}
            >
              <option value="all">Kategori</option>
              <option value="1-3">1–3 warna</option>
              <option value="4-6">4–6 warna</option>
              <option value="7+">7+ warna</option>
            </select>
          </label>
        </div>

        <div className="gallery-toolbar-side">
          <span className="gallery-result-count" aria-live="polite">
            {loading ? 'Memuat desain…' : `${filtered.length} desain`}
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
      ) : filtered.length === 0 ? (
        <div className="empty-state gallery-empty-state" role="status">
          <span className="empty-state-icon" aria-hidden="true"><Search size={25} /></span>
          <h2>Belum ada desain yang cocok</h2>
          <p>
            {filter === 'favorites'
              ? 'Tandai desain dengan ikon hati agar mudah ditemukan di sini.'
              : query
                ? 'Coba kata kunci lain atau tampilkan kembali semua desain.'
                : category !== 'all'
                  ? 'Belum ada desain dalam kategori warna ini.'
                  : auth.isAdmin
                    ? 'Tambahkan SVG hasil trace pertama Anda ke galeri.'
                    : 'Desain SVG akan ditambahkan oleh admin.'}
          </p>
          <div className="gallery-empty-actions">
            {(query || filter !== 'all' || category !== 'all') && (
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
            const isFavorite = favorites.has(design.id);
            const isDeleting = deletingId === design.id;
            return (
              <article
                key={design.id}
                className={`design-card ${isDeleting ? 'is-deleting' : ''}`}
                aria-busy={isDeleting}
              >
                <div className="design-thumb-container">
                  <button
                    type="button"
                    className="design-thumb-wrap"
                    onClick={() => onSelectDesign(design)}
                    aria-label={`Pilih desain ${design.title}`}
                  >
                    {design.isSample && <span className="design-sample-tag">Contoh</span>}
                    <img
                      src={svgStringToDataUrl(design.svgContent)}
                      alt={`Pratinjau desain ${design.title}`}
                      loading="lazy"
                    />
                  </button>
                  <button
                    type="button"
                    className={`design-favorite ${isFavorite ? 'active' : ''}`}
                    aria-label={isFavorite ? `Hapus ${design.title} dari favorit` : `Tambahkan ${design.title} ke favorit`}
                    aria-pressed={isFavorite}
                    onClick={() => toggleFavorite(design.id)}
                  >
                    <Heart size={17} aria-hidden="true" />
                  </button>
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
                      <span title={design.fileName}>{design.fileName}</span>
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
    </section>
  );
}
