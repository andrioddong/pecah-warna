import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Download, Megaphone, Sparkles } from 'lucide-react';
import type { DownloadEvent, LatestUploadedDesign } from '../lib/designStore';

interface AdminDownloadsViewProps {
  onBack: () => void;
}

interface PromoDesign {
  title: string;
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

function createPromoPoster(design: PromoDesign, generatedAt: Date): string {
  const preview = design.previewUrl
    ? `<image href="${escapeXml(design.previewUrl)}" x="109" y="506" width="430" height="418" preserveAspectRatio="xMidYMid meet" />`
    : `<text x="324" y="726" text-anchor="middle" fill="#64728a" font-size="32" font-weight="700">SVG</text>`;
  const title = design.title.length > 27
    ? `${design.title.slice(0, 25)}…`
    : design.title;
  const downloadLabel = design.downloadCount > 0
    ? `SUDAH DIUNDUH ${design.downloadCount}×`
    : 'BARU DIKATALOG';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350" viewBox="0 0 1080 1350">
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
    <rect width="1080" height="1350" fill="#f4f7ff" />
    <rect width="1080" height="420" fill="url(#background)" />
    <circle cx="963" cy="93" r="115" fill="#ffffff" opacity=".045" />
    <circle cx="1018" cy="311" r="76" fill="#bbd0ff" opacity=".2" />
    <rect x="72" y="58" width="238" height="42" rx="21" fill="#ffffff" opacity=".12" />
    <text x="191" y="86" text-anchor="middle" fill="#ffffff" font-size="17" font-weight="700" letter-spacing="2">PECAHWARNA • KATALOG</text>
    <text x="72" y="175" fill="#dce8ff" font-size="20" font-weight="700" letter-spacing="3">KARYA TERBARU DI PECAHWARNA</text>
    <text x="72" y="246" fill="#ffffff" font-size="57" font-weight="800">Desain terbaru</text>
    <text x="72" y="313" fill="#ffffff" font-size="57" font-weight="800">sudah hadir!</text>
    <rect x="72" y="345" width="93" height="7" rx="4" fill="url(#accent)" />
    <text x="72" y="389" fill="#e9f1ff" font-size="20">Karya terbaru untuk inspirasi dan proyek kreatifmu.</text>
    <rect x="72" y="458" width="936" height="530" rx="30" fill="#ffffff" stroke="#dce5f3" stroke-width="2" />
    <rect x="94" y="480" width="460" height="474" rx="22" fill="#f4f7ff" />
    ${preview}
    <rect x="586" y="526" width="284" height="42" rx="21" fill="#e9f1ff" />
    <text x="728" y="554" text-anchor="middle" fill="#155eef" font-size="17" font-weight="800" letter-spacing="1">UPLOAD TERBARU</text>
    <text x="586" y="641" fill="#17233b" font-size="38" font-weight="800">${escapeXml(title)}</text>
    <text x="586" y="692" fill="#64728a" font-size="20">Kini tersedia di katalog PecahWarna.</text>
    <rect x="586" y="742" width="310" height="54" rx="27" fill="#e9f6ee" />
    <text x="741" y="777" text-anchor="middle" fill="#166534" font-size="18" font-weight="800">${downloadLabel}</text>
    <text x="586" y="858" fill="#64728a" font-size="18">Tambahkan ke inspirasi desainmu!</text>
    <rect x="72" y="1040" width="936" height="158" rx="28" fill="url(#background)" />
    <text x="112" y="1105" fill="#ffffff" font-size="27" font-weight="800">Jelajahi katalog PecahWarna</text>
    <text x="112" y="1150" fill="#e9f1ff" font-size="18">Temukan desain dan mulai siapkan kebutuhan sablonmu.</text>
    <text x="968" y="1125" text-anchor="end" fill="#ffffff" font-size="20" font-weight="800">PECAHWARNA</text>
    <text x="72" y="1280" fill="#64728a" font-size="16">Diunggah ${escapeXml(formatReportDate(design.createdAt))} • Laporan ${escapeXml(formatReportDate(generatedAt))}</text>
  </svg>`;
}

async function createPromoJpeg(svgMarkup: string): Promise<Blob> {
  const svgUrl = URL.createObjectURL(new Blob([svgMarkup], { type: 'image/svg+xml' }));
  try {
    const image = new Image();
    image.src = svgUrl;
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('Gagal merender poster promo.'));
    });

    const canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = 1350;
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
  const [latestUploadedDesign, setLatestUploadedDesign] = useState<LatestUploadedDesign | null>(null);
  const [failedPreviews, setFailedPreviews] = useState<Set<number>>(() => new Set());
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [generatedAt] = useState(() => new Date());
  const [posterUrl, setPosterUrl] = useState<string | null>(null);
  const [promoPoster, setPromoPoster] = useState<Blob | null>(null);
  const [posterError, setPosterError] = useState<string | null>(null);
  const [posterRetryKey, setPosterRetryKey] = useState(0);

  const promoDesign = useMemo<PromoDesign | null>(
    () => latestUploadedDesign
      ? {
          title: latestUploadedDesign.title,
          previewUrl: latestUploadedDesign.preview_url,
          downloadCount: latestUploadedDesign.download_count,
          createdAt: latestUploadedDesign.created_at,
        }
      : null,
    [latestUploadedDesign],
  );
  const isPreparingPoster = !loading && Boolean(promoDesign) && !promoPoster && !posterError;
  useEffect(() => {
    let active = true;
    void import('../lib/designStore')
      .then(({ fetchDownloadEvents }) => fetchDownloadEvents())
      .then((result) => {
        if (!active) return;
        setEvents(result.events);
        setTotal(result.total);
        setLatestUploadedDesign(result.latestUploadedDesign);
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
    if (!promoDesign) {
      return () => {
        active = false;
      };
    }

    void (async () => {
      const design = {
        ...promoDesign,
        previewUrl: promoDesign.previewUrl
          ? await fetchImageDataUrl(promoDesign.previewUrl)
          : null,
      };
      return createPromoJpeg(createPromoPoster(design, generatedAt));
    })()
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
  }, [generatedAt, posterRetryKey, promoDesign]);

  const downloadPromoPoster = () => {
    if (!promoPoster) return;
    const url = URL.createObjectURL(promoPoster);
    const link = document.createElement('a');
    link.href = url;
    link.download = `pecahwarna-promo-${new Date().toISOString().slice(0, 10)}.jpg`;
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
          <h2 id="admin-promo-title">Angkat gambar terbaru ke publik!</h2>
          <p>
            Poster menampilkan gambar terakhir yang diunggah ke katalog, dengan warna visual mengikuti tema PecahWarna.
            Jumlah unduhan menunjukkan unduhan publik untuk gambar tersebut.
          </p>
          {promoDesign ? (
            <>
              <button
                type="button"
                className="btn admin-promo-download"
                onClick={downloadPromoPoster}
                disabled={isPreparingPoster || !promoPoster}
              >
                <Download size={16} aria-hidden="true" />
                {isPreparingPoster ? 'Menyiapkan poster…' : 'Unduh poster promo JPEG'}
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
              Belum ada gambar di katalog. Poster tersedia setelah gambar berhasil diunggah.
            </p>
          )}
          {promoDesign && (
            <p className="admin-promo-meta">
              Gambar terakhir diunggah · {promoDesign.downloadCount} unduhan publik
            </p>
          )}
        </div>
        <div className="admin-promo-art">
          {promoDesign && posterUrl ? (
            <img src={posterUrl} alt="Pratinjau poster promo gambar terakhir yang diunggah ke katalog PecahWarna" />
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
