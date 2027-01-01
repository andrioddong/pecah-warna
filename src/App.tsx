import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileCheck2,
  FileDown,
  Images,
  Layers3,
  Ruler,
  Settings,
} from 'lucide-react';
import { AdminModal } from './components/AdminModal';
import { DirectSvgUploadModal } from './components/DirectSvgUploadModal';
import { GalleryView } from './components/GalleryView';
import { Header } from './components/Header';
import { LoadingAnimation } from './components/LoadingAnimation';
import { NewDesignNotification } from './components/NewDesignNotification';
import { PwaInstallPrompt } from './components/PwaInstallPrompt';
import {
  buildPresetPoints,
  createDefaultCrossConfig,
  resizeCrossPairs,
} from './lib/crossMarks';
import {
  getDefaultWhiteUnderbaseContourMm,
  isWhiteColor,
  normalizeWhiteUnderbaseLayers,
  restoreWhiteUnderbaseColorReference,
  WHITE_UNDERBASE_COLOR,
} from './lib/colorNames';
import { getDesignDisplayName } from './lib/designLabels';
// designStore is imported statically (not via dynamic import) so the first
// catalog page and the auth session load without a waterfall of lazy chunks.
// designStore statically imports the Supabase client, which is bundled by
// Vite, so this adds no extra network round trip at startup.
import { fetchDesignPage, getAuthSession } from './lib/designStore';
import {
  clearConfigDraft,
  createConfigDraft,
  loadConfigDraft,
  saveConfigDraft,
} from './lib/configDraft';
import {
  buildDesignShareUrl,
  getDesignIdFromUrl,
  stripDesignParamFromUrl,
} from './lib/deepLink';
import type {
  AppStep,
  AuthSessionState,
  ColorLayer,
  CrossConfig,
  DesignCatalogFilter,
  DesignRecord,
  ParsedSvgMeta,
} from './types';
import type { ParsedDesignSvgDocument } from './lib/svgProcessor';

interface ToastState {
  message: string;
  tone: 'default' | 'success' | 'error';
}

const ConfigureView = lazy(() =>
  import('./components/ConfigureView').then((module) => ({ default: module.ConfigureView })),
);
const ReviewView = lazy(() =>
  import('./components/ReviewView').then((module) => ({ default: module.ReviewView })),
);
const AdminDownloadsView = lazy(() =>
  import('./components/AdminDownloadsView').then((module) => ({ default: module.AdminDownloadsView })),
);
const PdfExportModal = lazy(() =>
  import('./components/PdfExportModal').then((module) => ({ default: module.PdfExportModal })),
);
const BatchPdfExportView = lazy(() =>
  import('./components/BatchPdfExportModal').then((module) => ({
    default: module.BatchPdfExportView,
  })),
);
const UploadModal = lazy(() =>
  import('./components/UploadModal').then((module) => ({ default: module.UploadModal })),
);
const APP_HISTORY_KEY = 'pecahWarnaStep';

function isAppStep(value: unknown): value is AppStep {
  return (
    value === 'gallery' ||
    value === 'configure' ||
    value === 'review' ||
    value === 'batch'
  );
}

