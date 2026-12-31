import type {
  AuthSessionState,
  DesignCatalogFilter,
  DesignRecord,
  ParsedSvgMeta,
} from '../types';
import {
  adminEmailRestriction,
  isSupabaseConfigured,
  supabase,
  SUPABASE_BUCKET,
  SUPABASE_TABLE,
} from './supabase';
import { mapWithConcurrency } from './async';

const DB_NAME = 'pecah-warna-local-db';
const DB_STORE = 'designs';
const DEMO_ADMIN_KEY = 'pecah-warna-demo-admin';
const DOWNLOAD_EVENTS_TABLE = 'download_events';
const PENDING_REPORT_UPLOADS_KEY = 'pecah-warna-pending-report-uploads';
const UPLOAD_REPORT_BATCH_GAP_MS = 30 * 60 * 1000;
export const DESIGN_PAGE_SIZE = 25;
const DESIGN_PAGE_CACHE_TTL_MS = 60_000;
const DESIGN_PAGE_CACHE_LIMIT = 40;
const DESIGN_SVG_CACHE_LIMIT = 40;

const designPageCache = new Map<string, { expiresAt: number; page: DesignPage }>();
const designSvgCache = new Map<string, string>();

function invalidateDesignCaches(): void {
  designPageCache.clear();
  designSvgCache.clear();
}

function getCachedSvg(record: DesignRecord): string | undefined {
  const key = record.storagePath || record.id;
  const content = designSvgCache.get(key);
  if (content !== undefined) {
    designSvgCache.delete(key);
    designSvgCache.set(key, content);
  }
  return content;
}

function cacheSvg(record: DesignRecord, content: string): void {
  const key = record.storagePath || record.id;
  designSvgCache.delete(key);
  designSvgCache.set(key, content);
  if (designSvgCache.size > DESIGN_SVG_CACHE_LIMIT) {
    const oldestKey = designSvgCache.keys().next().value;
    if (oldestKey !== undefined) designSvgCache.delete(oldestKey);
  }
}

export interface DesignPage {
  designs: DesignRecord[];
  total: number;
}

export interface PreviewBackfillProgress {
  completed: number;
  total: number;
  failed: number;
}

export interface PreviewBackfillResult {
  generated: number;
  failed: string[];
  skipped: number;
}

export interface DownloadEvent {
  id: number;
  design_id: string | null;
  design_title: string;
  file_name: string;
  created_at: string;
  source: 'admin' | 'public' | null;
  preview_url: string | null;
  catalog_title: string | null;
  catalog_created_at: string | null;
}

export interface LatestUploadedDesign {
  id: string;
  title: string;
  catalogNumber?: number;
  created_at: string;
  preview_url: string;
  download_count: number;
}

type PendingUploadReportDesign = Omit<LatestUploadedDesign, 'download_count'>;

export function selectLatestUploadReportBatch<T extends { created_at: string }>(
  designs: T[],
): T[] {
  const sortedDesigns = [...designs].sort(
    (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at),
  );
  const latestTimestamp = Date.parse(sortedDesigns[0]?.created_at ?? '');
  if (!Number.isFinite(latestTimestamp)) {
    if (sortedDesigns.length > 0) {
      throw new Error('Waktu unggahan desain tidak valid untuk laporan.');
    }
    return [];
  }

  const latestBatch: T[] = [];
  let previousTimestamp = latestTimestamp;
  for (const design of sortedDesigns) {
    const timestamp = Date.parse(design.created_at);
    if (!Number.isFinite(timestamp)) {
      throw new Error('Waktu unggahan desain tidak valid untuk laporan.');
    }
    if (previousTimestamp - timestamp > UPLOAD_REPORT_BATCH_GAP_MS) break;
    latestBatch.push(design);
    previousTimestamp = timestamp;
  }
  return latestBatch;
}

function getPendingReportUploadIds(): string[] {
  const stored = localStorage.getItem(PENDING_REPORT_UPLOADS_KEY);
  if (!stored) return [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(stored);
  } catch {
    throw new Error('Daftar unggahan laporan rusak. Hapus data situs lalu coba kembali.');
  }
  if (!Array.isArray(parsed) || !parsed.every((id) => typeof id === 'string')) {
    throw new Error('Format daftar unggahan laporan tidak valid.');
  }
  return [...new Set(parsed)];
}

export function recordDesignUploadForReport(design: DesignRecord): void {
  const ids = getPendingReportUploadIds();
  if (!ids.includes(design.id)) {
    ids.push(design.id);
    localStorage.setItem(PENDING_REPORT_UPLOADS_KEY, JSON.stringify(ids));
  }
}

