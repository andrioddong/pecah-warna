import { describe, expect, it } from 'vitest';
import { createDefaultCrossConfig } from './crossMarks';
import {
  clearConfigDraft,
  createConfigDraft,
  loadConfigDraft,
  saveConfigDraft,
} from './configDraft';
import {
  buildDesignShareUrl,
  getDesignIdFromUrl,
  stripDesignParamFromUrl,
} from './deepLink';
import {
  BUILTIN_PRESETS,
  createPresetFromConfig,
  loadPresets,
  savePresets,
} from './presets';
import { buildLayerSvgMarkup } from './pngExporter';
import type { ColorLayer } from '../types';

function memoryStorage(initial: Record<string, string> = {}): Storage {
  const data = new Map(Object.entries(initial));
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (key: string) => data.get(key) ?? null,
    key: (index: number) => [...data.keys()][index] ?? null,
    removeItem: (key: string) => {
      data.delete(key);
    },
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
  } as Storage;
}

function sampleLayer(overrides: Partial<ColorLayer> = {}): ColorLayer {
  return {
    id: 'layer-1',
    name: 'Merah',
    color: '#FF0000',
    visible: true,
    kind: 'color',
    primitives: [
      {
        id: 'prim-1',
        tag: 'path',
        attributes: { d: 'M0 0H10V10H0Z', fill: '#FF0000' },
      },
    ],
    ...overrides,
  } as ColorLayer;
}

describe('presets', () => {
  it('ships builtin presets with positive dimensions', () => {
    expect(BUILTIN_PRESETS.length).toBeGreaterThanOrEqual(3);
    for (const preset of BUILTIN_PRESETS) {
      expect(preset.widthCm).toBeGreaterThan(0);
      expect(preset.heightCm).toBeGreaterThan(0);
      expect(preset.crossSizeCm).toBeGreaterThan(0);
    }
  });

  it('round-trips user presets through storage', () => {
    const storage = memoryStorage();
    const preset = createPresetFromConfig('Kaosku', {
      widthCm: 22,
      heightCm: 30,
      lockRatio: true,
      crossConfig: { ...createDefaultCrossConfig(), sizeCm: 1.2, strokeMm: 0.7 },
    });
    savePresets([preset], storage);
    const loaded = loadPresets(storage);
    expect(loaded).toHaveLength(1);
    expect(loaded[0]?.name).toBe('Kaosku');
    expect(loaded[0]?.crossSizeCm).toBeCloseTo(1.2);
  });

  it('ignores corrupt storage content', () => {
    const storage = memoryStorage({ 'pecah-warna-presets': '{not json' });
    expect(loadPresets(storage)).toEqual([]);
  });
});

describe('configDraft', () => {
  it('saves and loads a draft per design', () => {
    const storage = memoryStorage();
    const draft = createConfigDraft({
      designId: 'design-1',
      widthCm: 20,
      heightCm: 25,
      lockRatio: true,
      shirtBgColor: '#FFFFFF',
      crossConfig: createDefaultCrossConfig(),
      layers: [sampleLayer()],
    });
    saveConfigDraft(draft, storage);
    const loaded = loadConfigDraft('design-1', storage);
    expect(loaded?.widthCm).toBe(20);
    expect(loaded?.layers).toHaveLength(1);
    expect(loaded?.layers[0]?.name).toBe('Merah');
  });

  it('clears a draft when asked', () => {
    const storage = memoryStorage();
    saveConfigDraft(
      createConfigDraft({
        designId: 'design-2',
        widthCm: 10,
        heightCm: 10,
        lockRatio: false,
        shirtBgColor: '#000000',
        crossConfig: createDefaultCrossConfig(),
        layers: [],
      }),
      storage,
    );
    clearConfigDraft('design-2', storage);
    expect(loadConfigDraft('design-2', storage)).toBeNull();
  });
});

describe('deepLink', () => {
  it('reads the design id from a share url', () => {
    expect(getDesignIdFromUrl('https://example.com/pecah-warna/?design=abc-123')).toBe('abc-123');
    expect(getDesignIdFromUrl('https://example.com/pecah-warna/')).toBeNull();
  });

  it('builds and strips share urls', () => {
    const url = buildDesignShareUrl('design-9', 'https://example.com/app/');
    expect(getDesignIdFromUrl(url)).toBe('design-9');
    expect(stripDesignParamFromUrl(url)).not.toContain('design=');
  });
});

describe('pngExporter markup', () => {
  it('builds layer markup scaled into cm coordinates', () => {
    const markup = buildLayerSvgMarkup(
      sampleLayer(),
      { x: 0, y: 0, width: 100, height: 100 },
      20,
      20,
    );
    expect(markup).toContain('translate(0, 0) scale(0.2, 0.2)');
    expect(markup).toContain('M0 0H10V10H0Z');
  });
});
