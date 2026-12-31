import { useEffect, useState } from 'react';
import { ArrowLeft, Megaphone, Sparkles } from 'lucide-react';
import type { DownloadEvent } from '../lib/designStore';
import { getDesignDisplayName } from '../lib/designLabels';
import { DownloadCloudIcon } from './DownloadCloudIcon';

interface AdminDownloadsViewProps {
  onBack: () => void;
}

interface PromoDesign {
  id: string;
  title: string;
  catalogNumber?: number;
  previewUrl: string | null;
  downloadCount: number;
  createdAt: string;
}

function escapeXml(value: string): string {
  return value.replace(/[<>&"']/g, (character) => ({
    '<': '&lt;',
    '>': '&gt;',
    '&': '&amp;',
    '"': '&quot;',
    "'": '&apos;',
  })[character] ?? character);
}

function formatReportDate(value: string | Date): string {
  return new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'long',
  }).format(new Date(value));
}

async function fetchImageDataUrl(url: string): Promise<string> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Pratinjau gambar tidak dapat dimuat (HTTP ${response.status}).`);
  }
  const image = await response.blob();
  if (!image.type.startsWith('image/')) {
    throw new Error('Pratinjau katalog bukan file gambar yang valid.');
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Pratinjau gambar gagal disiapkan untuk poster.'));
      }
    };
    reader.onerror = () => reject(reader.error ?? new Error('Pratinjau gambar gagal dibaca.'));
    reader.readAsDataURL(image);
  });
}

function createPromoPoster(designs: PromoDesign[], generatedAt: Date): string {
  const columnCount = Math.ceil(designs.length / 6);
  const rowsPerColumn = Math.min(designs.length, 6);
  const posterWidth = 144 + columnCount * 936 + (columnCount - 1) * 24;
  const footerTop = 401 + rowsPerColumn * 224;
  const posterHeight = footerTop + 260;
  const designCards = designs.map((design, index) => {
    const column = Math.floor(index / 6);
    const row = index % 6;
    const left = 72 + column * 960;
    const top = 410 + row * 224;
    const displayName = getDesignDisplayName(design);
    const title = displayName.length > 28
      ? `${displayName.slice(0, 26)}…`
      : displayName;
    const preview = design.previewUrl
      ? `<image href="${escapeXml(design.previewUrl)}" x="${left + 29}" y="${top + 19}" width="176" height="166" preserveAspectRatio="xMidYMid meet" />`
      : `<text x="${left + 117}" y="${top + 108}" text-anchor="middle" fill="#64728a" font-size="24" font-weight="700">SVG</text>`;
    const downloadLabel = design.downloadCount > 0
      ? `DIUNDUH ${design.downloadCount}×`
      : 'BARU DIKATALOG';

    return `
      <g>
        <rect x="${left}" y="${top}" width="936" height="206" rx="26" fill="#ffffff" stroke="#dce5f3" stroke-width="2" />
        <rect x="${left + 19}" y="${top + 17}" width="196" height="172" rx="18" fill="#f4f7ff" />
        ${preview}
        <rect x="${left + 250}" y="${top + 27}" width="224" height="34" rx="17" fill="#e9f1ff" />
        <text x="${left + 362}" y="${top + 50}" text-anchor="middle" fill="#155eef" font-size="14" font-weight="800" letter-spacing="1">${index === 0 ? 'PALING BARU' : `UNGGAHAN KE-${index + 1}`}</text>
        <text x="${left + 250}" y="${top + 104}" fill="#17233b" font-size="30" font-weight="800">${escapeXml(title)}</text>
        <text x="${left + 250}" y="${top + 139}" fill="#64728a" font-size="17">Tersedia di katalog PecahWarna</text>
        <rect x="${left + 250}" y="${top + 154}" width="194" height="33" rx="16" fill="#e9f6ee" />
        <text x="${left + 347}" y="${top + 176}" text-anchor="middle" fill="#166534" font-size="15" font-weight="800">${downloadLabel}</text>
      </g>`;
  }).join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${posterWidth}" height="${posterHeight}" viewBox="0 0 ${posterWidth} ${posterHeight}">
    <defs>
      <linearGradient id="background" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#155eef" />
        <stop offset="1" stop-color="#0d4bc3" />
      </linearGradient>
      <linearGradient id="accent" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stop-color="#bbd0ff" />
        <stop offset="1" stop-color="#ffffff" />
      </linearGradient>
    </defs>
    <rect width="${posterWidth}" height="${posterHeight}" fill="#f4f7ff" />
    <rect width="${posterWidth}" height="390" fill="url(#background)" />
    <circle cx="${posterWidth - 117}" cy="93" r="115" fill="#ffffff" opacity=".045" />
    <circle cx="${posterWidth - 62}" cy="311" r="76" fill="#bbd0ff" opacity=".2" />
    <rect x="72" y="58" width="238" height="42" rx="21" fill="#ffffff" opacity=".12" />
    <text x="191" y="86" text-anchor="middle" fill="#ffffff" font-size="17" font-weight="700" letter-spacing="2">PECAHWARNA • KATALOG</text>
    <text x="72" y="175" fill="#dce8ff" font-size="20" font-weight="700" letter-spacing="3">UNGGAHAN TERBARU DI PECAHWARNA</text>
    <text x="72" y="246" fill="#ffffff" font-size="57" font-weight="800">${designs.length} desain</text>
    <text x="72" y="313" fill="#ffffff" font-size="57" font-weight="800">baru sudah hadir!</text>
    <rect x="72" y="345" width="93" height="7" rx="4" fill="url(#accent)" />
    <text x="72" y="369" fill="#e9f1ff" font-size="20">Karya terbaru untuk inspirasi dan proyek kreatifmu.</text>
    ${designCards}
    <rect x="72" y="${footerTop}" width="${posterWidth - 144}" height="156" rx="28" fill="url(#background)" />
    <text x="112" y="${footerTop + 65}" fill="#ffffff" font-size="27" font-weight="800">Jelajahi katalog PecahWarna</text>
    <text x="112" y="${footerTop + 110}" fill="#e9f1ff" font-size="18">Temukan desain dan mulai siapkan kebutuhan sablonmu.</text>
    <text x="${posterWidth - 112}" y="${footerTop + 85}" text-anchor="end" fill="#ffffff" font-size="20" font-weight="800">PECAHWARNA</text>
    <text x="72" y="${footerTop + 218}" fill="#64728a" font-size="16">${designs.length} unggahan baru • Laporan ${escapeXml(formatReportDate(generatedAt))}</text>
  </svg>`;
}