export async function fetchPendingUploadReportDesigns(): Promise<LatestUploadedDesign[]> {
  const ids = getPendingReportUploadIds();
  if (!supabase) {
    throw new Error('Laporan unggahan hanya tersedia saat terhubung ke Supabase.');
  }
  const client = supabase;
  let rows: Array<{
    id?: unknown;
    title?: unknown;
    catalog_number?: unknown;
    created_at?: unknown;
    storage_path?: unknown;
    preview_path?: unknown;
  }> = [];

  if (ids.length > 0) {
    const { data, error } = await client
      .from(SUPABASE_TABLE)
      .select('id, title, catalog_number, created_at, storage_path, preview_path')
      .in('id', ids);
    if (error) {
      throw new Error(`Gagal memuat unggahan baru untuk laporan: ${error.message}`);
    }
    rows = data ?? [];
  } else {
    let offset = 0;
    let previousTimestamp: number | null = null;
    let hasMore = true;
    while (hasMore) {
      const { data, error } = await client
        .from(SUPABASE_TABLE)
        .select('id, title, catalog_number, created_at, storage_path, preview_path')
        .order('created_at', { ascending: false })
        .range(offset, offset + 99);
      if (error) {
        throw new Error(`Gagal memuat unggahan terbaru untuk laporan: ${error.message}`);
      }

      const page = data ?? [];
      for (const design of page) {
        if (typeof design.created_at !== 'string') {
          throw new Error('Waktu unggahan desain tidak valid untuk laporan.');
        }
        const timestamp = Date.parse(design.created_at);
        if (!Number.isFinite(timestamp)) {
          throw new Error('Waktu unggahan desain tidak valid untuk laporan.');
        }
        if (
          previousTimestamp !== null &&
          previousTimestamp - timestamp > UPLOAD_REPORT_BATCH_GAP_MS
        ) {
          hasMore = false;
          break;
        }
        rows.push(design);
        previousTimestamp = timestamp;
      }
      if (page.length < 100) hasMore = false;
      offset += page.length;
    }
  }

  const byId = new Map(rows.flatMap((design) =>
    typeof design.id === 'string' ? [[design.id, design] as const] : [],
  ));
  const candidateRows = ids.length > 0
    ? ids.flatMap((id) => {
      const design = byId.get(id);
      return design ? [design] : [];
    })
    : rows;
  const reportDesigns = candidateRows.flatMap((design): PendingUploadReportDesign[] => {
    if (
      typeof design.id !== 'string' ||
      typeof design.title !== 'string' ||
      typeof design.created_at !== 'string' ||
      typeof design.storage_path !== 'string'
    ) {
      return [];
    }

    const previewPath = typeof design.preview_path === 'string'
      ? design.preview_path
      : design.storage_path;
    return [{
      id: design.id,
      title: design.title,
      ...(typeof design.catalog_number === 'number'
        ? { catalogNumber: design.catalog_number }
        : {}),
      created_at: design.created_at,
      preview_url: client.storage.from(SUPABASE_BUCKET).getPublicUrl(previewPath).data.publicUrl,
    }];
  });

  const foundIds = new Set(reportDesigns.map((design) => design.id));
  if (ids.some((id) => !foundIds.has(id))) {
    localStorage.setItem(
      PENDING_REPORT_UPLOADS_KEY,
      JSON.stringify(ids.filter((id) => foundIds.has(id))),
    );
  }

  const latestBatch = ids.length > 0
    ? selectLatestUploadReportBatch(reportDesigns)
    : reportDesigns;
  return mapWithConcurrency(latestBatch, 4, async (design) => {
    const { count, error: countError } = await client
      .from(DOWNLOAD_EVENTS_TABLE)
      .select('id', { count: 'exact', head: true })
      .eq('design_id', design.id)
      .eq('source', 'public');
    if (countError) {
      throw new Error(`Gagal menghitung unduhan "${design.title}": ${countError.message}`);
    }
    return { ...design, download_count: count ?? 0 };
  });
}

export function markUploadReportDownloaded(designIds: string[]): void {
  const downloadedIds = new Set(designIds);
  const remainingIds = getPendingReportUploadIds().filter((id) => !downloadedIds.has(id));
  localStorage.setItem(PENDING_REPORT_UPLOADS_KEY, JSON.stringify(remainingIds));
}

function openLocalDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 3);
    req.onupgradeneeded = (event) => {
      const db = req.result;
      const store = db.objectStoreNames.contains(DB_STORE)
        ? req.transaction?.objectStore(DB_STORE)
        : db.createObjectStore(DB_STORE, { keyPath: 'id' });
      if (store && !store.indexNames.contains('title')) {
        store.createIndex('title', 'title', { unique: false });
      }
      if (store && !store.indexNames.contains('createdAt')) {
        store.createIndex('createdAt', 'createdAt', { unique: false });
      }
      if (store && !store.indexNames.contains('colorCount')) {
        store.createIndex('colorCount', 'colorCount', { unique: false });
      }
      if (store && event.oldVersion < 3) {
        const recordsRequest = store.getAll();
        recordsRequest.onsuccess = () => {
          const records = recordsRequest.result as DesignRecord[];
          const occupied = new Set(
            records
              .map((record) => record.catalogNumber)
              .filter((number): number is number => typeof number === 'number' && Number.isInteger(number) && number > 0),
          );
          const unnumbered = records
            .filter((record) => !Number.isInteger(record.catalogNumber) || (record.catalogNumber ?? 0) < 1)
            .sort(
              (a, b) =>
                Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.id.localeCompare(b.id),
            );
          let candidate = 1;
          for (const record of unnumbered) {
            while (occupied.has(candidate)) candidate += 1;
            store.put({ ...record, catalogNumber: candidate });
            occupied.add(candidate);
            candidate += 1;
          }
        };
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function seedLocalSamplesIfNeeded(): Promise<void> {
  const db = await openLocalDb();
  const count = await new Promise<number>((resolve, reject) => {
    const tx = db.transaction(DB_STORE, 'readonly');
    const req = tx.objectStore(DB_STORE).count();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  if (count > 0) return;

  const [{ SAMPLE_DESIGNS }, { analyzeSvgMetadata, sanitizeSvg }] = await Promise.all([
    import('./sampleDesigns'),
    import('./svgProcessor'),
  ]);
  const tx = db.transaction(DB_STORE, 'readwrite');
  const store = tx.objectStore(DB_STORE);
  const now = Date.now();
  SAMPLE_DESIGNS.forEach((sample, idx) => {
    const sanitized = sanitizeSvg(sample.svgContent);
    const meta = analyzeSvgMetadata(sanitized);
    const record: DesignRecord = {
      id: sample.id,
      title: sample.title,
      catalogNumber: SAMPLE_DESIGNS.length - idx,
      fileName: sample.fileName,
      svgContent: sanitized,
      colorCount: meta.colors.length,
      aspectRatio: meta.aspectRatio,
      palette: meta.colors.slice(0, 8),
      createdAt: new Date(now - idx * 60000).toISOString(),
      isSample: true,
    };
    store.put(record);
  });

  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getAuthSession(): Promise<AuthSessionState> {
  if (isSupabaseConfigured && supabase) {
    const { data } = await supabase.auth.getSession();
    const user = data.session?.user;
    const email = user?.email ?? null;
    const emailAllowed = !adminEmailRestriction || email?.toLowerCase() === adminEmailRestriction;
    return {
      isConfigured: true,
      isAdmin: Boolean(user && emailAllowed),
      email,
      mode: 'supabase',
    };
  }

  const isDemoAdmin = localStorage.getItem(DEMO_ADMIN_KEY) === 'true';
  return {
    isConfigured: false,
    isAdmin: isDemoAdmin,
    email: isDemoAdmin ? 'admin-demo@lokal' : null,
    mode: 'demo',
  };
}

export async function signInAdmin(email: string, password: string): Promise<AuthSessionState> {
  if (isSupabaseConfigured && supabase) {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      throw new Error(error.message || 'Login gagal. Periksa email & password.');
    }
    const userEmail = data.user?.email ?? null;
    if (adminEmailRestriction && userEmail?.toLowerCase() !== adminEmailRestriction) {
      await supabase.auth.signOut();
      throw new Error('Akun ini tidak memiliki hak akses admin.');
    }
    return {
      isConfigured: true,
      isAdmin: true,
      email: userEmail,
      mode: 'supabase',
    };
  }

  // Local demo mode allows testing admin upload & delete before Supabase keys are added
  localStorage.setItem(DEMO_ADMIN_KEY, 'true');
  return {
    isConfigured: false,
    isAdmin: true,
    email: email.trim() || 'admin-demo@lokal',
    mode: 'demo',
  };
}

export async function signOutAdmin(): Promise<AuthSessionState> {
  if (isSupabaseConfigured && supabase) {
    await supabase.auth.signOut();
    return { isConfigured: true, isAdmin: false, email: null, mode: 'supabase' };
  }
  localStorage.removeItem(DEMO_ADMIN_KEY);
  return { isConfigured: false, isAdmin: false, email: null, mode: 'demo' };
}

export async function updateAdminPassword(password: string): Promise<void> {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('Ubah password hanya tersedia saat terhubung ke Supabase.');
  }

  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) {
    throw new Error(`Gagal memeriksa sesi Admin: ${sessionError.message}`);
  }

  const email = sessionData.session?.user.email?.toLowerCase();
  if (!email || (adminEmailRestriction && email !== adminEmailRestriction)) {
    throw new Error('Sesi Admin tidak valid. Silakan masuk kembali.');
  }

  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    throw new Error(`Gagal mengubah password: ${error.message}`);
  }
}

export async function fetchAllDesigns(): Promise<DesignRecord[]> {
  if (isSupabaseConfigured && supabase) {
    const client = supabase;
    const { data, error } = await client
      .from(SUPABASE_TABLE)
      .select('id, title, catalog_number, file_name, storage_path, preview_path, color_count, aspect_ratio, palette, created_at')
      .order('created_at', { ascending: false });

    if (error) {
      if (error.message.includes('catalog_number')) {
        throw new Error(
          'Penomoran katalog belum disiapkan di Supabase. Jalankan supabase/catalog_performance.sql, lalu muat ulang halaman.',
        );
      }
      throw new Error(`Gagal memuat galeri Supabase: ${error.message}`);
    }

    return (data ?? []).map((row) => {
      const { data: originalUrl } = client.storage
        .from(SUPABASE_BUCKET)
        .getPublicUrl(row.storage_path);
      const previewPath = row.preview_path as string | null;
      const { data: previewUrl } = previewPath
        ? client.storage.from(SUPABASE_BUCKET).getPublicUrl(previewPath)
        : { data: { publicUrl: originalUrl.publicUrl } };
      return {
        id: row.id as string,
        title: row.title as string,
        catalogNumber: row.catalog_number as number,
        fileName: row.file_name as string,
        storagePath: row.storage_path as string,
        previewUrl: previewUrl.publicUrl,
        previewFallbackUrl: originalUrl.publicUrl,
        svgContent: '',
        colorCount: (row.color_count as number) ?? 0,
        aspectRatio: Number(row.aspect_ratio) || 1,
        palette: (row.palette as string[]) ?? [],
        createdAt: row.created_at as string,
      } satisfies DesignRecord;
    });
  }

  await seedLocalSamplesIfNeeded();
  const db = await openLocalDb();
  const list = await new Promise<DesignRecord[]>((resolve, reject) => {
    const tx = db.transaction(DB_STORE, 'readonly');
    const req = tx.objectStore(DB_STORE).getAll();
    req.onsuccess = () => resolve(req.result as DesignRecord[]);
    req.onerror = () => reject(req.error);
  });
  return list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

async function fetchLocalDesignPage(
  offset: number,
  search: string,
  filter: DesignCatalogFilter,
): Promise<DesignPage> {
  await seedLocalSamplesIfNeeded();
  const db = await openLocalDb();
  const normalizedSearch = search.trim().toLocaleLowerCase();

  const records = await new Promise<DesignRecord[]>((resolve, reject) => {
    const tx = db.transaction(DB_STORE, 'readonly');
    const store = tx.objectStore(DB_STORE);
    const request = normalizedSearch
      ? store.openCursor()
      : filter === 'black-and-white'
        ? store.index('colorCount').openCursor(IDBKeyRange.only(1))
        : filter === 'color'
          ? store.index('colorCount').openCursor(IDBKeyRange.lowerBound(2))
          : store.openCursor();
    const matches: DesignRecord[] = [];

    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) {
        resolve(matches);
        return;
      }
      const design = cursor.value as DesignRecord;
      const matchesSearch =
        !normalizedSearch ||
        String(design.catalogNumber ?? '').padStart(4, '0').includes(normalizedSearch) ||
        design.title.toLocaleLowerCase().includes(normalizedSearch) ||
        design.fileName.toLocaleLowerCase().includes(normalizedSearch);
      const matchesColor =
        filter === 'black-and-white'
          ? design.colorCount === 1
          : filter === 'color'
            ? design.colorCount > 1
            : true;
      if (matchesSearch && matchesColor) matches.push(design);
      cursor.continue();
    };
    request.onerror = () => reject(request.error);
  });

  if (filter === 'newest') {
    records.sort(
      (a, b) =>
        Date.parse(b.createdAt) - Date.parse(a.createdAt) ||
        (b.catalogNumber ?? 0) - (a.catalogNumber ?? 0),
    );
  } else {
    records.sort((a, b) => (a.catalogNumber ?? Number.MAX_SAFE_INTEGER) - (b.catalogNumber ?? Number.MAX_SAFE_INTEGER));
  }

  return {
    total: records.length,
    designs: records.slice(offset, offset + DESIGN_PAGE_SIZE),
  };
}

