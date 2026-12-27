import { House, Lock, ShieldCheck } from 'lucide-react';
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
              className="header-batch-download"
              aria-label="Unduh PDF massal satu halaman"
              title={canDownloadBatchPdf ? 'Unduh PDF massal' : 'Menyiapkan PDF massal…'}
              disabled={navigationDisabled || !canDownloadBatchPdf}
              onClick={onDownloadBatchPdf}
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                width="20"
                height="20"
                aria-hidden="true"
              >
                <path fill="none" d="M0 0h24v24H0z" />
                <path
                  fill="currentColor"
                  d="M1 14.5a6.496 6.496 0 0 1 3.064-5.519 8.001 8.001 0 0 1 15.872 0 6.5 6.5 0 0 1-2.936 12L7 21c-3.356-.274-6-3.078-6-6.5zm15.848 4.487a4.5 4.5 0 0 0 2.03-8.309l-.807-.503-.12-.942a6.001 6.001 0 0 0-11.903 0l-.12.942-.805.503a4.5 4.5 0 0 0 2.029 8.309l.173.013h9.35l.173-.013zM13 12h3l-4 5-4-5h3V8h2v4z"
                />
              </svg>
              <span>Download</span>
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
