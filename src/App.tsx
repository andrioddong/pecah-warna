import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileCheck2,
  FileDown,
  Images,
  Ruler,
  Settings,
} from 'lucide-react';
import { AdminModal } from './components/AdminModal';
import { ConfigureView } from './components/ConfigureView';
import { GalleryView } from './components/GalleryView';
import { Header } from './components/Header';
import { PdfExportModal } from './components/PdfExportModal';
import { ReviewView } from './components/ReviewView';
import { UploadModal } from './components/UploadModal';
import {
  buildPresetPoints,
  createDefaultCrossConfig,
  resizeCrossPairs,
} from './lib/crossMarks';
import {
  deleteDesign,
  fetchAllDesigns,
  getAuthSession,
  resetDemoSamples,
  signInAdmin,
  signOutAdmin,
  updateAdminPassword,
  uploadDesignSvg,
} from './lib/designStore';
import {
  buildUnderbaseLayer,
  getSvgArtworkBounds,
  mergeColorLayers,
  separateSvgColors,
} from './lib/svgProcessor';
import type {
  AppStep,
  AuthSessionState,
  ColorLayer,
  CrossConfig,
  DesignRecord,
  UnderbaseConfig,
} from './types';

interface ToastState {
  message: string;
  tone: 'default' | 'success' | 'error';
}

function scrollToTop() {
  const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
  window.scrollTo({ top: 0, behavior });
}

interface WorkflowNavigationProps {
  currentStep: AppStep;
  canConfigure: boolean;
  canReview: boolean;
  canExport: boolean;
  onSelectStep: (step: AppStep) => void;
  onOpenAdmin: () => void;
  onOpenPdf: () => void;
  mobile?: boolean;
}

function WorkflowNavigation({
  currentStep,
  canConfigure,
  canReview,
  canExport,
  onSelectStep,
  onOpenAdmin,
  onOpenPdf,
  mobile = false,
}: WorkflowNavigationProps) {
  return (
    <nav
      className={mobile ? 'mobile-bottom-nav' : 'workflow-sidebar-nav'}
      aria-label={mobile ? 'Navigasi bawah' : 'Navigasi ruang kerja'}
    >
      <button
        type="button"
        className={`workflow-nav-item ${currentStep === 'gallery' ? 'active' : ''}`}
        aria-current={currentStep === 'gallery' ? 'page' : undefined}
        onClick={() => onSelectStep('gallery')}
      >
        <Images size={19} aria-hidden="true" />
        <span>Galeri</span>
      </button>
      <button
        type="button"
        className={`workflow-nav-item ${currentStep === 'configure' ? 'active' : ''}`}
        aria-current={currentStep === 'configure' ? 'page' : undefined}
        disabled={!canConfigure}
        onClick={() => onSelectStep('configure')}
      >
        <Ruler size={19} aria-hidden="true" />
        <span>Atur ukuran</span>
      </button>
      <button
        type="button"
        className={`workflow-nav-item ${currentStep === 'review' ? 'active' : ''}`}
        aria-current={currentStep === 'review' ? 'page' : undefined}
        disabled={!canReview}
        onClick={() => onSelectStep('review')}
      >
        <FileCheck2 size={19} aria-hidden="true" />
        <span>Review</span>
      </button>
      {!mobile && (
        <button
          type="button"
          className="workflow-nav-item"
          disabled={!canExport}
          onClick={onOpenPdf}
        >
          <FileDown size={19} aria-hidden="true" />
          <span>Ekspor PDF</span>
        </button>
      )}
      <button type="button" className="workflow-nav-item" onClick={onOpenAdmin}>
        <Settings size={19} aria-hidden="true" />
        <span>Akun admin</span>
      </button>
    </nav>
  );
}