export async function fetchDesignPage(
  offset: number,
  search: string,
  filter: DesignCatalogFilter,
): Promise<DesignPage> {
  const cacheKey = JSON.stringify([offset, search.trim(), filter]);
  const cached = designPageCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) return cached.page;
  if (cached) designPageCache.delete(cacheKey);

  let page: DesignPage;
  if (isSupabaseConfigured && supabase) {
    const client = supabase;
    const { data, error } = await client.rpc('fetch_design_page', {
      p_offset: offset,
      p_limit: DESIGN_PAGE_SIZE,
      p_search: search,
      p_filter: filter,
    });

    if (error) {
      if (error.message.includes('Could not find the function public.fetch_design_page')) {
        throw new Error(
          'Fungsi katalog belum disiapkan di Supabase. Jalankan supabase/catalog_performance.sql, lalu muat ulang halaman.',
        );
      }
      if (error.message.includes('preview_path')) {
        throw new Error(
          'Kolom pratinjau belum disiapkan di Supabase. Jalankan supabase/catalog_performance.sql, lalu muat ulang halaman.',
        );
      }
      if (error.message.includes('catalog_number')) {
        throw new Error(
          'Penomoran katalog belum disiapkan di Supabase. Jalankan supabase/catalog_performance.sql, lalu muat ulang halaman.',
        );
      }
      throw new Error(`Gagal memuat halaman galeri: ${error.message}`);
    }

    const responsePage = data as {
      total?: unknown;
      designs?: unknown;
    } | null;
    if (
      !responsePage ||
      typeof responsePage.total !== 'number' ||
      !Array.isArray(responsePage.designs)
    ) {
      throw new Error('Respons halaman galeri dari Supabase tidak valid.');
    }

    const rows = responsePage.designs as Array<{
      id: string;
      title: string;
      catalog_number: number;
      file_name: string;
      storage_path: string;
      preview_path: string | null;
      color_count: number;
      aspect_ratio: number;
      palette: string[];
      created_at: string;
    }>;
    page = {
      total: responsePage.total,
      designs: rows.map((row) => {
        const { data: originalUrl } = client.storage
          .from(SUPABASE_BUCKET)
          .getPublicUrl(row.storage_path);
        const { data: previewUrl } = row.preview_path
          ? client.storage.from(SUPABASE_BUCKET).getPublicUrl(row.preview_path)
          : { data: { publicUrl: originalUrl.publicUrl } };
        return {
          id: row.id,
          title: row.title,
          catalogNumber: row.catalog_number,
          fileName: row.file_name,
          storagePath: row.storage_path,
          previewUrl: previewUrl.publicUrl,
          previewFallbackUrl: row.preview_path ? originalUrl.publicUrl : undefined,
          svgContent: '',
          colorCount: row.color_count ?? 0,
          aspectRatio: Number(row.aspect_ratio) || 1,
          palette: row.palette ?? [],
          createdAt: row.created_at,
        };
      }),
    };
  } else {
    page = await fetchLocalDesignPage(offset, search, filter);
  }

  designPageCache.set(cacheKey, {
    expiresAt: Date.now() + DESIGN_PAGE_CACHE_TTL_MS,
    page,
  });
  if (designPageCache.size > DESIGN_PAGE_CACHE_LIMIT) {
    const oldestKey = designPageCache.keys().next().value;
    if (oldestKey !== undefined) designPageCache.delete(oldestKey);
  }
  return page;
}

