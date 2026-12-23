import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  AlertCircle,
  Download,
  Eye,
  EyeOff,
  Layers,
  Merge,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { isLightColor } from '../lib/colorNames';
import {
  computeArtboardBounds,
  getCrossStrokeForBg,
  renderCrossMarkSvg,
} from '../lib/crossMarks';
import { calculatePdfLayout } from '../lib/pdfExporter';
import {
  autoMergeSimilarLayers,
  renderLayerPrimitivesMarkup,
} from '../lib/svgProcessor';
import { SHIRT_COLORS } from '../lib/shirtColors';
import type {
  ColorLayer,
  CrossConfig,
  DesignRecord,
  PdfExportOptions,
  UnderbaseConfig,
} from '../types';
import { TRANSPARENT_BACKGROUND } from '../types';

interface ReviewViewProps {
  design: DesignRecord;
  viewBox: { x: number; y: number; width: number; height: number };
  designWidthCm: number;
  designHeightCm: number;
  crossConfig: CrossConfig;
  shirtBgColor: string;
  layers: ColorLayer[];
  finalLayers: ColorLayer[];
  underbaseConfig: UnderbaseConfig;
  underbaseLoading: boolean;
  underbaseError: string | null;
  onChangeShirtBg: (hex: string) => void;
  onChangeLayers: (next: ColorLayer[]) => void;
  onMergeSelected: (ids: string[]) => void;
  onResetLayers: () => void;
  onChangeUnderbase: (next: UnderbaseConfig) => void;
  onBackToConfigure: () => void;
  onOpenPdfModal: () => void;
}

type ReviewViewFilter = 'both' | 'color' | 'bw';