function scrollToTop(behavior?: ScrollBehavior) {
  const scrollBehavior =
    behavior ??
    (window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');
  window.scrollTo({ top: 0, behavior: scrollBehavior });
}

interface WorkflowNavigationProps {
  currentStep: AppStep;
  canConfigure: boolean;
  canReview: boolean;
  canExport: boolean;
  canOpenBatch: boolean;
  navigationDisabled: boolean;
  onSelectStep: (step: AppStep) => void;
  onSelectBatch: () => void;
  onOpenAdmin: () => void;
  onOpenPdf: () => void;
  mobile?: boolean;
}

function WorkflowNavigation({
  currentStep,
  canConfigure,
  canReview,
  canExport,
  canOpenBatch,
  navigationDisabled,
  onSelectStep,
  onSelectBatch,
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
        disabled={navigationDisabled}
        onClick={() => onSelectStep('gallery')}
      >
        <Images size={19} aria-hidden="true" />
        <span>Galeri</span>
      </button>
      <button
        type="button"
        className={`workflow-nav-item ${currentStep === 'batch' ? 'active' : ''}`}
        aria-current={currentStep === 'batch' ? 'page' : undefined}
        disabled={navigationDisabled || !canOpenBatch}
        onClick={onSelectBatch}
      >
        <Layers3 size={19} aria-hidden="true" />
        <span>PDF Massal</span>
      </button>
      <button
        type="button"
        className={`workflow-nav-item ${currentStep === 'configure' ? 'active' : ''}`}
        aria-current={currentStep === 'configure' ? 'page' : undefined}
        disabled={navigationDisabled || !canConfigure}
        onClick={() => onSelectStep('configure')}
      >
        <Ruler size={19} aria-hidden="true" />
        <span>Atur ukuran</span>
      </button>
      <button
        type="button"
        className={`workflow-nav-item ${currentStep === 'review' ? 'active' : ''}`}
        aria-current={currentStep === 'review' ? 'page' : undefined}
        disabled={navigationDisabled || !canReview}
        onClick={() => onSelectStep('review')}
      >
        <FileCheck2 size={19} aria-hidden="true" />
        <span>Review</span>
      </button>
      {!mobile && (
        <button
          type="button"
          className="workflow-nav-item"
          disabled={navigationDisabled || !canExport}
          onClick={onOpenPdf}
        >
          <FileDown size={19} aria-hidden="true" />
          <span>Ekspor PDF</span>
        </button>
      )}
      <button
        type="button"
        className="workflow-nav-item"
        disabled={navigationDisabled}
        onClick={onOpenAdmin}
      >
        <Settings size={19} aria-hidden="true" />
        <span>Akun admin</span>
      </button>
    </nav>
  );
}

export function App() {
  const [step, setStep] = useState<AppStep>('gallery');
  const [designs, setDesigns] = useState<DesignRecord[]>([]);
  const [catalogDesignCount, setCatalogDesignCount] = useState(0);
  const [filteredDesignCount, setFilteredDesignCount] = useState(0);
  const [loadingDesigns, setLoadingDesigns] = useState(true);
  const [galleryRefreshKey, setGalleryRefreshKey] = useState(0);
  const [auth, setAuth] = useState<AuthSessionState>({
    isConfigured: false,
    isAdmin: false,
    email: null,
    mode: 'demo',
  });

  // Modals
  const [showAdminModal, setShowAdminModal] = useState(false);
  const [showDownloadHistory, setShowDownloadHistory] = useState(false);
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [showDirectSvgUploadModal, setShowDirectSvgUploadModal] = useState(false);
  const [showPdfModal, setShowPdfModal] = useState(false);
  const [isDirectUpload, setIsDirectUpload] = useState(false);
  const [batchPdfDesigns, setBatchPdfDesigns] = useState<DesignRecord[] | null>(null);
  const [batchSelectedDesigns, setBatchSelectedDesigns] = useState<DesignRecord[]>([]);
  const [isBatchSelectionMode, setIsBatchSelectionMode] = useState(false);
  const [canDownloadBatchPdf, setCanDownloadBatchPdf] = useState(false);
  const batchPdfDownloadRef = useRef<(() => void) | null>(null);

  // Selected design & configuration state
  const [selectedDesign, setSelectedDesign] = useState<DesignRecord | null>(null);
  const [loadingDesignId, setLoadingDesignId] = useState<string | null>(null);
  const [svgViewBox, setSvgViewBox] = useState({ x: 0, y: 0, width: 400, height: 400 });
  const [designWidthCm, setDesignWidthCm] = useState(20);
  const [designHeightCm, setDesignHeightCm] = useState(20);
  const [lockRatio, setLockRatio] = useState(true);
  const [shirtBgColor, setShirtBgColor] = useState('#FFFFFF');
  const [crossConfig, setCrossConfig] = useState<CrossConfig>(() =>
    createDefaultCrossConfig()
  );

  // Review edits are temporary until an Admin saves color changes.
  const [originalLayerState, setOriginalLayerState] = useState<ColorLayer[]>([]);
  const [layerState, setLayerState] = useState<ColorLayer[]>([]);
  const originalLayers = normalizeWhiteUnderbaseLayers(originalLayerState);
  const layers = normalizeWhiteUnderbaseLayers(layerState);
  const setOriginalLayers = useCallback(
    (update: ColorLayer[] | ((current: ColorLayer[]) => ColorLayer[])) => {
      setOriginalLayerState((current) =>
        normalizeWhiteUnderbaseLayers(
          typeof update === 'function'
            ? update(normalizeWhiteUnderbaseLayers(current))
            : update,
        ),
      );
    },
    [],
  );
  const setLayers = useCallback(
    (update: ColorLayer[] | ((current: ColorLayer[]) => ColorLayer[])) => {
      setLayerState((current) =>
        normalizeWhiteUnderbaseLayers(
          typeof update === 'function'
            ? update(normalizeWhiteUnderbaseLayers(current))
            : update,
        ),
      );
    },
    [],
  );
  const [hasUnsavedColorChanges, setHasUnsavedColorChanges] = useState(false);
  const [isSavingColorChanges, setIsSavingColorChanges] = useState(false);
  const [hasProcessed, setHasProcessed] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [skipAutomaticWhiteUnderbase, setSkipAutomaticWhiteUnderbase] = useState(false);

  // Undo/redo for the main editor (Configure + Review). ConfigureView keeps
  // its own cross/layer-delete history; this stack covers layer edits,
  // size, cross config, and shirt color made through App handlers.
  interface EditorSnapshot {
    layers: ColorLayer[];
    widthCm: number;
    heightCm: number;
    lockRatio: boolean;
    shirtBgColor: string;
    crossConfig: CrossConfig;
  }
  const [undoStack, setUndoStack] = useState<EditorSnapshot[]>([]);
  const [redoStack, setRedoStack] = useState<EditorSnapshot[]>([]);
  const editorSnapshotRef = useRef<EditorSnapshot | null>(null);
  const isApplyingHistoryRef = useRef(false);
  const snapshotTimerRef = useRef<number | null>(null);

  const currentSnapshot = useCallback((): EditorSnapshot => ({
    layers,
    widthCm: designWidthCm,
    heightCm: designHeightCm,
    lockRatio,
    shirtBgColor,
    crossConfig,
  }), [layers, designWidthCm, designHeightCm, lockRatio, shirtBgColor, crossConfig]);

  useEffect(() => {
    editorSnapshotRef.current = currentSnapshot();
  }, [currentSnapshot]);

  const pushUndoSnapshot = useCallback(() => {
    const snapshot = editorSnapshotRef.current;
    if (!snapshot || isApplyingHistoryRef.current) return;
    setUndoStack((stack) => [...stack.slice(-49), snapshot]);
    setRedoStack([]);
  }, []);

  const applyEditorSnapshot = useCallback((snapshot: EditorSnapshot) => {
    isApplyingHistoryRef.current = true;
    setLayers(snapshot.layers);
    setOriginalLayers((current) => current);
    setDesignWidthCm(snapshot.widthCm);
    setDesignHeightCm(snapshot.heightCm);
    setLockRatio(snapshot.lockRatio);
    setShirtBgColor(snapshot.shirtBgColor);
    setCrossConfig(snapshot.crossConfig);
    window.setTimeout(() => {
      isApplyingHistoryRef.current = false;
    }, 0);
  }, [setLayers, setOriginalLayers]);

  const handleUndo = useCallback(() => {
    if (undoStack.length === 0) return;
    const previous = undoStack[undoStack.length - 1];
    if (!previous) return;
    const current = editorSnapshotRef.current;
    if (current) setRedoStack((stack) => [...stack.slice(-49), current]);
    setUndoStack((stack) => stack.slice(0, -1));
    applyEditorSnapshot(previous);
  }, [undoStack, applyEditorSnapshot]);

  const handleRedo = useCallback(() => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    if (!next) return;
    const current = editorSnapshotRef.current;
    if (current) setUndoStack((stack) => [...stack.slice(-49), current]);
    setRedoStack((stack) => stack.slice(0, -1));
    applyEditorSnapshot(next);
  }, [redoStack, applyEditorSnapshot]);

  // Ctrl/Cmd+Z / Shift+Ctrl+Z while editing. ConfigureView handles its own
  // shortcuts for cross placement; this covers the App-level state.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))) {
        return;
      }
      const mod = event.ctrlKey || event.metaKey;
      if (!mod) return;
      if (event.key.toLowerCase() === 'z' && event.shiftKey) {
        event.preventDefault();
        handleRedo();
      } else if (event.key.toLowerCase() === 'z') {
        event.preventDefault();
        handleUndo();
      } else if (event.key.toLowerCase() === 'y') {
        event.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo]);

  const scheduleUndoSnapshot = useCallback(() => {
    if (snapshotTimerRef.current !== null) return;
    snapshotTimerRef.current = window.setTimeout(() => {
      snapshotTimerRef.current = null;
      pushUndoSnapshot();
    }, 350);
  }, [pushUndoSnapshot]);

  // Autosave the in-progress configuration per design (browser-local only)
  // so an accidental reload does not lose size/cross/layer work.
  useEffect(() => {
    if (!selectedDesign || isDirectUpload) return;
    const timer = window.setTimeout(() => {
      saveConfigDraft(
        createConfigDraft({
          designId: selectedDesign.id,
          widthCm: designWidthCm,
          heightCm: designHeightCm,
          lockRatio,
          shirtBgColor,
          crossConfig,
          layers,
        }),
      );
    }, 600);
    return () => window.clearTimeout(timer);
  }, [
    selectedDesign,
    isDirectUpload,
    designWidthCm,
    designHeightCm,
    lockRatio,
    shirtBgColor,
    crossConfig,
    layers,
  ]);

  // Warn before leaving with unsaved admin color changes.
  useEffect(() => {
    if (!hasUnsavedColorChanges) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [hasUnsavedColorChanges]);

  // Deep link: ?design=<id> opens that design from the catalog.
  const pendingDeepLinkRef = useRef<string | null>(null);
  useEffect(() => {
    const designId = getDesignIdFromUrl();
    if (designId) pendingDeepLinkRef.current = designId;
  }, []);

  const [toast, setToast] = useState<ToastState | null>(null);

  const showToast = useCallback((message: string, tone: ToastState['tone'] = 'default') => {
    setToast({ message, tone });
    window.setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 3200);
  }, []);

  // --- New-design notifications (Supabase Realtime) ---
  // When an admin uploads a new design, every connected client (phone or
  // desktop with the app open) shows an in-app banner and, if the user has
  // granted notification permission, a browser notification. Requires
  // supabase/realtime_design_notifications.sql to be applied once.
  const [newDesigns, setNewDesigns] = useState<DesignRecord[]>([]);
  const knownDesignIdsRef = useRef<Set<string>>(new Set());
  const authIsAdminRef = useRef(false);
  const notificationClickRef = useRef<((url: string) => void) | null>(null);

  useEffect(() => {
    authIsAdminRef.current = auth.isAdmin;
  }, [auth.isAdmin]);

  const dismissNewDesigns = useCallback(() => {
    setNewDesigns([]);
  }, []);

  const showNewDesignBrowserNotification = useCallback((design: DesignRecord) => {
    try {
      if (!('Notification' in window) || Notification.permission !== 'granted') return;
      const body = `${getDesignDisplayName(design)} baru saja ditambahkan ke katalog.`;
      const url = buildDesignShareUrl(design.id);
      // Use the design's own preview as the notification image/icon so the
      // system notification shows a small picture of the new design.
      const previewImage = design.previewUrl ?? design.previewFallbackUrl;
      const appIcon = `${import.meta.env.BASE_URL}icons/icon-192-v2.png`;
      if (navigator.serviceWorker?.ready) {
        void navigator.serviceWorker.ready
          .then((reg) =>
            reg.showNotification('Desain baru di PecahWarna', {
              body,
              icon: previewImage ?? appIcon,
              image: previewImage,
              badge: appIcon,
              tag: `new-design-${design.id}`,
              data: { url },
            }),
          )
          .catch(() => {
            // Fall back to a page-level Notification where supported.
            try {
              new Notification('Desain baru di PecahWarna', {
                body,
                icon: previewImage ?? appIcon,
                tag: `new-design-${design.id}`,
              });
            } catch {
              // Ignore: the in-app banner already notified the user.
            }
          });
      }
    } catch {
      // Ignore: the in-app banner already notified the user.
    }
  }, []);

  useEffect(() => {
    knownDesignIdsRef.current = new Set(designs.map((design) => design.id));
  }, [designs]);

  useEffect(() => {
    let channel: { unsubscribe: () => Promise<unknown> } | null = null;
    let cancelled = false;

    void (async () => {
      const { supabase, SUPABASE_TABLE, SUPABASE_BUCKET } = await import('./lib/supabase');
      if (!supabase || cancelled) return;

      const client = supabase;
      const created = client
        .channel('pecah-warna-new-designs')
        .on(
          'postgres_changes',
          { event: 'INSERT', schema: 'public', table: SUPABASE_TABLE },
          (payload) => {
            const row = payload.new as Record<string, unknown> | undefined;
            if (!row || typeof row.id !== 'string') return;
            // The uploader already sees their own toast; don't notify them.
            if (authIsAdminRef.current) return;
            if (knownDesignIdsRef.current.has(row.id)) return;
            knownDesignIdsRef.current.add(row.id);

            const title = typeof row.title === 'string' ? row.title : 'Desain baru';
            const storagePath =
              typeof row.storage_path === 'string' ? row.storage_path : undefined;
            const previewPath =
              typeof row.preview_path === 'string' ? row.preview_path : undefined;
            const record: DesignRecord = {
              id: row.id,
              title,
              catalogNumber:
                typeof row.catalog_number === 'number' ? row.catalog_number : undefined,
              fileName: typeof row.file_name === 'string' ? row.file_name : title,
              svgContent: '',
              previewUrl: previewPath
                ? client.storage.from(SUPABASE_BUCKET).getPublicUrl(previewPath).data.publicUrl
                : undefined,
              previewFallbackUrl: storagePath
                ? client.storage.from(SUPABASE_BUCKET).getPublicUrl(storagePath).data.publicUrl
                : undefined,
              storagePath,
              colorCount: typeof row.color_count === 'number' ? row.color_count : 1,
              aspectRatio: typeof row.aspect_ratio === 'number' ? row.aspect_ratio : 1,
              palette: Array.isArray(row.palette) ? (row.palette as string[]) : [],
              createdAt:
                typeof row.created_at === 'string' ? row.created_at : new Date().toISOString(),
            };

            setNewDesigns((current) =>
              current.some((design) => design.id === record.id) ? current : [...current, record],
            );
            setDesigns((current) =>
              current.some((design) => design.id === record.id) ? current : [record, ...current],
            );
            setCatalogDesignCount((count) => count + 1);
            showNewDesignBrowserNotification(record);
          },
        )
        .subscribe();
      channel = created as unknown as { unsubscribe: () => Promise<unknown> };
      if (cancelled) void channel.unsubscribe();
    })();

    return () => {
      cancelled = true;
      if (channel) void channel.unsubscribe();
    };
  }, [showNewDesignBrowserNotification]);

  // Ask for browser-notification permission after the first user interaction
  // (browsers reject permission prompts that are not user-activated).
  useEffect(() => {
    if (!('Notification' in window) || Notification.permission !== 'default') return;
    const ask = () => {
      void Notification.requestPermission().catch(() => undefined);
    };
    window.addEventListener('pointerdown', ask, { once: true });
    return () => window.removeEventListener('pointerdown', ask);
  }, []);

  // Handle clicks on browser notifications routed through the service worker.
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; url?: string } | undefined;
      if (data?.type !== 'pecah-warna:notification-click') return;
      notificationClickRef.current?.(data.url ?? '');
    };
    navigator.serviceWorker?.addEventListener('message', onMessage);
    return () => navigator.serviceWorker?.removeEventListener('message', onMessage);
  }, []);

  // Assigned in an effect (after handleSelectDesign/handleSelectStep are
  // defined below) so the service-worker listener above stays lint-clean.
  useEffect(() => {
    notificationClickRef.current = (url: string) => {
      const designId = url ? getDesignIdFromUrl(url) : null;
      const target =
        (designId ? newDesigns.find((design) => design.id === designId) : undefined) ??
        newDesigns[newDesigns.length - 1];
      if (target) {
        setNewDesigns([]);
        void handleSelectDesign(target);
      } else {
        handleSelectStep('gallery');
      }
    };
  });

  const handleBatchPdfDownloadReady = useCallback((handler: (() => void) | null) => {
    batchPdfDownloadRef.current = handler;
    setCanDownloadBatchPdf(Boolean(handler));
  }, []);

  const resetBatchWorkflow = useCallback(() => {
    setBatchPdfDesigns(null);
    setBatchSelectedDesigns([]);
    setIsBatchSelectionMode(false);
    setCanDownloadBatchPdf(false);
    batchPdfDownloadRef.current = null;
  }, []);

  const resetDesignWorkflow = useCallback(() => {
    setIsDirectUpload(false);
    setSelectedDesign(null);
    setOriginalLayers([]);
    setLayers([]);
    setHasUnsavedColorChanges(false);
    setIsSavingColorChanges(false);
    setHasProcessed(false);
    setIsProcessing(false);
    setSkipAutomaticWhiteUnderbase(false);
  }, [setLayers, setOriginalLayers]);

  useEffect(() => {
    const currentState =
      window.history.state && typeof window.history.state === 'object'
        ? window.history.state
        : {};
    window.history.replaceState({ ...currentState, [APP_HISTORY_KEY]: 'gallery' }, '');

    const handlePopState = (event: PopStateEvent) => {
      const nextStep = isAppStep(event.state?.[APP_HISTORY_KEY])
        ? event.state[APP_HISTORY_KEY]
        : 'gallery';
      setShowDownloadHistory(false);
      if (nextStep === 'gallery') {
        resetBatchWorkflow();
        resetDesignWorkflow();
      }
      setStep(nextStep);
      scrollToTop('instant');
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [resetBatchWorkflow, resetDesignWorkflow]);

  const handleSelectStep = (nextStep: AppStep) => {
    setShowDownloadHistory(false);
    if (nextStep === 'gallery') {
      resetBatchWorkflow();
      resetDesignWorkflow();
    }
    if (nextStep === step) return;
    window.history.pushState(
      { ...window.history.state, [APP_HISTORY_KEY]: nextStep },
      '',
    );
    setStep(nextStep);
  };

  const handleOpenBatchPage = () => {
    if (batchPdfDesigns) handleSelectStep('batch');
  };

  const fetchGalleryPage = useCallback(async (
    offset: number,
    search: string,
    filter: DesignCatalogFilter,
  ) => {
    const page = await fetchDesignPage(offset, search, filter);
    if (filter === 'all' && !search.trim()) {
      setCatalogDesignCount(page.total);
    }
    return page;
  }, []);
  const appendGalleryDesigns = useCallback((nextDesigns: DesignRecord[]) => {
    setDesigns((current) => [...current, ...nextDesigns]);
  }, []);
  const prefetchDesignTools = useCallback(() => {
    void Promise.allSettled([
      import('./components/ConfigureView'),
      import('./lib/svgProcessor'),
    ]);
  }, []);
  const prefetchPdfExport = useCallback(() => {
    void Promise.allSettled([import('./components/PdfExportModal')]);
  }, []);
  const prefetchUploadModal = useCallback(() => {
    void Promise.allSettled([import('./components/UploadModal')]);
  }, []);

  useEffect(() => {
    try {
      window.localStorage.removeItem('pecah-warna-anonymous-visitor');
    } catch (error) {
      console.warn('Gagal menghapus ID anonim browser yang sudah tidak digunakan.', error);
    }
  }, []);

  // Load initial auth session; GalleryView loads only the current metadata page.
  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        const session = await getAuthSession();
        if (!active) return;
        setAuth(session);
      } catch (err) {
        if (!active) return;
        showToast(err instanceof Error ? err.message : 'Gagal memuat sesi Admin.', 'error');
      }
    };
    void init();
    return () => {
      active = false;
    };
  }, [showToast]);

  const handleSelectDesign = async (
    design: DesignRecord,
    directUpload = false,
    directProcessing?: {
      viewBox: { x: number; y: number; width: number; height: number };
      layers: ColorLayer[];
      parsed: ParsedDesignSvgDocument;
    },
  ) => {
    setLoadingDesignId(directUpload ? 'direct-upload' : design.id);
    try {
      const [svgProcessor] = await Promise.all([
        import('./lib/svgProcessor'),
        import('./components/ConfigureView'),
      ]);
      const loadedDesign = directUpload
        ? design
        : await import('./lib/designStore').then(({ fetchDesignSvg }) => fetchDesignSvg(design));
      const parsed = directProcessing?.parsed ??
        svgProcessor.parseDesignSvgDocument(loadedDesign.svgContent);
      const { viewBox: sourceViewBox, layers: sourceLayers } =
        directProcessing ?? svgProcessor.separateSvgColorsFromDocument(parsed);
      const primitiveCount = sourceLayers.reduce(
        (total, layer) => total + layer.primitives.length,
        0,
      );
      const geometryLength = sourceLayers.reduce(
        (total, layer) =>
          total +
          layer.primitives.reduce(
            (layerTotal, primitive) =>
              layerTotal +
              (primitive.attributes.d?.length ?? 0) +
              (primitive.attributes.points?.length ?? 0),
            0,
          ),
        0,
      );
      const viewBox = directUpload
        ? sourceViewBox
        : svgProcessor.getSvgArtworkBoundsFromElement(parsed.svg, sourceViewBox);
      const skipAutomaticWhiteUnderbase =
        directUpload && (primitiveCount > 40 || geometryLength > 100_000);
      const whiteUnderbaseDisabled = directUpload
        ? skipAutomaticWhiteUnderbase
        : parsed.whiteUnderbaseDisabled;
      const extracted = sourceLayers.map((layer) =>
        !parsed.whiteUnderbaseDisabled &&
        sourceLayers.length > 1 &&
        isWhiteColor(layer.color)
          ? {
              ...layer,
              kind: 'white-underbase' as const,
              name: 'BLOK',
              color: WHITE_UNDERBASE_COLOR,
              contourMm: layer.contourMm ?? -0.3,
            }
          : layer,
      );
      const ratio = viewBox.width / viewBox.height;
      const defaultW = 20;
      const defaultH = Number((defaultW / ratio).toFixed(2));
      // Restore a browser-local autosaved draft for this design, if any.
      const draft = directUpload ? null : loadConfigDraft(loadedDesign.id);
      const draftLayers =
        draft && draft.layers.length > 0
          ? normalizeWhiteUnderbaseLayers(draft.layers)
          : null;
      setSelectedDesign(loadedDesign);
      setIsDirectUpload(directUpload);
      setSvgViewBox(viewBox);
      setDesignWidthCm(draft?.widthCm ?? defaultW);
      setDesignHeightCm(draft?.heightCm ?? defaultH);
      setLockRatio(draft?.lockRatio ?? true);
      setShirtBgColor(draft?.shirtBgColor ?? '#FFFFFF');
      setCrossConfig(
        draft?.crossConfig ?? {
          ...createDefaultCrossConfig(),
          ...(extracted.filter((layer) => layer.kind !== 'white-underbase').length === 1
            ? { points: [] }
            : {}),
        },
      );
      setOriginalLayers(extracted);
      setLayers(draftLayers ?? extracted);
      setUndoStack([]);
      setRedoStack([]);
      setSkipAutomaticWhiteUnderbase(whiteUnderbaseDisabled);
      setHasUnsavedColorChanges(false);
      setHasProcessed(false);
      handleSelectStep('configure');
      scrollToTop('instant');
      if (draftLayers) {
        showToast('Konfigurasi terakhir desain ini dipulihkan dari perangkat ini.');
      }
      if (skipAutomaticWhiteUnderbase && extracted.some(
        (layer) => layer.kind === 'white-underbase' || isWhiteColor(layer.color),
      )) {
        showToast(
          'Mode langsung memprioritaskan responsivitas; layer putih gabungan tidak dibuat otomatis.',
        );
      }
    } catch (err) {
      if (directUpload) throw err;
      showToast(err instanceof Error ? err.message : 'Gagal membaca SVG.', 'error');
    } finally {
      setLoadingDesignId(null);
    }
  };

  // Deep link: open ?design=<id> once the catalog page containing it loads.
  useEffect(() => {
    const designId = pendingDeepLinkRef.current;
    if (!designId || designs.length === 0) return;
    const target = designs.find((design) => design.id === designId);
    pendingDeepLinkRef.current = null;
    window.history.replaceState(window.history.state, '', stripDesignParamFromUrl());
    if (target) {
      void handleSelectDesign(target);
    } else {
      showToast('Desain dari tautan tidak ditemukan di halaman katalog ini.', 'error');
    }
    // handleSelectDesign is stable enough for this one-shot effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [designs, showToast]);

  const handleDirectFile = async (file: File) => {
    setLoadingDesignId('direct-upload');
    try {
      await new Promise<void>((resolve) => {
        let isResolved = false;
        const finish = () => {
          if (isResolved) return;
          isResolved = true;
          window.clearTimeout(fallbackTimer);
          resolve();
        };
        const fallbackTimer = window.setTimeout(finish, 100);
        window.requestAnimationFrame(finish);
      });
      const { sanitizeSvg, parseDesignSvgDocument, separateSvgColorsFromDocument } =
        await import('./lib/svgProcessor');
      const svgContent = sanitizeSvg(await file.text());
      const parsed = parseDesignSvgDocument(svgContent);
      const processed = separateSvgColorsFromDocument(parsed);
      if (processed.layers.length === 0) {
        throw new Error('Tidak ditemukan warna solid (fill/stroke) pada SVG.');
      }
      const design: DesignRecord = {
        id: `direct-${crypto.randomUUID()}`,
        title: file.name.replace(/\.svg$/i, ''),
        fileName: file.name,
        svgContent,
        colorCount: processed.layers.length,
        aspectRatio: processed.viewBox.width / processed.viewBox.height,
        palette: processed.layers.map((layer) => layer.color).slice(0, 12),
        createdAt: new Date().toISOString(),
      };
      await handleSelectDesign(design, true, { ...processed, parsed });
    } catch (error) {
      setLoadingDesignId(null);
      throw error;
    }
  };

  const handleChangeSize = (nextW: number, nextH: number) => {
    scheduleUndoSnapshot();
    setDesignWidthCm(nextW);
    setDesignHeightCm(nextH);
    const defaultWhiteContourMm = getDefaultWhiteUnderbaseContourMm(nextW);
    const updateWhiteUnderbaseContour = (current: ColorLayer[]) =>
      current.map((layer) =>
        layer.kind === 'white-underbase' || layer.name.trim().toUpperCase() === 'BLOK'
          ? { ...layer, contourMm: defaultWhiteContourMm }
          : layer,
      );
    setLayers(updateWhiteUnderbaseContour);
    setOriginalLayers(updateWhiteUnderbaseContour);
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

  const handleProcess = async () => {
    if (!selectedDesign) return;
    if (layers.length === 0) {
      showToast('Tidak ada warna solid di dalam SVG ini.', 'error');
      return;
    }
    setIsProcessing(true);
    try {
      const reviewLayers = normalizeWhiteUnderbaseLayers(layers);
      const whiteLayerIndex = reviewLayers.findIndex(
        (layer) => layer.kind === 'white-underbase' || isWhiteColor(layer.color),
      );
      if (
        !skipAutomaticWhiteUnderbase &&
        reviewLayers.length > 1 &&
        whiteLayerIndex >= 0
      ) {
        const { buildWhiteUnderbaseLayer } = await import('./lib/svgProcessor');
        const existingWhiteLayer = reviewLayers[whiteLayerIndex];
        const generatedWhiteLayer = await buildWhiteUnderbaseLayer(
          reviewLayers,
          svgViewBox,
          designWidthCm,
          designHeightCm,
        );
        reviewLayers[whiteLayerIndex] = {
          ...generatedWhiteLayer,
          id: existingWhiteLayer.id,
          kind: 'white-underbase',
          name: existingWhiteLayer.name,
          color: WHITE_UNDERBASE_COLOR,
          visible: existingWhiteLayer.visible,
          contourMm: existingWhiteLayer.contourMm,
        };
      }
      const defaultWhiteContourMm = getDefaultWhiteUnderbaseContourMm(designWidthCm);
      const processedLayers = reviewLayers.map((layer) =>
        (layer.kind === 'white-underbase' || isWhiteColor(layer.color)) &&
        layer.contourMm === undefined
          ? { ...layer, contourMm: defaultWhiteContourMm }
          : layer,
      );
      setLayers(processedLayers);
      setHasProcessed(true);
      handleSelectStep('review');
      scrollToTop();
      showToast(`Berhasil memecah ${reviewLayers.length} warna solid.`, 'success');
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : 'Gagal menyiapkan layer putih gabungan.',
        'error',
      );
    } finally {
      setIsProcessing(false);
    }
  };

  const handleMergeSelected = async (ids: string[]) => {
    try {
      scheduleUndoSnapshot();
      const { mergeColorLayersWithKnockout } = await import('./lib/svgProcessor');
      const next = await mergeColorLayersWithKnockout(
        layers,
        ids,
        svgViewBox,
        designWidthCm,
        designHeightCm,
      );
      handlePersistableLayerChange(next);
      showToast(`${ids.length} warna berhasil digabung.`, 'success');
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : 'Gagal menggabungkan warna.',
        'error',
      );
    }
  };

  const handleResetLayers = () => {
    scheduleUndoSnapshot();
    setLayers(normalizeWhiteUnderbaseLayers(originalLayers));
    setHasUnsavedColorChanges(false);
    showToast('Warna dikembalikan ke SVG asli dan semua cross dihapus.');
  };

  const handlePersistableLayerChange = (nextLayers: ColorLayer[]) => {
    scheduleUndoSnapshot();
    setLayers(normalizeWhiteUnderbaseLayers(nextLayers));
    if (auth.isAdmin && !isDirectUpload) setHasUnsavedColorChanges(true);
  };

  const handleDeleteLayers = (_deletedLayers: ColorLayer[], nextLayers: ColorLayer[]) => {
    scheduleUndoSnapshot();
    setLayers(normalizeWhiteUnderbaseLayers(nextLayers));
    if (auth.isAdmin && !isDirectUpload) setHasUnsavedColorChanges(true);
  };

  const handleSaveColorChanges = async () => {
    if (!selectedDesign || isDirectUpload || !auth.isAdmin || !hasUnsavedColorChanges) return;
    setIsSavingColorChanges(true);
    try {
      const [{ saveDesignSvg }, { serializeColorLayersToSvg }] = await Promise.all([
        import('./lib/designStore'),
        import('./lib/svgProcessor'),
      ]);
      const normalizedLayers = normalizeWhiteUnderbaseLayers(layers);
      const svgContent = serializeColorLayersToSvg(normalizedLayers, svgViewBox);
      const result = await saveDesignSvg(selectedDesign, svgContent);
      setSelectedDesign(result.record);
      setDesigns((current) =>
        current.map((design) =>
          design.id === result.record.id ? result.record : design,
        ),
      );
      setOriginalLayers(normalizedLayers);
      setHasUnsavedColorChanges(false);
      clearConfigDraft(selectedDesign.id);
      setGalleryRefreshKey((key) => key + 1);
      showToast(
        result.warning ?? 'Perubahan bagian warna tersimpan ke galeri.',
        result.warning ? 'default' : 'success',
      );
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : 'Gagal menyimpan perubahan warna.',
        'error',
      );
    } finally {
      setIsSavingColorChanges(false);
    }
  };

  const handleAdminLogin = async (email: string, password: string) => {
    const { signInAdmin } = await import('./lib/designStore');
    const session = await signInAdmin(email, password);
    setAuth(session);
    showToast('Mode Admin aktif.', 'success');
  };

  const handleAdminLogout = async () => {
    const { signOutAdmin } = await import('./lib/designStore');
    const session = await signOutAdmin();
    setAuth(session);
    showToast('Berhasil keluar dari Mode Admin.');
  };

  const handleAdminPasswordUpdate = async (password: string) => {
    const { updateAdminPassword } = await import('./lib/designStore');
    await updateAdminPassword(password);
    showToast('Password Admin berhasil diperbarui.', 'success');
  };

  const handleUpload = async (
    title: string,
    fileName: string,
    svgContent: string,
    meta: ParsedSvgMeta,
  ) => {
    const { recordDesignUploadForReport, uploadDesignSvg } = await import('./lib/designStore');
    const created = await uploadDesignSvg(title, fileName, svgContent, meta);
    setDesigns((prev) => [created, ...prev]);
    setCatalogDesignCount((count) => count + 1);
    try {
      recordDesignUploadForReport(created);
    } catch (err) {
      showToast(
        `"${getDesignDisplayName(created)}" berhasil masuk katalog, tetapi gagal dicatat untuk laporan: ${
          err instanceof Error ? err.message : 'penyimpanan laporan gagal.'
        }`,
        'error',
      );
      return;
    }
    showToast(
      created.previewError
        ? `"${getDesignDisplayName(created)}" tersimpan, tetapi pratinjau gagal dibuat: ${created.previewError}`
        : `"${getDesignDisplayName(created)}" berhasil ditambahkan ke galeri.`,
      created.previewError ? 'default' : 'success',
    );
  };

  const handleReplaceDesign = async (record: DesignRecord, file: File) => {
    try {
      if (!file.name.toLowerCase().endsWith('.svg') && file.type !== 'image/svg+xml') {
        throw new Error('Pilih file SVG untuk mengunggah revisi.');
      }
      if (file.size > 5 * 1024 * 1024) {
        throw new Error('Ukuran file revisi tidak boleh melebihi 5 MB.');
      }

      const [{ sanitizeSvg, analyzeSvgMetadata }, { saveDesignSvg }] = await Promise.all([
        import('./lib/svgProcessor'),
        import('./lib/designStore'),
      ]);
      const svgContent = sanitizeSvg(await file.text());
      const metadata = analyzeSvgMetadata(svgContent);
      if (metadata.colors.length === 0) {
        throw new Error('SVG revisi tidak memiliki warna solid yang bisa dipisahkan.');
      }

      const { record: updated, warning } = await saveDesignSvg(record, svgContent);
      setDesigns((current) =>
        current.map((design) => (design.id === updated.id ? updated : design)),
      );
      setSelectedDesign((current) =>
        current?.id === updated.id ? updated : current,
      );
      setGalleryRefreshKey((key) => key + 1);
      showToast(
        warning ?? `"${getDesignDisplayName(record)}" berhasil diperbarui dengan revisi baru.`,
        warning ? 'default' : 'success',
      );
    } catch (error) {
      showToast(
        error instanceof Error ? error.message : 'Gagal mengunggah revisi desain.',
        'error',
      );
    }
  };

  const handleDelete = async (record: DesignRecord) => {
    try {
      const { deleteDesign } = await import('./lib/designStore');
      await deleteDesign(record);
      clearConfigDraft(record.id);
      setDesigns((prev) => prev.filter((d) => d.id !== record.id));
      setCatalogDesignCount((count) => Math.max(0, count - 1));
      setGalleryRefreshKey((key) => key + 1);
      if (selectedDesign?.id === record.id) {
        setSelectedDesign(null);
        setHasProcessed(false);
        handleSelectStep('gallery');
      }
      showToast(`"${getDesignDisplayName(record)}" dihapus dari galeri.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menghapus desain.', 'error');
    }
  };

  const handleDuplicateDesign = async (record: DesignRecord) => {
    try {
      const [{ fetchDesignSvg, uploadDesignSvg, recordDesignUploadForReport }, { analyzeSvgMetadata }] =
        await Promise.all([
          import('./lib/designStore'),
          import('./lib/svgProcessor'),
        ]);
      const loaded = await fetchDesignSvg(record);
      const meta = analyzeSvgMetadata(loaded.svgContent);
      const baseName = getDesignDisplayName(record);
      const created = await uploadDesignSvg(
        `${baseName} (Salinan)`,
        `${baseName}-salinan.svg`,
        loaded.svgContent,
        meta,
      );
      setDesigns((prev) => [created, ...prev]);
      setCatalogDesignCount((count) => count + 1);
      try {
        recordDesignUploadForReport(created);
      } catch {
        // Reporting is best-effort; the duplicate itself already succeeded.
      }
      setGalleryRefreshKey((key) => key + 1);
      showToast(`Salinan "${baseName}" ditambahkan ke galeri.`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyalin desain.', 'error');
    }
  };

  const handleResetSamples = async () => {
    const { resetDemoSamples } = await import('./lib/designStore');
    const fresh = await resetDemoSamples();
    setDesigns(fresh);
    setCatalogDesignCount(fresh.length);
    setFilteredDesignCount(fresh.length);
    setGalleryRefreshKey((key) => key + 1);
    showToast('Contoh SVG bawaan dipulihkan.', 'success');
  };

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">Lewati ke konten utama</a>
      <PwaInstallPrompt />
      <Header
        currentStep={step === 'batch' ? 'gallery' : step}
        hasSelectedDesign={Boolean(selectedDesign)}
        hasProcessed={hasProcessed}
        isBatchPdf={step === 'batch'}
        canDownloadBatchPdf={canDownloadBatchPdf}
        navigationDisabled={isBatchSelectionMode}
        onSelectStep={handleSelectStep}
        onDownloadBatchPdf={() => batchPdfDownloadRef.current?.()}
      />

      <div className={`app-workspace app-workspace--${step}`}>
        <aside className="workflow-sidebar" aria-label="Menu ruang kerja">
          <button
            type="button"
            className="sidebar-brand"
            aria-label="PecahWarna — Galeri desain"
            disabled={isBatchSelectionMode}
            onClick={() => handleSelectStep('gallery')}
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
            canOpenBatch={Boolean(batchPdfDesigns)}
            navigationDisabled={isBatchSelectionMode}
            onSelectStep={handleSelectStep}
            onSelectBatch={handleOpenBatchPage}
            onOpenAdmin={() => setShowAdminModal(true)}
            onOpenPdf={() => setShowPdfModal(true)}
          />
          <div className="sidebar-watermark" aria-hidden="true">
            <img
              src={`${import.meta.env.BASE_URL}assets/pecahwarna-header-logo.png`}
              alt=""
            />
          </div>
        </aside>

        <main
          id="main-content"
          className={`main-container ${step === 'review' && isDirectUpload ? 'main-container--object-editor' : ''}`}
          tabIndex={-1}
        >
          {showDownloadHistory ? (
            <Suspense fallback={<div className="admin-downloads-state" role="status">Memuat riwayat unduhan…</div>}>
              <AdminDownloadsView onBack={() => setShowDownloadHistory(false)} />
            </Suspense>
          ) : (
            <>
          {step === 'gallery' && (
            <GalleryView
              designs={designs}
              totalDesigns={filteredDesignCount}
              loading={loadingDesigns}
              loadingDesignId={loadingDesignId}
              auth={auth}
              refreshKey={galleryRefreshKey}
              onFetchPage={fetchGalleryPage}
              onReplaceDesigns={setDesigns}
              onAppendDesigns={appendGalleryDesigns}
              onTotalChange={setFilteredDesignCount}
              onLoadingChange={setLoadingDesigns}
              onSelectDesign={handleSelectDesign}
              onOpenDirectProcessing={() => setShowDirectSvgUploadModal(true)}
              isDirectProcessing={loadingDesignId === 'direct-upload'}
              isBatchSelectionMode={isBatchSelectionMode}
              onBatchSelectionModeChange={setIsBatchSelectionMode}
              selectedBatchDesigns={batchSelectedDesigns}
              onBatchSelectionChange={setBatchSelectedDesigns}
              onOpenBatchPdf={(selected) => {
                setIsBatchSelectionMode(false);
                setBatchSelectedDesigns(selected);
                setBatchPdfDesigns(selected);
                handleSelectStep('batch');
                scrollToTop('instant');
              }}
              onPrefetchDesign={prefetchDesignTools}
              onPrefetchUpload={prefetchUploadModal}
              onOpenUpload={() => setShowUploadModal(true)}
              onReplaceDesign={handleReplaceDesign}
              onDeleteDesign={handleDelete}
              onDuplicateDesign={handleDuplicateDesign}
              onResetSamples={handleResetSamples}
            />
          )}
  
          {step === 'configure' && selectedDesign && (
            <Suspense fallback={
              <div className="workflow-loading" role="status">
                <LoadingAnimation />
                <span>Menyusun area pengaturan…</span>
              </div>
            }>
              <ConfigureView
              key={selectedDesign.id}
              viewBox={svgViewBox}
              designWidthCm={designWidthCm}
              designHeightCm={designHeightCm}
              lockRatio={lockRatio}
              isSingleColorDesign={
                originalLayers.filter((layer) => layer.kind !== 'white-underbase').length === 1
              }
              crossConfig={crossConfig}
              layers={layers}
              isAdmin={auth.isAdmin && !isDirectUpload}
              hasUnsavedColorChanges={hasUnsavedColorChanges}
              isSavingColorChanges={isSavingColorChanges}
              shirtBgColor={shirtBgColor}
              onChangeSize={handleChangeSize}
              onToggleLockRatio={() => setLockRatio((v) => !v)}
              onChangeCrossConfig={(next) => {
                scheduleUndoSnapshot();
                setCrossConfig(next);
              }}
              onChangeLayers={setLayers}
              onPersistableLayerChange={handlePersistableLayerChange}
              onDeleteLayers={handleDeleteLayers}
              onMergeSelected={handleMergeSelected}
              onResetLayers={handleResetLayers}
              onSaveColorChanges={() => void handleSaveColorChanges()}
              onChangeShirtBg={(color) => {
                scheduleUndoSnapshot();
                setShirtBgColor(color);
              }}
              canUndo={undoStack.length > 0}
              canRedo={redoStack.length > 0}
              onUndo={handleUndo}
              onRedo={handleRedo}
              onProcess={handleProcess}
              isProcessing={isProcessing}
              />
            </Suspense>
          )}
  
          {step === 'review' && selectedDesign && (
            <Suspense fallback={
              <div className="workflow-loading" role="status">
                <LoadingAnimation />
                <span>Menyiapkan pratinjau desain…</span>
              </div>
            }>
              <ReviewView
              design={selectedDesign}
              viewBox={svgViewBox}
              designWidthCm={designWidthCm}
              designHeightCm={designHeightCm}
              crossConfig={crossConfig}
              isSingleColorDesign={
                originalLayers.filter((layer) => layer.kind !== 'white-underbase').length === 1
              }
              shirtBgColor={shirtBgColor}
              sourceLayers={restoreWhiteUnderbaseColorReference(originalLayers)}
              layers={layers}
              enableObjectEditing={isDirectUpload}
              onChangeLayers={setLayers}
              onBackToConfigure={() => handleSelectStep('configure')}
              onOpenPdfModal={() => setShowPdfModal(true)}
              onPrefetchPdfModal={prefetchPdfExport}
              canUndo={undoStack.length > 0}
              canRedo={redoStack.length > 0}
              onUndo={handleUndo}
              onRedo={handleRedo}
              />
            </Suspense>
          )}
          {step === 'batch' && batchPdfDesigns && (
            <Suspense fallback={
              <div className="workflow-loading" role="status">
                <LoadingAnimation />
                <span>Menyiapkan PDF massal…</span>
              </div>
            }>
              <BatchPdfExportView
                designs={batchPdfDesigns}
                onDownloadReady={handleBatchPdfDownloadReady}
                onExported={(fileName, exportedDesigns) => {
                  showToast(`PDF hitam-putih massal "${fileName}" berhasil diunduh.`, 'success');
                  void import('./lib/designStore')
                    .then(({ recordAnonymousDownload }) =>
                      Promise.all(exportedDesigns.map((design) => recordAnonymousDownload(design))),
                    )
                    .catch((err: unknown) => {
                      showToast(
                        err instanceof Error
                          ? `PDF berhasil diunduh, tetapi gagal mencatat unduhannya: ${err.message}`
                          : 'PDF berhasil diunduh, tetapi gagal mencatat unduhannya.',
                        'error',
                      );
                    });
                  resetBatchWorkflow();
                  handleSelectStep('gallery');
                }}
              />
            </Suspense>
          )}
            </>
          )}
        </main>
      </div>

      <WorkflowNavigation
        mobile
        currentStep={step}
        canConfigure={Boolean(selectedDesign)}
        canReview={hasProcessed}
        canExport={Boolean(selectedDesign && hasProcessed)}
        canOpenBatch={Boolean(batchPdfDesigns)}
        navigationDisabled={isBatchSelectionMode}
        onSelectStep={handleSelectStep}
        onSelectBatch={handleOpenBatchPage}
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
          onOpenDownloads={() => {
            setShowAdminModal(false);
            setShowDownloadHistory(true);
          }}
          onGeneratePreviews={async (onProgress) => {
            const { backfillDesignPreviews } = await import('./lib/designStore');
            const result = await backfillDesignPreviews(onProgress);
            setGalleryRefreshKey((key) => key + 1);
            return result;
          }}
        />
      )}

      {showUploadModal && (
        <Suspense fallback={
          <div className="modal-backdrop">
            <div className="workflow-loading workflow-loading--modal" role="status">
              <LoadingAnimation small />
              <span>Menyiapkan formulir upload…</span>
            </div>
          </div>
        }>
          <UploadModal
            nextDesignNumber={Math.max(
              catalogDesignCount,
              ...designs.map((design) => {
                const match = /^GMBR(\d+)$/i.exec(design.title.trim());
                return match ? Number(match[1]) : 0;
              }),
            ) + 1}
            onClose={() => {
              setShowUploadModal(false);
              setGalleryRefreshKey((key) => key + 1);
            }}
            onUpload={handleUpload}
          />
        </Suspense>
      )}

      {showDirectSvgUploadModal && (
        <DirectSvgUploadModal
          onClose={() => setShowDirectSvgUploadModal(false)}
          onSelectFile={handleDirectFile}
        />
      )}

      {showPdfModal && selectedDesign && (
        <Suspense fallback={
          <div className="modal-backdrop">
            <div className="workflow-loading workflow-loading--modal" role="status">
              <LoadingAnimation small />
              <span>Menyiapkan pengaturan PDF…</span>
            </div>
          </div>
        }>
          <PdfExportModal
            sourceLayers={restoreWhiteUnderbaseColorReference(originalLayers)}
            layers={layers.filter((layer) => layer.visible)}
            viewBox={svgViewBox}
            designWidthCm={designWidthCm}
            designHeightCm={designHeightCm}
            crossConfig={crossConfig}
            shirtBgColor={shirtBgColor}
            fileName={`${getDesignDisplayName(selectedDesign)}.svg`}
            onClose={() => setShowPdfModal(false)}
            onExported={(name) => {
              showToast(`PDF vektor "${name}" berhasil diunduh.`, 'success');
              if (!isDirectUpload && selectedDesign.storagePath) {
                void import('./lib/designStore')
                  .then(({ recordAnonymousDownload }) => recordAnonymousDownload(selectedDesign))
                  .catch((err: unknown) => {
                    showToast(
                      err instanceof Error
                        ? `PDF berhasil diunduh, tetapi gagal mencatatnya: ${err.message}`
                        : 'PDF berhasil diunduh, tetapi gagal mencatatnya.',
                      'error',
                    );
                  });
              }
              handleSelectStep('gallery');
            }}
          />
        </Suspense>
      )}

      {toast && (
        <div className={`toast ${toast.tone}`} role="status" aria-live="polite">
          {toast.tone === 'success' && <CheckCircle2 size={16} />}
          {toast.tone === 'error' && <AlertCircle size={16} />}
          <span>{toast.message}</span>
        </div>
      )}

      <NewDesignNotification
        newDesigns={newDesigns}
        onOpenDesign={(design) => void handleSelectDesign(design)}
        onDismiss={dismissNewDesigns}
      />
    </div>
  );
}

export default App;