export async function fetchDesignSvg(record: DesignRecord): Promise<DesignRecord> {
  if (record.svgContent) return record;
  const cached = getCachedSvg(record);
  if (cached !== undefined) return { ...record, svgContent: cached };
  if (!record.storagePath || !supabase) {
    throw new Error(`Isi file SVG "${record.fileName}" tidak tersedia.`);
  }

  const { data: publicUrl } = supabase.storage
    .from(SUPABASE_BUCKET)
    .getPublicUrl(record.storagePath);
  const response = await fetch(publicUrl.publicUrl);
  if (!response.ok) {
    const responseBody = await response.text();
    const isMissingObject =
      response.status === 404 ||
      /no such key|not_found|object not found/i.test(responseBody);
    if (isMissingObject) {
      throw new Error(
        `File SVG "${record.fileName}" tidak ditemukan di penyimpanan katalog. Minta admin mengunggah ulang atau mengganti desain.`,
      );
    }
    throw new Error(
      `Gagal mengambil file SVG "${record.fileName}" (HTTP ${response.status}). Periksa koneksi atau izin akses penyimpanan.`,
    );
  }

  const { sanitizeSvg } = await import('./svgProcessor');
  const svgContent = sanitizeSvg(await response.text());
  cacheSvg(record, svgContent);
  return { ...record, svgContent };
}

export async function saveDesignSvg(
  record: DesignRecord,
  svgContent: string,
): Promise<{ record: DesignRecord; warning?: string }> {
  if (isSupabaseConfigured && supabase) {
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    if (sessionError) {
      throw new Error(`Gagal memeriksa sesi Admin: ${sessionError.message}`);
    }
    const email = sessionData.session?.user.email?.toLowerCase();
    if (!email || (adminEmailRestriction && email !== adminEmailRestriction)) {
      throw new Error('Sesi Admin tidak valid. Silakan masuk kembali.');
    }
    if (!record.storagePath) {
      throw new Error('Lokasi file desain di Supabase tidak tersedia.');
    }

    const [{ analyzeSvgMetadata, sanitizeSvg }, { createSvgPreview, getPreviewStoragePath }] =
      await Promise.all([import('./svgProcessor'), import('./svgPreview')]);
    const sanitizedSvg = sanitizeSvg(svgContent);
    const meta = analyzeSvgMetadata(sanitizedSvg);
    if (meta.colors.length === 0) {
      throw new Error('Tidak dapat menyimpan desain tanpa bagian warna.');
    }

    const client = supabase;
    const revisionPath = record.storagePath.replace(
      /\.svg$/i,
      `-edit-${Date.now()}-${crypto.randomUUID()}.svg`,
    );
    const previewPath = getPreviewStoragePath(revisionPath);
    const svgBlob = new Blob([sanitizedSvg], { type: 'image/svg+xml' });
    const { error: svgUploadError } = await client.storage
      .from(SUPABASE_BUCKET)
      .upload(revisionPath, svgBlob, {
        contentType: 'image/svg+xml',
        cacheControl: '31536000',
        upsert: false,
      });
    if (svgUploadError) {
      throw new Error(`Gagal menyimpan SVG ke Storage: ${svgUploadError.message}`);
    }

    let previewUploaded = false;
    let warning: string | undefined;
    try {
      const previewBlob = await createSvgPreview(sanitizedSvg, meta.aspectRatio);
      const { error: previewUploadError } = await client.storage
        .from(SUPABASE_BUCKET)
        .upload(previewPath, previewBlob, {
          contentType: previewBlob.type,
          cacheControl: '31536000',
          upsert: false,
        });
      if (previewUploadError) {
        throw new Error(previewUploadError.message);
      }
      previewUploaded = true;
    } catch (previewError) {
      warning = `SVG tersimpan, tetapi pratinjau gagal diperbarui: ${
        previewError instanceof Error ? previewError.message : 'Kesalahan tidak diketahui.'
      }`;
    }

    const { data: updated, error: updateError } = await client
      .from(SUPABASE_TABLE)
      .update({
        storage_path: revisionPath,
        preview_path: previewUploaded ? previewPath : null,
        color_count: meta.colors.length,
        aspect_ratio: Number(meta.aspectRatio.toFixed(4)),
        palette: meta.colors.slice(0, 12),
      })
      .eq('id', record.id)
      .select('id')
      .maybeSingle();

    if (updateError || !updated) {
      const paths = previewUploaded ? [revisionPath, previewPath] : [revisionPath];
      const { error: cleanupError } = await client.storage.from(SUPABASE_BUCKET).remove(paths);
      const cleanupMessage = cleanupError
        ? ` File versi baru gagal dibersihkan: ${cleanupError.message}`
        : '';
      throw new Error(
        `Gagal memperbarui desain di galeri: ${updateError?.message ?? 'desain tidak ditemukan'}.${cleanupMessage}`,
      );
    }

    const oldPaths = [record.storagePath, getPreviewStoragePath(record.storagePath)];
    const { error: oldFilesError } = await client.storage
      .from(SUPABASE_BUCKET)
      .remove(oldPaths);
    if (oldFilesError) {
      warning = [warning, `File versi lama belum terhapus: ${oldFilesError.message}`]
        .filter(Boolean)
        .join(' ');
    }

    const updatedRecord = {
      ...record,
      svgContent: sanitizedSvg,
      storagePath: revisionPath,
      previewUrl: previewUploaded
        ? client.storage.from(SUPABASE_BUCKET).getPublicUrl(previewPath).data.publicUrl
        : undefined,
      previewFallbackUrl: client.storage.from(SUPABASE_BUCKET)
        .getPublicUrl(revisionPath).data.publicUrl,
      colorCount: meta.colors.length,
      aspectRatio: meta.aspectRatio,
      palette: meta.colors.slice(0, 12),
    };
    invalidateDesignCaches();
    cacheSvg(updatedRecord, sanitizedSvg);
    return {
      record: updatedRecord,
      warning,
    };
  }

  if (localStorage.getItem(DEMO_ADMIN_KEY) !== 'true') {
    throw new Error('Sesi Admin tidak valid. Silakan masuk kembali.');
  }
  const { analyzeSvgMetadata, sanitizeSvg } = await import('./svgProcessor');
  const sanitizedSvg = sanitizeSvg(svgContent);
  const meta = analyzeSvgMetadata(sanitizedSvg);
  if (meta.colors.length === 0) {
    throw new Error('Tidak dapat menyimpan desain tanpa bagian warna.');
  }
  const updatedRecord: DesignRecord = {
    ...record,
    svgContent: sanitizedSvg,
    previewUrl: undefined,
    previewFallbackUrl: undefined,
    previewError: undefined,
    colorCount: meta.colors.length,
    aspectRatio: meta.aspectRatio,
    palette: meta.colors.slice(0, 12),
  };
  const db = await openLocalDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(DB_STORE, 'readwrite');
    tx.objectStore(DB_STORE).put(updatedRecord);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });

  invalidateDesignCaches();
  cacheSvg(updatedRecord, sanitizedSvg);
  return { record: updatedRecord };
}

