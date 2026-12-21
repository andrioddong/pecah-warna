import { useMemo, useRef, useState, type PointerEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Lock,
  Plus,
  RotateCcw,
  Trash2,
  Unlock,
} from 'lucide-react';
import {
  buildPresetPoints,
  computeArtboardBounds,
  CROSS_PRESET_OPTIONS,
  CROSS_SHAPE_OPTIONS,
  getCrossStrokeForBg,
  inferDirectionForPoint,
  renderCrossMarkSvg,
} from '../lib/crossMarks';
import { cropSvgToBounds, svgStringToDataUrl } from '../lib/svgProcessor';
import type { CrossConfig, CrossPoint, CrossPreset, CrossShape, DesignRecord } from '../types';

const SHIRT_SWATCHES = ['#FFFFFF', '#171717', '#1E3A5F', '#6D1A22', '#1D3A2A', '#E9DFC9'];

interface ConfigureViewProps {
  design: DesignRecord;
  viewBox: { x: number; y: number; width: number; height: number };
  designWidthCm: number;
  designHeightCm: number;
  lockRatio: boolean;
  crossConfig: CrossConfig;
  shirtBgColor: string;
  onChangeSize: (widthCm: number, heightCm: number) => void;
  onToggleLockRatio: () => void;
  onChangeCrossConfig: (next: CrossConfig) => void;
  onChangeShirtBg: (hex: string) => void;
  onBackToGallery: () => void;
  onProcess: () => void;
}

function ShapeMiniIcon({ shape }: { shape: CrossShape }) {
  const markup = renderCrossMarkSvg(
    { id: 'ico', xCm: 0, yCm: 0, direction: 'left' },
    shape,
    18,
    16,
    'currentColor'
  );
  return (
    <svg
      width="24"
      height="24"
      viewBox="-12 -12 24 24"
      dangerouslySetInnerHTML={{ __html: markup }}
    />
  );
}

