import type { CrossConfig } from '../types';
import { createDefaultCrossConfig } from './crossMarks';

export interface SizeCrossPreset {
  id: string;
  name: string;
  widthCm: number;
  heightCm: number;
  lockRatio: boolean;
  crossSizeCm: number;
  crossStrokeMm: number;
}

const STORAGE_KEY = 'pecah-warna-presets';
const MAX_PRESETS = 24;

export const BUILTIN_PRESETS: SizeCrossPreset[] = [
  {
    id: 'builtin-25x35',
    name: 'Kaos dewasa 25×35',
    widthCm: 25,
    heightCm: 35,
    lockRatio: true,
    crossSizeCm: 1,
    crossStrokeMm: 0.53,
  },
  {
    id: 'builtin-20x28',
    name: 'Kaos 20×28',
    widthCm: 20,
    heightCm: 28,
    lockRatio: true,
    crossSizeCm: 1,
    crossStrokeMm: 0.53,
  },
  {
    id: 'builtin-12x16',
    name: 'Saku dada 12×16',
    widthCm: 12,
    heightCm: 16,
    lockRatio: true,
    crossSizeCm: 0.8,
    crossStrokeMm: 0.53,
  },
  {
    id: 'builtin-28x10',
    name: 'Lengan 28×10',
    widthCm: 28,
    heightCm: 10,
    lockRatio: false,
    crossSizeCm: 1,
    crossStrokeMm: 0.53,
  },
  {
    id: 'builtin-30x30',
    name: 'Kotak 30×30',
    widthCm: 30,
    heightCm: 30,
    lockRatio: true,
    crossSizeCm: 1,
    crossStrokeMm: 0.53,
  },
];

function isValidPreset(value: unknown): value is SizeCrossPreset {
  if (!value || typeof value !== 'object') return false;
  const preset = value as Partial<SizeCrossPreset>;
  return (
    typeof preset.id === 'string' &&
    typeof preset.name === 'string' &&
    Number.isFinite(preset.widthCm) &&
    Number.isFinite(preset.heightCm) &&
    typeof preset.lockRatio === 'boolean' &&
    Number.isFinite(preset.crossSizeCm) &&
    Number.isFinite(preset.crossStrokeMm)
  );
}

export function loadPresets(storage: Pick<Storage, 'getItem'> = window.localStorage): SizeCrossPreset[] {
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isValidPreset).slice(0, MAX_PRESETS);
  } catch {
    return [];
  }
}

export function savePresets(
  presets: SizeCrossPreset[],
  storage: Pick<Storage, 'setItem'> = window.localStorage,
): void {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(presets.slice(0, MAX_PRESETS)));
  } catch {
    // Storage can be unavailable (private mode, quota). Presets are a
    // convenience only, so failing to persist must never break the editor.
  }
}

export function createPresetFromConfig(
  name: string,
  config: {
    widthCm: number;
    heightCm: number;
    lockRatio: boolean;
    crossConfig: CrossConfig;
  },
): SizeCrossPreset {
  return {
    id: `preset-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name: name.trim() || 'Preset tanpa nama',
    widthCm: config.widthCm,
    heightCm: config.heightCm,
    lockRatio: config.lockRatio,
    crossSizeCm: config.crossConfig.sizeCm,
    crossStrokeMm: config.crossConfig.strokeMm,
  };
}

export function applyPresetToCrossConfig(
  crossConfig: CrossConfig,
  preset: SizeCrossPreset,
): CrossConfig {
  const base = createDefaultCrossConfig();
  return {
    ...crossConfig,
    sizeCm: preset.crossSizeCm,
    strokeMm: preset.crossStrokeMm,
    // Presets only carry size/stroke; keep the current placement mode but
    // fall back to the default preset points if the current points were
    // built for a different artboard.
    preset: crossConfig.preset === 'custom' ? 'custom' : base.preset,
  };
}
