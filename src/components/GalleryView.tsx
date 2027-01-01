import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Circle,
  Check,
  Copy,
  Layers3,
  LoaderCircle,
  Palette,
  RotateCcw,
  Search,
  Share2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { svgStringToDataUrl } from '../lib/svgUtils';
import { getDesignDisplayName } from '../lib/designLabels';
import { buildDesignShareUrl } from '../lib/deepLink';
import { LoadingAnimation } from './LoadingAnimation';
import { DownloadCloudIcon } from './DownloadCloudIcon';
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
  onOpenDirectProcessing: () => void;
  isDirectProcessing: boolean;
  onOpenBatchPdf: (designs: DesignRecord[]) => void;
  isBatchSelectionMode: boolean;
  onBatchSelectionModeChange: (enabled: boolean) => void;
  selectedBatchDesigns: DesignRecord[];
  onBatchSelectionChange: (designs: DesignRecord[]) => void;
  onPrefetchDesign: () => void;
  onPrefetchUpload: () => void;
  onOpenUpload: () => void;
  onReplaceDesign: (design: DesignRecord, file: File) => Promise<void>;
  onDeleteDesign: (design: DesignRecord) => Promise<void>;
  onDuplicateDesign?: (design: DesignRecord) => Promise<void>;
  onResetSamples: () => Promise<void>;
}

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
  onOpenDirectProcessing,
  isDirectProcessing,
  onOpenBatchPdf,
  isBatchSelectionMode,
  onBatchSelectionModeChange,
  selectedBatchDesigns,
  onBatchSelectionChange,
  onPrefetchDesign,
  onPrefetchUpload,
  onOpenUpload,
  onReplaceDesign,
  onDeleteDesign,
  onDuplicateDesign,
  onResetSamples,
}: GalleryViewProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<DesignCatalogFilter>('all');
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [replacingId, setReplacingId] = useState<string | null>(null);
  const [downloadingIds, setDownloadingIds] = useState<Set<string>>(() => new Set());
  const [downloadError, setDownloadError] = useState<{ id: string; message: string } | null>(null);
  const [duplicatingIds, setDuplicatingIds] = useState<Set<string>>(() => new Set());
  const [shareNoticeId, setShareNoticeId] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [pageError, setPageError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);
  const requestId = useRef(0);
  const pageFilter = filter === 'all' ? 'newest' : filter;

  useEffect(() => {
    const request = ++requestId.current;
    let active = true;
    const timer = window.setTimeout(() => {
      onLoadingChange(true);
      setPageError(null);
      void onFetchPage(0, query.trim(), pageFilter)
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
    pageFilter,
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
        !q ||
        String(design.catalogNumber ?? '').padStart(4, '0').includes(q) ||
        design.title.toLowerCase().includes(q) ||
        design.fileName.toLowerCase().includes(q);
      const matchesColorFilter =
        filter === 'black-and-white'
          ? design.colorCount === 1
          : filter === 'color'
            ? design.colorCount > 1
            : true;

      return matchesQuery && matchesColorFilter;
    });

    if (filter === 'all' || filter === 'newest') {
      return results.sort(
        (a, b) =>
          Date.parse(b.createdAt) - Date.parse(a.createdAt) ||
          (b.catalogNumber ?? 0) - (a.catalogNumber ?? 0),
      );
    }
    return results.sort((a, b) => a.title.localeCompare(b.title, 'id', { numeric: true }));
  }, [designs, filter, query]);
  const handleDelete = async (design: DesignRecord) => {
    if (!window.confirm(`Hapus desain "${getDesignDisplayName(design)}" dari galeri?`)) return;
    setDeletingId(design.id);
    try {
      await onDeleteDesign(design);
    } finally {
      setDeletingId(null);
    }
  };

  const handleReplace = async (design: DesignRecord, file: File) => {
    setReplacingId(design.id);
    try {
      await onReplaceDesign(design, file);
    } finally {
      setReplacingId(null);
    }
  };

  const handleDuplicate = async (design: DesignRecord) => {
    if (!onDuplicateDesign) return;
    setDuplicatingIds((current) => new Set(current).add(design.id));
    try {
      await onDuplicateDesign(design);
    } finally {
      setDuplicatingIds((current) => {
        const next = new Set(current);
        next.delete(design.id);
        return next;
      });
    }
  };

  const handleShareDesign = async (design: DesignRecord) => {
    const url = buildDesignShareUrl(design.id);
    try {
      if (navigator.share) {
        await navigator.share({
          title: getDesignDisplayName(design),
          text: `Lihat desain ${getDesignDisplayName(design)} di PecahWarna`,
          url,
        });
        return;
      }
    } catch {
      // User dismissed the share sheet; fall through to copying the link.
    }
    try {
      await navigator.clipboard.writeText(url);
      setShareNoticeId(design.id);
      window.setTimeout(() => {
        setShareNoticeId((current) => (current === design.id ? null : current));
      }, 2500);
    } catch {
      setShareNoticeId(design.id);
    }
  };

  const handleDownloadMasterSvg = async (design: DesignRecord) => {
    setDownloadingIds((current) => new Set(current).add(design.id));
    setDownloadError(null);
    let objectUrl: string | null = null;
    try {
      const { fetchDesignSvg } = await import('../lib/designStore');
      const loadedDesign = await fetchDesignSvg(design);
      const parsed = new DOMParser().parseFromString(loadedDesign.svgContent, 'image/svg+xml');
      if (parsed.querySelector('parsererror') || parsed.documentElement.localName !== 'svg') {
        throw new Error('File SVG master tidak valid.');
      }

      const svg = parsed.documentElement;
      const viewBox = svg
        .getAttribute('viewBox')
        ?.trim()
        .split(/[\s,]+/)
        .map(Number);
      const viewBoxAspectRatio =
        viewBox?.length === 4 && viewBox[2] > 0 && viewBox[3] > 0
          ? viewBox[2] / viewBox[3]
          : NaN;
      const aspectRatio = Number.isFinite(viewBoxAspectRatio) && viewBoxAspectRatio > 0
        ? viewBoxAspectRatio
        : design.aspectRatio;
      if (!Number.isFinite(aspectRatio) || aspectRatio <= 0) {
        throw new Error('Rasio ukuran desain SVG tidak valid.');
      }

      svg.setAttribute('width', '6cm');
      svg.setAttribute('height', `${(6 / aspectRatio).toFixed(4)}cm`);
      if (!svg.getAttribute('xmlns')) {
        svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      }
      const blob = new Blob([new XMLSerializer().serializeToString(svg)], {
        type: 'image/svg+xml;charset=utf-8',
      });
      objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = `${getDesignDisplayName(design)}.svg`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      if (design.storagePath) {
        try {
          const { recordAnonymousDownload } = await import('../lib/designStore');
          await recordAnonymousDownload(design);
        } catch (trackingError) {
          setDownloadError({
            id: design.id,
            message: `SVG berhasil diunduh, tetapi gagal mencatat unduhan: ${
              trackingError instanceof Error
                ? trackingError.message
                : 'Kesalahan tidak diketahui.'
            }`,
          });
        }
      }
    } catch (err) {
      setDownloadError({
        id: design.id,
        message: err instanceof Error ? err.message : 'Gagal mengunduh SVG master.',
      });
    } finally {
      if (objectUrl) {
        const downloadUrl = objectUrl;
        window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
      }
      setDownloadingIds((current) => {
        const next = new Set(current);
        next.delete(design.id);
        return next;
      });
    }
  };

  const clearFilters = () => {
    setQuery('');
    setFilter('all');
  };
  const toggleBatchSelection = (design: DesignRecord) => {
    onBatchSelectionChange(
      selectedBatchDesigns.some((selected) => selected.id === design.id)
        ? selectedBatchDesigns.filter((selected) => selected.id !== design.id)
        : [...selectedBatchDesigns, design],
    );
  };
  const selectedBatchIdSet = useMemo(
    () => new Set(selectedBatchDesigns.map((design) => design.id)),
    [selectedBatchDesigns],
  );

  const handleLoadMore = async () => {
    const request = requestId.current;
    setLoadingMore(true);
    setPageError(null);
    try {
      const page = await onFetchPage(designs.length, query.trim(), pageFilter);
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
                disabled={isBatchSelectionMode}
              />
              {query && (
                <button
                  type="button"
                  className="search-clear"
                  aria-label="Hapus pencarian"
                  onClick={() => setQuery('')}
                  disabled={isBatchSelectionMode}
                >
                  <X size={17} aria-hidden="true" />
                </button>
              )}
            </div>
            <button
              id="gallery-direct-process-btn"
              type="button"
              className="btn btn-primary gallery-upload-btn"
              disabled={isDirectProcessing || isBatchSelectionMode}
              onClick={onOpenDirectProcessing}
            >
              <Upload size={17} aria-hidden="true" />
              <span>{isDirectProcessing ? 'Memproses SVG…' : 'Pecah SVG langsung'}</span>
            </button>
            {auth.isAdmin && (
              <button
                id="gallery-upload-btn"
                type="button"
                className="btn btn-primary gallery-upload-btn"
                onPointerEnter={onPrefetchUpload}
                onFocus={onPrefetchUpload}
                onClick={onOpenUpload}
                disabled={isBatchSelectionMode}
              >
                <Upload size={17} aria-hidden="true" />
                <span>Tambah SVG</span>
              </button>
            )}
          </div>
        </div>
        <div className="gallery-hero-art" aria-hidden="true">
          <img
            src={`${import.meta.env.BASE_URL}assets/pecahwarna-sidebar-logo.png`}
            alt=""
          />
        </div>
        {!loading && (
          <span className="gallery-count-pill" aria-live="polite">
            {totalDesigns} desain
          </span>
        )}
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
            disabled={isBatchSelectionMode}
          >
            <RotateCcw size={15} aria-hidden="true" />
            Pulihkan Contoh Bawaan
          </button>
        </div>
      )}

      <div className={`gallery-toolbar ${isBatchSelectionMode ? 'is-batch-selecting' : ''}`}>
        <div className="gallery-filters" role="group" aria-label="Filter galeri">
          <button
            type="button"
            className={`filter-chip ${filter === 'all' && !query.trim() ? 'active' : ''}`}
            aria-pressed={filter === 'all' && !query.trim()}
            onClick={() => {
              setQuery('');
              setFilter('all');
            }}
            disabled={isBatchSelectionMode}
          >
            <Layers3 size={17} aria-hidden="true" /> Gambar Semua
          </button>
          <button
            type="button"
            className={`filter-chip ${filter === 'black-and-white' ? 'active' : ''}`}
            aria-pressed={filter === 'black-and-white'}
            onClick={() => setFilter('black-and-white')}
            disabled={isBatchSelectionMode}
          >
            <Circle size={17} aria-hidden="true" />
            <span className="filter-chip-label">
              <span className="filter-chip-label-desktop">Gambar </span>
              <span className="filter-chip-label-mobile">B/W</span>
              <span className="filter-chip-label-desktop">Hitam Putih</span>
            </span>
          </button>
          <button
            type="button"
            className={`filter-chip ${filter === 'color' ? 'active' : ''}`}
            aria-pressed={filter === 'color'}
            onClick={() => setFilter('color')}
            disabled={isBatchSelectionMode}
          >
            <Palette size={17} aria-hidden="true" />
            <span className="filter-chip-label">
              <span className="filter-chip-label-desktop">Gambar </span>
              <span>Berwarna</span>
            </span>
          </button>
        </div>

        <div className={`gallery-toolbar-side ${isBatchSelectionMode ? 'is-batch-selecting' : ''}`}>
          {isBatchSelectionMode ? (
            <>
              <button
                type="button"
                className={`btn ${selectedBatchDesigns.length < 2 ? 'btn-primary' : 'btn-secondary'} btn-sm`}
                onClick={() => {
                  onBatchSelectionModeChange(false);
                  onBatchSelectionChange([]);
                }}
              >
                Batal
              </button>
              <button
                type="button"
                className="btn gallery-batch-start"
                disabled={selectedBatchDesigns.length < 2}
                onClick={() => onOpenBatchPdf(selectedBatchDesigns)}
              >
                <Layers3 size={15} aria-hidden="true" />
                PDF Hitam-Putih ({selectedBatchDesigns.length})
              </button>
            </>
          ) : (
            <button
              type="button"
              className="btn gallery-batch-start"
              onClick={() => onBatchSelectionModeChange(true)}
            >
              Pilih beberapa
            </button>
          )}
        </div>
      </div>

      {loading && filtered.length === 0 ? (
        <div className="gallery-grid" aria-label="Memuat desain" aria-busy="true">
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
            disabled={isBatchSelectionMode}
          >
            Coba lagi
          </button>
        </div>
      ) : filtered.length === 0 ? (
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
            <button
              type="button"
              className="btn btn-primary"
              disabled={isDirectProcessing || isBatchSelectionMode}
              onClick={onOpenDirectProcessing}
            >
              <Upload size={16} aria-hidden="true" />
              {isDirectProcessing ? 'Memproses SVG…' : 'Pecah SVG langsung'}
            </button>
            {(query || filter !== 'all') && (
              <button type="button" className="btn btn-secondary" onClick={clearFilters} disabled={isBatchSelectionMode}>
                Tampilkan semua desain
              </button>
            )}
            {auth.isAdmin && (
              <button
                type="button"
                className="btn btn-primary"
                onPointerEnter={onPrefetchUpload}
                onFocus={onPrefetchUpload}
                onClick={onOpenUpload}
                disabled={isBatchSelectionMode}
              >
                <Upload size={16} aria-hidden="true" />
                Upload SVG
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="gallery-grid">
          {filtered.map((design, index) => {
            const displayName = getDesignDisplayName(design);
            const isDeleting = deletingId === design.id;
            const isReplacing = replacingId === design.id;
            const isLoading = loadingDesignId === design.id;
            const isDownloading = downloadingIds.has(design.id);
            const isBatchSelected = selectedBatchIdSet.has(design.id);
            return (
              <article
                key={design.id}
                className={`design-card ${isDeleting ? 'is-deleting' : ''} ${isLoading || isDownloading ? 'is-loading' : ''} ${isBatchSelected ? 'is-batch-selected' : ''}`}
                aria-busy={isDeleting || isLoading || isDownloading}
              >
                <div className="design-thumb-container">
                  {isBatchSelectionMode && (
                    <label className="design-batch-select">
                      <input
                        type="checkbox"
                        checked={isBatchSelected}
                        onChange={() => toggleBatchSelection(design)}
                        aria-label={`${isBatchSelected ? 'Hapus' : 'Tambahkan'} ${displayName} ${isBatchSelected ? 'dari' : 'ke'} pilihan PDF`}
                      />
                      <span>{isBatchSelected && <Check size={14} aria-hidden="true" />}</span>
                    </label>
                  )}
                  <button
                    type="button"
                    className="design-thumb-wrap"
                    onClick={() =>
                      isBatchSelectionMode ? toggleBatchSelection(design) : onSelectDesign(design)
                    }
                    onPointerEnter={onPrefetchDesign}
                    onFocus={onPrefetchDesign}
                    disabled={loadingDesignId !== null && !isBatchSelectionMode}
                    aria-label={`Pilih desain ${displayName}`}
                  >
                    {design.isSample && <span className="design-sample-tag">Contoh</span>}
                    <img
                      key={`${design.id}-${design.previewUrl}`}
                      src={design.previewUrl || svgStringToDataUrl(design.svgContent)}
                      alt={`Pratinjau desain ${displayName}`}
                      loading={index < 5 ? 'eager' : 'lazy'}
                      fetchPriority={index < 2 ? 'high' : 'auto'}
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
                      <LoadingAnimation small />
                      <span className="sr-only">Memuat SVG…</span>
                    </div>
                  )}
                  {auth.isAdmin && (
                    <>
                      <input
                        id={`replace-design-${design.id}`}
                        className="sr-only"
                        type="file"
                        accept=".svg,image/svg+xml"
                        aria-label={`Pilih file revisi untuk ${displayName}`}
                        disabled={isReplacing || isDeleting || isBatchSelectionMode}
                        onChange={(event) => {
                          const file = event.target.files?.[0];
                          event.target.value = '';
                          if (file) void handleReplace(design, file);
                        }}
                      />
                      <button
                        type="button"
                        className="design-card-replace"
                        aria-label={`Unggah revisi ${displayName}`}
                        title={isReplacing ? 'Mengunggah revisi…' : 'Unggah revisi SVG'}
                        disabled={isReplacing || isDeleting || isBatchSelectionMode}
                        onClick={(event) => {
                          event.stopPropagation();
                          document.getElementById(`replace-design-${design.id}`)?.click();
                        }}
                      >
                        {isReplacing
                          ? <LoaderCircle size={16} className="catalog-download-spin" aria-hidden="true" />
                          : <Upload size={16} aria-hidden="true" />}
                      </button>
                      <button
                        type="button"
                        className="design-card-delete"
                        aria-label={`Hapus ${displayName}`}
                        title="Hapus desain"
                        disabled={isDeleting || isReplacing || isBatchSelectionMode}
                        onClick={() => void handleDelete(design)}
                      >
                        <Trash2 size={16} aria-hidden="true" />
                      </button>
                      {onDuplicateDesign && (
                        <button
                          type="button"
                          className="design-card-duplicate"
                          aria-label={`Salin ${displayName}`}
                          title={duplicatingIds.has(design.id) ? 'Menyalin…' : 'Salin desain'}
                          disabled={duplicatingIds.has(design.id) || isDeleting || isReplacing || isBatchSelectionMode}
                          onClick={() => void handleDuplicate(design)}
                        >
                          {duplicatingIds.has(design.id)
                            ? <LoaderCircle size={16} className="catalog-download-spin" aria-hidden="true" />
                            : <Copy size={16} aria-hidden="true" />}
                        </button>
                      )}
                    </>
                  )}
                </div>

                <div className="design-card-body">
                  <div className="design-card-heading">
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
                    <h2 className="design-title">
                      {displayName}
                    </h2>
                  </div>

                  <div className="design-card-footer">
                    <div className={`design-card-actions ${isBatchSelectionMode ? 'is-batch-selecting' : ''}`}>
                      {!isBatchSelectionMode && (
                        <>
                          <span
                            className="color-count-tag"
                            title={`${design.colorCount} warna`}
                            aria-label={`${design.colorCount} warna`}
                          >
                            <Layers3 size={13} aria-hidden="true" />
                            {design.colorCount}
                          </span>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm design-card-share"
                            aria-label={`Bagikan ${displayName}`}
                            title={shareNoticeId === design.id ? 'Tautan disalin' : 'Bagikan desain'}
                            disabled={isBatchSelectionMode}
                            onClick={() => void handleShareDesign(design)}
                          >
                            {shareNoticeId === design.id
                              ? <Check size={15} aria-hidden="true" />
                              : <Share2 size={15} aria-hidden="true" />}
                          </button>
                        </>
                      )}
                      {isBatchSelectionMode && (
                        <button
                          id={`select-design-${design.id}`}
                          type="button"
                          className={`btn btn-sm btn-full ${isBatchSelected ? 'btn-secondary' : 'btn-primary'}`}
                          onClick={() => toggleBatchSelection(design)}
                          disabled={loadingDesignId !== null}
                        >
                          {isBatchSelected ? 'Dipilih' : 'Pilih'}
                          {isBatchSelected ? (
                            <Check size={15} aria-hidden="true" />
                          ) : (
                            <Layers3 size={15} aria-hidden="true" />
                          )}
                        </button>
                      )}
                      <button
                        type="button"
                        className={`btn btn-primary btn-sm design-card-download${isDownloading ? ' is-downloading' : ''}`}
                        title={isDownloading ? 'Menyiapkan unduhan SVG…' : 'Unduh SVG master, lebar 6 cm'}
                        aria-label={isDownloading
                          ? `Menyiapkan unduhan SVG master ${displayName}`
                          : `Unduh SVG master ${displayName}, lebar 6 cm`}
                        aria-busy={isDownloading}
                        disabled={isDownloading || isBatchSelectionMode}
                        onClick={() => void handleDownloadMasterSvg(design)}
                      >
                        {isDownloading
                          ? <LoaderCircle size={15} aria-hidden="true" />
                          : <DownloadCloudIcon size={15} />}
                      </button>
                    </div>
                    {downloadError?.id === design.id && (
                      <p className="design-download-error" role="alert">
                        {downloadError.message}
                      </p>
                    )}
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
            disabled={loadingMore || isBatchSelectionMode}
          >
            {loadingMore ? 'Memuat desain…' : `Muat ${Math.min(25, totalDesigns - designs.length)} desain lagi`}
          </button>
        </div>
      )}
    </section>
  );
}
