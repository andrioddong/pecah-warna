import { useState, type FormEvent } from 'react';
import { Info, LogOut, ShieldCheck, X } from 'lucide-react';
import type { AuthSessionState } from '../types';

interface AdminModalProps {
  auth: AuthSessionState;
  onClose: () => void;
  onLogin: (email: string, password: string) => Promise<void>;
  onLogout: () => Promise<void>;
}

export function AdminModal({ auth, onClose, onLogin, onLogout }: AdminModalProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