export async function backfillDesignPreviews(
  onProgress: (progress: PreviewBackfillProgress) => void,
): Promise<PreviewBackfillResult> {
  if (!supabase) {
    throw new Error('Pembuatan pratinjau massal memerlukan koneksi Supabase.');
  }

  const client = supabase;
  const [{ createSvgPreview, getPreviewStoragePath }, { sanitizeSvg }] = await Promise.all([
    import('./svgPreview'),
    import('./svgProcessor'),
  ]);
  const batchSize = 100;
  const missing: Array<{
    id: string;
    title: string;
    file_name: string;
    storage_path: string;
    aspect_ratio: number;
  }> = [];

  for (let offset = 0; ; offset += batchSize) {
    const { data, error } = await client
      .from(SUPABASE_TABLE)
      .select('id, title, file_name, storage_path, aspect_ratio')
      .is('preview_path', null)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(offset, offset + batchSize - 1);

    if (error) {
      if (error.message.includes('preview_path')) {
        throw new Error(
          'Kolom pratinjau belum disiapkan di Supabase. Jalankan supabase/catalog_performance.sql, lalu muat ulang halaman.',
        );
      }
      throw new Error(`Gagal mencari desain tanpa pratinjau: ${error.message}`);
    }

    const rows = data ?? [];
    missing.push(...rows.map((row) => ({
      id: row.id as string,
      title: row.title as string,
      file_name: row.file_name as string,
      storage_path: row.storage_path as string,
      aspect_ratio: Number(row.aspect_ratio) || 1,
    })));
    if (rows.length < batchSize) break;
  }

  const failed: string[] = [];
  let generated = 0;
  let completed = 0;
  onProgress({ completed, total: missing.length, failed: failed.length });

  let nextIndex = 0;
  const workerCount = Math.min(4, missing.length);
  const workers = Array.from({ length: workerCount }, async () => {
    while (nextIndex < missing.length) {
      const design = missing[nextIndex++];
      const previewPath = getPreviewStoragePath(design.storage_path);
      try {
        const sourceUrl = client.storage.from(SUPABASE_BUCKET).getPublicUrl(design.storage_path).data.publicUrl;
        const response = await fetch(sourceUrl);
        if (!response.ok) {
          throw new Error(`Gagal mengunduh SVG sumber (HTTP ${response.status}).`);
        }

        const sanitizedSvg = sanitizeSvg(await response.text());
        const previewBlob = await createSvgPreview(sanitizedSvg, design.aspect_ratio);
        const { error: uploadError } = await client.storage
          .from(SUPABASE_BUCKET)
          .upload(previewPath, previewBlob, {
            contentType: previewBlob.type,
            upsert: true,
          });
        if (uploadError) {
          throw new Error(`Upload pratinjau gagal: ${uploadError.message}`);
        }

        const { data: updatedDesign, error: updateError } = await client
          .from(SUPABASE_TABLE)
          .update({ preview_path: previewPath })
          .eq('id', design.id)
          .is('preview_path', null)
          .select('id')
          .maybeSingle();

        if (updateError) {
          throw new Error(`Gagal memperbarui metadata: ${updateError.message}`);
        }

        if (updatedDesign) generated += 1;
      } catch (err) {
        failed.push(`${design.file_name}: ${err instanceof Error ? err.message : 'Kesalahan tidak diketahui.'}`);
      }

      completed += 1;
      onProgress({ completed, total: missing.length, failed: failed.length });
    }
  });
  await Promise.all(workers);
  if (generated > 0) invalidateDesignCaches();

  return {
    generated,
    failed,
    skipped: missing.length - generated - failed.length,
  };
}