export function App() {
  const [step, setStep] = useState<AppStep>('gallery');
  const workspaceRef = useRef<HTMLDivElement>(null);
  const [designs, setDesigns] = useState<DesignRecord[]>([]);
  const [loadingDesigns, setLoadingDesigns] = useState(true);
  const [auth, setAuth] = useState<AuthSessionState>({
    isConfigured: false,
    isAdmin: false,
    email: null,
    mode: 'demo',
  });

  // Modals
  const [showAdminModal, setShowAdminModal] = useState(false);
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [showPdfModal, setShowPdfModal] = useState(false);

  // Selected design & configuration state
  const [selectedDesign, setSelectedDesign] = useState<DesignRecord | null>(null);
  const [svgViewBox, setSvgViewBox] = useState({ x: 0, y: 0, width: 400, height: 400 });
  const [designWidthCm, setDesignWidthCm] = useState(20);
  const [designHeightCm, setDesignHeightCm] = useState(20);
  const [lockRatio, setLockRatio] = useState(true);
  const [shirtBgColor, setShirtBgColor] = useState('#FFFFFF');
  const [crossConfig, setCrossConfig] = useState<CrossConfig>(() =>
    createDefaultCrossConfig()
  );

  // Separation review state (ephemeral — NOT stored in Supabase!)
  const [originalLayers, setOriginalLayers] = useState<ColorLayer[]>([]);
  const [layers, setLayers] = useState<ColorLayer[]>([]);
  const [hasProcessed, setHasProcessed] = useState(false);
  const [underbaseConfig, setUnderbaseConfig] = useState<UnderbaseConfig>({
    enabled: false,
    name: 'Blok Dasar (Underbase)',
    color: '#FFFFFF',
    placement: 'first',
    chokeMm: 0,
  });

  const [toast, setToast] = useState<ToastState | null>(null);

  const showToast = useCallback((message: string, tone: ToastState['tone'] = 'default') => {
    setToast({ message, tone });
    window.setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 3200);
  }, []);

  useLayoutEffect(() => {
    const workspace = workspaceRef.current;
    if (step !== 'gallery' || !workspace) return;

    const hero = workspace.querySelector<HTMLElement>('.gallery-hero');
    if (!hero) return;

    const syncHeroHeight = () => {
      workspace.style.setProperty('--gallery-hero-height', `${hero.getBoundingClientRect().height}px`);
    };

    syncHeroHeight();
    const observer = new ResizeObserver(syncHeroHeight);
    observer.observe(hero);

    return () => {
      observer.disconnect();
      workspace.style.removeProperty('--gallery-hero-height');
    };
  }, [step]);

  // Load initial auth session & SVG gallery
  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        const [session, list] = await Promise.all([getAuthSession(), fetchAllDesigns()]);
        if (!active) return;
        setAuth(session);
        setDesigns(list);
      } catch (err) {
        if (!active) return;
        showToast(err instanceof Error ? err.message : 'Gagal memuat data.', 'error');
      } finally {
        if (active) setLoadingDesigns(false);
      }
    };
    void init();
    return () => {
      active = false;
    };
  }, [showToast]);

  const handleSelectDesign = (design: DesignRecord) => {
    try {
      const { viewBox: sourceViewBox, layers: extracted } = separateSvgColors(design.svgContent);
      const viewBox = getSvgArtworkBounds(design.svgContent, sourceViewBox);
      const ratio = viewBox.width / viewBox.height;
      const defaultW = 20;
      const defaultH = Number((defaultW / ratio).toFixed(2));

      setSelectedDesign(design);
      setSvgViewBox(viewBox);
      setDesignWidthCm(defaultW);
      setDesignHeightCm(defaultH);
      setLockRatio(true);
      setCrossConfig(createDefaultCrossConfig());
      setOriginalLayers(extracted);
      setLayers(extracted);
      setHasProcessed(false);
      setUnderbaseConfig((prev) => ({ ...prev, enabled: false }));
      setStep('configure');
      scrollToTop();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal membaca SVG.', 'error');
    }
  };

  const handleChangeSize = (nextW: number, nextH: number) => {
    setDesignWidthCm(nextW);
    setDesignHeightCm(nextH);
    setCrossConfig((prev) => {
      if (prev.preset === 'custom') {
        return {
          ...prev,
          points: resizeCrossPairs(prev.points, nextW, nextH),
        };
      }
      return {
        ...prev,
        points: buildPresetPoints(prev.preset, nextW, nextH, prev.offsetCm),
      };
    });
  };

  const handleProcess = () => {
    if (!selectedDesign) return;
    if (layers.length === 0) {
      showToast('Tidak ada warna solid di dalam SVG ini.', 'error');
      return;
    }
    setHasProcessed(true);
    setStep('review');
    scrollToTop();
    showToast(`Berhasil memecah ${layers.length} warna solid.`, 'success');
  };

  const handleMergeSelected = (ids: string[]) => {
    const next = mergeColorLayers(layers, ids);
    setLayers(next);
    showToast(`${ids.length} warna berhasil digabung.`, 'success');
  };

  const handleResetLayers = () => {
    setLayers(originalLayers);
    showToast('Layer dikembalikan ke warna asli SVG.');
  };

  const handleAdminLogin = async (email: string, password: string) => {
    const session = await signInAdmin(email, password);
    setAuth(session);
    showToast('Mode Admin aktif.', 'success');
  };

  const handleAdminLogout = async () => {
    const session = await signOutAdmin();
    setAuth(session);
    showToast('Berhasil keluar dari Mode Admin.');
  };

  const handleAdminPasswordUpdate = async (password: string) => {
    await updateAdminPassword(password);
    showToast('Password Admin berhasil diperbarui.', 'success');
  };

  const handleUpload = async (title: string, fileName: string, svgContent: string) => {
    const created = await uploadDesignSvg(title, fileName, svgContent);
    setDesigns((prev) => [created, ...prev]);
    showToast(`"${created.title}" berhasil ditambahkan ke galeri.`, 'success');
  };

  const handleDelete = async (record: DesignRecord) => {
    try {
      await deleteDesign(record);
      setDesigns((prev) => prev.filter((d) => d.id !== record.id));
      if (selectedDesign?.id === record.id) {
        setSelectedDesign(null);
        setHasProcessed(false);
        setStep('gallery');
      }
      showToast(`"${record.title}" dihapus dari galeri.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus desain.', 'error');
    }
  };

  const handleResetSamples = async () => {
    const fresh = await resetDemoSamples();
    setDesigns(fresh);
    showToast('Contoh SVG bawaan dipulihkan.', 'success');
  };

  const exportableLayers = useMemo(() => {
    const visibleColors = layers.filter((l) => l.visible);
    const underbase = buildUnderbaseLayer(layers, underbaseConfig);
    if (!underbase) return visibleColors;
    return underbaseConfig.placement === 'first'
      ? [underbase, ...visibleColors]
      : [...visibleColors, underbase];
  }, [layers, underbaseConfig]);

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">Lewati ke konten utama</a>
      <Header
        currentStep={step}
        hasSelectedDesign={Boolean(selectedDesign)}
        hasProcessed={hasProcessed}
        auth={auth}
        designCount={designs.length}
        onSelectStep={setStep}
        onOpenAdmin={() => setShowAdminModal(true)}
      />

      <div ref={workspaceRef} className={`app-workspace app-workspace--${step}`}>
        <aside className="workflow-sidebar" aria-label="Menu ruang kerja">
          <button
            type="button"
            className="sidebar-brand"
            aria-label="PecahWarna — Galeri desain"
            onClick={() => setStep('gallery')}
          >
            <img
              className="sidebar-brand-logo"
              src={`${import.meta.env.BASE_URL}assets/pecahwarna-sidebar-logo.png`}
              alt=""
              aria-hidden="true"
            />
          </button>
          <p className="sidebar-eyebrow">RUANG KERJA</p>
          <WorkflowNavigation
            currentStep={step}
            canConfigure={Boolean(selectedDesign)}
            canReview={hasProcessed}
            canExport={Boolean(selectedDesign && hasProcessed)}
            onSelectStep={setStep}
            onOpenAdmin={() => setShowAdminModal(true)}
            onOpenPdf={() => setShowPdfModal(true)}
          />
          <div className="sidebar-note">
            <span className="sidebar-note-mark" aria-hidden="true">✳</span>
            <strong>Siap ke meja sablon</strong>
            <span>Pilih karya, atur ukuran, lalu siapkan lembar warna.</span>
          </div>
        </aside>

        <main id="main-content" className="main-container" tabIndex={-1}>
          {step === 'gallery' && (
            <GalleryView
              designs={designs}
              loading={loadingDesigns}
              auth={auth}
              onSelectDesign={handleSelectDesign}
              onOpenUpload={() => setShowUploadModal(true)}
              onDeleteDesign={handleDelete}
              onResetSamples={handleResetSamples}
            />
          )}
  
          {step === 'configure' && selectedDesign && (
            <ConfigureView
              key={selectedDesign.id}
              design={selectedDesign}
              viewBox={svgViewBox}
              designWidthCm={designWidthCm}
              designHeightCm={designHeightCm}
              lockRatio={lockRatio}
              crossConfig={crossConfig}
              shirtBgColor={shirtBgColor}
              onChangeSize={handleChangeSize}
              onToggleLockRatio={() => setLockRatio((v) => !v)}
              onChangeCrossConfig={setCrossConfig}
              onChangeShirtBg={setShirtBgColor}
              onBackToGallery={() => setStep('gallery')}
              onProcess={handleProcess}
            />
          )}
  
          {step === 'review' && selectedDesign && (
            <ReviewView
              design={selectedDesign}
              viewBox={svgViewBox}
              designWidthCm={designWidthCm}
              designHeightCm={designHeightCm}
              crossConfig={crossConfig}
              shirtBgColor={shirtBgColor}
              layers={layers}
              underbaseConfig={underbaseConfig}
              onChangeShirtBg={setShirtBgColor}
              onChangeLayers={setLayers}
              onMergeSelected={handleMergeSelected}
              onResetLayers={handleResetLayers}
              onChangeUnderbase={setUnderbaseConfig}
              onBackToConfigure={() => setStep('configure')}
              onOpenPdfModal={() => setShowPdfModal(true)}
            />
          )}
        </main>
      </div>

      <WorkflowNavigation
        mobile
        currentStep={step}
        canConfigure={Boolean(selectedDesign)}
        canReview={hasProcessed}
        canExport={Boolean(selectedDesign && hasProcessed)}
        onSelectStep={setStep}
        onOpenAdmin={() => setShowAdminModal(true)}
        onOpenPdf={() => setShowPdfModal(true)}
      />

      {showAdminModal && (
        <AdminModal
          auth={auth}
          onClose={() => setShowAdminModal(false)}
          onLogin={handleAdminLogin}
          onLogout={handleAdminLogout}
          onUpdatePassword={handleAdminPasswordUpdate}
        />
      )}

      {showUploadModal && (
        <UploadModal
          onClose={() => setShowUploadModal(false)}
          onUpload={handleUpload}
        />
      )}

      {showPdfModal && selectedDesign && (
        <PdfExportModal
          layers={exportableLayers}
          viewBox={svgViewBox}
          designWidthCm={designWidthCm}
          designHeightCm={designHeightCm}
          crossConfig={crossConfig}
          chokeMm={underbaseConfig.chokeMm}
          shirtBgColor={shirtBgColor}
          fileName={selectedDesign.fileName}
          onClose={() => setShowPdfModal(false)}
          onExported={(name) => showToast(`PDF vektor "${name}" berhasil diunduh.`, 'success')}
        />
      )}

      {toast && (
        <div className={`toast ${toast.tone}`} role="status" aria-live="polite">
          {toast.tone === 'success' && <CheckCircle2 size={16} />}
          {toast.tone === 'error' && <AlertCircle size={16} />}
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
}

export default App;
