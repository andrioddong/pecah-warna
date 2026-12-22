import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, AlertCircle } from 'lucide-react';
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

export function App() {
  const [step, setStep] = useState<AppStep>('gallery');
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
      window.scrollTo({ top: 0, behavior: 'smooth' });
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
    window.scrollTo({ top: 0, behavior: 'smooth' });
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
      <a className="skip-link" href="#main-content">
        Lewati ke konten utama
      </a>
      <Header
        currentStep={step}
        hasSelectedDesign={Boolean(selectedDesign)}
        hasProcessed={hasProcessed}
        auth={auth}
        designCount={designs.length}
        loadingCount={loadingDesigns}
        onSelectStep={setStep}
        onOpenAdmin={() => setShowAdminModal(true)}
      />

      <main id="main-content" className="main-container">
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
