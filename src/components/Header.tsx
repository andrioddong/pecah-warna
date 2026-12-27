import { Download, House, Lock, ShieldCheck } from 'lucide-react';
import type { AppStep, AuthSessionState } from '../types';

interface HeaderProps {
  currentStep: AppStep;
  hasSelectedDesign: boolean;
  hasProcessed: boolean;
  auth: AuthSessionState;
  isBatchPdf: boolean;
  canDownloadBatchPdf: boolean;
  navigationDisabled: boolean;
  onSelectStep: (step: AppStep) => void;
  onOpenAdmin: () => void;
  onDownloadBatchPdf: () => void;
}

export function Header({
  currentStep,
  hasSelectedDesign,
  hasProcessed,
  auth,
  isBatchPdf,
  canDownloadBatchPdf,
  navigationDisabled,
  onSelectStep,
  onOpenAdmin,
  onDownloadBatchPdf,
}: HeaderProps) {
  return (
    <header className="app-header">
      <div className="header-inner">
        <button
          id="brand-home-btn"
          type="button"
          className="brand-btn header-brand-btn"
          aria-label="PecahWarna — Galeri desain"
          disabled={navigationDisabled}
          onClick={() => onSelectStep('gallery')}
        >
          <img
            className="header-brand-logo"
            src={`${import.meta.env.BASE_URL}assets/pecahwarna-header-logo.png`}
            alt=""
            aria-hidden="true"
          />
        </button>

        <nav className="step-nav" aria-label="Tahapan pecah warna">
          <button
            id="nav-step-gallery"
            type="button"
            className={`step-tab ${currentStep === 'gallery' ? 'active' : hasSelectedDesign ? 'completed' : ''}`}
            aria-label="Langkah 1: Galeri SVG"
            aria-current={currentStep === 'gallery' ? 'step' : undefined}
            disabled={navigationDisabled}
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
            disabled={navigationDisabled || !hasSelectedDesign}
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
            disabled={navigationDisabled || !hasProcessed}
            aria-current={currentStep === 'review' ? 'step' : undefined}
            onClick={() => onSelectStep('review')}
          >
            <span className="step-num">3</span>
            <span className="step-label-text">Review &amp; PDF</span>
          </button>
        </nav>

        <div className="header-actions">
          {isBatchPdf && (
            <button
              id="header-batch-download-btn"
              type="button"
              className="btn btn-icon header-batch-download"
              aria-label="Unduh PDF massal satu halaman"
              title={canDownloadBatchPdf ? 'Unduh PDF massal' : 'Menyiapkan PDF massal…'}
              disabled={navigationDisabled || !canDownloadBatchPdf}
              onClick={onDownloadBatchPdf}
            >
              <Download size={17} aria-hidden="true" />
            </button>
          )}

          <button
            id="header-home-btn"
            type="button"
            className="btn btn-icon btn-secondary"
            aria-label="Kembali ke galeri desain"
            title="Menu utama"
            disabled={navigationDisabled}
            onClick={() => onSelectStep('gallery')}
          >
            <House size={17} />
          </button>

          <button
            id="header-admin-btn"
            type="button"
            className={`btn btn-sm ${auth.isAdmin ? 'btn-dark' : 'btn-secondary'}`}
            aria-label={auth.isAdmin ? 'Buka pengaturan admin' : 'Masuk sebagai admin'}
            disabled={navigationDisabled}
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