async function createPromoJpeg(svgMarkup: string, width: number, height: number): Promise<Blob> {
  const svgUrl = URL.createObjectURL(new Blob([svgMarkup], { type: 'image/svg+xml' }));
  try {
    const image = new Image();
    image.src = svgUrl;
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('Gagal merender poster promo.'));
    });

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Browser tidak dapat menyiapkan gambar JPEG.');
    }

    context.fillStyle = '#f4f7ff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (blob) => blob
          ? resolve(blob)
          : reject(new Error('Gagal mengonversi poster promo menjadi JPEG.')),
        'image/jpeg',
        0.92,
      );
    });
  } finally {
    URL.revokeObjectURL(svgUrl);
  }
}

export function AdminDownloadsView({ onBack }: AdminDownloadsViewProps) {
  const [events, setEvents] = useState<DownloadEvent[]>([]);
  const [promoDesigns, setPromoDesigns] = useState<PromoDesign[]>([]);
  const [failedPreviews, setFailedPreviews] = useState<Set<number>>(() => new Set());
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [generatedAt] = useState(() => new Date());
  const [posterUrl, setPosterUrl] = useState<string | null>(null);
  const [promoPoster, setPromoPoster] = useState<Blob | null>(null);
  const [posterError, setPosterError] = useState<string | null>(null);
  const [posterRetryKey, setPosterRetryKey] = useState(0);

  const isPreparingPoster = !loading && promoDesigns.length > 0 && !promoPoster && !posterError;
  useEffect(() => {
    let active = true;
    void import('../lib/designStore')
      .then(async ({ fetchDownloadEvents, fetchPendingUploadReportDesigns }) => {
        const [downloadResult, uploadedDesigns] = await Promise.all([
          fetchDownloadEvents(),
          fetchPendingUploadReportDesigns(),
        ]);
        return { downloadResult, uploadedDesigns };
      })
      .then(({ downloadResult, uploadedDesigns }) => {
        if (!active) return;
        setEvents(downloadResult.events);
        setTotal(downloadResult.total);
        setPromoDesigns(uploadedDesigns.map((design) => ({
          id: design.id,
          title: design.title,
          catalogNumber: design.catalogNumber,
          previewUrl: design.preview_url,
          downloadCount: design.download_count,
          createdAt: design.created_at,
        })));
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Gagal memuat riwayat unduhan.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;
    if (promoDesigns.length === 0) {
      return () => {
        active = false;
      };
    }

    void Promise.all(promoDesigns.map(async (design) => ({
      ...design,
      previewUrl: design.previewUrl ? await fetchImageDataUrl(design.previewUrl) : null,
    })))
      .then((designsWithImages) =>
        createPromoJpeg(
          createPromoPoster(designsWithImages, generatedAt),
          144 + Math.ceil(designsWithImages.length / 6) * 936 +
            (Math.ceil(designsWithImages.length / 6) - 1) * 24,
          401 + Math.min(designsWithImages.length, 6) * 224 + 260,
        ),
      )
      .then((poster) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(poster);
        setPromoPoster(poster);
        setPosterUrl(objectUrl);
        setPosterError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setPosterError(err instanceof Error ? err.message : 'Gagal menyiapkan poster promo.');
      });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [generatedAt, posterRetryKey, promoDesigns]);

  const downloadPromoPoster = async () => {
    if (!promoPoster) return;
    try {
      const { markUploadReportDownloaded } = await import('../lib/designStore');
      markUploadReportDownloaded(promoDesigns.map((design) => design.id));
      const url = URL.createObjectURL(promoPoster);
      const link = document.createElement('a');
      link.href = url;
      link.download = `pecahwarna-promo-${new Date().toISOString().slice(0, 10)}.jpg`;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setPromoDesigns([]);
      setPromoPoster(null);
      setPosterUrl(null);
    } catch (err) {
      setPosterError(err instanceof Error ? err.message : 'Gagal menandai gambar sebagai sudah dilaporkan.');
    }
  };

  return (
    <section className="admin-downloads-page" aria-labelledby="admin-downloads-title">
      <div className="admin-downloads-toolbar">
        <button type="button" className="btn btn-secondary" onClick={onBack}>
          <ArrowLeft size={16} aria-hidden="true" />
          Kembali ke Galeri
        </button>
        <span className="admin-downloads-total">{total} unduhan</span>
      </div>

      <div className="admin-downloads-heading">
        <div>
          <p className="admin-downloads-eyebrow">PANEL ADMIN</p>
          <h1 className="page-title" id="admin-downloads-title">Laporan Promo &amp; Unduhan</h1>
          <p>
            Unduhan publik dari desain yang masih tersedia di katalog. Identitas pengunjung tidak disimpan.
            Riwayat menyimpan maksimal 50 unduhan terbaru; selebihnya dihapus otomatis.
          </p>
        </div>
        <DownloadCloudIcon size={24} />
      </div>

      <section className="admin-promo-panel" aria-labelledby="admin-promo-title">
        <div className="admin-promo-copy">
          <span className="admin-promo-kicker"><Sparkles size={14} aria-hidden="true" /> SIAP DIBAGIKAN</span>
          <h2 id="admin-promo-title">Promosikan unggahan terbarumu!</h2>
          <p>
            Poster mencakup unggahan dalam sesi terbaru. Jeda lebih dari 30 menit memulai laporan baru.
            Sesi lebih lama tetap menunggu dan akan muncul setelah laporan ini diunduh. Jumlah unduhan publik ditampilkan pada setiap gambar.
          </p>
          {promoDesigns.length > 0 ? (
            <>
              <button
                type="button"
                className="btn admin-promo-download"
                onClick={downloadPromoPoster}
                disabled={isPreparingPoster || !promoPoster}
              >
                <DownloadCloudIcon size={16} />
                {isPreparingPoster
                  ? 'Menyiapkan poster…'
                  : `Unduh laporan ${promoDesigns.length} gambar (JPEG)`}
              </button>
              {posterError && (
                <div className="admin-promo-error" role="alert">
                  <span>{posterError}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setPosterError(null);
                      setPosterRetryKey((key) => key + 1);
                    }}
                  >
                    Coba lagi
                  </button>
                </div>
              )}
            </>
          ) : (
            <p className="admin-promo-empty">
              <Megaphone size={16} aria-hidden="true" />
              Belum ada unggahan baru yang menunggu laporan. Unggahan dalam satu sesi tetap tersedia sampai laporannya diunduh.
            </p>
          )}
          {promoDesigns.length > 0 && (
            <p className="admin-promo-meta">
              {promoDesigns.length} gambar baru · {promoDesigns.reduce((sum, design) => sum + design.downloadCount, 0)} unduhan publik
            </p>
          )}
        </div>
        <div className="admin-promo-art">
          {promoDesigns.length > 0 && posterUrl ? (
            <img src={posterUrl} alt={`Pratinjau poster promo berisi ${promoDesigns.length} gambar yang baru diunggah ke katalog PecahWarna`} />
          ) : (
            <div className="admin-promo-placeholder" aria-hidden="true">
              <Megaphone size={36} />
              <span>Poster promo katalog</span>
            </div>
          )}
        </div>
      </section>

      {loading && <p className="admin-downloads-state" role="status">Memuat riwayat unduhan…</p>}
      {error && <div className="alert-box alert-error">{error}</div>}
      {!loading && !error && events.length === 0 && (
        <p className="admin-downloads-state">Belum ada unduhan yang tercatat.</p>
      )}
      {!loading && !error && events.length > 0 && (
        <div className="admin-downloads-table-wrap">
          <table className="admin-downloads-table">
            <thead>
              <tr>
                <th scope="col">No.</th>
                <th scope="col">Desain</th>
                <th scope="col">Nama file</th>
                <th scope="col">Sumber unduhan</th>
                <th scope="col">Waktu unduh</th>
              </tr>
            </thead>
            <tbody>
              {events.map((event) => (
                <tr key={event.id}>
                  <td className="mono">{event.id}</td>
                  <td>
                    <div className="admin-download-design">
                      <div className="admin-download-preview">
                        {event.preview_url && !failedPreviews.has(event.id) ? (
                          <img
                            src={event.preview_url}
                            alt={`Pratinjau ${event.design_title}`}
                            loading="lazy"
                            onError={() => setFailedPreviews((current) => new Set(current).add(event.id))}
                          />
                        ) : (
                          <span aria-hidden="true">SVG</span>
                        )}
                      </div>
                      <strong>{event.design_title}</strong>
                    </div>
                  </td>
                  <td className="mono">{event.file_name}</td>
                  <td>
                    {event.source === 'admin'
                      ? 'Sesi Admin'
                      : event.source === 'public'
                        ? 'Pengunjung'
                        : 'Sebelum pelacakan'}
                  </td>
                  <td>
                    <time dateTime={event.created_at}>
                      {new Intl.DateTimeFormat('id-ID', {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      }).format(new Date(event.created_at))}
                    </time>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="admin-downloads-footnote">Menampilkan maksimal 100 aktivitas terbaru.</p>
    </section>
  );
}
