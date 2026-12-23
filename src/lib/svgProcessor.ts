import { colorDistance, getColorNameId, normalizeColor } from './colorNames';
import type {
  ColorLayer,
  ParsedSvgMeta,
  SvgPrimitive,
  UnderbaseConfig,
} from '../types';

const SHAPE_TAGS = new Set([
  'path',
  'rect',
  'circle',
  'ellipse',
  'polygon',
  'polyline',
  'line',
]);

// Fill small cutouts while preserving substantial counters such as letter holes.
const UNDERBASE_HOLE_AREA_THRESHOLD = 0.02;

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

  return new XMLSerializer().serializeToString(svg);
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

export function analyzeSvgMetadata(rawSvg: string): ParsedSvgMeta {
  const { meta } = extractSvgPrimitivesAndMeta(rawSvg);
  return meta;
}

/**
 * Splits an SVG into editable ColorLayer objects ready for review, merging, underbase & PDF export.
 */
export function separateSvgColors(rawSvg: string): {
  viewBox: { x: number; y: number; width: number; height: number };
  layers: ColorLayer[];
} {
  const { meta, primitivesByColor, orderedColors } = extractSvgPrimitivesAndMeta(rawSvg);

  // Deduplicate Indonesian names if two distinct shades map to the same name
  const nameCounts = new Map<string, number>();
  const layers: ColorLayer[] = orderedColors.map((hex, idx) => {
    const baseName = getColorNameId(hex);
    const seen = (nameCounts.get(baseName) ?? 0) + 1;
    nameCounts.set(baseName, seen);
    const displayName = seen === 1 ? baseName : `${baseName} ${seen}`;

    return {
      id: `layer-${idx}-${hex.replace('#', '')}`,
      name: displayName,
      color: hex,
      originalColors: [hex],
      visible: true,
      includeInUnderbase: true,
      primitives: primitivesByColor.get(hex) ?? [],
    };
  });

  return { viewBox: meta.viewBox, layers };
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
  const toMerge = layers.filter((l) => mergeSet.has(l.id) && !l.isUnderbase);
  if (toMerge.length < 2) return layers;

  // Choose dominant layer (most primitives) as default color if not explicitly given
  const dominant = [...toMerge].sort((a, b) => b.primitives.length - a.primitives.length)[0];
  const mergedColor = normalizeColor(targetColor) ?? dominant.color;
  const mergedName = targetName?.trim() || dominant.name;

  const combinedPrimitives = toMerge
    .flatMap((l) => l.primitives)
    .sort((a, b) => a.order - b.order);

  const originalColors = Array.from(new Set(toMerge.flatMap((l) => l.originalColors)));
  const mergedLayer: ColorLayer = {
    id: `merged-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: mergedName,
    color: mergedColor,
    originalColors,
    visible: toMerge.some((l) => l.visible),
    includeInUnderbase: toMerge.some((l) => l.includeInUnderbase),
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

/**
 * Auto-merges layers whose colors fall within the perceptual RGB distance threshold.
 */
export function autoMergeSimilarLayers(layers: ColorLayer[], threshold: number): ColorLayer[] {
  if (threshold <= 0 || layers.length < 2) return layers;
  const groups: ColorLayer[][] = [];

  for (const layer of layers) {
    if (layer.isUnderbase) continue;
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
    return {
      id: `auto-${dominant.id}`,
      name: dominant.name,
      color: dominant.color,
      originalColors: Array.from(new Set(grp.flatMap((g) => g.originalColors))),
      visible: grp.some((g) => g.visible),
      includeInUnderbase: grp.some((g) => g.includeInUnderbase),
      primitives: grp.flatMap((g) => g.primitives).sort((a, b) => a.order - b.order),
    };
  });
}

/**
 * Builds the solid Blok Dasar (Underbase) silhouette layer from all active layers.
 */
export async function buildUnderbaseLayer(
  layers: ColorLayer[],
  config: UnderbaseConfig
): Promise<ColorLayer | null> {
  if (!config.enabled) return null;
  const sourceLayers = layers.filter((l) => l.visible && l.includeInUnderbase && !l.isUnderbase);
  const sourcePrimitives = sourceLayers
    .flatMap((l) => l.primitives)
    .sort((a, b) => a.order - b.order);

  if (sourcePrimitives.length === 0) return null;

  const paper = (await import('paper')).default;
  const scope = new paper.PaperScope();
  const canvas = document.createElement('canvas');
  scope.setup(canvas);

  try {
    const markup = sourcePrimitives
      .map((primitive) => {
        const attributes: Record<string, string> = {
          ...primitive.attributes,
          opacity: '1',
        };
        delete attributes['fill-opacity'];
        delete attributes['stroke-opacity'];
        if (primitive.paintType === 'fill') {
          attributes.fill = '#000000';
          attributes.stroke = 'none';
        } else {
          attributes.fill = 'none';
          attributes.stroke = '#000000';
        }
        const attrString = Object.entries(attributes)
          .map(([name, value]) => `${name}="${escapeXmlAttr(value)}"`)
          .join(' ');
        return `<${primitive.tagName} ${attrString}/>`;
      })
      .join('');
    const imported = scope.project.importSVG(
      `<svg xmlns="http://www.w3.org/2000/svg">${markup}</svg>`,
      { insert: false, applyMatrix: true, expandShapes: true }
    );
    type PathItemType = InstanceType<typeof paper.PathItem>;
    const pathItems = (imported.getItems({ class: scope.PathItem }) as PathItemType[])
      .filter((path) => !(path.parent instanceof scope.PathItem));
    const filledShapes: PathItemType[] = [];

    for (const path of pathItems) {
      if (path.fillColor) {
        path.fillColor = '#000000';
        path.strokeColor = null;
        filledShapes.push(path);
      } else if (path.strokeColor) {
        const outline = path.outline({ insert: false });
        path.remove();
        outline.fillColor = '#000000';
        filledShapes.push(outline);
      }
    }

    if (filledShapes.length === 0) return null;

    let silhouette =
      filledShapes.length === 1
        ? filledShapes[0]
        : filledShapes[0].unite(filledShapes.slice(1), { insert: false });

    if (silhouette instanceof scope.CompoundPath) {
      const contours = silhouette.children.filter(
        (child): child is InstanceType<typeof paper.Path> => child instanceof scope.Path
      );
      const parents = new Map<
        InstanceType<typeof paper.Path>,
        InstanceType<typeof paper.Path> | null
      >();

      for (const contour of contours) {
        const enclosingContours = contours
          .filter(
            (candidate) =>
              candidate !== contour &&
              Math.abs(candidate.area) > Math.abs(contour.area) &&
              candidate.contains(contour.interiorPoint)
          )
          .sort((a, b) => Math.abs(a.area) - Math.abs(b.area));
        parents.set(contour, enclosingContours[0] ?? null);
      }

      const smallHoles = new Set(contours.filter((contour) => {
        let depth = 0;
        let parent = parents.get(contour) ?? null;
        while (parent) {
          depth++;
          parent = parents.get(parent) ?? null;
        }

        if (depth % 2 === 0) return false;
        const enclosingContour = parents.get(contour);
        return Boolean(
          enclosingContour &&
          Math.abs(contour.area) / Math.abs(enclosingContour.area) < UNDERBASE_HOLE_AREA_THRESHOLD
        );
      }));

      const fillContours = new Set(smallHoles);
      for (const contour of contours) {
        let parent = parents.get(contour) ?? null;
        while (parent) {
          if (smallHoles.has(parent)) {
            fillContours.add(contour);
            break;
          }
          parent = parents.get(parent) ?? null;
        }
      }

      for (const contour of fillContours) {
        contour.remove();
      }
    }

    if (!silhouette.pathData) {
      throw new Error('Geometri gabungan Blok Dasar tidak menghasilkan path SVG.');
    }

    const primitives: SvgPrimitive[] = [
      {
        id: 'underbase-0',
        tagName: 'path',
        attributes: {
          d: silhouette.pathData,
          'fill-rule': silhouette.fillRule,
        },
        paintType: 'fill',
        originalColor: '#000000',
        order: 0,
      },
    ];

    return {
      id: 'underbase-layer',
      name: config.name.trim() || 'Blok Dasar (Underbase)',
      color: normalizeColor(config.color) ?? '#FFFFFF',
      originalColors: ['UNDERBASE'],
      visible: true,
      includeInUnderbase: false,
      primitives,
      isUnderbase: true,
    };
  } finally {
    scope.remove();
  }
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
  mode: 'color' | 'bw',
  options?: { chokeSvgUnits?: number; chokeMaskColor?: string }
): string {
  const inkColor = mode === 'bw' ? '#000000' : layer.color;
  const chokeWidth = layer.isUnderbase && options?.chokeSvgUnits ? options.chokeSvgUnits * 2 : 0;
  const chokeColor = options?.chokeMaskColor ?? '#FFFFFF';

  const renderShape = (p: SvgPrimitive, forceChokeStroke: boolean): string => {
    const attrs: Record<string, string> = { ...p.attributes };
    if (p.paintType === 'fill') {
      attrs.fill = inkColor;
      if (forceChokeStroke && chokeWidth > 0) {
        attrs.stroke = chokeColor;
        attrs['stroke-width'] = String(Number(chokeWidth.toFixed(4)));
        attrs['stroke-linejoin'] = 'round';
      } else {
        attrs.stroke = 'none';
      }
    } else {
      attrs.fill = 'none';
      attrs.stroke = inkColor;
      if (forceChokeStroke && chokeWidth > 0) {
        const origSw = parseFloat(attrs['stroke-width'] ?? '1');
        attrs['stroke-width'] = String(Number(Math.max(0.1, origSw - chokeWidth).toFixed(4)));
      }
    }
    const attrStr = Object.entries(attrs)
      .map(([k, v]) => `${k}="${escapeXmlAttr(v)}"`)
      .join(' ');
    return `<${p.tagName} ${attrStr}/>`;
  };

  if (layer.isUnderbase && chokeWidth > 0) {
    // Draw solid silhouette first, then thin choke mask edge only around stroke-capable paths
    return layer.primitives.map((p) => renderShape(p, true)).join('');
  }
  return layer.primitives.map((p) => renderShape(p, false)).join('');
}

/**
 * Composes an SVG string for the complete design (used for Configure preview).
 */
export function composeDesignMarkup(
  layers: ColorLayer[],
  mode: 'color' | 'bw' = 'color'
): string {
  const visible = layers.filter((l) => l.visible && !l.isUnderbase);
  const all = visible
    .flatMap((l) => l.primitives.map((p) => ({ p, color: l.color })))
    .sort((a, b) => a.p.order - b.p.order);

  return all
    .map(({ p, color }) => {
      const ink = mode === 'bw' ? '#000000' : color;
      const attrs: Record<string, string> = { ...p.attributes };
      if (p.paintType === 'fill') {
        attrs.fill = ink;
        attrs.stroke = 'none';
      } else {
        attrs.fill = 'none';
        attrs.stroke = ink;
      }
      const attrStr = Object.entries(attrs)
        .map(([k, v]) => `${k}="${escapeXmlAttr(v)}"`)
        .join(' ');
      return `<${p.tagName} ${attrStr}/>`;
    })
    .join('');
}

export function svgStringToDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
