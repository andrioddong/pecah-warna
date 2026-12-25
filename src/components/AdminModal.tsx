import { useEffect, useState, type FormEvent } from 'react';
import { Info, KeyRound, LogOut, ShieldCheck, X } from 'lucide-react';
import type { AuthSessionState } from '../types';
import type { DownloadEvent } from '../lib/designStore';

interface AdminModalProps {
  auth: AuthSessionState;
  onClose: () => void;
  onLogin: (email: string, password: string) => Promise<void>;
  onLogout: () => Promise<void>;
  onUpdatePassword: (password: string) => Promise<void>;
}

export function AdminModal({ auth, onClose, onLogin, onLogout, onUpdatePassword }: AdminModalProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [passwordUpdated, setPasswordUpdated] = useState(false);
  const [showPasswordForm, setShowPasswordForm] = useState(false);
  const [downloadEvents, setDownloadEvents] = useState<DownloadEvent[]>([]);
  const [downloadTotal, setDownloadTotal] = useState(0);
  const [downloadLoading, setDownloadLoading] = useState(auth.isAdmin && auth.mode === 'supabase');
  const [downloadError, setDownloadError] = useState<string | null>(null);

  useEffect(() => {
    if (!auth.isAdmin || auth.mode !== 'supabase') return;

    let active = true;
    void import('../lib/designStore')
      .then(({ fetchDownloadEvents }) => fetchDownloadEvents())
      .then(({ total, events }) => {
        if (!active) return;
        setDownloadTotal(total);
        setDownloadEvents(events);
        setDownloadError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setDownloadError(
          err instanceof Error ? err.message : 'Gagal memuat riwayat unduhan.',
        );
      })
      .finally(() => {
        if (active) setDownloadLoading(false);
      });

    return () => {
      active = false;
    };
  }, [auth.isAdmin, auth.mode]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await onLogin(email, password);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal login.');
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    setLoading(true);
    try {
      await onLogout();
      onClose();
    } finally {
      setLoading(false);
    }
  };

  const handleUpdatePassword = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (newPassword !== confirmPassword) {
      setError('Konfirmasi password tidak sama.');
      return;
    }

    setLoading(true);
    try {
      await onUpdatePassword(newPassword);
      setPasswordUpdated(true);
      setShowPasswordForm(false);
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengubah password.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="modal-header">
          <h2 className="modal-title">Akses Admin Desain SVG</h2>
          <button type="button" className="btn btn-ghost btn-icon" onClick={onClose} aria-label="Tutup">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          {auth.mode === 'demo' && (
            <div className="alert-box alert-warning">
              <Info size={16} style={{ flexShrink: 0, marginTop: 1 }} />
              <div>
                <strong>Mode Demo Lokal aktif</strong> — kredensial Supabase belum diisi di{' '}
                <code className="mono">.env.local</code>. File SVG disimpan sementara di browser ini.
                Untuk mengaktifkan login aman &amp; penyimpanan cloud Supabase, jalankan{' '}
                <code className="mono">supabase/schema.sql</code> lalu isi URL &amp; Anon Key.
              </div>
            </div>
          )}

          {auth.isAdmin ? (
            <>
              <div className="alert-box alert-success">
                <ShieldCheck size={17} style={{ flexShrink: 0, marginTop: 1 }} />
                <div>
                  Anda sedang login sebagai Admin (<strong>{auth.email ?? 'Admin'}</strong>). Anda
                  dapat mengupload dan menghapus file SVG di galeri.
                </div>
              </div>
              {passwordUpdated && (
                <div className="alert-box alert-success">Password Admin berhasil diperbarui.</div>
              )}
              {error && <div className="alert-box alert-error">{error}</div>}
              {auth.mode === 'supabase' && (
                <section className="admin-download-activity" aria-labelledby="download-activity-title">
                  <div className="admin-download-heading">
                    <h3 id="download-activity-title">Aktivitas unduhan PDF</h3>
                    <strong>{downloadTotal} total</strong>
                  </div>
                  <p className="admin-download-note">
                    Dicatat anonim saat ekspor PDF dibuat; identitas pengunjung tidak disimpan.
                    Menampilkan maksimal 100 aktivitas terbaru.
                  </p>
                  {downloadLoading && <p role="status">Memuat aktivitas unduhan…</p>}
                  {downloadError && <div className="alert-box alert-error">{downloadError}</div>}
                  {!downloadLoading && !downloadError && downloadEvents.length === 0 && (
                    <p>Belum ada unduhan yang tercatat.</p>
                  )}
                  {downloadEvents.length > 0 && (
                    <ol className="admin-download-list">
                      {downloadEvents.map((event) => (
                        <li key={event.id}>
                          <span>
                            <strong>{event.design_title}</strong>
                            <small>{event.file_name}</small>
                          </span>
                          <time dateTime={event.created_at}>
                            {new Intl.DateTimeFormat('id-ID', {
                              dateStyle: 'medium',
                              timeStyle: 'short',
                            }).format(new Date(event.created_at))}
                          </time>
                        </li>
                      ))}
                    </ol>
                  )}
                </section>
              )}
              {auth.mode === 'supabase' && (
                showPasswordForm ? (
                  <form
                    id="admin-password-update-form"
                    onSubmit={(e) => void handleUpdatePassword(e)}
                    style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
                  >
                    <div>
                      <label className="field-label" htmlFor="admin-new-password-input">
                        Password baru
                      </label>
                      <input
                        id="admin-new-password-input"
                        type="password"
                        className="input"
                        autoComplete="new-password"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        minLength={6}
                        required
                      />
                    </div>
                    <div>
                      <label className="field-label" htmlFor="admin-confirm-password-input">
                        Ulangi password baru
                      </label>
                      <input
                        id="admin-confirm-password-input"
                        type="password"
                        className="input"
                        autoComplete="new-password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        minLength={6}
                        required
                      />
                    </div>
                    <button
                      type="submit"
                      className="btn btn-primary btn-full"
                      disabled={loading}
                    >
                      {loading ? 'Menyimpan...' : 'Simpan Password Baru'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-full"
                      onClick={() => {
                        setShowPasswordForm(false);
                        setError(null);
                      }}
                      disabled={loading}
                    >
                      Batal
                    </button>
                  </form>
                ) : (
                  <button
                    id="admin-change-password-btn"
                    type="button"
                    className="btn btn-secondary btn-full"
                    onClick={() => {
                      setShowPasswordForm(true);
                      setPasswordUpdated(false);
                      setError(null);
                    }}
                  >
                    <KeyRound size={15} />
                    Ubah Password
                  </button>
                )
              )}
              <button
                id="admin-logout-btn"
                type="button"
                className="btn btn-secondary btn-full"
                onClick={handleLogout}
                disabled={loading}
              >
                <LogOut size={15} />
                Keluar dari Mode Admin
              </button>
            </>
          ) : (
            <form id="admin-login-form" onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <p style={{ margin: 0, color: 'var(--ink-secondary)', fontSize: 13 }}>
                Hanya pemilik/admin yang dapat mengupload dan menghapus desain SVG hasil trace.
                Pengunjung tetap dapat memilih desain, memecah warna, dan mengunduh PDF tanpa login.
              </p>

              {error && <div className="alert-box alert-error">{error}</div>}

              <div>
                <label className="field-label" htmlFor="admin-email-input">
                  Email Admin
                </label>
                <input
                  id="admin-email-input"
                  type="email"
                  className="input"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@contoh.com"
                  required={auth.mode === 'supabase'}
                />
              </div>

              <div>
                <label className="field-label" htmlFor="admin-password-input">
                  Password
                </label>
                <input
                  id="admin-password-input"
                  type="password"
                  className="input"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={auth.mode === 'demo' ? 'Opsional di mode demo' : '••••••••'}
                  required={auth.mode === 'supabase'}
                />
              </div>

              <button
                id="admin-login-submit"
                type="submit"
                className="btn btn-dark btn-full"
                disabled={loading}
              >
                {loading
                  ? 'Memverifikasi...'
                  : auth.mode === 'demo'
                  ? 'Aktifkan Mode Admin Demo'
                  : 'Masuk sebagai Admin'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
