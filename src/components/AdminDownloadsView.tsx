import { useEffect, useState } from 'react';
import { ArrowLeft, Download } from 'lucide-react';
import type { DownloadEvent } from '../lib/designStore';

interface AdminDownloadsViewProps {
  onBack: () => void;
}

export function AdminDownloadsView({ onBack }: AdminDownloadsViewProps) {
  const [events, setEvents] = useState<DownloadEvent[]>([]);
  const [failedPreviews, setFailedPreviews] = useState<Set<number>>(() => new Set());
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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
          <h1 className="page-title" id="admin-downloads-title">Riwayat Unduhan PDF</h1>
          <p>Aktivitas anonim terbaru. Identitas pengunjung tidak disimpan.</p>
        </div>
        <Download size={24} aria-hidden="true" />
      </div>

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
                <th scope="col">Desain</th>
                <th scope="col">Nama file</th>
                <th scope="col">Sumber unduhan</th>
                <th scope="col">ID anonim browser</th>
                <th scope="col">Waktu unduh</th>
              </tr>
            </thead>
            <tbody>
              {events.map((event) => (
                <tr key={event.id}>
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
                  <td className="mono" title={event.visitor_id ?? undefined}>
                    {event.visitor_id
                      ? event.visitor_id.slice(0, 8)
                      : 'Belum tersedia'}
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
