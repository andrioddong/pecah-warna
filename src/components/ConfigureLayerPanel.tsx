import { useRef, useState, type PointerEvent } from 'react';
import { ChevronDown, ChevronUp, Merge } from 'lucide-react';
import type { ColorLayer } from '../types';

interface ConfigureLayerPanelProps {
  layers: ColorLayer[];
  isSingleColorDesign: boolean;
  isAdmin: boolean;
  hasUnsavedColorChanges: boolean;
  isSavingColorChanges: boolean;
  selectedLayerIds: string[];
  onSelectedLayerIdsChange: (ids: string[]) => void;
  focusedLayerId: string | null;
  onFocusedLayerChange: (id: string) => void;
  onChangeLayers: (next: ColorLayer[]) => void;
  onPersistableLayerChange: (next: ColorLayer[]) => void;
  onMergeSelected: (ids: string[]) => void;
  onSaveColorChanges: () => void;
}

export function ConfigureLayerPanel({
  layers,
  isSingleColorDesign,
  isAdmin,
  hasUnsavedColorChanges,
  isSavingColorChanges,
  selectedLayerIds,
  onSelectedLayerIdsChange,
  focusedLayerId,
  onFocusedLayerChange,
  onChangeLayers,
  onPersistableLayerChange,
  onMergeSelected,
  onSaveColorChanges,
}: ConfigureLayerPanelProps) {
  const [draggedLayerId, setDraggedLayerId] = useState<string | null>(null);
  const [dragOverLayerId, setDragOverLayerId] = useState<string | null>(null);
  const [dragPreview, setDragPreview] = useState<{
    layerId: string;
    left: number;
    top: number;
    width: number;
  } | null>(null);
  const [contourDrafts, setContourDrafts] = useState<Record<string, string>>({});
  const layerDragRef = useRef<{
    pointerId: number;
    sourceId: string;
    targetId: string;
    startX: number;
    startY: number;
    offsetX: number;
    offsetY: number;
    width: number;
    started: boolean;
  } | null>(null);

  const updateLayer = (id: string, patch: Partial<ColorLayer>) => {
    const nextLayers = layers.map((layer) =>
      layer.id === id ? { ...layer, ...patch } : layer,
    );
    const changedLayer = layers.find((layer) => layer.id === id);
    if (
      patch.name !== undefined ||
      (patch.color !== undefined && changedLayer?.kind !== 'white-underbase')
    ) {
      onPersistableLayerChange(nextLayers);
    } else {
      onChangeLayers(nextLayers);
    }
  };

  const adjustContour = (layer: ColorLayer, amount: number) => {
    const current = Number(contourDrafts[layer.id]);
    const base = Number.isFinite(current) ? current : layer.contourMm ?? 0;
    const contourMm = Number((base + amount).toFixed(1));
    setContourDrafts((drafts) => ({ ...drafts, [layer.id]: String(contourMm) }));
    updateLayer(layer.id, { contourMm });
  };

  const moveLayer = (id: string, targetIndex: number) => {
    const sourceIndex = layers.findIndex((layer) => layer.id === id);
    if (sourceIndex < 0 || targetIndex < 0 || targetIndex >= layers.length) return;
    const nextLayers = [...layers];
    const [layer] = nextLayers.splice(sourceIndex, 1);
    if (!layer) return;
    nextLayers.splice(targetIndex, 0, layer);
    onChangeLayers(nextLayers);
  };

  const handleLayerPointerDown = (
    event: PointerEvent<HTMLElement>,
    layerId: string,
  ) => {
    if (event.button !== 0 || event.target instanceof Element &&
      event.target.closest('button, input, select, textarea')) return;
    event.preventDefault();
    const bounds = event.currentTarget.getBoundingClientRect();
    layerDragRef.current = {
      pointerId: event.pointerId,
      sourceId: layerId,
      targetId: layerId,
      startX: event.clientX,
      startY: event.clientY,
      offsetX: event.clientX - bounds.left,
      offsetY: event.clientY - bounds.top,
      width: bounds.width,
      started: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handleLayerPointerMove = (event: PointerEvent<HTMLElement>) => {
    const drag = layerDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (
      !drag.started &&
      Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 5
    ) {
      return;
    }

    const target = document
      .elementFromPoint(event.clientX, event.clientY)
      ?.closest<HTMLElement>('.configure-layer-row');
    drag.targetId = target?.dataset.layerId ?? drag.targetId;
    drag.started = true;
    setDraggedLayerId(drag.sourceId);
    setDragOverLayerId(drag.targetId);
    setDragPreview({
      layerId: drag.sourceId,
      left: event.clientX - drag.offsetX,
      top: event.clientY - drag.offsetY,
      width: drag.width,
    });
    event.preventDefault();
  };

  const handleLayerPointerUp = (event: PointerEvent<HTMLElement>) => {
    const drag = layerDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (drag.started && drag.sourceId !== drag.targetId) {
      const targetIndex = layers.findIndex((layer) => layer.id === drag.targetId);
      moveLayer(drag.sourceId, targetIndex);
    }
    layerDragRef.current = null;
    setDraggedLayerId(null);
    setDragOverLayerId(null);
    setDragPreview(null);
  };

  const handleLayerPointerCancel = () => {
    layerDragRef.current = null;
    setDraggedLayerId(null);
    setDragOverLayerId(null);
    setDragPreview(null);
  };

  const handleMergeClick = () => {
    if (selectedLayerIds.length < 2) return;
    onMergeSelected(selectedLayerIds);
    onSelectedLayerIdsChange([]);
  };

  return (
    <section className="panel-card configure-layer-panel" aria-label="Pengaturan layer warna">
      {isAdmin && hasUnsavedColorChanges && (
        <div className="panel-card-header">
          <div className="layer-header-actions">
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={onSaveColorChanges}
              disabled={isSavingColorChanges}
            >
              {isSavingColorChanges ? 'Menyimpan…' : 'Simpan'}
            </button>
          </div>
        </div>
      )}

      <div
        className="configure-layer-list"
        onPointerMove={handleLayerPointerMove}
        onPointerUp={handleLayerPointerUp}
        onPointerCancel={handleLayerPointerCancel}
      >
        {layers.map((layer) => {
          const isSelected = selectedLayerIds.includes(layer.id);
          return (
            <article
              key={layer.id}
              data-layer-id={layer.id}
              className={`layer-row configure-layer-row ${isSelected ? 'selected' : ''} ${focusedLayerId === layer.id ? 'pdf-focused' : ''} ${!layer.visible ? 'hidden-layer' : ''} ${draggedLayerId === layer.id ? 'dragging' : ''} ${dragOverLayerId === layer.id ? 'drag-over' : ''}`}
              onClick={() => onFocusedLayerChange(layer.id)}
              onFocus={() => onFocusedLayerChange(layer.id)}
              onPointerDown={(event) => handleLayerPointerDown(event, layer.id)}
            >
              <div className="configure-layer-row-top">
                <input
                  type="checkbox"
                  checked={isSelected}
                  aria-label={`Pilih warna ${layer.name} untuk dihapus atau digabung`}
                  onChange={() =>
                    onSelectedLayerIdsChange(
                      selectedLayerIds.includes(layer.id)
                        ? selectedLayerIds.filter((id) => id !== layer.id)
                        : [...selectedLayerIds, layer.id],
                    )
                  }
                />
                <div
                  className="layer-color-swatch"
                  style={{ background: layer.color }}
                  title="Klik untuk ubah warna"
                >
                  <input
                    type="color"
                    value={layer.color}
                    disabled={layer.kind === 'white-underbase'}
                    aria-label={`Warna ${layer.name}`}
                    onChange={(event) =>
                      updateLayer(layer.id, { color: event.target.value.toUpperCase() })
                    }
                  />
                </div>
                {!isSingleColorDesign && (
                  <input
                    type="text"
                    className="layer-name-input"
                    size={Math.max(layer.name.length, 1)}
                    value={layer.name}
                    aria-label={`Nama warna ${layer.name}`}
                    onChange={(event) => updateLayer(layer.id, { name: event.target.value })}
                  />
                )}
                <span className="layer-contour-label" aria-hidden="true">
                  Kontur (mm)
                </span>
                <div className="layer-contour-stepper">
                  <input
                    id={`layer-contour-${layer.id}`}
                    type="text"
                    inputMode="decimal"
                    className="input layer-contour-input"
                    value={contourDrafts[layer.id] ?? String(layer.contourMm ?? 0)}
                    aria-label={`Kontur warna ${layer.name} dalam milimeter`}
                    onChange={(event) => {
                      const raw = event.target.value;
                      setContourDrafts((current) => ({ ...current, [layer.id]: raw }));
                      if (raw.trim() === '' || raw === '-') return;
                      const contourMm = Number(raw);
                      if (!Number.isFinite(contourMm)) return;
                      updateLayer(layer.id, { contourMm });
                    }}
                    onBlur={() =>
                      setContourDrafts((current) => {
                        const next = { ...current };
                        delete next[layer.id];
                        return next;
                      })
                    }
                  />
                  <span className="layer-contour-stepper-buttons">
                    <button
                      type="button"
                      aria-label={`Tambah kontur warna ${layer.name}`}
                      onClick={() => adjustContour(layer, 0.1)}
                    >
                      <ChevronUp size={10} />
                    </button>
                    <button
                      type="button"
                      aria-label={`Kurangi kontur warna ${layer.name}`}
                      onClick={() => adjustContour(layer, -0.1)}
                    >
                      <ChevronDown size={10} />
                    </button>
                  </span>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {dragPreview &&
        (() => {
          const layer = layers.find((item) => item.id === dragPreview.layerId);
          if (!layer) return null;
          return (
          <article
            className={`layer-row configure-layer-row layer-drag-preview ${!layer.visible ? 'hidden-layer' : ''}`}
            aria-hidden="true"
            style={{
              left: dragPreview.left,
              top: dragPreview.top,
              width: dragPreview.width,
            }}
          >
            <div className="configure-layer-row-top">
              <span className="layer-drag-checkbox" />
              <span className="layer-color-swatch" style={{ background: layer.color }} />
              {!isSingleColorDesign && (
                <span className="layer-drag-name">{layer.name}</span>
              )}
              <span className="layer-drag-contour">
                {contourDrafts[layer.id] ?? String(layer.contourMm ?? 0)}
              </span>
            </div>
          </article>
          );
        })()}

      {selectedLayerIds.length >= 2 && (
        <div className="merge-bar">
          <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--accent-hover)' }}>
            {selectedLayerIds.length} warna dipilih untuk digabung
          </div>
          <div className="configure-layer-merge-actions">
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={handleMergeClick}
              disabled={isSavingColorChanges}
            >
              <Merge size={13} />
              Gabung
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => onSelectedLayerIdsChange([])}
            >
              Batal
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
