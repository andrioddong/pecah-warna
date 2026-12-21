export type AppStep = 'gallery' | 'configure' | 'review';

export type CrossShape = 'crosshair' | 'plus' | 'arrow' | 'tmark' | 'target';

export type CrossPreset = 'left-right' | 'top-bottom' | 'four-sides' | 'custom';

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
  /** Active cross mark coordinates (always in cm relative to design top-left). */
  points: CrossPoint[];
}

export interface DesignRecord {
  id: string;
  title: string;
  fileName: string;
  svgContent: string;
  storagePath?: string;
  colorCount: number;
  aspectRatio: number; // width / height
  palette: string[]; // preview hex swatches
  createdAt: string;
  isSample?: boolean;
}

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
  originalColors: string[];
  visible: boolean;
  includeInUnderbase: boolean;
  primitives: SvgPrimitive[];
  isUnderbase?: boolean;
}

export interface UnderbaseConfig {
  enabled: boolean;
  name: string;
  color: string; // default #FFFFFF
  placement: 'first' | 'last';
  chokeMm: number; // 0 to 1.0 mm visual choke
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
