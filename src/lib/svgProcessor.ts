import {
  colorDistance,
  getColorNameId,
  normalizeColor,
  WHITE_UNDERBASE_COLOR,
} from './colorNames';
import type { ColorLayer, ParsedSvgMeta, SvgPrimitive } from '../types';

const SHAPE_TAGS = new Set([
  'path',
  'rect',
  'circle',
  'ellipse',
  'polygon',
  'polyline',
  'line',
]);

const PRESENTATION_ATTRS = new Set([
  'fill',
  'fill-opacity',
  'fill-rule',
  'stroke',
  'stroke-width',
  'stroke-opacity',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-miterlimit',
  'stroke-dasharray',
  'stroke-dashoffset',
  'opacity',
  'display',
  'visibility',
]);

const GEOMETRY_ATTRS = new Set([
  'd',
  'x',
  'y',
  'width',
  'height',
  'rx',
  'ry',
  'cx',
  'cy',
  'r',
  'points',
  'x1',
  'y1',
  'x2',
  'y2',
]);

/**
 * Removes dangerous scripts/handlers from uploaded SVG markup while preserving pure vector content.
 */
export function sanitizeSvg(rawSvg: string): string {
  const parser = new DOMParser();
  const doc = parser.parseFromString(rawSvg, 'image/svg+xml');
  const parseError = doc.querySelector('parsererror');
  if (parseError) {
    throw new Error('File SVG tidak valid atau rusak.');
  }
  const svg = doc.querySelector('svg');
  if (!svg) {
    throw new Error('Elemen <svg> tidak ditemukan di dalam file.');
  }

  sanitizeSvgElement(svg);
  return new XMLSerializer().serializeToString(svg);
}

function sanitizeSvgElement(svg: SVGSVGElement): void {
  // Strip unsafe elements
  svg.querySelectorAll('script, foreignObject, iframe, object, embed, audio, video').forEach((el) => {
    el.remove();
  });

  // Strip inline event handlers and javascript: hrefs
  const allEls = svg.querySelectorAll('*');
  allEls.forEach((el) => {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      const val = attr.value.trim().toLowerCase();
      if (name.startsWith('on')) {
        el.removeAttribute(attr.name);
      } else if ((name === 'href' || name === 'xlink:href') && val.startsWith('javascript:')) {
        el.removeAttribute(attr.name);
      }
    }
  });

  // Ensure xmlns attribute exists so standalone data URLs/blobs render cleanly
  if (!svg.getAttribute('xmlns')) {
    svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  }

  // Guarantee viewBox exists so thumbnails & scaling always fit reliably
  const vb = extractViewBox(svg);
  if (!svg.getAttribute('viewBox')) {
    svg.setAttribute('viewBox', `${vb.x} ${vb.y} ${vb.width} ${vb.height}`);
  }
}

export function extractViewBox(svg: SVGSVGElement): {
  x: number;
  y: number;
  width: number;
  height: number;
} {
  const vbAttr = svg.getAttribute('viewBox');
  if (vbAttr) {
    const parts = vbAttr
      .trim()
      .split(/[\s,]+/)
      .map(Number);
    if (parts.length === 4 && parts.every(Number.isFinite) && parts[2] > 0 && parts[3] > 0) {
      return { x: parts[0], y: parts[1], width: parts[2], height: parts[3] };
    }
  }

  const parseDim = (val: string | null) => {
    if (!val) return 0;
    const match = val.trim().match(/^([\d.]+)/);
    return match ? parseFloat(match[1]) : 0;
  };

  const w = parseDim(svg.getAttribute('width')) || 400;
  const h = parseDim(svg.getAttribute('height')) || 400;
  return { x: 0, y: 0, width: w, height: h };
}

export function getSvgArtworkBounds(
  rawSvg: string,
  fallback: { x: number; y: number; width: number; height: number }
): { x: number; y: number; width: number; height: number } {
  const doc = new DOMParser().parseFromString(rawSvg, 'image/svg+xml');
  const sourceSvg = doc.querySelector('svg');
  if (!sourceSvg) throw new Error('Elemen <svg> tidak ditemukan di dalam file.');
  return getSvgArtworkBoundsFromElement(sourceSvg, fallback);
}

export function getSvgArtworkBoundsFromElement(
  sourceSvg: SVGSVGElement,
  fallback: { x: number; y: number; width: number; height: number },
): { x: number; y: number; width: number; height: number } {
  const ns = 'http://www.w3.org/2000/svg';
  const measuringSvg = document.createElementNS(ns, 'svg');
  measuringSvg.setAttribute('viewBox', `${fallback.x} ${fallback.y} ${fallback.width} ${fallback.height}`);
  measuringSvg.setAttribute('width', String(fallback.width));
  measuringSvg.setAttribute('height', String(fallback.height));
  measuringSvg.style.cssText =
    'position:fixed;left:-10000px;top:-10000px;opacity:0;pointer-events:none;overflow:visible';

  const group = document.createElementNS(ns, 'g');
  for (const attr of Array.from(sourceSvg.attributes)) {
    if (!['viewBox', 'width', 'height', 'xmlns', 'preserveAspectRatio'].includes(attr.name)) {
      group.setAttribute(attr.name, attr.value);
    }
  }

  for (const child of Array.from(sourceSvg.childNodes)) {
    const clone = document.importNode(child, true);
    if (clone.nodeType === Node.ELEMENT_NODE && ['style', 'defs'].includes(clone.nodeName)) {
      measuringSvg.appendChild(clone);
    } else {
      group.appendChild(clone);
    }
  }
  measuringSvg.appendChild(group);
  document.body.appendChild(measuringSvg);

  try {
    const bounds = group.getBBox();
    if (
      Number.isFinite(bounds.x) &&
      Number.isFinite(bounds.y) &&
      Number.isFinite(bounds.width) &&
      Number.isFinite(bounds.height) &&
      bounds.width > 0 &&
      bounds.height > 0
    ) {
      return { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height };
    }
    return fallback;
  } finally {
    measuringSvg.remove();
  }
}

export function cropSvgToBounds(
  rawSvg: string,
  bounds: { x: number; y: number; width: number; height: number }
): string {
  const doc = new DOMParser().parseFromString(sanitizeSvg(rawSvg), 'image/svg+xml');
  const svg = doc.querySelector('svg');
  if (!svg) throw new Error('Elemen <svg> tidak ditemukan di dalam file.');
  svg.setAttribute('viewBox', `${bounds.x} ${bounds.y} ${bounds.width} ${bounds.height}`);
  return new XMLSerializer().serializeToString(svg);
}

