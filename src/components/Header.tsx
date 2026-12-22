import { House, Lock, ShieldCheck } from 'lucide-react';
import type { AppStep, AuthSessionState } from '../types';

interface HeaderProps {
  currentStep: AppStep;
  hasSelectedDesign: boolean;
  hasProcessed: boolean;
  auth: AuthSessionState;
  designCount: number;
  onSelectStep: (step: AppStep) => void;
  onOpenAdmin: () => void;
}

export function Header({
  currentStep,
  hasSelectedDesign,
  hasProcessed,
  auth,
  designCount,
  onSelectStep,
  onOpenAdmin,
}: HeaderProps) {
  return (
    <header className="app-header">
      <div className="header-inner">
        <button
          id="brand-home-btn"
          type="button"
          className="brand-btn header-brand-btn"
          aria-label="PecahWarna — Galeri desain"
          onClick={() => onSelectStep('gallery')}
        >
          <span className="brand-mark" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
              <circle cx="12" cy="12" r="6" stroke="currentColor" strokeWidth="2" />
              <line x1="12" y1="2" x2="12" y2="22" stroke="currentColor" strokeWidth="2" />
              <line x1="2" y1="12" x2="22" y2="12" stroke="currentColor" strokeWidth="2" />
              <circle cx="12" cy="12" r="2.2" fill="currentColor" />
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
            aria-label="Langkah 1: Galeri SVG"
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
            aria-label="Langkah 2: Ukuran dan tanda silang"
            disabled={!hasSelectedDesign}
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
            aria-label="Langkah 3: Review dan PDF"
            disabled={!hasProcessed}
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
            aria-label="Kembali ke galeri desain"
            title="Menu utama"
            onClick={() => onSelectStep('gallery')}
          >
            <House size={17} />
          </button>
          <span
            className="header-design-count"
            aria-label={`${designCount} desain tersedia`}
            title={`${designCount} desain tersedia`}
          >
            {designCount}
          </span>

          <button
            id="header-admin-btn"
            type="button"
            className={`btn btn-sm ${auth.isAdmin ? 'btn-dark' : 'btn-secondary'}`}
            aria-label={auth.isAdmin ? 'Buka pengaturan admin' : 'Masuk sebagai admin'}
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
