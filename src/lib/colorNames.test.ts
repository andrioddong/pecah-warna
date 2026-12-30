import { describe, expect, it } from 'vitest';
import type { ColorLayer } from '../types';
import {
  getDefaultWhiteUnderbaseContourMm,
  normalizeWhiteUnderbaseLayer,
  restoreWhiteUnderbaseColorReference,
  WHITE_UNDERBASE_COLOR,
} from './colorNames';

function createLayer(overrides: Partial<ColorLayer> = {}): ColorLayer {
  return {
    id: 'layer-white',
    kind: 'white-underbase',
    name: 'BLOK',
    color: WHITE_UNDERBASE_COLOR,
    originalColors: ['#FFFFFF'],
    visible: true,
    primitives: [
      {
        id: 'primitive-white',
        tagName: 'path',
        attributes: { d: 'M0 0h1v1z', fill: '#FFFFFF' },
        paintType: 'fill',
        originalColor: '#FFFFFF',
        order: 0,
      },
    ],
    ...overrides,
  };
}

describe('white underbase defaults', () => {
  it('uses the size threshold for default contours', () => {
    expect(getDefaultWhiteUnderbaseContourMm(6)).toBe(-0.2);
    expect(getDefaultWhiteUnderbaseContourMm(9.99)).toBe(-0.2);
    expect(getDefaultWhiteUnderbaseContourMm(10)).toBe(-0.3);
    expect(getDefaultWhiteUnderbaseContourMm(20)).toBe(-0.3);
  });

  it('normalizes BLOK color without replacing its contour value', () => {
    const layer = createLayer({
      name: 'Putih',
      color: '#FFFFFF',
      contourMm: -0.2,
    });

    expect(normalizeWhiteUnderbaseLayer(layer)).toMatchObject({
      kind: 'white-underbase',
      name: 'BLOK',
      color: WHITE_UNDERBASE_COLOR,
      contourMm: -0.2,
      primitives: [
        {
          originalColor: WHITE_UNDERBASE_COLOR,
          attributes: { fill: WHITE_UNDERBASE_COLOR },
        },
      ],
    });
  });

  it('restores a source white layer only for the color reference', () => {
    const originalWhite = createLayer({
      contourMm: -0.3,
      color: WHITE_UNDERBASE_COLOR,
    });
    const generatedUnderbase = createLayer({
      id: 'generated-underbase',
      originalColors: ['#000000', '#FF0000'],
    });

    expect(restoreWhiteUnderbaseColorReference([originalWhite, generatedUnderbase]))
      .toMatchObject([
        {
          kind: undefined,
          name: 'Putih',
          color: '#FFFFFF',
          primitives: [{ originalColor: '#FFFFFF', attributes: { fill: '#FFFFFF' } }],
        },
        {
          kind: 'white-underbase',
          color: WHITE_UNDERBASE_COLOR,
        },
      ]);
    expect(originalWhite.color).toBe(WHITE_UNDERBASE_COLOR);
  });

  it('restores saved BLOK layers whose normalized source color is F0F0F0', () => {
    const savedWhiteUnderbase = createLayer({
      color: WHITE_UNDERBASE_COLOR,
      originalColors: [WHITE_UNDERBASE_COLOR],
      primitives: [
        {
          id: 'primitive-saved-white',
          tagName: 'path',
          attributes: { d: 'M0 0h1v1z', fill: WHITE_UNDERBASE_COLOR },
          paintType: 'fill',
          originalColor: WHITE_UNDERBASE_COLOR,
          order: 0,
        },
      ],
    });

    expect(restoreWhiteUnderbaseColorReference([savedWhiteUnderbase])[0]).toMatchObject({
      kind: undefined,
      name: 'Putih',
      color: '#FFFFFF',
      primitives: [
        {
          originalColor: '#FFFFFF',
          attributes: { fill: '#FFFFFF' },
        },
      ],
    });
  });
});
