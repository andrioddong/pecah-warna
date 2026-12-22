import { Cloud, HardDrive, Lock, ShieldCheck } from 'lucide-react';
import type { AppStep, AuthSessionState } from '../types';

interface HeaderProps {
  currentStep: AppStep;
  hasSelectedDesign: boolean;
  hasProcessed: boolean;
  auth: AuthSessionState;
  onSelectStep: (step: AppStep) => void;
  onOpenAdmin: () => void;
}

export function Header({
  currentStep,
  hasSelectedDesign,
  hasProcessed,
  auth,
  onSelectStep,
  onOpenAdmin,
}: HeaderProps) {
  return (
    <header className="app-header">
      <div className="header-inner">
        <button
          id="brand-home-btn"
          type="button"
          className="brand-btn"
          aria-label="PecahWarna — Galeri desain"
          onClick={() => onSelectStep('gallery')}
        >
          <span className="brand-mark" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
              <circle cx="12" cy="12" r="6" stroke="currentColor" strokeWidth="2" />
              <line x1="12" y1="2" x2="12" y2="22" stroke="currentColor" strokeWidth="2" />
              <line x1="2" y1="12" x2="22" y2="12" stroke="currentColor" strokeWidth="2" />
              <circle cx="12" cy="12" r="2.2" fill="#C83E2B" />
            </svg>
          </span>
          <span className="brand-text">
            <span className="brand-name">PecahWarna</span>
            <span className="brand-sub">Sablon Vektor SVG</span>
          </span>
        </button>

        <nav className="step-nav" aria-label="Tahapan pecah warna">
          <button
            id="nav-step-gallery"
            type="button"
            className={`step-tab ${currentStep === 'gallery' ? 'active' : hasSelectedDesign ? 'completed' : ''}`}
            onClick={() => onSelectStep('gallery')}
          >
            <span className="step-num">1</span>
            <span className="step-label-text">Galeri SVG</span>
          </button>

          <button
            id="nav-step-configure"
            type="button"
            className={`step-tab ${currentStep === 'configure' ? 'active' : hasProcessed ? 'completed' : ''}`}
            disabled={!hasSelectedDesign}
            onClick={() => onSelectStep('configure')}
          >
            <span className="step-num">2</span>
            <span className="step-label-text">Ukuran &amp; Cross</span>
          </button>

          <button
            id="nav-step-review"
            type="button"
            className={`step-tab ${currentStep === 'review' ? 'active' : ''}`}
            disabled={!hasProcessed}
            onClick={() => onSelectStep('review')}
          >
            <span className="step-num">3</span>
            <span className="step-label-text">Review &amp; PDF</span>
          </button>
        </nav>

        <div className="header-actions">
          <span
            className={`mode-indicator ${auth.mode === 'supabase' ? 'cloud' : ''}`}
            title={
              auth.mode === 'supabase'
                ? 'Terhubung ke Supabase Storage & Auth'
                : 'Mode Demo Lokal (IndexedDB browser). Tambahkan kredensial Supabase di .env.local untuk mode cloud.'
            }
          >
            {auth.mode === 'supabase' ? <Cloud size={12} /> : <HardDrive size={12} />}
            {auth.mode === 'supabase' ? 'Supabase' : 'Demo Lokal'}
          </span>

          <button
            id="header-admin-btn"
            type="button"
            className={`btn btn-sm ${auth.isAdmin ? 'btn-dark' : 'btn-secondary'}`}
            onClick={onOpenAdmin}
          >
            {auth.isAdmin ? <ShieldCheck size={14} /> : <Lock size={14} />}
            {auth.isAdmin ? 'Admin Aktif' : 'Admin'}
          </button>
        </div>
      </div>
    </header>
  );
}
