export type AppStep = 'gallery' | 'configure' | 'review' | 'batch';

export const TRANSPARENT_BACKGROUND = 'transparent';

export type CrossShape = 'crosshair' | 'plus' | 'arrow' | 'tmark' | 'target';

export type CrossPreset = 'left-right' | 'top-bottom' | 'four-sides' | 'custom';

export type CrossPairAxis = 'horizontal' | 'vertical';

/**
 * Coordinates in cm relative to the design box's top-left corner (0, 0).
 * Negative values are outside left/top; values > designWidthCm / designHeightCm are outside right/bottom.
 */
export interface CrossPoint {
  id: string;
  xCm: number;
  yCm: number;
  /** Orientation hint used by directional marks like 'arrow' or 'tmark'. */
  direction: 'left' | 'right' | 'top' | 'bottom' | 'center';
  /** Points with the same pairId are reflected across the design centerline. */
  pairId?: string;
  pairAxis?: CrossPairAxis;
  /** The anchor point stays at its absolute coordinate when artwork is resized. */
  pairAnchor?: boolean;
}

export interface CrossConfig {
  shape: CrossShape;
  preset: CrossPreset;
  /** Offset distance from the design bounding edge in cm (used by presets). */
  offsetCm: number;
  /** Outer size (diameter/span) of each cross mark in cm. */
  sizeCm: number;
  /** Stroke thickness of cross mark in mm. */
  strokeMm: number;
  /** Default interaction mode while placing custom points. */
  customMode: 'mirror' | 'manual';
  /** Active cross mark coordinates (always in cm relative to design top-left). */
  points: CrossPoint[];
}

export interface DesignRecord {
  id: string;
  title: string;
  catalogNumber?: number;
  fileName: string;
  svgContent: string;
  previewUrl?: string;
  previewFallbackUrl?: string;
  previewError?: string;
  storagePath?: string;
  colorCount: number;
  aspectRatio: number; // width / height
  palette: string[]; // preview hex swatches
  createdAt: string;
  isSample?: boolean;
}

export type DesignCatalogFilter = 'all' | 'newest' | 'black-and-white' | 'color';

export interface ParsedSvgMeta {
  viewBox: { x: number; y: number; width: number; height: number };
  aspectRatio: number;
  colors: string[];
}

export interface SvgPrimitive {
  id: string;
  /** Normalized SVG markup (with explicit inline presentation attrs, no class references). */
  tagName: string;
  attributes: Record<string, string>;
  /** Original color role: fill or stroke */
  paintType: 'fill' | 'stroke';
  originalColor: string;
  /** Preserves original painter order in the source SVG */
  order: number;
}

export interface ColorLayer {
  id: string;
  name: string;
  color: string; // #RRGGBB
  kind?: 'white-underbase';
  /** Positive values expand the plate; negative values inset it. */
  contourMm?: number;
  contourPrimitiveIds?: string[];
  contourSourcePrimitives?: SvgPrimitive[];
  contourOtherPrimitives?: SvgPrimitive[];
  mergedSourceLayerIds?: string[];
  originalColors: string[];
  visible: boolean;
  primitives: SvgPrimitive[];
}

export type PdfExportMode = 'color' | 'bw' | 'both';

export interface PdfExportOptions {
  mode: PdfExportMode;
  gapCm: number; // default 1.0 cm
  marginCm: number; // outer page margin
  includeLabels: boolean;
  includeShirtBgOnColor: boolean;
  shirtBgColor: string;
  designWidthCm: number;
  designHeightCm: number;
  fileName: string;
}

export interface AuthSessionState {
  isConfigured: boolean;
  isAdmin: boolean;
  email: string | null;
  mode: 'supabase' | 'demo';
}