export async function recordAnonymousDownload(record: DesignRecord): Promise<void> {
  if (!supabase || !record.storagePath) {
    throw new Error('Pencatatan unduhan memerlukan desain yang tersimpan di Supabase.');
  }

  const { error } = await supabase.rpc('record_anonymous_download', {
    p_design_id: record.id,
  });
  if (error) {
    throw new Error(`Gagal mencatat unduhan: ${error.message}`);
  }
}

export async function fetchDownloadEvents(): Promise<{
  total: number;
  events: DownloadEvent[];
}> {
  if (!supabase) {
    throw new Error('Riwayat unduhan hanya tersedia saat terhubung ke Supabase.');
  }
  const client = supabase;

  const { data, error, count } = await client
    .from(DOWNLOAD_EVENTS_TABLE)
    .select('id, design_id, design_title, file_name, created_at, source', { count: 'exact' })
    .order('created_at', { ascending: false })
    .limit(100);

  if (error) {
    throw new Error(`Gagal memuat riwayat unduhan: ${error.message}`);
  }

  const designIds = [...new Set(
    (data ?? [])
      .map((row) => row.design_id)
      .filter((id): id is string => typeof id === 'string'),
  )];
  const catalogDesignById = new Map<
    string,
    { title: string; createdAt: string; previewUrl: string }
  >();

  if (designIds.length > 0) {
    const { data: designs, error: designsError } = await client
      .from(SUPABASE_TABLE)
      .select('id, title, created_at, storage_path, preview_path')
      .in('id', designIds);

    if (designsError) {
      throw new Error(`Gagal memuat pratinjau desain: ${designsError.message}`);
    }

    for (const design of designs ?? []) {
      if (
        typeof design.id === 'string' &&
        typeof design.title === 'string' &&
        typeof design.created_at === 'string' &&
        typeof design.storage_path === 'string'
      ) {
        const previewPath = typeof design.preview_path === 'string'
          ? design.preview_path
          : design.storage_path;
        catalogDesignById.set(
          design.id,
          {
            title: design.title,
            createdAt: design.created_at,
            previewUrl: client.storage.from(SUPABASE_BUCKET).getPublicUrl(previewPath).data.publicUrl,
          },
        );
      }
    }
  }

  const events = (data ?? []).map((row) => {
    const designId = typeof row.design_id === 'string' ? row.design_id : null;
    const catalogDesign = designId ? catalogDesignById.get(designId) : undefined;
    return {
      id: row.id as number,
      design_id: designId,
      design_title: row.design_title as string,
      file_name: row.file_name as string,
      created_at: row.created_at as string,
      source: row.source === 'admin' || row.source === 'public' ? row.source : null,
      preview_url: catalogDesign?.previewUrl ?? null,
      catalog_title: catalogDesign?.title ?? null,
      catalog_created_at: catalogDesign?.createdAt ?? null,
    };
  });

  return { total: count ?? 0, events };
}

