import { describe, expect, it } from 'vitest';
import type { BatchPdfDesign, PdfLayoutSummary } from './pdfExporter';
import type { ColorLayer, PdfExportOptions } from '../types';
import { calculateBatchPdfLayout, calculatePdfLayout } from './pdfExporter';
import { createDefaultCrossConfig } from './crossMarks';

function createLayer(id: string): ColorLayer {
  return {
    id,
    name: id,
    color: '#336699',
    originalColors: ['#336699'],
    visible: true,
    primitives: [],
  };
}

function createDesign(id: string, sourceLayers: ColorLayer[] = []): BatchPdfDesign {
  const layer = createLayer(`${id}-plate`);
  return {
    title: id,
    fileName: `${id}.svg`,
    sourceLayers,
    layers: [layer],
    viewBox: { x: 0, y: 0, width: 100, height: 60 },
    designWidthCm: 10,
    designHeightCm: 6,
  };
}

describe('PDF layout summaries', () => {
  it('accounts for artboard bounds, contour padding, reference gap, and both-mode rows', () => {
    const crossConfig = {
      ...createDefaultCrossConfig(),
      points: [
        { id: 'left', xCm: -1, yCm: 2, direction: 'left' as const },
        { id: 'right', xCm: 11, yCm: 2, direction: 'right' as const },
      ],
    };
    const options: PdfExportOptions = {
      mode: 'both',
      gapCm: 0.5,
      marginCm: 1,
      includeLabels: true,
      includeShirtBgOnColor: false,
      shirtBgColor: 'transparent',
      designWidthCm: 10,
      designHeightCm: 6,
      fileName: 'test.svg',
    };

    const withReference = calculatePdfLayout(2, crossConfig, options, 2, true);
    const withoutReference = calculatePdfLayout(2, crossConfig, options, 2, false);

    expect(withReference).toEqual<PdfLayoutSummary>({
      itemWidthCm: 13.95,
      itemHeightCm: 6.9,
      pageWidthCm: 46.36,
      pageHeightCm: 16.3,
      columns: 3,
      rows: 2,
      gapCm: 0.5,
      labelHeightCm: 0,
    });
    expect(withoutReference).toMatchObject({
      pageWidthCm: 30.41,
      columns: 2,
      rows: 2,
    });
  });

  it('returns a zero-sized summary for an empty batch', () => {
    expect(calculateBatchPdfLayout([])).toEqual({
      pageWidthCm: 0,
      pageHeightCm: 0,
      totalLayers: 0,
    });
  });

  it('reserves one reference artboard per design and title height per named row', () => {
    const designs = [createDesign('first'), createDesign('second')];
    const plain = calculateBatchPdfLayout(designs, 0.75, false);
    const named = calculateBatchPdfLayout(designs, 0.75, true);
    const withReference = calculateBatchPdfLayout(
      [createDesign('first', [createLayer('source')])],
      0.75,
      false,
    );
    const withoutReference = calculateBatchPdfLayout([createDesign('first')], 0.75, false);

    expect(plain.totalLayers).toBe(2);
    expect(named.totalLayers).toBe(plain.totalLayers);
    expect(named.pageWidthCm).toBe(plain.pageWidthCm);
    expect(named.pageHeightCm - plain.pageHeightCm).toBeCloseTo(2 * 0.65);
    // The added color-reference artboard is followed by the documented 2 cm reference gap.
    expect(withReference.pageWidthCm - withoutReference.pageWidthCm).toBeCloseTo(
      withoutReference.pageWidthCm - 1.2 + 2,
    );
  });
});