export function ReviewView({
  design,
  viewBox,
  designWidthCm,
  designHeightCm,
  crossConfig,
  shirtBgColor,
  layers,
  finalLayers,
  underbaseConfig,
  underbaseLoading,
  underbaseError,
  onChangeShirtBg,
  onChangeLayers,
  onMergeSelected,
  onResetLayers,
  onChangeUnderbase,
  onBackToConfigure,
  onOpenPdfModal,
}: ReviewViewProps) {
  const [viewFilter, setViewFilter] = useState<ReviewViewFilter>('both');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [autoThreshold, setAutoThreshold] = useState(48);
  const [chokeDraft, setChokeDraft] = useState(underbaseConfig.chokeMm.toFixed(1));
  const chokeDraftRef = useRef(chokeDraft);

  useEffect(() => {
    const draftValue = Number(chokeDraftRef.current);
    if (chokeDraftRef.current.trim() !== '' && draftValue === underbaseConfig.chokeMm) return;
    const nextDraft = underbaseConfig.chokeMm.toFixed(1);
    chokeDraftRef.current = nextDraft;
    setChokeDraft(nextDraft);
  }, [underbaseConfig.chokeMm]);

  const bounds = useMemo(
    () => computeArtboardBounds(designWidthCm, designHeightCm, crossConfig, 0.25),
    [designWidthCm, designHeightCm, crossConfig]
  );

  const scaleX = designWidthCm / viewBox.width;
  const scaleY = designHeightCm / viewBox.height;
  const chokeSvgUnits =
    underbaseConfig.chokeMm > 0
      ? underbaseConfig.chokeMm / 10 / ((scaleX + scaleY) / 2)
      : 0;

  const previewLayoutOptions: PdfExportOptions = useMemo(
    () => ({
      mode: 'both',
      gapCm: 1.0,
      marginCm: 0.6,
      includeLabels: true,
      includeShirtBgOnColor: false,
      shirtBgColor,
      designWidthCm,
      designHeightCm,
      fileName: design.fileName,
    }),
    [design.fileName, designHeightCm, designWidthCm, shirtBgColor]
  );

  const pdfSingleRowLayout = useMemo(
    () =>
      calculatePdfLayout(finalLayers.length, crossConfig, {
        ...previewLayoutOptions,
        mode: 'color',
      }),
    [crossConfig, finalLayers.length, previewLayoutOptions]
  );

  const autoMergePreviewCount = useMemo(
    () => autoMergeSimilarLayers(layers, autoThreshold).length,
    [autoThreshold, layers]
  );

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleMergeClick = () => {
    if (selectedIds.length < 2) return;
    onMergeSelected(selectedIds);
    setSelectedIds([]);
  };

  const handleAutoMerge = () => {
    const merged = autoMergeSimilarLayers(layers, autoThreshold);
    onChangeLayers(merged);
    setSelectedIds([]);
  };

  const updateLayer = (id: string, patch: Partial<ColorLayer>) => {
    onChangeLayers(layers.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  };

  const colorCrossStroke = getCrossStrokeForBg(shirtBgColor);
  const shirtMaskColor =
    shirtBgColor === TRANSPARENT_BACKGROUND ? '#FFFFFF' : shirtBgColor;
  const crossColorSvg = useMemo(
    () =>
      crossConfig.points
        .map((pt) =>
          renderCrossMarkSvg(
            pt,
            crossConfig.shape,
            crossConfig.sizeCm,
            crossConfig.strokeMm,
            colorCrossStroke
          )
        )
        .join(''),
    [colorCrossStroke, crossConfig]
  );
  const crossBwSvg = useMemo(
    () =>
      crossConfig.points
        .map((pt) =>
          renderCrossMarkSvg(pt, crossConfig.shape, crossConfig.sizeCm, crossConfig.strokeMm, '#000000')
        )
        .join(''),
    [crossConfig]
  );

  const renderPlateSvg = (layer: ColorLayer, mode: 'color' | 'bw') => {
    const layerMarkup = renderLayerPrimitivesMarkup(layer, mode, {
      chokeSvgUnits: layer.isUnderbase ? chokeSvgUnits : 0,
      chokeMaskColor: mode === 'bw' ? '#FFFFFF' : shirtMaskColor,
    });
    const crosses = mode === 'bw' ? crossBwSvg : crossColorSvg;
    return `<g transform="translate(${-viewBox.x * scaleX}, ${-viewBox.y * scaleY}) scale(${scaleX}, ${scaleY})">${layerMarkup}</g><g>${crosses}</g>`;
  };

  return (
    <section>
      <div className="review-topbar">
        <div className="review-summary-info">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-ghost btn-sm" onClick={onBackToConfigure}>
              <ArrowLeft size={14} />
              Ubah Ukuran/Cross
            </button>
            <h1 className="review-summary-title">{design.title}</h1>
          </div>
          <div className="review-summary-meta">
            <span>
              <strong className="mono">{layers.filter((l) => l.visible).length}</strong> warna aktif
              {underbaseConfig.enabled ? ' + 1 Blok Dasar' : ''}
            </span>
            <span>·</span>
            <span>
              Ukuran desain:{' '}
              <strong className="mono">
                {designWidthCm.toFixed(1)} × {designHeightCm.toFixed(1)} cm
              </strong>
            </span>
            <span>·</span>
            <span>
              1 baris PDF (jarak 1 cm):{' '}
              <strong className="mono">
                {pdfSingleRowLayout.pageWidthCm.toFixed(1)} × {pdfSingleRowLayout.pageHeightCm.toFixed(1)} cm
              </strong>
            </span>
          </div>
        </div>

        <div className="review-controls">
          <div className="segmented" role="group" aria-label="Filter tampilan">
            <button
              type="button"
              className={`seg-btn ${viewFilter === 'both' ? 'active' : ''}`}
              onClick={() => setViewFilter('both')}
            >
              Warna + H/P
            </button>
            <button
              type="button"
              className={`seg-btn ${viewFilter === 'color' ? 'active' : ''}`}
              onClick={() => setViewFilter('color')}
            >
              Berwarna
            </button>
            <button
              type="button"
              className={`seg-btn ${viewFilter === 'bw' ? 'active' : ''}`}
              onClick={() => setViewFilter('bw')}
            >
              Hitam-Putih
            </button>
          </div>

          <button
            id="open-pdf-export-btn"
            type="button"
            className="btn btn-primary btn-lg"
            disabled={finalLayers.length === 0 || underbaseLoading || Boolean(underbaseError)}
            onClick={onOpenPdfModal}
          >
            <Download size={16} />
            Download PDF Vektor
          </button>
        </div>
      </div>

      {underbaseLoading && (
        <div className="alert-box alert-info" role="status" aria-live="polite">
          <Layers size={16} aria-hidden="true" />
          <span>Menyiapkan geometri Blok Dasar. Ekspor PDF tersedia setelah selesai.</span>
        </div>
      )}
      {underbaseError && (
        <div className="alert-box alert-error" role="alert">
          <AlertCircle size={16} aria-hidden="true" />
          <span>Blok Dasar gagal diproses: {underbaseError}. Coba nonaktifkan lalu aktifkan kembali.</span>
        </div>
      )}

      <div className="workbench">
        {/* Left Layer & Underbase Rail */}
        <aside className="panel-rail">
          {/* Blok Dasar / Underbase */}
          <div className="panel-card underbase-card">
            <div className="panel-card-header" style={{ marginBottom: underbaseConfig.enabled ? 12 : 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                <Layers size={15} color="var(--accent)" />
                <h2 className="panel-title" style={{ color: 'var(--ink-primary)' }}>
                  Blok Dasar (Underbase)
                </h2>
              </div>
              <label className="toggle-switch" title="Aktifkan/nonaktifkan blok warna dasar">
                <input
                  id="underbase-toggle"
                  type="checkbox"
                  checked={underbaseConfig.enabled}
                  onChange={(e) =>
                    onChangeUnderbase({ ...underbaseConfig, enabled: e.target.checked })
                  }
                />
                <span className="toggle-track" />
              </label>
            </div>

            {underbaseConfig.enabled ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <div
                    className="layer-color-swatch"
                    style={{ background: underbaseConfig.color, width: 32, height: 32 }}
                    title="Warna preview Blok Dasar"
                  >
                    <input
                      type="color"
                      value={underbaseConfig.color}
                      onChange={(e) =>
                        onChangeUnderbase({
                          ...underbaseConfig,
                          color: e.target.value.toUpperCase(),
                        })
                      }
                    />
                  </div>
                  <input
                    id="underbase-name-input"
                    type="text"
                    className="input"
                    value={underbaseConfig.name}
                    onChange={(e) =>
                      onChangeUnderbase({ ...underbaseConfig, name: e.target.value })
                    }
                    placeholder="Blok Dasar (Underbase)"
                  />
                </div>

                <div>
                  <label className="field-label" htmlFor="underbase-placement">
                    Urutan Posisi Layer
                  </label>
                  <select
                    id="underbase-placement"
                    className="select"
                    value={underbaseConfig.placement}
                    onChange={(e) =>
                      onChangeUnderbase({
                        ...underbaseConfig,
                        placement: e.target.value as 'first' | 'last',
                      })
                    }
                  >
                    <option value="first">Paling Depan (#1)</option>
                    <option value="last">Paling Belakang (Terakhir)</option>
                  </select>
                </div>

                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <label className="field-label" htmlFor="underbase-choke-input" style={{ marginBottom: 0 }}>
                      Choke / Kerut Vektor
                    </label>
                    <div className="input-unit-wrap" style={{ width: 100, flexShrink: 0 }}>
                      <input
                        id="underbase-choke-input"
                        type="number"
                        className="input"
                        min="0"
                        max="1"
                        step="0.1"
                        value={chokeDraft}
                        onChange={(e) => {
                          const { value, valueAsNumber, validity } = e.target;
                          chokeDraftRef.current = value;
                          setChokeDraft(value);
                          if (
                            value.trim() === '' ||
                            !validity.valid ||
                            !Number.isFinite(valueAsNumber)
                          ) {
                            return;
                          }
                          onChangeUnderbase({
                            ...underbaseConfig,
                            chokeMm: valueAsNumber,
                          });
                        }}
                        onBlur={(e) => {
                          if (
                            e.target.value.trim() === '' ||
                            !e.target.validity.valid ||
                            !Number.isFinite(e.target.valueAsNumber)
                          ) {
                            const nextDraft = underbaseConfig.chokeMm.toFixed(1);
                            chokeDraftRef.current = nextDraft;
                            setChokeDraft(nextDraft);
                          }
                        }}
                      />
                      <span className="input-unit">mm</span>
                    </div>
                  </div>
                  <p className="field-hint">
                    Celah detail kecil ditutup; lubang besar seperti huruf tetap terbuka. Choke mengatur kerut tepi.
                  </p>
                </div>
              </div>
            ) : (
              <p className="field-hint" style={{ marginTop: 6 }}>
                Tambahkan 1 layer siluet penuh (biasanya tinta putih dasar untuk kaos gelap).
              </p>
            )}
          </div>

          {/* Layer Warna & Gabung Warna */}
          <div className="panel-card">
            <div className="panel-card-header">
              <h2 className="panel-title">Daftar Warna ({layers.length})</h2>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  setSelectedIds([]);
                  onResetLayers();
                }}
                title="Kembalikan warna asli SVG"
              >
                <RotateCcw size={12} />
                Reset
              </button>
            </div>

            <div className="layer-list">
              {layers.map((layer) => {
                const isSelected = selectedIds.includes(layer.id);
                return (
                  <div
                    key={layer.id}
                    className={`layer-row ${isSelected ? 'selected' : ''} ${!layer.visible ? 'hidden-layer' : ''}`}
                  >
                    <div className="layer-row-top">
                      <input
                        id={`select-layer-${layer.id}`}
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelect(layer.id)}
                        title="Centang untuk gabung warna"
                      />
                      <div
                        className="layer-color-swatch"
                        style={{ background: layer.color }}
                        title="Klik untuk ubah warna"
                      >
                        <input
                          type="color"
                          value={layer.color}
                          onChange={(e) =>
                            updateLayer(layer.id, { color: e.target.value.toUpperCase() })
                          }
                        />
                      </div>
                      <input
                        type="text"
                        className="layer-name-input"
                        value={layer.name}
                        aria-label={`Nama warna ${layer.name}`}
                        onChange={(e) => updateLayer(layer.id, { name: e.target.value })}
                      />
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon"
                        style={{ width: 28, height: 28 }}
                        title={layer.visible ? 'Sembunyikan layer' : 'Tampilkan layer'}
                        onClick={() => updateLayer(layer.id, { visible: !layer.visible })}
                      >
                        {layer.visible ? <Eye size={14} /> : <EyeOff size={14} />}
                      </button>
                    </div>

                    <div className="layer-row-bottom">
                      {underbaseConfig.enabled && layer.visible && (
                        <label
                          style={{ display: 'inline-flex', alignItems: 'center', gap: 3, cursor: 'pointer' }}
                          title="Ikutkan bentuk layer ini ke dalam Blok Dasar"
                        >
                          <input
                            type="checkbox"
                            checked={layer.includeInUnderbase}
                            onChange={(e) =>
                              updateLayer(layer.id, { includeInUnderbase: e.target.checked })
                            }
                          />
                          <span>Dasar</span>
                        </label>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {selectedIds.length >= 2 && (
              <div className="merge-bar">
                <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--accent-hover)' }}>
                  {selectedIds.length} warna dipilih untuk digabung
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    id="merge-selected-btn"
                    type="button"
                    className="btn btn-primary btn-sm"
                    style={{ flex: 1 }}
                    onClick={handleMergeClick}
                  >
                    <Merge size={13} />
                    Gabung Warna
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => setSelectedIds([])}
                  >
                    Batal
                  </button>
                </div>
              </div>
            )}

            <div className="auto-merge-box">
              <div className="slider-head">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <Sparkles size={13} color="var(--accent)" />
                  Gabung Otomatis Warna Mirip
                </span>
                <span className="mono">{autoThreshold}</span>
              </div>
              <input
                type="range"
                min="10"
                max="120"
                step="2"
                className="range-input"
                value={autoThreshold}
                onChange={(e) => setAutoThreshold(parseInt(e.target.value, 10))}
              />
              <button
                id="auto-merge-btn"
                type="button"
                className="btn btn-secondary btn-sm btn-full"
                style={{ marginTop: 8 }}
                disabled={autoMergePreviewCount >= layers.length}
                onClick={handleAutoMerge}
              >
                <Merge size={13} />
                {autoMergePreviewCount < layers.length
                  ? `Gabung Jadi ${autoMergePreviewCount} Warna`
                  : 'Tidak Ada Warna Mirip'}
              </button>
            </div>
          </div>

          <div className="panel-card">
            <div className="panel-card-header" style={{ marginBottom: 8 }}>
              <h2 className="panel-title">Warna Kain Pratinjau</h2>
            </div>
            <div className="shirt-picker" style={{ flexWrap: 'wrap' }}>
              {SHIRT_COLORS.map(({ name, hex }) => (
                <button
                  key={hex}
                  type="button"
                  className={`shirt-swatch ${shirtBgColor.toUpperCase() === hex ? 'active' : ''}`}
                  style={{ background: hex }}
                  title={name}
                  aria-label={name}
                  aria-pressed={shirtBgColor.toUpperCase() === hex}
                  onClick={() => onChangeShirtBg(hex)}
                />
              ))}
              <button
                type="button"
                className={`shirt-swatch shirt-swatch-transparent ${shirtBgColor === TRANSPARENT_BACKGROUND ? 'active' : ''}`}
                title="Transparan"
                aria-label="Transparan"
                aria-pressed={shirtBgColor === TRANSPARENT_BACKGROUND}
                onClick={() => onChangeShirtBg(TRANSPARENT_BACKGROUND)}
              />
              <input
                type="color"
                className="shirt-color-input"
                value={shirtBgColor === TRANSPARENT_BACKGROUND ? '#FFFFFF' : shirtBgColor}
                title="Warna custom"
                aria-label="Warna custom"
                onChange={(e) => onChangeShirtBg(e.target.value.toUpperCase())}
              />
            </div>
          </div>
        </aside>

        {/* Right Review Panels */}
        <div>
          {/* Horizontal 1-Page PDF Schematic Strip */}
          <div className="pdf-strip-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <strong style={{ fontSize: 13 }}>
                Skema Susunan PDF 1 Halaman (Berderet ke Kanan · Jarak 1 cm)
              </strong>
              <span className="mono" style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                {finalLayers.length} kolom × {pdfSingleRowLayout.itemWidthCm.toFixed(1)} cm
              </span>
            </div>

            <div className="strip-scroll">
              {finalLayers.map((layer, idx) => (
                <div key={`strip-${layer.id}`} style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                  <div className="strip-item">
                    <div
                      className="strip-item-canvas"
                      style={{
                        background:
                          viewFilter === 'bw'
                            ? '#FFFFFF'
                            : shirtBgColor === TRANSPARENT_BACKGROUND
                            ? 'transparent'
                            : isLightColor(layer.color) && shirtBgColor.toUpperCase() === '#FFFFFF'
                            ? 'transparent'
                            : shirtBgColor,
                      }}
                    >
                      <svg
                        viewBox={`${bounds.minX} ${bounds.minY} ${bounds.widthCm} ${bounds.heightCm}`}
                        style={{ width: '100%', height: 'auto', display: 'block' }}
                        dangerouslySetInnerHTML={{
                          __html: renderPlateSvg(layer, viewFilter === 'bw' ? 'bw' : 'color'),
                        }}
                      />
                    </div>
                    <div className="strip-item-label">
                      <span
                        className="palette-dot"
                        style={{ background: viewFilter === 'bw' ? '#000' : layer.color, width: 10, height: 10 }}
                      />
                      <span>
                        {idx + 1}. {layer.name}
                      </span>
                    </div>
                  </div>
                  {idx < finalLayers.length - 1 && (
                    <span className="strip-gap-indicator">1 cm</span>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Detailed Plate Cards */}
          {finalLayers.length === 0 ? (
            <div className="empty-state">
              <h3>Semua layer disembunyikan</h3>
              <p>Tampilkan minimal satu warna di panel kiri untuk melihat hasil pecah warna.</p>
            </div>
          ) : (
            <div className="plates-list">
              {finalLayers.map((layer, idx) => {
                const useTransparentBackdrop =
                  shirtBgColor === TRANSPARENT_BACKGROUND ||
                  (isLightColor(layer.color) && shirtBgColor.toUpperCase() === '#FFFFFF');
                const colorPanelBg = useTransparentBackdrop ? 'transparent' : shirtBgColor;
                const colorPanelCross = getCrossStrokeForBg(shirtBgColor);
                const colorSvgMarkup = `<g transform="translate(${-viewBox.x * scaleX}, ${-viewBox.y * scaleY}) scale(${scaleX}, ${scaleY})">${renderLayerPrimitivesMarkup(
                  layer,
                  'color',
                  {
                    chokeSvgUnits: layer.isUnderbase ? chokeSvgUnits : 0,
                    chokeMaskColor: shirtMaskColor,
                  }
                )}</g><g>${crossConfig.points
                  .map((pt) =>
                    renderCrossMarkSvg(
                      pt,
                      crossConfig.shape,
                      crossConfig.sizeCm,
                      crossConfig.strokeMm,
                      colorPanelCross
                    )
                  )
                  .join('')}</g>`;

                const bwSvgMarkup = renderPlateSvg(layer, 'bw');

                return (
                  <article key={`plate-${layer.id}`} className="plate-card">
                    <div className="plate-header">
                      <div className="plate-header-left">
                        <span className="plate-order-badge">#{idx + 1}</span>
                        <span className="plate-swatch" style={{ background: layer.color }} />
                        <span className="plate-name">{layer.name}</span>
                        {layer.isUnderbase && <span className="plate-tag">Blok Dasar</span>}
                        {!layer.isUnderbase && layer.originalColors.length > 1 && (
                          <span className="plate-merged-badge">
                            Gabungan {layer.originalColors.length} warna
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--ink-muted)' }} className="mono">
                        {layer.color.toUpperCase()} · {designWidthCm.toFixed(1)}×{designHeightCm.toFixed(1)} cm
                      </div>
                    </div>

                    <div className={`plate-body ${viewFilter === 'both' ? 'cols-2' : 'cols-1'}`}>
                      {(viewFilter === 'both' || viewFilter === 'color') && (
                        <div className="plate-panel">
                          <div className="plate-panel-tag">
                            <span>Bagian Warna</span>
                            <span className="mono">{layer.color.toUpperCase()}</span>
                          </div>
                          <div className="plate-artboard" style={{ background: colorPanelBg }}>
                            <svg
                              viewBox={`${bounds.minX} ${bounds.minY} ${bounds.widthCm} ${bounds.heightCm}`}
                              dangerouslySetInnerHTML={{ __html: colorSvgMarkup }}
                            />
                          </div>
                          <div className="plate-caption">
                            <div className="plate-caption-left">
                              <span className="palette-dot" style={{ background: layer.color }} />
                              <span>{layer.name}</span>
                            </div>
                            <span className="mono" style={{ color: 'var(--ink-muted)', fontSize: 11 }}>
                              + {crossConfig.points.length} cross
                            </span>
                          </div>
                        </div>
                      )}

                      {(viewFilter === 'both' || viewFilter === 'bw') && (
                        <div className="plate-panel">
                          <div className="plate-panel-tag">
                            <span>Hitam-Putih (Film Afdruk)</span>
                            <span className="mono">K 100%</span>
                          </div>
                          <div className="plate-artboard" style={{ background: '#FFFFFF' }}>
                            <svg
                              viewBox={`${bounds.minX} ${bounds.minY} ${bounds.widthCm} ${bounds.heightCm}`}
                              dangerouslySetInnerHTML={{ __html: bwSvgMarkup }}
                            />
                          </div>
                          <div className="plate-caption">
                            <div className="plate-caption-left">
                              <span className="palette-dot" style={{ background: '#000000' }} />
                              <span>{layer.name} — Film</span>
                            </div>
                            <span className="mono" style={{ color: 'var(--ink-muted)', fontSize: 11 }}>
                              + {crossConfig.points.length} cross
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
