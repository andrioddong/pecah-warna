import type { ColorLayer, CrossConfig } from '../types';

export interface DesignConfigDraft {
  designId: string;
  widthCm: number;
  heightCm: number;
  lockRatio: boolean;
  shirtBgColor: string;
  crossConfig: CrossConfig;
  layers: ColorLayer[];
  updatedAt: number;
}

const STORAGE_KEY = 'pecah-warna-config-drafts';
const MAX_DRAFTS = 12;

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

function defaultStorage(): StorageLike {
  return window.localStorage;
}

function readAll(storage: StorageLike): Record<string, DesignConfigDraft> {
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as Record<string, DesignConfigDraft>;
  } catch {
    return {};
  }
}

function writeAll(drafts: Record<string, DesignConfigDraft>, storage: StorageLike): void {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(drafts));
  } catch {
    // Drafts are a safety net only; a full/blocked storage must not break
    // the editor. Prune oldest entries and retry once.
    try {
      const entries = Object.values(drafts)
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, Math.max(1, MAX_DRAFTS - 4));
      storage.setItem(
        STORAGE_KEY,
        JSON.stringify(Object.fromEntries(entries.map((entry) => [entry.designId, entry]))),
      );
    } catch {
      // Give up silently; the in-memory editor state still works.
    }
  }
}

export function loadConfigDraft(
  designId: string,
  storage: StorageLike = defaultStorage(),
): DesignConfigDraft | null {
  const drafts = readAll(storage);
  return drafts[designId] ?? null;
}

export function saveConfigDraft(
  draft: DesignConfigDraft,
  storage: StorageLike = defaultStorage(),
): void {
  const drafts = readAll(storage);
  drafts[draft.designId] = draft;
  const entries = Object.values(drafts).sort((a, b) => b.updatedAt - a.updatedAt);
  const pruned = Object.fromEntries(
    entries.slice(0, MAX_DRAFTS).map((entry) => [entry.designId, entry]),
  );
  writeAll(pruned, storage);
}

export function clearConfigDraft(
  designId: string,
  storage: StorageLike = defaultStorage(),
): void {
  const drafts = readAll(storage);
  if (!(designId in drafts)) return;
  delete drafts[designId];
  writeAll(drafts, storage);
}

/** Serialize the editable configuration of one design session. */
export function createConfigDraft(input: {
  designId: string;
  widthCm: number;
  heightCm: number;
  lockRatio: boolean;
  shirtBgColor: string;
  crossConfig: CrossConfig;
  layers: ColorLayer[];
}): DesignConfigDraft {
  return {
    designId: input.designId,
    widthCm: input.widthCm,
    heightCm: input.heightCm,
    lockRatio: input.lockRatio,
    shirtBgColor: input.shirtBgColor,
    crossConfig: input.crossConfig,
    layers: input.layers,
    updatedAt: Date.now(),
  };
}