export async function uploadDesignSvg(
  title: string,
  fileName: string,
  sanitizedSvg: string,
  meta: ParsedSvgMeta,
): Promise<DesignRecord> {
  if (meta.colors.length === 0) {
    throw new Error('SVG tidak memiliki warna solid (fill/stroke) yang bisa dipisahkan.');
  }

  const cleanTitle = title.trim() || fileName.replace(/\.svg$/i, '');

  if (isSupabaseConfigured && supabase) {
    const client = supabase;
    const { createSvgPreview, getPreviewStoragePath } = await import('./svgPreview');
    const safeSlug = fileName
      .replace(/\.svg$/i, '')
      .replace(/[^a-zA-Z0-9-_]+/g, '-')
      .toLowerCase();
    const storagePath = `traces/${Date.now()}-${safeSlug || 'design'}.svg`;
    const previewStoragePath = getPreviewStoragePath(storagePath);
    const svgBlob = new Blob([sanitizedSvg], { type: 'image/svg+xml' });

    const { error: uploadErr } = await client.storage
      .from(SUPABASE_BUCKET)
      .upload(storagePath, svgBlob, {
        contentType: 'image/svg+xml',
        cacheControl: '31536000',
        upsert: false,
      });

    if (uploadErr) {
      throw new Error(`Upload ke Storage gagal: ${uploadErr.message}`);
    }

    let previewError: string | undefined;
    let previewUploaded = false;
    try {
      const previewBlob = await createSvgPreview(sanitizedSvg, meta.aspectRatio);
      const { error: previewUploadError } = await client.storage
        .from(SUPABASE_BUCKET)
        .upload(previewStoragePath, previewBlob, {
          contentType: previewBlob.type,
          cacheControl: '31536000',
          upsert: false,
        });

      if (previewUploadError) {
        throw new Error(previewUploadError.message);
      }
      previewUploaded = true;
    } catch (err) {
      previewError = err instanceof Error ? err.message : 'Kesalahan tidak diketahui.';
    }

    const { data, error: insertErr } = await client
      .from(SUPABASE_TABLE)
      .insert({
        title: cleanTitle,
        file_name: fileName,
        storage_path: storagePath,
        preview_path: previewUploaded ? previewStoragePath : null,
        color_count: meta.colors.length,
        aspect_ratio: Number(meta.aspectRatio.toFixed(4)),
        palette: meta.colors.slice(0, 12),
      })
      .select('id, title, catalog_number, file_name, storage_path, preview_path, color_count, aspect_ratio, palette, created_at')
      .single();

    if (insertErr || !data) {
      const pathsToRemove = previewUploaded
        ? [storagePath, previewStoragePath]
        : [storagePath];
      const { error: cleanupError } = await client.storage.from(SUPABASE_BUCKET).remove(pathsToRemove);
      const cleanupDetail = cleanupError ? ` File sementara gagal dibersihkan: ${cleanupError.message}` : '';
      if (insertErr?.message.includes('catalog_number')) {
        throw new Error(
          `Penomoran katalog belum disiapkan di Supabase. Jalankan supabase/catalog_performance.sql, lalu muat ulang halaman.${cleanupDetail}`,
        );
      }
      throw new Error(`Simpan metadata gagal: ${insertErr?.message ?? 'Unknown error'}.${cleanupDetail}`);
    }

    const record: DesignRecord = {
      id: data.id as string,
      title: data.title as string,
      catalogNumber: data.catalog_number as number,
      fileName: data.file_name as string,
      storagePath: data.storage_path as string,
      previewUrl: previewUploaded
        ? client.storage.from(SUPABASE_BUCKET).getPublicUrl(previewStoragePath).data.publicUrl
        : undefined,
      previewFallbackUrl: client.storage.from(SUPABASE_BUCKET).getPublicUrl(storagePath).data.publicUrl,
      previewError,
      svgContent: sanitizedSvg,
      colorCount: data.color_count as number,
      aspectRatio: Number(data.aspect_ratio) || meta.aspectRatio,
      palette: (data.palette as string[]) ?? meta.colors.slice(0, 12),
      createdAt: data.created_at as string,
    };
    invalidateDesignCaches();
    cacheSvg(record, sanitizedSvg);
    return record;
  }

  const db = await openLocalDb();
  let record: DesignRecord | undefined;
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(DB_STORE, 'readwrite');
    const store = tx.objectStore(DB_STORE);
    const request = store.getAll();
    request.onsuccess = () => {
      const occupied = new Set(
        (request.result as DesignRecord[])
          .map((design) => design.catalogNumber)
          .filter((number): number is number => typeof number === 'number' && Number.isInteger(number) && number > 0),
      );
      let catalogNumber = 1;
      while (occupied.has(catalogNumber)) catalogNumber += 1;
      record = {
        id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: cleanTitle,
        catalogNumber,
        fileName,
        svgContent: sanitizedSvg,
        colorCount: meta.colors.length,
        aspectRatio: meta.aspectRatio,
        palette: meta.colors.slice(0, 12),
        createdAt: new Date().toISOString(),
      };
      store.put(record);
    };
    request.onerror = () => reject(request.error);
    tx.oncomplete = () => {
      if (!record) {
        reject(new Error('Nomor katalog gagal ditetapkan untuk desain baru.'));
        return;
      }
      resolve();
    };
    tx.onerror = () => reject(tx.error);
  });

  if (!record) {
    throw new Error('Nomor katalog gagal ditetapkan untuk desain baru.');
  }

  invalidateDesignCaches();
  cacheSvg(record, sanitizedSvg);
  return record;
}

export async function deleteDesign(record: DesignRecord): Promise<void> {
  if (isSupabaseConfigured && supabase) {
    if (record.storagePath) {
      const { getPreviewStoragePath } = await import('./svgPreview');
      const { error: storageErr } = await supabase.storage
        .from(SUPABASE_BUCKET)
        .remove([record.storagePath, getPreviewStoragePath(record.storagePath)]);
      if (storageErr) {
        throw new Error(`Gagal menghapus file SVG di Storage: ${storageErr.message}`);
      }
    }
    const { error: dbErr } = await supabase
      .from(SUPABASE_TABLE)
      .delete()
      .eq('id', record.id);
    if (dbErr) {
      throw new Error(`Gagal menghapus data desain: ${dbErr.message}`);
    }
    invalidateDesignCaches();
    return;
  }

  const db = await openLocalDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(DB_STORE, 'readwrite');
    tx.objectStore(DB_STORE).delete(record.id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  invalidateDesignCaches();
}

export async function resetDemoSamples(): Promise<DesignRecord[]> {
  if (isSupabaseConfigured) return fetchAllDesigns();
  const db = await openLocalDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(DB_STORE, 'readwrite');
    tx.objectStore(DB_STORE).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  invalidateDesignCaches();
  return fetchAllDesigns();
}
