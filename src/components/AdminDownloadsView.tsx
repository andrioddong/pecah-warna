import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Download, Megaphone, Sparkles } from 'lucide-react';
import type { DownloadEvent } from '../lib/designStore';

interface AdminDownloadsViewProps {
  onBack: () => void;
}

interface PromoDesign {
  id: string;
  title: string;
  previewUrl: string | null;
  downloadCount: number;
  latestDownloadAt: string;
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

function createPromoPoster(designs: PromoDesign[], generatedAt: Date, downloadTotal: number): string {
  const designCards = designs.map((design, index) => {
    const top = 454 + index * 222;
    const preview = design.previewUrl
      ? `<image href="${escapeXml(design.previewUrl)}" x="96" y="${top + 23}" width="174" height="174" preserveAspectRatio="xMidYMid meet" />`
      : `<text x="183" y="${top + 121}" text-anchor="middle" fill="#72809b" font-size="24" font-weight="700">SVG</text>`;
    const title = design.title.length > 31
      ? `${design.title.slice(0, 29)}…`
      : design.title;

    return `
      <g>
        <rect x="72" y="${top}" width="936" height="206" rx="26" fill="#ffffff" />
        <rect x="92" y="${top + 19}" width="182" height="168" rx="19" fill="#f1f5fb" />
        ${preview}
        <text x="316" y="${top + 76}" fill="#18243e" font-size="32" font-weight="750">${escapeXml(title)}</text>
        <text x="316" y="${top + 123}" fill="#65738e" font-size="20">Desain baru tersedia di katalog PecahWarna</text>
        <rect x="316" y="${top + 145}" width="258" height="38" rx="19" fill="#eaf7f3" />
        <text x="445" y="${top + 171}" text-anchor="middle" fill="#087e6b" font-size="17" font-weight="700">DIUNDUH ${design.downloadCount}×</text>
        <circle cx="954" cy="${top + 39}" r="22" fill="#fff2df" />
        <text x="954" y="${top + 47}" text-anchor="middle" fill="#d78516" font-size="20" font-weight="800">${index + 1}</text>
      </g>`;
  }).join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350" viewBox="0 0 1080 1350">
    <defs>
      <linearGradient id="background" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#142642" />
        <stop offset="1" stop-color="#203d58" />
      </linearGradient>
      <linearGradient id="accent" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stop-color="#ffd275" />
        <stop offset="1" stop-color="#ff9f69" />
      </linearGradient>
    </defs>
    <rect width="1080" height="1350" fill="#f4f6fb" />
    <rect width="1080" height="420" fill="url(#background)" />
    <circle cx="963" cy="93" r="115" fill="#ffffff" opacity=".045" />
    <circle cx="1018" cy="311" r="76" fill="#ffd275" opacity=".11" />
    <rect x="72" y="58" width="238" height="42" rx="21" fill="#ffffff" opacity=".12" />
    <text x="191" y="86" text-anchor="middle" fill="#ffffff" font-size="17" font-weight="700" letter-spacing="2">PECAHWARNA • KATALOG</text>
    <text x="72" y="175" fill="#ffd275" font-size="20" font-weight="700" letter-spacing="3">KARYA BARU, LANGSUNG JADI FAVORIT</text>
    <text x="72" y="246" fill="#ffffff" font-size="57" font-weight="800">Desain baru</text>
    <text x="72" y="313" fill="#ffffff" font-size="57" font-weight="800">sudah diunduh!</text>
    <rect x="72" y="345" width="93" height="7" rx="4" fill="url(#accent)" />
    <text x="72" y="389" fill="#d5deeb" font-size="20">Karya pilihan yang sudah ditemukan komunitas. Yuk, intip!</text>
    <text x="72" y="446" fill="#52617b" font-size="17" font-weight="700" letter-spacing="1.5">PALING BANYAK DIUNDUH</text>
    ${designCards}
    <rect x="72" y="1143" width="936" height="116" rx="26" fill="url(#background)" />
    <text x="108" y="1194" fill="#ffffff" font-size="30" font-weight="800">${downloadTotal} unduhan publik</text>
    <text x="108" y="1230" fill="#d5deeb" font-size="17">dari desain katalog yang masih tersedia</text>
    <text x="972" y="1202" text-anchor="end" fill="#ffd275" font-size="17" font-weight="700">PECAHWARNA</text>
    <text x="72" y="1304" fill="#78849a" font-size="16">Laporan promo • ${escapeXml(formatReportDate(generatedAt))} • Maks. 100 log terbaru</text>
  </svg>`;
}

export function AdminDownloadsView({ onBack }: AdminDownloadsViewProps) {
  const [events, setEvents] = useState<DownloadEvent[]>([]);
  const [failedPreviews, setFailedPreviews] = useState<Set<number>>(() => new Set());
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [generatedAt] = useState(() => new Date());
  const [posterUrl, setPosterUrl] = useState<string | null>(null);
  const [promoPoster, setPromoPoster] = useState('');
  const [posterError, setPosterError] = useState<string | null>(null);
  const [posterRetryKey, setPosterRetryKey] = useState(0);

  const promoDesigns = useMemo(() => {
    const designsById = new Map<string, PromoDesign>();
    for (const event of events) {
      if (
        event.source !== 'public' ||
        !event.design_id ||
        !event.catalog_created_at ||
        !event.catalog_title ||
        new Date(event.created_at).getTime() < new Date(event.catalog_created_at).getTime()
      ) {
        continue;
      }

      const design = designsById.get(event.design_id);
      if (design) {
        design.downloadCount += 1;
        if (event.created_at > design.latestDownloadAt) {
          design.latestDownloadAt = event.created_at;
        }
      } else {
        designsById.set(event.design_id, {
          id: event.design_id,
          title: event.catalog_title,
          previewUrl: event.preview_url,
          downloadCount: 1,
          latestDownloadAt: event.created_at,
        });
      }
    }

    return [...designsById.values()]
      .sort((left, right) =>
        right.downloadCount - left.downloadCount ||
        right.latestDownloadAt.localeCompare(left.latestDownloadAt),
      )
      .slice(0, 3);
  }, [events]);
  const promoDownloadTotal = useMemo(
    () => events.filter((event) =>
      event.source === 'public' &&
      event.design_id &&
      event.catalog_created_at &&
      event.catalog_title &&
      new Date(event.created_at).getTime() >= new Date(event.catalog_created_at).getTime(),
    ).length,
    [events],
  );
  const isPreparingPoster = !loading && promoDesigns.length > 0 && !promoPoster && !posterError;
  useEffect(() => {
    let active = true;
    void import('../lib/designStore')
      .then(({ fetchDownloadEvents }) => fetchDownloadEvents())
      .then((result) => {
        if (!active) return;
        setEvents(result.events);
        setTotal(result.total);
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
      .then((designsWithEmbeddedImages) => {
        if (!active) return;
        const poster = createPromoPoster(designsWithEmbeddedImages, generatedAt, promoDownloadTotal);
        objectUrl = URL.createObjectURL(new Blob([poster], { type: 'image/svg+xml' }));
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
  }, [generatedAt, posterRetryKey, promoDesigns, promoDownloadTotal]);

  const downloadPromoPoster = () => {
    if (!promoPoster) return;
    const url = URL.createObjectURL(new Blob([promoPoster], { type: 'image/svg+xml' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `pecahwarna-promo-${new Date().toISOString().slice(0, 10)}.svg`;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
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
          <p>Unduhan publik dari desain yang masih tersedia di katalog. Identitas pengunjung tidak disimpan.</p>
        </div>
        <Download size={24} aria-hidden="true" />
      </div>

      <section className="admin-promo-panel" aria-labelledby="admin-promo-title">
        <div className="admin-promo-copy">
          <span className="admin-promo-kicker"><Sparkles size={14} aria-hidden="true" /> SIAP DIBAGIKAN</span>
          <h2 id="admin-promo-title">Kabar baik, karya baru sudah dilirik!</h2>
          <p>
            Poster promo otomatis menyorot desain katalog yang sudah diunduh pengunjung.
            Angka unduhan hanya menghitung aktivitas publik terbaru yang tercatat.
          </p>
          {promoDesigns.length > 0 ? (
            <>
              <button
                type="button"
                className="btn admin-promo-download"
                onClick={downloadPromoPoster}
                disabled={isPreparingPoster || !promoPoster}
              >
                <Download size={16} aria-hidden="true" />
                {isPreparingPoster ? 'Menyiapkan poster…' : 'Unduh poster promo SVG'}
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
              Belum ada unduhan publik dari desain aktif. Poster akan tersedia setelah pengunjung mengunduh desain.
            </p>
          )}
          {promoDesigns.length > 0 && (
            <p className="admin-promo-meta">
              {promoDesigns.length} desain pilihan · {promoDownloadTotal} unduhan publik
            </p>
          )}
        </div>
        <div className="admin-promo-art">
          {posterUrl ? (
            <img src={posterUrl} alt="Pratinjau poster promo desain PecahWarna yang telah diunduh" />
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