export function ConfigureView({
  design,
  viewBox,
  designWidthCm,
  designHeightCm,
  lockRatio,
  crossConfig,
  shirtBgColor,
  onChangeSize,
  onToggleLockRatio,
  onChangeCrossConfig,
  onChangeShirtBg,
  onBackToGallery,
  onProcess,
}: ConfigureViewProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [selectedPointId, setSelectedPointId] = useState<string | null>(null);
  const [alignmentGuides, setAlignmentGuides] = useState<{ x?: number; y?: number }>({});

  const aspectRatio = viewBox.width / viewBox.height;

  // Give generous visual padding in custom mode so users can click anywhere outside the design
  const canvasPadding = crossConfig.preset === 'custom' ? Math.max(2.2, crossConfig.offsetCm + 1.2) : 0.8;
  const bounds = useMemo(
    () => computeArtboardBounds(designWidthCm, designHeightCm, crossConfig, canvasPadding),
    [designWidthCm, designHeightCm, crossConfig, canvasPadding]
  );

  // Actual tight export bounds (without extra custom workspace padding)
  const exportBounds = useMemo(
    () => computeArtboardBounds(designWidthCm, designHeightCm, crossConfig, 0.25),
    [designWidthCm, designHeightCm, crossConfig]
  );

  const crossColor = getCrossStrokeForBg(shirtBgColor);
  const guideStroke = crossColor === '#FFFFFF' ? 'rgba(255,255,255,0.28)' : 'rgba(22,22,20,0.2)';

  const handleWidthInput = (raw: string) => {
    const val = parseFloat(raw);
    if (!Number.isFinite(val) || val <= 0) return;
    const clampedW = Math.min(120, Math.max(1, val));
    const nextH = lockRatio ? Number((clampedW / aspectRatio).toFixed(2)) : designHeightCm;
    onChangeSize(Number(clampedW.toFixed(2)), nextH);
  };

  const handleHeightInput = (raw: string) => {
    const val = parseFloat(raw);
    if (!Number.isFinite(val) || val <= 0) return;
    const clampedH = Math.min(120, Math.max(1, val));
    const nextW = lockRatio ? Number((clampedH * aspectRatio).toFixed(2)) : designWidthCm;
    onChangeSize(nextW, Number(clampedH.toFixed(2)));
  };

  const applyQuickWidth = (w: number) => {
    const h = Number((w / aspectRatio).toFixed(2));
    onChangeSize(w, h);
  };

  const handlePresetChange = (preset: CrossPreset) => {
    if (preset === 'custom') {
      onChangeCrossConfig({ ...crossConfig, preset: 'custom', points: [] });
      setSelectedPointId(null);
      setAlignmentGuides({});
      return;
    }
    setSelectedPointId(null);
    setAlignmentGuides({});
    onChangeCrossConfig({
      ...crossConfig,
      preset,
      points: buildPresetPoints(preset, designWidthCm, designHeightCm, crossConfig.offsetCm),
    });
  };

  const handleOffsetChange = (offsetCm: number) => {
    if (crossConfig.preset === 'custom') {
      onChangeCrossConfig({ ...crossConfig, offsetCm });
    } else {
      onChangeCrossConfig({
        ...crossConfig,
        offsetCm,
        points: buildPresetPoints(crossConfig.preset, designWidthCm, designHeightCm, offsetCm),
      });
    }
  };

  const clientToSvgCm = (clientX: number, clientY: number) => {
    const svgEl = svgRef.current;
    if (!svgEl) return null;
    const ctm = svgEl.getScreenCTM();
    if (!ctm) return null;
    const pt = svgEl.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    const res = pt.matrixTransform(ctm.inverse());
    return {
      xCm: Number(res.x.toFixed(2)),
      yCm: Number(res.y.toFixed(2)),
    };
  };

  const alignPointToGuides = (
    pos: { xCm: number; yCm: number },
    excludeId?: string
  ) => {
    const thresholdCm = 0.25;
    let nearestX: number | undefined;
    let nearestY: number | undefined;
    let deltaX = thresholdCm;
    let deltaY = thresholdCm;

    crossConfig.points.forEach((point) => {
      if (point.id === excludeId) return;
      const xDistance = Math.abs(pos.xCm - point.xCm);
      const yDistance = Math.abs(pos.yCm - point.yCm);
      if (xDistance < deltaX) {
        nearestX = point.xCm;
        deltaX = xDistance;
      }
      if (yDistance < deltaY) {
        nearestY = point.yCm;
        deltaY = yDistance;
      }
    });

    return {
      point: {
        ...pos,
        xCm: nearestX ?? pos.xCm,
        yCm: nearestY ?? pos.yCm,
      },
      guides: {
        ...(nearestX === undefined ? {} : { x: nearestX }),
        ...(nearestY === undefined ? {} : { y: nearestY }),
      },
    };
  };

  const handleCanvasPointerMove = (e: PointerEvent<SVGSVGElement>) => {
    if (crossConfig.preset !== 'custom' || draggingId) return;
    const pos = clientToSvgCm(e.clientX, e.clientY);
    if (!pos) return;
    setAlignmentGuides(alignPointToGuides(pos).guides);
  };

  const handleCanvasPointerDown = (e: PointerEvent<SVGSVGElement>) => {
    if (crossConfig.preset !== 'custom') return;
    if ((e.target as Element).closest('[data-cross-point="true"]')) return;
    const pos = clientToSvgCm(e.clientX, e.clientY);
    if (!pos) return;
    const aligned = alignPointToGuides(pos);
    const newPt: CrossPoint = {
      id: `custom-${crypto.randomUUID()}`,
      xCm: aligned.point.xCm,
      yCm: aligned.point.yCm,
      direction: inferDirectionForPoint(
        aligned.point.xCm,
        aligned.point.yCm,
        designWidthCm,
        designHeightCm
      ),
    };
    setAlignmentGuides(aligned.guides);
    setSelectedPointId(newPt.id);
    onChangeCrossConfig({
      ...crossConfig,
      preset: 'custom',
      points: [...crossConfig.points, newPt],
    });
  };

  const handlePointPointerDown = (e: PointerEvent<SVGGElement>, ptId: string) => {
    e.stopPropagation();
    setSelectedPointId(ptId);
    setDraggingId(ptId);
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
  };

  const handlePointPointerMove = (e: PointerEvent<SVGGElement>) => {
    if (!draggingId) return;
    const pos = clientToSvgCm(e.clientX, e.clientY);
    if (!pos) return;
    const aligned = alignPointToGuides(pos, draggingId);
    setAlignmentGuides(aligned.guides);
    onChangeCrossConfig({
      ...crossConfig,
      preset: 'custom',
      points: crossConfig.points.map((pt) =>
        pt.id === draggingId
          ? {
              ...pt,
              xCm: aligned.point.xCm,
              yCm: aligned.point.yCm,
              direction: inferDirectionForPoint(
                aligned.point.xCm,
                aligned.point.yCm,
                designWidthCm,
                designHeightCm
              ),
            }
          : pt
      ),
    });
  };

  const handlePointPointerUp = () => {
    setDraggingId(null);
    setAlignmentGuides({});
  };

  const updatePointCoord = (id: string, axis: 'xCm' | 'yCm', value: string) => {
    const num = parseFloat(value);
    if (!Number.isFinite(num)) return;
    setSelectedPointId(id);
    onChangeCrossConfig({
      ...crossConfig,
      preset: 'custom',
      points: crossConfig.points.map((pt) => {
        if (pt.id !== id) return pt;
        const nextX = axis === 'xCm' ? num : pt.xCm;
        const nextY = axis === 'yCm' ? num : pt.yCm;
        return {
          ...pt,
          xCm: nextX,
          yCm: nextY,
          direction: inferDirectionForPoint(nextX, nextY, designWidthCm, designHeightCm),
        };
      }),
    });
  };

  const removePoint = (id: string) => {
    onChangeCrossConfig({
      ...crossConfig,
      preset: 'custom',
      points: crossConfig.points.filter((pt) => pt.id !== id),
    });
    if (selectedPointId === id) setSelectedPointId(null);
  };

  const mirrorPoint = (id: string, axis: 'horizontal' | 'vertical') => {
    const source = crossConfig.points.find((point) => point.id === id);
    if (!source) return;

    const mirroredX =
      axis === 'horizontal' ? Number((designWidthCm - source.xCm).toFixed(2)) : source.xCm;
    const mirroredY =
      axis === 'vertical' ? Number((designHeightCm - source.yCm).toFixed(2)) : source.yCm;
    const existing = crossConfig.points.find(
      (point) =>
        point.id !== source.id &&
        Math.abs(point.xCm - mirroredX) < 0.01 &&
        Math.abs(point.yCm - mirroredY) < 0.01
    );
    if (existing) {
      setSelectedPointId(existing.id);
      return;
    }

    const mirroredPoint: CrossPoint = {
      id: `custom-${crypto.randomUUID()}`,
      xCm: mirroredX,
      yCm: mirroredY,
      direction: inferDirectionForPoint(mirroredX, mirroredY, designWidthCm, designHeightCm),
    };
    onChangeCrossConfig({
      ...crossConfig,
      preset: 'custom',
      points: [...crossConfig.points, mirroredPoint],
    });
    setSelectedPointId(mirroredPoint.id);
  };

  const addCustomCenterPoint = () => {
    const next: CrossPoint = {
      id: `custom-${Date.now()}`,
      xCm: Number((designWidthCm + crossConfig.offsetCm).toFixed(2)),
      yCm: Number((designHeightCm / 2).toFixed(2)),
      direction: 'right',
    };
    onChangeCrossConfig({
      ...crossConfig,
      preset: 'custom',
      points: [...crossConfig.points, next],
    });
    setSelectedPointId(next.id);
  };

  const resetToFourSides = () => {
    onChangeCrossConfig({
      ...crossConfig,
      preset: 'four-sides',
      points: buildPresetPoints('four-sides', designWidthCm, designHeightCm, crossConfig.offsetCm),
    });
  };

  const designDataUrl = useMemo(
    () =>
      svgStringToDataUrl(
        cropSvgToBounds(design.svgContent, {
          x: viewBox.x,
          y: viewBox.y,
          width: viewBox.width,
          height: viewBox.height,
        })
      ),
    [design.svgContent, viewBox]
  );

  return (
    <section>
      <div className="workbench">
        {/* Left Control Rail */}
        <aside className="panel-rail">
          <div className="panel-card">
            <div className="selected-design-mini">
              <div className="mini-thumb">
                <img src={designDataUrl} alt={design.title} />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 700, fontSize: 13.5, lineHeight: 1.25 }}>
                  {design.title}
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginTop: 2 }}>
                  <span className="mono">{design.colorCount}</span> warna · rasio{' '}
                  <span className="mono">{aspectRatio.toFixed(2)}</span>
                </div>
              </div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={onBackToGallery}>
                <ArrowLeft size={13} />
                Ganti
              </button>
            </div>
          </div>

          <div className="panel-card">
            <div className="panel-card-header">
              <h2 className="panel-title">Ukuran Cetak (cm)</h2>
            </div>

            <div className="dim-grid">
              <div>
                <label className="field-label" htmlFor="design-width-cm">
                  Lebar
                </label>
                <div className="input-unit-wrap">
                  <input
                    id="design-width-cm"
                    type="number"
                    min="1"
                    max="120"
                    step="0.5"
                    className="input"
                    value={designWidthCm}
                    onChange={(e) => handleWidthInput(e.target.value)}
                  />
                  <span className="input-unit">cm</span>
                </div>
              </div>

              <button
                id="lock-ratio-btn"
                type="button"
                className={`lock-ratio-btn ${lockRatio ? 'active' : ''}`}
                title={lockRatio ? 'Rasio terkunci (klik untuk lepas)' : 'Rasio bebas (klik untuk kunci)'}
                onClick={onToggleLockRatio}
              >
                {lockRatio ? <Lock size={14} /> : <Unlock size={14} />}
              </button>

              <div>
                <label className="field-label" htmlFor="design-height-cm">
                  Tinggi
                </label>
                <div className="input-unit-wrap">
                  <input
                    id="design-height-cm"
                    type="number"
                    min="1"
                    max="120"
                    step="0.5"
                    className="input"
                    value={designHeightCm}
                    onChange={(e) => handleHeightInput(e.target.value)}
                  />
                  <span className="input-unit">cm</span>
                </div>
              </div>
            </div>

            <div className="chip-row">
              {[
                { label: 'Logo 8 cm', w: 8 },
                { label: 'Dada 12 cm', w: 12 },
                { label: 'A4 20 cm', w: 20 },
                { label: 'A3 28 cm', w: 28 },
              ].map((preset) => (
                <button
                  key={preset.w}
                  type="button"
                  className={`chip-btn ${Math.abs(designWidthCm - preset.w) < 0.2 ? 'active' : ''}`}
                  onClick={() => applyQuickWidth(preset.w)}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="panel-card">
            <div className="panel-card-header">
              <h2 className="panel-title">Bentuk Cross / Panah</h2>
            </div>

            <div className="shape-grid">
              {CROSS_SHAPE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  id={`cross-shape-${opt.id}`}
                  type="button"
                  className={`shape-option ${crossConfig.shape === opt.id ? 'active' : ''}`}
                  title={opt.desc}
                  onClick={() => onChangeCrossConfig({ ...crossConfig, shape: opt.id })}
                >
                  <ShapeMiniIcon shape={opt.id} />
                  <span>{opt.label}</span>
                </button>
              ))}
            </div>

            <div className="panel-card-header" style={{ marginTop: 16, marginBottom: 8 }}>
              <h2 className="panel-title">Posisi Cross</h2>
            </div>

            <div className="preset-grid">
              {CROSS_PRESET_OPTIONS.map((preset) => (
                <button
                  key={preset.id}
                  id={`cross-preset-${preset.id}`}
                  type="button"
                  className={`chip-btn ${crossConfig.preset === preset.id ? 'active' : ''}`}
                  onClick={() => handlePresetChange(preset.id)}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            {crossConfig.preset !== 'custom' ? (
              <div className="slider-row">
                <div className="slider-head">
                  <span>Jarak dari Desain</span>
                  <span className="mono">{crossConfig.offsetCm.toFixed(1)} cm</span>
                </div>
                <input
                  id="cross-offset-slider"
                  type="range"
                  min="0.3"
                  max="4.0"
                  step="0.1"
                  className="range-input"
                  value={crossConfig.offsetCm}
                  onChange={(e) => handleOffsetChange(parseFloat(e.target.value))}
                />
              </div>
            ) : (
              <div className="custom-hint-box">
                <strong>Mode Custom aktif:</strong> Klik area kanvas untuk menambah tanda cross
                baru, atau <strong>geser (drag)</strong> tanda cross langsung ke posisi yang
                diinginkan. Garis bantu akan muncul saat posisi sejajar dengan cross lain.
                <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={addCustomCenterPoint}
                  >
                    <Plus size={12} />
                    Tambah Titik
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={resetToFourSides}
                  >
                    <RotateCcw size={12} />
                    Reset
                  </button>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={!selectedPointId}
                    onClick={() => selectedPointId && mirrorPoint(selectedPointId, 'horizontal')}
                  >
                    Cermin kiri-kanan
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={!selectedPointId}
                    onClick={() => selectedPointId && mirrorPoint(selectedPointId, 'vertical')}
                  >
                    Cermin atas-bawah
                  </button>
                </div>
              </div>
            )}

            <div className="slider-row">
              <div className="slider-head">
                <span>Ukuran Cross</span>
                <span className="mono">{crossConfig.sizeCm.toFixed(1)} cm</span>
              </div>
              <input
                type="range"
                min="0.5"
                max="2.2"
                step="0.1"
                className="range-input"
                value={crossConfig.sizeCm}
                onChange={(e) =>
                  onChangeCrossConfig({ ...crossConfig, sizeCm: parseFloat(e.target.value) })
                }
              />
            </div>

            <div className="slider-row">
              <div className="slider-head">
                <span>Tebal Garis Cross</span>
                <span className="mono">{crossConfig.strokeMm.toFixed(2)} mm</span>
              </div>
              <input
                type="range"
                min="0.15"
                max="1.0"
                step="0.05"
                className="range-input"
                value={crossConfig.strokeMm}
                onChange={(e) =>
                  onChangeCrossConfig({ ...crossConfig, strokeMm: parseFloat(e.target.value) })
                }
              />
            </div>

            {crossConfig.preset === 'custom' && crossConfig.points.length > 0 && (
              <div className="point-list">
                {crossConfig.points.map((pt, idx) => (
                  <div key={pt.id} className="point-item">
                    <span className="mono" style={{ fontWeight: 700, color: 'var(--ink-muted)' }}>
                      #{idx + 1}
                    </span>
                    <input
                      type="number"
                      step="0.1"
                      aria-label={`X titik ${idx + 1}`}
                      value={pt.xCm}
                      onFocus={() => setSelectedPointId(pt.id)}
                      onChange={(e) => updatePointCoord(pt.id, 'xCm', e.target.value)}
                    />
                    <input
                      type="number"
                      step="0.1"
                      aria-label={`Y titik ${idx + 1}`}
                      value={pt.yCm}
                      onFocus={() => setSelectedPointId(pt.id)}
                      onChange={(e) => updatePointCoord(pt.id, 'yCm', e.target.value)}
                    />
                    <button
                      type="button"
                      className="btn btn-danger-ghost btn-icon"
                      style={{ width: 24, height: 24, padding: 2 }}
                      onClick={() => removePoint(pt.id)}
                      title="Hapus titik cross"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <button
            id="process-separation-btn"
            type="button"
            className="btn btn-primary btn-lg btn-full"
            onClick={onProcess}
          >
            Proses Pecah Warna
            <ArrowRight size={17} />
          </button>
        </aside>

        {/* Right Live Artboard */}
        <div className="canvas-stage-card">
          <div className="canvas-topbar">
            <div className="canvas-stats">
              <span>
                Desain: <strong>{designWidthCm.toFixed(1)} × {designHeightCm.toFixed(1)} cm</strong>
              </span>
              <span>
                Area + Cross:{' '}
                <strong>
                  {exportBounds.widthCm.toFixed(1)} × {exportBounds.heightCm.toFixed(1)} cm
                </strong>
              </span>
              <span>
                Cross: <strong>{crossConfig.points.length} titik</strong>
              </span>
            </div>

            <div className="shirt-picker">
              <span>Warna Kain:</span>
              {SHIRT_SWATCHES.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  className={`shirt-swatch ${shirtBgColor.toUpperCase() === hex ? 'active' : ''}`}
                  style={{ background: hex }}
                  title={`Pratinjau warna kain ${hex}`}
                  onClick={() => onChangeShirtBg(hex)}
                />
              ))}
              <input
                type="color"
                className="shirt-color-input"
                value={shirtBgColor}
                title="Pilih warna kain custom"
                onChange={(e) => onChangeShirtBg(e.target.value.toUpperCase())}
              />
            </div>
          </div>

          <div className="canvas-viewport">
            <div className="artboard-sheet" style={{ backgroundColor: shirtBgColor }}>
              <svg
                ref={svgRef}
                className={`artboard-svg ${crossConfig.preset === 'custom' ? 'custom-cursor' : ''}`}
                viewBox={`${bounds.minX} ${bounds.minY} ${bounds.widthCm} ${bounds.heightCm}`}
                onPointerDown={handleCanvasPointerDown}
                onPointerMove={handleCanvasPointerMove}
                onPointerLeave={() => !draggingId && setAlignmentGuides({})}
              >
                {/* Dashed guide around design bounding box */}
                <rect
                  x={0}
                  y={0}
                  width={designWidthCm}
                  height={designHeightCm}
                  fill="none"
                  stroke={guideStroke}
                  strokeWidth={Math.max(0.03, bounds.widthCm * 0.0025)}
                  strokeDasharray={`${bounds.widthCm * 0.015} ${bounds.widthCm * 0.012}`}
                />

                {/* Design Vector Preview */}
                <image
                  href={designDataUrl}
                  x={0}
                  y={0}
                  width={designWidthCm}
                  height={designHeightCm}
                  preserveAspectRatio="none"
                  style={{ pointerEvents: 'none' }}
                />

                {alignmentGuides.y !== undefined && (
                  <line
                    x1={bounds.minX}
                    y1={alignmentGuides.y}
                    x2={bounds.maxX}
                    y2={alignmentGuides.y}
                    stroke={crossColor}
                    strokeWidth={Math.max(0.025, bounds.widthCm * 0.0015)}
                    strokeDasharray={`${bounds.widthCm * 0.012} ${bounds.widthCm * 0.01}`}
                    pointerEvents="none"
                  />
                )}
                {alignmentGuides.x !== undefined && (
                  <line
                    x1={alignmentGuides.x}
                    y1={bounds.minY}
                    x2={alignmentGuides.x}
                    y2={bounds.maxY}
                    stroke={crossColor}
                    strokeWidth={Math.max(0.025, bounds.widthCm * 0.0015)}
                    strokeDasharray={`${bounds.widthCm * 0.012} ${bounds.widthCm * 0.01}`}
                    pointerEvents="none"
                  />
                )}

                {/* Interactive Cross Marks */}
                {crossConfig.points.map((pt) => {
                  const isSelected = selectedPointId === pt.id || draggingId === pt.id;
                  const markup = renderCrossMarkSvg(
                    pt,
                    crossConfig.shape,
                    crossConfig.sizeCm,
                    crossConfig.strokeMm,
                    isSelected ? '#C83E2B' : crossColor
                  );
                  return (
                    <g
                      key={pt.id}
                      data-cross-point="true"
                      className="cross-hit-group"
                      onPointerDown={(e) => handlePointPointerDown(e, pt.id)}
                      onPointerMove={handlePointPointerMove}
                      onPointerUp={handlePointPointerUp}
                      onPointerCancel={handlePointPointerUp}
                    >
                      <circle
                        cx={pt.xCm}
                        cy={pt.yCm}
                        r={Math.max(crossConfig.sizeCm * 0.9, 0.9)}
                        fill="transparent"
                      />
                      <g dangerouslySetInnerHTML={{ __html: markup }} />
                    </g>
                  );
                })}
              </svg>
            </div>
          </div>

          <div className="canvas-footer-hint">
            <span>
              Tip: Kamu tetap bisa menggeser tanda cross langsung di kanvas kapan saja (otomatis
              beralih ke mode <strong>Custom</strong>).
            </span>
            <span className="mono">
              {crossConfig.preset === 'custom' ? 'Klik kanvas = tambah cross' : `Preset: ${crossConfig.preset}`}
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