function splitCssSelectorList(selectorList: string): string[] {
  const selectors: string[] = [];
  let start = 0;
  let parentheses = 0;
  let brackets = 0;
  let quote: '"' | "'" | null = null;
  let escaped = false;

  for (let index = 0; index < selectorList.length; index += 1) {
    const character = selectorList[index];
    if (escaped) {
      escaped = false;
    } else if (character === '\\') {
      escaped = true;
    } else if (quote) {
      if (character === quote) quote = null;
    } else if (character === '"' || character === "'") {
      quote = character;
    } else if (character === '(') {
      parentheses += 1;
    } else if (character === ')') {
      parentheses -= 1;
    } else if (character === '[') {
      brackets += 1;
    } else if (character === ']') {
      brackets -= 1;
    } else if (character === ',' && parentheses === 0 && brackets === 0) {
      selectors.push(selectorList.slice(start, index).trim());
      start = index + 1;
    }
  }

  selectors.push(selectorList.slice(start).trim());
  return selectors.filter(Boolean);
}

function scopeSvgStyles(svg: SVGSVGElement, scopeSelector: string): void {
  const scopeSelectorText = (selector: string) => {
    if (selector === ':root' || selector === 'svg') return scopeSelector;
    if (selector.startsWith(':root')) {
      return selector.replace(/^:root(?=$|[\s>+~.#:[(])/, scopeSelector);
    }
    if (/^svg(?=$|[\s>+~.#:[(])/.test(selector)) {
      return selector.replace(/^svg/, scopeSelector);
    }
    return `${scopeSelector} ${selector}`;
  };

  const scopeRules = (rules: CSSRuleList) => {
    for (const rule of Array.from(rules)) {
      if (rule.type === CSSRule.STYLE_RULE) {
        const styleRule = rule as CSSStyleRule;
        styleRule.selectorText = splitCssSelectorList(styleRule.selectorText)
          .map(scopeSelectorText)
          .join(', ');
      } else if ('cssRules' in rule) {
        scopeRules((rule as CSSGroupingRule).cssRules);
      }
    }
  };

  svg.querySelectorAll('style').forEach((styleElement) => {
    try {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(styleElement.textContent ?? '');
      scopeRules(sheet.cssRules);
      styleElement.textContent = Array.from(sheet.cssRules, (rule) => rule.cssText).join('\n');
    } catch {
      // Keep unsupported source CSS intact rather than dropping artwork styling.
    }
  });
}

export function prepareSvgForInlinePreview(
  croppedSvg: string,
  width: number,
  height: number,
): string {
  const doc = new DOMParser().parseFromString(croppedSvg, 'image/svg+xml');
  const svg = doc.querySelector('svg');
  if (!svg) throw new Error('Elemen <svg> tidak ditemukan di dalam file.');

  svg.setAttribute('x', '0');
  svg.setAttribute('y', '0');
  svg.setAttribute('width', String(width));
  svg.setAttribute('height', String(height));
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('data-pecahwarna-artwork', 'true');
  scopeSvgStyles(svg, '[data-pecahwarna-artwork="true"]');

  return new XMLSerializer().serializeToString(svg);
}

export function prepareScopedInlineSvg(
  rawSvg: string,
  bounds: { x: number; y: number; width: number; height: number },
  width: number,
  height: number,
): string {
  const document = new DOMParser().parseFromString(rawSvg, 'image/svg+xml');
  if (document.querySelector('parsererror')) {
    throw new Error('File SVG tidak valid atau rusak.');
  }
  const svg = document.querySelector('svg');
  if (!svg) throw new Error('Elemen <svg> tidak ditemukan di dalam file.');

  sanitizeSvgElement(svg);
  svg.setAttribute('viewBox', `${bounds.x} ${bounds.y} ${bounds.width} ${bounds.height}`);
  svg.setAttribute('x', '0');
  svg.setAttribute('y', '0');
  svg.setAttribute('width', String(width));
  svg.setAttribute('height', String(height));
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('data-pecahwarna-artwork', 'true');
  scopeSvgStyles(svg, '[data-pecahwarna-artwork="true"]');
  return new XMLSerializer().serializeToString(svg);
}

/**
 * Parses basic CSS rules from <style> blocks (common in CorelDRAW & Illustrator exports).
 */
function parseStyleRules(svg: SVGSVGElement): Map<string, Record<string, string>> {
  const rules = new Map<string, Record<string, string>>();
  const styleEls = svg.querySelectorAll('style');

  styleEls.forEach((styleEl) => {
    const text = (styleEl.textContent ?? '').replace(/\/\*[\s\S]*?\*\//g, '');
    const blockRegex = /([^{}]+)\{([^{}]+)\}/g;
    let match: RegExpExecArray | null;
    while ((match = blockRegex.exec(text)) !== null) {
      const selectors = match[1].split(',').map((s) => s.trim()).filter(Boolean);
      const declsRaw = match[2];
      const declMap: Record<string, string> = {};
      declsRaw.split(';').forEach((part) => {
        const colonIdx = part.indexOf(':');
        if (colonIdx === -1) return;
        const prop = part.slice(0, colonIdx).trim().toLowerCase();
        const val = part.slice(colonIdx + 1).replace(/!important/i, '').trim();
        if (prop && val) declMap[prop] = val;
      });
      selectors.forEach((sel) => {
        rules.set(sel, { ...(rules.get(sel) ?? {}), ...declMap });
      });
    }
  });

  return rules;
}

function parseInlineStyle(styleAttr: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!styleAttr) return out;
  styleAttr.split(';').forEach((part) => {
    const colonIdx = part.indexOf(':');
    if (colonIdx === -1) return;
    const prop = part.slice(0, colonIdx).trim().toLowerCase();
    const val = part.slice(colonIdx + 1).replace(/!important/i, '').trim();
    if (prop && val) out[prop] = val;
  });
  return out;
}

function resolveElementStyles(
  el: Element,
  styleRules: Map<string, Record<string, string>>,
  inherited: Record<string, string>
): Record<string, string> {
  const merged: Record<string, string> = { ...inherited };

  // Tag selector
  const tagRule = styleRules.get(el.tagName.toLowerCase());
  if (tagRule) Object.assign(merged, tagRule);

  // Class selectors
  const classAttr = el.getAttribute('class');
  if (classAttr) {
    classAttr
      .trim()
      .split(/\s+/)
      .forEach((cls) => {
        const clsRule = styleRules.get(`.${cls}`);
        if (clsRule) Object.assign(merged, clsRule);
      });
  }

  // Presentation attributes
  for (const attr of Array.from(el.attributes)) {
    const name = attr.name.toLowerCase();
    if (PRESENTATION_ATTRS.has(name)) {
      merged[name] = attr.value.trim();
    }
  }

  // ID selector
  const idAttr = el.getAttribute('id');
  if (idAttr) {
    const idRule = styleRules.get(`#${idAttr}`);
    if (idRule) Object.assign(merged, idRule);
  }

  // Inline style overrides attributes & classes
  Object.assign(merged, parseInlineStyle(el.getAttribute('style')));

  return merged;
}

export function extractSvgPrimitivesAndMeta(rawSvg: string): {
  meta: ParsedSvgMeta;
  primitivesByColor: Map<string, SvgPrimitive[]>;
  orderedColors: string[];
} {
  const parser = new DOMParser();
  const doc = parser.parseFromString(rawSvg, 'image/svg+xml');
  const svg = doc.querySelector('svg');
  if (!svg) {
    throw new Error('SVG tidak valid.');
  }

  return extractSvgPrimitivesAndMetaFromElement(svg);
}

function extractSvgPrimitivesAndMetaFromElement(svg: SVGSVGElement): {
  meta: ParsedSvgMeta;
  primitivesByColor: Map<string, SvgPrimitive[]>;
  orderedColors: string[];
} {
  const viewBox = extractViewBox(svg);
  const styleRules = parseStyleRules(svg);
  const primitivesByColor = new Map<string, SvgPrimitive[]>();
  const orderedColors: string[] = [];
  let order = 0;

  const pushPrimitive = (color: string, primitive: SvgPrimitive) => {
    let list = primitivesByColor.get(color);
    if (!list) {
      list = [];
      primitivesByColor.set(color, list);
      orderedColors.push(color);
    }
    list.push(primitive);
  };

  const skipTags = new Set(['defs', 'clippath', 'mask', 'pattern', 'lineargradient', 'radialgradient', 'style', 'title', 'desc', 'metadata']);

  const walk = (el: Element, inheritedStyles: Record<string, string>, transforms: string[], inheritedOpacity: number) => {
    const tag = el.tagName.toLowerCase();
    if (skipTags.has(tag)) return;

    const styles = resolveElementStyles(el, styleRules, inheritedStyles);
    if (styles.display === 'none' || styles.visibility === 'hidden') return;

    const ownOpacity = styles.opacity !== undefined ? parseFloat(styles.opacity) : 1;
    const effectiveOpacity = Number.isFinite(ownOpacity) ? inheritedOpacity * ownOpacity : inheritedOpacity;
    if (effectiveOpacity <= 0.005) return;

    const tf = el.getAttribute('transform');
    const nextTransforms = tf && tf.trim() ? [...transforms, tf.trim()] : transforms;

    if (SHAPE_TAGS.has(tag)) {
      const baseAttrs: Record<string, string> = {};
      for (const attr of Array.from(el.attributes)) {
        const lower = attr.name.toLowerCase();
        if (GEOMETRY_ATTRS.has(lower)) {
          baseAttrs[lower] = attr.value;
        }
      }
      if (nextTransforms.length > 0) {
        baseAttrs.transform = nextTransforms.join(' ');
      }
      if (effectiveOpacity < 0.999) {
        baseAttrs.opacity = String(Number(effectiveOpacity.toFixed(3)));
      }

      // Per SVG spec, default fill is #000000 unless explicitly none
      const rawFill = styles.fill !== undefined ? styles.fill : tag === 'line' || tag === 'polyline' ? 'none' : '#000000';
      const fillOpacity = styles['fill-opacity'] !== undefined ? parseFloat(styles['fill-opacity']) : 1;
      const fillHex = fillOpacity > 0.01 ? normalizeColor(rawFill) : null;

      if (fillHex && tag !== 'line') {
        const fillAttrs: Record<string, string> = {
          ...baseAttrs,
          fill: fillHex,
          stroke: 'none',
        };
        if (styles['fill-rule'] && styles['fill-rule'] !== 'nonzero') {
          fillAttrs['fill-rule'] = styles['fill-rule'];
        }
        if (fillOpacity < 0.999 && Number.isFinite(fillOpacity)) {
          fillAttrs['fill-opacity'] = String(Number(fillOpacity.toFixed(3)));
        }
        pushPrimitive(fillHex, {
          id: `p-${order}`,
          tagName: tag,
          attributes: fillAttrs,
          paintType: 'fill',
          originalColor: fillHex,
          order: order++,
        });
      }

      const rawStroke = styles.stroke;
      const strokeOpacity = styles['stroke-opacity'] !== undefined ? parseFloat(styles['stroke-opacity']) : 1;
      const strokeWidth = styles['stroke-width'] !== undefined ? parseFloat(styles['stroke-width']) : 1;
      const strokeHex = strokeOpacity > 0.01 && strokeWidth > 0 ? normalizeColor(rawStroke) : null;

      if (strokeHex) {
        const strokeAttrs: Record<string, string> = {
          ...baseAttrs,
          fill: 'none',
          stroke: strokeHex,
          'stroke-width': styles['stroke-width'] ?? '1',
        };
        if (styles['stroke-linecap']) strokeAttrs['stroke-linecap'] = styles['stroke-linecap'];
        if (styles['stroke-linejoin']) strokeAttrs['stroke-linejoin'] = styles['stroke-linejoin'];
        if (styles['stroke-miterlimit']) strokeAttrs['stroke-miterlimit'] = styles['stroke-miterlimit'];
        if (styles['stroke-dasharray']) strokeAttrs['stroke-dasharray'] = styles['stroke-dasharray'];
        if (styles['stroke-dashoffset']) strokeAttrs['stroke-dashoffset'] = styles['stroke-dashoffset'];
        if (strokeOpacity < 0.999 && Number.isFinite(strokeOpacity)) {
          strokeAttrs['stroke-opacity'] = String(Number(strokeOpacity.toFixed(3)));
        }
        pushPrimitive(strokeHex, {
          id: `p-${order}`,
          tagName: tag,
          attributes: strokeAttrs,
          paintType: 'stroke',
          originalColor: strokeHex,
          order: order++,
        });
      }
      return;
    }

    // Recurse into containers (<svg>, <g>, <a>, etc.)
    const inheritableStyles = { ...styles };
    // Non-inheritable properties in SVG
    delete inheritableStyles.opacity;
    delete inheritableStyles.transform;

    Array.from(el.children).forEach((child) => {
      walk(child, inheritableStyles, nextTransforms, effectiveOpacity);
    });
  };

  walk(svg, {}, [], 1);

  return {
    meta: {
      viewBox,
      aspectRatio: viewBox.width / viewBox.height,
      colors: orderedColors,
    },
    primitivesByColor,
    orderedColors,
  };
}

export interface ParsedDesignSvgDocument {
  document: XMLDocument;
  svg: SVGSVGElement;
  meta: ParsedSvgMeta;
  primitivesByColor: Map<string, SvgPrimitive[]>;
  orderedColors: string[];
  savedNames: Record<string, string>;
  whiteUnderbaseColor: string | null;
  whiteUnderbaseDisabled: boolean;
}

export function parseDesignSvgDocument(rawSvg: string): ParsedDesignSvgDocument {
  const document = new DOMParser().parseFromString(rawSvg, 'image/svg+xml');
  if (document.querySelector('parsererror')) {
    throw new Error('File SVG tidak valid atau rusak.');
  }
  const svg = document.querySelector('svg');
  if (!svg) throw new Error('Elemen <svg> tidak ditemukan di dalam file.');

  const extracted = extractSvgPrimitivesAndMetaFromElement(svg);
  const namesMetadata = svg.querySelector('metadata#pecahwarna-color-names');
  let savedNames: Record<string, string> = {};
  if (namesMetadata?.textContent) {
    let parsedNames: unknown;
    try {
      parsedNames = JSON.parse(namesMetadata.textContent);
    } catch {
      throw new Error('Metadata nama warna di SVG tidak valid.');
    }
    if (
      !parsedNames ||
      typeof parsedNames !== 'object' ||
      Array.isArray(parsedNames) ||
      Object.entries(parsedNames).some(
        ([color, name]) =>
          !/^#[0-9a-f]{6}$/i.test(color) ||
          typeof name !== 'string',
      )
    ) {
      throw new Error('Metadata nama warna di SVG tidak valid.');
    }
    savedNames = parsedNames as Record<string, string>;
  }

  const whiteUnderbaseMetadata = svg.querySelector(
    'metadata#pecahwarna-white-underbase-color',
  );
  const whiteUnderbaseDisabledMetadata =
    svg.querySelector('metadata#pecahwarna-white-underbase') ??
    svg.querySelector('metadata#pecahwarna-base-block');
  return {
    document,
    svg,
    ...extracted,
    savedNames,
    whiteUnderbaseColor: normalizeColor(whiteUnderbaseMetadata?.textContent),
    whiteUnderbaseDisabled:
      whiteUnderbaseDisabledMetadata?.textContent?.trim() === 'disabled',
  };
}

export function analyzeSvgMetadata(rawSvg: string): ParsedSvgMeta {
  return extractSvgPrimitivesAndMeta(rawSvg).meta;
}

/**
 * Splits an SVG into editable ColorLayer objects ready for review, merging & PDF export.
 */
export function separateSvgColors(rawSvg: string): {
  viewBox: { x: number; y: number; width: number; height: number };
  layers: ColorLayer[];
} {
  return separateSvgColorsFromDocument(parseDesignSvgDocument(rawSvg));
}

export function separateSvgColorsFromDocument(
  parsed: ParsedDesignSvgDocument,
): { viewBox: { x: number; y: number; width: number; height: number }; layers: ColorLayer[] } {
  const { meta, primitivesByColor, orderedColors, savedNames, whiteUnderbaseColor } = parsed;
  // Deduplicate Indonesian names if two distinct shades map to the same name
  const nameCounts = new Map<string, number>();
  const layers: ColorLayer[] = orderedColors.map((hex, idx) => {
    const savedName = savedNames[hex.toUpperCase()];
    const isWhiteUnderbase =
      hex.toUpperCase() === whiteUnderbaseColor ||
      savedName?.trim().toUpperCase() === 'BLOK';
    if (savedName !== undefined) {
      const currentColorName = getColorNameId(hex);
      return {
        id: `layer-${idx}-${hex.replace('#', '')}`,
        name: isWhiteUnderbase
          ? 'BLOK'
          : savedName === 'Merah tua' && currentColorName === 'Hitam'
            ? currentColorName
            : savedName,
        color: isWhiteUnderbase ? WHITE_UNDERBASE_COLOR : hex,
        ...(isWhiteUnderbase
          ? { kind: 'white-underbase' as const, contourMm: -0.3 }
          : {}),
        originalColors: [hex],
        visible: true,
        primitives: primitivesByColor.get(hex) ?? [],
      };
    }

    const baseName = getColorNameId(hex);
    const seen = (nameCounts.get(baseName) ?? 0) + 1;
    nameCounts.set(baseName, seen);
    const displayName = seen === 1 ? baseName : `${baseName} ${seen}`;

    return {
      id: `layer-${idx}-${hex.replace('#', '')}`,
      name: isWhiteUnderbase ? 'BLOK' : displayName,
      color: isWhiteUnderbase ? WHITE_UNDERBASE_COLOR : hex,
      ...(isWhiteUnderbase
        ? { kind: 'white-underbase' as const, contourMm: -0.3 }
        : {}),
      originalColors: [hex],
      visible: true,
      primitives: primitivesByColor.get(hex) ?? [],
    };
  });

  return { viewBox: meta.viewBox, layers };
}

export function isWhiteUnderbaseDisabled(rawSvg: string): boolean {
  return parseDesignSvgDocument(rawSvg).whiteUnderbaseDisabled;
}

export async function buildWhiteUnderbaseLayer(
  sourceLayers: ColorLayer[],
  viewBox: { x: number; y: number; width: number; height: number },
  designWidthCm: number,
  designHeightCm: number,
): Promise<ColorLayer> {
  if (
    !Number.isFinite(designWidthCm) ||
    designWidthCm <= 0 ||
    !Number.isFinite(designHeightCm) ||
    designHeightCm <= 0
  ) {
    throw new Error('Ukuran desain harus valid untuk membentuk layer putih.');
  }
  if (sourceLayers.length === 0) {
    throw new Error('Tidak ada pecahan warna untuk membentuk layer putih.');
  }

  const { default: paper } = await import('paper');
  const scope = new paper.PaperScope();
  scope.setup(new scope.Size(1, 1));

  try {
    const scaleX = designWidthCm / viewBox.width;
    const scaleY = designHeightCm / viewBox.height;
    const paperUnitsPerCm = 96 / 2.54;
    const layerMarkup = sourceLayers
      .map((layer) => renderLayerPrimitivesMarkup(layer, 'color'))
      .join('');
    const svgMarkup = `<svg xmlns="http://www.w3.org/2000/svg" width="${designWidthCm}cm" height="${designHeightCm}cm" viewBox="0 0 ${designWidthCm} ${designHeightCm}">
      <g transform="translate(${-viewBox.x * scaleX}, ${-viewBox.y * scaleY}) scale(${scaleX}, ${scaleY})">
        ${layerMarkup}
      </g>
    </svg>`;
    const doc = new DOMParser().parseFromString(svgMarkup, 'image/svg+xml');
    scope.activate();
    const imported = scope.project.importSVG(doc.documentElement as unknown as SVGElement, {
      insert: false,
      applyMatrix: true,
      expandShapes: true,
    });
    const paths = imported
      .getItems({ class: scope.PathItem })
      .filter((item) => !(item.parent instanceof scope.PathItem)) as paper.PathItem[];

    let silhouette: paper.PathItem | null = null;
    for (const item of paths) {
      let shape: paper.PathItem | null = null;
      if (item.fillColor) {
        shape = item.clone({ insert: false });
        shape.fillColor = WHITE_UNDERBASE_COLOR;
        shape.strokeColor = null;
      } else if (item.strokeColor) {
        shape = item.outline({
          width: item.strokeWidth,
          join: item.strokeJoin,
          cap: item.strokeCap,
          miterLimit: item.miterLimit,
          insert: false,
        });
        shape.fillColor = WHITE_UNDERBASE_COLOR;
        shape.strokeColor = null;
      }
      if (!shape) continue;

      silhouette = silhouette
        ? silhouette.unite(shape, { insert: false })
        : shape;
    }

    if (!silhouette || silhouette.isEmpty()) {
      throw new Error('Tidak dapat membentuk layer putih gabungan dari desain ini.');
    }

    silhouette.transform(
      new scope.Matrix(
        1 / (scaleX * paperUnitsPerCm),
        0,
        0,
        1 / (scaleY * paperUnitsPerCm),
        viewBox.x,
        viewBox.y,
      ),
    );

    const attributes: Record<string, string> = {
      d: silhouette.pathData,
      fill: WHITE_UNDERBASE_COLOR,
      stroke: 'none',
    };
    if (silhouette.fillRule && silhouette.fillRule !== 'nonzero') {
      attributes['fill-rule'] = silhouette.fillRule;
    }

    return {
      id: sourceLayers.find((layer) => layer.color.toUpperCase() === '#FFFFFF')?.id
        ?? 'white-underbase',
      kind: 'white-underbase',
      contourMm: -0.3,
      name: 'BLOK',
      color: WHITE_UNDERBASE_COLOR,
      originalColors: Array.from(
        new Set(sourceLayers.flatMap((layer) => layer.originalColors)),
      ),
      visible: true,
      primitives: [
        {
          id: 'white-underbase-silhouette',
          tagName: 'path',
          attributes,
          paintType: 'fill',
          originalColor: WHITE_UNDERBASE_COLOR,
          order: Math.min(
            ...sourceLayers.flatMap((layer) =>
              layer.primitives.map((primitive) => primitive.order),
            ),
          ),
        },
      ],
    };
  } finally {
    scope.remove();
  }
}

/**
 * Merges selected layer IDs into a single layer, preserving original paint order.
 */
export function mergeColorLayers(
  layers: ColorLayer[],
  layerIdsToMerge: string[],
  targetColor?: string,
  targetName?: string
): ColorLayer[] {
  if (layerIdsToMerge.length < 2) return layers;
  const mergeSet = new Set(layerIdsToMerge);
  const toMerge = layers.filter((l) => mergeSet.has(l.id));
  if (toMerge.length < 2) return layers;

  // Choose dominant layer (most primitives) as default color if not explicitly given
  const dominant = [...toMerge].sort((a, b) => b.primitives.length - a.primitives.length)[0];
  const whiteUnderbase = toMerge.find((layer) => layer.kind === 'white-underbase');
  const mergedColor = normalizeColor(targetColor) ?? dominant.color;
  const mergedName = targetName?.trim() || dominant.name;
  const contourPrimitiveIds = Array.from(
    new Set([
      ...toMerge.flatMap((layer) => layer.contourPrimitiveIds ?? []),
      ...(whiteUnderbase?.primitives.map((primitive) => primitive.id) ?? []),
    ]),
  );
  const contourSource =
    whiteUnderbase ?? toMerge.find((layer) => layer.contourPrimitiveIds?.length);

  const combinedPrimitives = toMerge
    .flatMap((l) => l.primitives)
    .sort((a, b) => a.order - b.order);

  const originalColors = Array.from(new Set(toMerge.flatMap((l) => l.originalColors)));
  const mergedLayer: ColorLayer = {
    id: `merged-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: mergedName,
    color: mergedColor,
    contourMm: contourSource?.contourMm ?? dominant.contourMm ?? 0,
    ...(contourPrimitiveIds.length > 0 ? { contourPrimitiveIds } : {}),
    originalColors,
    visible: toMerge.some((l) => l.visible),
    primitives: combinedPrimitives,
  };

  let inserted = false;
  const next: ColorLayer[] = [];
  for (const layer of layers) {
    if (mergeSet.has(layer.id)) {
      if (!inserted) {
        next.push(mergedLayer);
        inserted = true;
      }
    } else {
      next.push(layer);
    }
  }
  return next;
}

export async function mergeColorLayersWithKnockout(
  layers: ColorLayer[],
  layerIdsToMerge: string[],
  viewBox: { x: number; y: number; width: number; height: number },
  designWidthCm: number,
  designHeightCm: number,
): Promise<ColorLayer[]> {
  const mergedLayers = mergeColorLayers(layers, layerIdsToMerge);
  const selectedIds = new Set(layerIdsToMerge);
  const mergedLayer = mergedLayers.find(
    (layer) => !layers.some((source) => source.id === layer.id),
  );
  if (!mergedLayer) return mergedLayers;
  const whiteUnderbase = layers.find(
    (layer) => selectedIds.has(layer.id) && layer.kind === 'white-underbase',
  );
  const otherSelectedLayers = layers.filter(
    (layer) => selectedIds.has(layer.id) && layer.kind !== 'white-underbase',
  );
  const mergedPrimitives = await uniteLayerPrimitives(
    mergedLayer,
    mergedLayer.primitives,
    viewBox,
    designWidthCm,
    designHeightCm,
  );
  const fusedLayer: ColorLayer = {
    ...mergedLayer,
    primitives: mergedPrimitives,
    ...(whiteUnderbase
      ? {
          contourSourcePrimitives: whiteUnderbase.primitives,
          contourOtherPrimitives: otherSelectedLayers.flatMap(
            (layer) => layer.primitives,
          ),
        }
      : {}),
  };

  return mergedLayers.map((layer) =>
    layer.id === fusedLayer.id ? fusedLayer : layer,
  );
}

export async function autoMergeSimilarLayersWithKnockout(
  layers: ColorLayer[],
  threshold: number,
  viewBox: { x: number; y: number; width: number; height: number },
  designWidthCm: number,
  designHeightCm: number,
): Promise<ColorLayer[]> {
  const groupedLayers = autoMergeSimilarLayers(layers, threshold);
  const mergedGroups = groupedLayers.filter((layer) => layer.mergedSourceLayerIds);
  let result = layers;
  for (const mergedGroup of mergedGroups) {
    result = await mergeColorLayersWithKnockout(
      result,
      mergedGroup.mergedSourceLayerIds ?? [],
      viewBox,
      designWidthCm,
      designHeightCm,
    );
  }
  return result;
}

/**
 * Auto-merges layers whose colors fall within the perceptual RGB distance threshold.
 */
export function autoMergeSimilarLayers(layers: ColorLayer[], threshold: number): ColorLayer[] {
  if (threshold <= 0 || layers.length < 2) return layers;
  const groups: ColorLayer[][] = [];

  for (const layer of layers) {
    let matchedGroup: ColorLayer[] | undefined;
    for (const grp of groups) {
      if (colorDistance(grp[0].color, layer.color) <= threshold) {
        matchedGroup = grp;
        break;
      }
    }
    if (matchedGroup) matchedGroup.push(layer);
    else groups.push([layer]);
  }

  return groups.map((grp) => {
    if (grp.length === 1) return grp[0];
    const dominant = [...grp].sort((a, b) => b.primitives.length - a.primitives.length)[0];
    const whiteUnderbase = grp.find((layer) => layer.kind === 'white-underbase');
    const contourPrimitiveIds = Array.from(
      new Set([
        ...grp.flatMap((layer) => layer.contourPrimitiveIds ?? []),
        ...(whiteUnderbase?.primitives.map((primitive) => primitive.id) ?? []),
      ]),
    );
    const contourSource =
      whiteUnderbase ?? grp.find((layer) => layer.contourPrimitiveIds?.length);
    return {
      id: `auto-${dominant.id}`,
      name: dominant.name,
      color: dominant.color,
      contourMm: contourSource?.contourMm ?? dominant.contourMm ?? 0,
      ...(contourPrimitiveIds.length > 0 ? { contourPrimitiveIds } : {}),
      mergedSourceLayerIds: grp.map((layer) => layer.id),
      originalColors: Array.from(new Set(grp.flatMap((g) => g.originalColors))),
      visible: grp.some((g) => g.visible),
      primitives: grp.flatMap((g) => g.primitives).sort((a, b) => a.order - b.order),
    };
  });
}

function escapeXmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * Renders the vector primitives of one layer as pure SVG markup string.
 * When `mode === 'bw'`, all inks render as pure #000000 black for film printing.
 */
export function renderLayerPrimitivesMarkup(
  layer: ColorLayer,
  mode: 'color' | 'bw'
): string {
  const inkColor = mode === 'bw' ? '#000000' : layer.color;
  return layer.primitives.map((p) => {
    const attrs: Record<string, string> = { ...p.attributes };
    if (p.paintType === 'fill') {
      attrs.fill = inkColor;
      attrs.stroke = 'none';
    } else {
      attrs.fill = 'none';
      attrs.stroke = inkColor;
    }
    const attrStr = Object.entries(attrs)
      .map(([k, v]) => `${k}="${escapeXmlAttr(v)}"`)
      .join(' ');
    return `<${p.tagName} ${attrStr}/>`;
  }).join('');
}

export function renderColorLayersMarkup(layers: ColorLayer[]): string {
  return layers
    .flatMap((layer) =>
      layer.primitives.map((primitive) => ({ layer, primitive })),
    )
    .sort((a, b) => a.primitive.order - b.primitive.order)
    .map(({ layer, primitive }) =>
      renderLayerPrimitivesMarkup({ ...layer, primitives: [primitive] }, 'color'),
    )
    .join('');
}

async function uniteLayerPrimitives(
  layer: ColorLayer,
  primitives: SvgPrimitive[],
  viewBox: { x: number; y: number; width: number; height: number },
  designWidthCm: number,
  designHeightCm: number,
): Promise<SvgPrimitive[]> {
  if (primitives.length < 2) return primitives;

  const { default: paper } = await import('paper');
  const scope = new paper.PaperScope();
  scope.setup(new scope.Size(1, 1));
  try {
    const scaleX = designWidthCm / viewBox.width;
    const scaleY = designHeightCm / viewBox.height;
    const paperUnitsPerCm = 96 / 2.54;
    const sourceLayer = { ...layer, primitives };
    const svgMarkup = `<svg xmlns="http://www.w3.org/2000/svg" width="${designWidthCm}cm" height="${designHeightCm}cm" viewBox="0 0 ${designWidthCm} ${designHeightCm}">
      <g transform="translate(${-viewBox.x * scaleX}, ${-viewBox.y * scaleY}) scale(${scaleX}, ${scaleY})">
        ${renderLayerPrimitivesMarkup(sourceLayer, 'color')}
      </g>
    </svg>`;
    const doc = new DOMParser().parseFromString(svgMarkup, 'image/svg+xml');
    scope.activate();
    const imported = scope.project.importSVG(doc.documentElement as unknown as SVGElement, {
      insert: false,
      applyMatrix: true,
      expandShapes: true,
    });
    const paths = imported
      .getItems({ class: scope.PathItem })
      .filter((item) => !(item.parent instanceof scope.PathItem)) as paper.PathItem[];
    let silhouette: paper.PathItem | null = null;
    for (const item of paths) {
      let shape: paper.PathItem | null = null;
      if (item.fillColor) {
        shape = item.clone({ insert: false });
        shape.fillColor = layer.color;
        shape.strokeColor = null;
      } else if (item.strokeColor) {
        shape = item.outline({
          width: item.strokeWidth,
          join: item.strokeJoin,
          cap: item.strokeCap,
          miterLimit: item.miterLimit,
          insert: false,
        });
        shape.fillColor = layer.color;
        shape.strokeColor = null;
      }
      if (!shape) continue;
      silhouette = silhouette
        ? silhouette.unite(shape, { insert: false })
        : shape;
    }
    if (!silhouette || silhouette.isEmpty()) {
      throw new Error(`Tidak dapat melebur geometri layer "${layer.name}".`);
    }

    silhouette.transform(
      new scope.Matrix(
        1 / (scaleX * paperUnitsPerCm),
        0,
        0,
        1 / (scaleY * paperUnitsPerCm),
        viewBox.x,
        viewBox.y,
      ),
    );
    const attributes: Record<string, string> = {
      d: silhouette.pathData,
      fill: layer.color,
      stroke: 'none',
    };
    if (silhouette.fillRule && silhouette.fillRule !== 'nonzero') {
      attributes['fill-rule'] = silhouette.fillRule;
    }
    return [{
      id: `union-${layer.id}`,
      tagName: 'path',
      attributes,
      paintType: 'fill',
      originalColor: layer.color,
      order: Math.min(...primitives.map((primitive) => primitive.order)),
    }];
  } finally {
    scope.remove();
  }
}

export function serializeColorLayersToSvg(
  layers: ColorLayer[],
  viewBox: { x: number; y: number; width: number; height: number },
): string {
  const editableLayers = layers.filter(
    (layer) => layer.visible,
  );
  const artwork = editableLayers
    .map((layer) => renderLayerPrimitivesMarkup(layer, 'color'))
    .join('');
  const savedNames = Object.fromEntries(
    editableLayers.map((layer) => [layer.color.toUpperCase(), layer.name]),
  );
  const metadata = `<metadata id="pecahwarna-color-names">${escapeXmlAttr(JSON.stringify(savedNames))}</metadata>`;
  const whiteUnderbaseLayer = layers.find(
    (layer) => layer.kind === 'white-underbase' && layer.visible,
  );
  const whiteUnderbaseMetadata = whiteUnderbaseLayer
    ? `<metadata id="pecahwarna-white-underbase-color">${whiteUnderbaseLayer.color}</metadata>`
    : '<metadata id="pecahwarna-white-underbase">disabled</metadata>';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox.x} ${viewBox.y} ${viewBox.width} ${viewBox.height}">${metadata}${whiteUnderbaseMetadata}${artwork}</svg>`;
}

export async function buildLayerContourPrimitives(
  layer: ColorLayer,
  viewBox: { x: number; y: number; width: number; height: number },
  designWidthCm: number,
  designHeightCm: number,
  contourMm: number,
): Promise<SvgPrimitive[]> {
  if (!Number.isFinite(contourMm)) {
    throw new Error('Nilai kontur harus berupa angka yang valid.');
  }
  if (contourMm === 0) return layer.primitives;
  if (layer.contourSourcePrimitives?.length) {
    const contourSourceLayer: ColorLayer = {
      ...layer,
      contourSourcePrimitives: undefined,
      contourOtherPrimitives: undefined,
      primitives: layer.contourSourcePrimitives,
    };
    const contouredSource = await buildLayerContourPrimitives(
      contourSourceLayer,
      viewBox,
      designWidthCm,
      designHeightCm,
      contourMm,
    );
    const contourPrimitives = [
      ...contouredSource,
      ...(layer.contourOtherPrimitives ?? []),
    ];
    return contourPrimitives.length > 1
      ? uniteLayerPrimitives(
          layer,
          contourPrimitives,
          viewBox,
          designWidthCm,
          designHeightCm,
        )
      : contourPrimitives;
  }
  if (layer.contourPrimitiveIds?.length) {
    const contourIds = new Set(layer.contourPrimitiveIds);
    const contourLayer: ColorLayer = {
      ...layer,
      contourPrimitiveIds: undefined,
      primitives: layer.primitives.filter((primitive) => contourIds.has(primitive.id)),
    };
    const untouchedPrimitives = layer.primitives.filter(
      (primitive) => !contourIds.has(primitive.id),
    );
    const contouredPrimitives = await buildLayerContourPrimitives(
      contourLayer,
      viewBox,
      designWidthCm,
      designHeightCm,
      contourMm,
    );
    return [...contouredPrimitives, ...untouchedPrimitives].sort(
      (a, b) => a.order - b.order,
    );
  }

  const { default: paper } = await import('paper');
  const scope = new paper.PaperScope();
  scope.setup(new scope.Size(1, 1));

  try {
    const scaleX = designWidthCm / viewBox.width;
    const scaleY = designHeightCm / viewBox.height;
    const paperUnitsPerCm = 96 / 2.54;
    const svgMarkup = `<svg xmlns="http://www.w3.org/2000/svg" width="${designWidthCm}cm" height="${designHeightCm}cm" viewBox="0 0 ${designWidthCm} ${designHeightCm}">
      <g transform="translate(${-viewBox.x * scaleX}, ${-viewBox.y * scaleY}) scale(${scaleX}, ${scaleY})">
        ${renderLayerPrimitivesMarkup(layer, 'color')}
      </g>
    </svg>`;
    const doc = new DOMParser().parseFromString(svgMarkup, 'image/svg+xml');
    scope.activate();
    const imported = scope.project.importSVG(doc.documentElement as unknown as SVGElement, {
      insert: false,
      applyMatrix: true,
      expandShapes: true,
    });
    const paths = imported
      .getItems({ class: scope.PathItem })
      .filter((item) => !(item.parent instanceof scope.PathItem)) as paper.PathItem[];

    let silhouette: paper.PathItem | null = null;
    for (const item of paths) {
      let shape: paper.PathItem | null = null;
      if (item.fillColor) {
        shape = item.clone({ insert: false });
        shape.fillColor = layer.color;
        shape.strokeColor = null;
      } else if (item.strokeColor) {
        shape = item.outline({
          width: item.strokeWidth,
          join: item.strokeJoin,
          cap: item.strokeCap,
          miterLimit: item.miterLimit,
          insert: false,
        });
        shape.fillColor = layer.color;
        shape.strokeColor = null;
      }
      if (!shape) continue;

      if (silhouette) {
        silhouette = silhouette.unite(shape, { insert: false });
      } else {
        silhouette = shape;
      }
    }

    if (!silhouette || silhouette.isEmpty()) return [];

    const contourBand = silhouette.outline({
      width: (Math.abs(contourMm) / 10) * paperUnitsPerCm * 2,
      join: 'round',
      cap: 'round',
      insert: false,
    });
    const result =
      contourMm > 0
        ? silhouette.unite(contourBand, { insert: false })
        : silhouette.subtract(contourBand, { insert: false });

    if (result.isEmpty()) return [];

    result.transform(
      new scope.Matrix(
        1 / (scaleX * paperUnitsPerCm),
        0,
        0,
        1 / (scaleY * paperUnitsPerCm),
        viewBox.x,
        viewBox.y,
      ),
    );

    const attributes: Record<string, string> = {
      d: result.pathData,
      fill: layer.color,
      stroke: 'none',
    };
    if (result.fillRule && result.fillRule !== 'nonzero') {
      attributes['fill-rule'] = result.fillRule;
    }

    return [
      {
        id: `contour-${layer.id}`,
        tagName: 'path',
        attributes,
        paintType: 'fill',
        originalColor: layer.color,
        order: Math.min(...layer.primitives.map((primitive) => primitive.order)),
      },
    ];
  } finally {
    scope.remove();
  }
}

export async function buildContourInspectionPrimitives(
  layer: ColorLayer,
  contourPrimitives: SvgPrimitive[],
  coveringLayers: ColorLayer[],
  viewBox: { x: number; y: number; width: number; height: number },
  designWidthCm: number,
  designHeightCm: number,
  contourMm: number,
): Promise<SvgPrimitive[]> {
  if (!Number.isFinite(contourMm)) {
    throw new Error('Nilai kontur harus berupa angka yang valid.');
  }

  const { default: paper } = await import('paper');
  const scope = new paper.PaperScope();
  scope.setup(new scope.Size(1, 1));

  try {
    const scaleX = designWidthCm / viewBox.width;
    const scaleY = designHeightCm / viewBox.height;
    const paperUnitsPerCm = 96 / 2.54;
    const toSilhouette = (sourceLayer: ColorLayer, primitives: SvgPrimitive[]) => {
      const svgMarkup = `<svg xmlns="http://www.w3.org/2000/svg" width="${designWidthCm}cm" height="${designHeightCm}cm" viewBox="0 0 ${designWidthCm} ${designHeightCm}">
        <g transform="translate(${-viewBox.x * scaleX}, ${-viewBox.y * scaleY}) scale(${scaleX}, ${scaleY})">
          ${renderLayerPrimitivesMarkup({ ...sourceLayer, primitives }, 'color')}
        </g>
      </svg>`;
      const doc = new DOMParser().parseFromString(svgMarkup, 'image/svg+xml');
      const imported = scope.project.importSVG(doc.documentElement as unknown as SVGElement, {
        insert: false,
        applyMatrix: true,
        expandShapes: true,
      });
      const paths = imported
        .getItems({ class: scope.PathItem })
        .filter((item) => !(item.parent instanceof scope.PathItem)) as paper.PathItem[];
      let silhouette: paper.PathItem | null = null;
      for (const item of paths) {
        let shape: paper.PathItem | null = null;
        if (item.fillColor) {
          shape = item.clone({ insert: false });
          shape.fillColor = '#000000';
          shape.strokeColor = null;
        } else if (item.strokeColor) {
          shape = item.outline({
            width: item.strokeWidth,
            join: item.strokeJoin,
            cap: item.strokeCap,
            miterLimit: item.miterLimit,
            insert: false,
          });
          shape.fillColor = '#000000';
          shape.strokeColor = null;
        }
        if (!shape) continue;
        silhouette = silhouette
          ? silhouette.unite(shape, { insert: false })
          : shape;
      }
      return silhouette;
    };

    scope.activate();
    const baseSilhouette = toSilhouette(layer, layer.primitives);
    const adjustedSilhouette = toSilhouette(layer, contourPrimitives);
    if (!baseSilhouette || !adjustedSilhouette) return [];

    const changedArea =
      contourMm > 0
        ? adjustedSilhouette.subtract(baseSilhouette, { insert: false })
        : baseSilhouette.subtract(adjustedSilhouette, { insert: false });
    if (changedArea.isEmpty()) return [];

    let coveringSilhouette: paper.PathItem | null = null;
    for (const coveringLayer of coveringLayers) {
      if (!coveringLayer.visible) continue;
      const silhouette = toSilhouette(coveringLayer, coveringLayer.primitives);
      if (!silhouette) continue;
      coveringSilhouette = coveringSilhouette
        ? coveringSilhouette.unite(silhouette, { insert: false })
        : silhouette;
    }

    const coveredArea = coveringSilhouette
      ? changedArea.intersect(coveringSilhouette, { insert: false })
      : null;
    const exposedArea = coveringSilhouette
      ? changedArea.subtract(coveringSilhouette, { insert: false })
      : changedArea;
    const toInspectionPrimitive = (
      area: paper.PathItem | null,
      id: string,
      color: string,
    ): SvgPrimitive | null => {
      if (!area || area.isEmpty()) return null;
      area.transform(
        new scope.Matrix(
          1 / (scaleX * paperUnitsPerCm),
          0,
          0,
          1 / (scaleY * paperUnitsPerCm),
          viewBox.x,
          viewBox.y,
        ),
      );
      return {
        id: `${id}-${layer.id}`,
        tagName: 'path',
        attributes: { d: area.pathData, fill: color, stroke: 'none' },
        paintType: 'fill',
        originalColor: color,
        order: Number.MAX_SAFE_INTEGER,
      };
    };

    return [
      toInspectionPrimitive(exposedArea, 'contour-inspection-exposed', '#f59e0b'),
      toInspectionPrimitive(coveredArea, 'contour-inspection-covered', '#2563eb'),
    ].filter((primitive): primitive is SvgPrimitive => primitive !== null);
  } finally {
    scope.remove();
  }
}
