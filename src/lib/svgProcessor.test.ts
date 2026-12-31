import { describe, expect, it } from 'vitest';
import type { ColorLayer, SvgPrimitive } from '../types';
import { svgStringToDataUrl } from './svgUtils';
import {
  renderColorLayersMarkup,
  renderLayerPrimitivesMarkup,
} from './svgProcessor';

function primitive(overrides: Partial<SvgPrimitive> = {}): SvgPrimitive {
  return {
    id: 'primitive-1',
    tagName: 'path',
    attributes: { d: 'M0 0h1v1z', fill: '#123456', stroke: 'none' },
    paintType: 'fill',
    originalColor: '#123456',
    order: 0,
    ...overrides,
  };
}

function layer(overrides: Partial<ColorLayer> = {}): ColorLayer {
  return {
    id: 'layer-red',
    name: 'Red',
    color: '#AA2211',
    originalColors: ['#AA2211'],
    visible: true,
    primitives: [primitive()],
    ...overrides,
  };
}

describe('SVG markup serialization', () => {
  it('renders fills in the layer color and escapes XML attribute values', () => {
    const markup = renderLayerPrimitivesMarkup(
      layer({
        primitives: [
          primitive({
            attributes: {
              d: 'M0 0 & <1',
              fill: '#123456',
              stroke: '#654321',
              'data-note': 'A "quote" & <tag>',
            },
          }),
        ],
      }),
      'color',
    );

    expect(markup).toBe(
      '<path d="M0 0 &amp; &lt;1" fill="#AA2211" stroke="none" data-note="A &quot;quote&quot; &amp; &lt;tag&gt;"/>',
    );
  });

  it('renders strokes in monochrome mode and preserves global painter order', () => {
    const markup = renderColorLayersMarkup([
      layer({
        id: 'later-layer',
        color: '#AA2211',
        primitives: [
          primitive({
            id: 'later-stroke',
            attributes: { d: 'M0 0L2 2', fill: 'none', stroke: '#AA2211' },
            paintType: 'stroke',
            order: 8,
          }),
        ],
      }),
      layer({
        id: 'earlier-layer',
        color: '#2244CC',
        primitives: [
          primitive({
            id: 'earlier-fill',
            attributes: { d: 'M1 1h2v2z', fill: '#2244CC', stroke: 'none' },
            originalColor: '#2244CC',
            order: 2,
          }),
        ],
      }),
    ]);

    expect(markup).toBe(
      '<path d="M1 1h2v2z" fill="#2244CC" stroke="none"/><path d="M0 0L2 2" fill="none" stroke="#AA2211"/>',
    );
    expect(
      renderLayerPrimitivesMarkup(
        layer({
          primitives: [
            primitive({
              attributes: { d: 'M0 0L2 2', fill: 'none', stroke: '#AA2211' },
              paintType: 'stroke',
            }),
          ],
        }),
        'bw',
      ),
    ).toBe('<path d="M0 0L2 2" fill="none" stroke="#000000"/>');
  });

  it('encodes SVG data URLs while retaining a reversible source string', () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg"><text>色 & ink</text></svg>';
    const dataUrl = svgStringToDataUrl(svg);

    expect(dataUrl).toMatch(/^data:image\/svg\+xml;charset=utf-8,/);
    expect(decodeURIComponent(dataUrl.slice(dataUrl.indexOf(',') + 1))).toBe(svg);
  });
});
