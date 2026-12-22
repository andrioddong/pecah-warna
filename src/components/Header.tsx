import { House, Lock, ShieldCheck } from 'lucide-react';
import type { AppStep, AuthSessionState } from '../types';

interface HeaderProps {
  currentStep: AppStep;
  hasSelectedDesign: boolean;
  hasProcessed: boolean;
  auth: AuthSessionState;
  designCount: number;
  loadingCount: boolean;
  onSelectStep: (step: AppStep) => void;
  onOpenAdmin: () => void;
}

export function Header({
  currentStep,
  hasSelectedDesign,
  hasProcessed,
  auth,
  designCount,
  loadingCount,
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
              <circle cx="12" cy="12" r="2.2" fill="#B83B28" />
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
            aria-label="Galeri SVG"
            aria-current={currentStep === 'gallery' ? 'step' : undefined}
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
            aria-label="Ukuran dan Cross"
            aria-current={currentStep === 'configure' ? 'step' : undefined}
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
            aria-label="Review dan PDF"
            aria-current={currentStep === 'review' ? 'step' : undefined}
            onClick={() => onSelectStep('review')}
          >
            <span className="step-num">3</span>
            <span className="step-label-text">Review &amp; PDF</span>
          </button>
        </nav>

        <div className="header-actions">
          <button
            id="header-home-btn"
            type="button"
            className="btn btn-icon btn-secondary"
            aria-label="Kembali ke menu utama"
            title="Menu utama"
            onClick={() => onSelectStep('gallery')}
          >
            <House size={17} />
          </button>
          <span
            className="header-design-count"
            aria-label={loadingCount ? 'Memuat jumlah desain' : `${designCount} desain tersedia`}
            aria-busy={loadingCount}
            title={loadingCount ? 'Memuat galeri' : `${designCount} desain tersedia`}
          >
            {loadingCount ? '—' : designCount}
          </span>

          <button
            id="header-admin-btn"
            type="button"
            className={`btn btn-sm ${auth.isAdmin ? 'btn-dark' : 'btn-secondary'}`}
            aria-label={auth.isAdmin ? 'Admin aktif' : 'Admin'}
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
