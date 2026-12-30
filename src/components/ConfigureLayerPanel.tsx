import { useState, type DragEvent } from 'react';
import { Eye, EyeOff, Merge, RotateCcw, Trash2 } from 'lucide-react';
import type { ColorLayer } from '../types';

interface ConfigureLayerPanelProps {
  layers: ColorLayer[];
  isSingleColorDesign: boolean;
  isAdmin: boolean;
  hasUnsavedColorChanges: boolean;
  isSavingColorChanges: boolean;
  onChangeLayers: (next: ColorLayer[]) => void;
  onPersistableLayerChange: (next: ColorLayer[]) => void;
  onDeleteLayer: (layer: ColorLayer, next: ColorLayer[]) => void;
  onMergeSelected: (ids: string[]) => void;
  onResetLayers: () => void;
  onSaveColorChanges: () => void;
}

export function ConfigureLayerPanel({
  layers,
  isSingleColorDesign,
  isAdmin,
  hasUnsavedColorChanges,
  isSavingColorChanges,
  onChangeLayers,
  onPersistableLayerChange,
  onDeleteLayer,
  onMergeSelected,
  onResetLayers,
  onSaveColorChanges,
}: ConfigureLayerPanelProps) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [draggedLayerId, setDraggedLayerId] = useState<string | null>(null);
  const [dragOverLayerId, setDragOverLayerId] = useState<string | null>(null);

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

  const handleLayerDrop = (event: DragEvent<HTMLElement>, targetId: string) => {
    event.preventDefault();
    const sourceId = event.dataTransfer.getData('text/plain') || draggedLayerId;
    setDragOverLayerId(null);
    setDraggedLayerId(null);
    if (!sourceId || sourceId === targetId) return;

    const sourceIndex = layers.findIndex((layer) => layer.id === sourceId);
    const targetIndex = layers.findIndex((layer) => layer.id === targetId);
    if (sourceIndex < 0 || targetIndex < 0) return;

    const nextLayers = [...layers];
    [nextLayers[sourceIndex], nextLayers[targetIndex]] = [
      nextLayers[targetIndex],
      nextLayers[sourceIndex],
    ];
    onChangeLayers(nextLayers);
  };

  const deleteLayer = (layer: ColorLayer) => {
    if (!window.confirm(`Hapus warna "${layer.name}" dari preview dan PDF?`)) return;
    onDeleteLayer(layer, layers.filter((item) => item.id !== layer.id));
    setSelectedIds((current) => current.filter((id) => id !== layer.id));
  };

  const handleMergeClick = () => {
    if (selectedIds.length < 2) return;
    onMergeSelected(selectedIds);
    setSelectedIds([]);
  };

  return (
    <section className="panel-card configure-layer-panel" aria-labelledby="configure-layers-title">
      <div className="panel-card-header">
        <h2 className="panel-title" id="configure-layers-title">
          Warna ({layers.length})
        </h2>
        <div className="layer-header-actions">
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
          {isAdmin && hasUnsavedColorChanges && (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={onSaveColorChanges}
              disabled={isSavingColorChanges}
            >
              {isSavingColorChanges ? 'Menyimpan…' : 'Simpan'}
            </button>
          )}
        </div>
      </div>

      <div className="configure-layer-list">
        {layers.map((layer) => {
          const isSelected = selectedIds.includes(layer.id);
          return (
            <article
              key={layer.id}
              className={`layer-row configure-layer-row ${isSelected ? 'selected' : ''} ${!layer.visible ? 'hidden-layer' : ''} ${draggedLayerId === layer.id ? 'dragging' : ''} ${dragOverLayerId === layer.id ? 'drag-over' : ''}`}
              draggable
              onDragStart={(event) => {
                const target = event.target;
                if (
                  !(target instanceof Element) ||
                  target.closest('button, input, select, textarea')
                ) {
                  event.preventDefault();
                  return;
                }
                event.dataTransfer.effectAllowed = 'move';
                event.dataTransfer.setData('text/plain', layer.id);
                setDraggedLayerId(layer.id);
              }}
              onDragEnd={() => {
                setDraggedLayerId(null);
                setDragOverLayerId(null);
              }}
              onDragOver={(event) => {
                event.preventDefault();
                if (draggedLayerId && draggedLayerId !== layer.id) {
                  setDragOverLayerId(layer.id);
                }
              }}
              onDrop={(event) => handleLayerDrop(event, layer.id)}
            >
              <div className="configure-layer-row-top">
                <input
                  type="checkbox"
                  checked={isSelected}
                  aria-label={`Pilih warna ${layer.name} untuk digabung`}
                  onChange={() =>
                    setSelectedIds((current) =>
                      current.includes(layer.id)
                        ? current.filter((id) => id !== layer.id)
                        : [...current, layer.id],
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
                    value={layer.name}
                    aria-label={`Nama warna ${layer.name}`}
                    onChange={(event) => updateLayer(layer.id, { name: event.target.value })}
                  />
                )}
                <div className="layer-row-actions">
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon"
                    aria-label={layer.visible ? `Sembunyikan ${layer.name}` : `Tampilkan ${layer.name}`}
                    title={layer.visible ? 'Sembunyikan layer' : 'Tampilkan layer'}
                    onClick={() => updateLayer(layer.id, { visible: !layer.visible })}
                  >
                    {layer.visible ? <Eye size={14} /> : <EyeOff size={14} />}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon"
                    style={{ color: 'var(--danger)' }}
                    aria-label={`Hapus warna ${layer.name}`}
                    title={`Hapus warna ${layer.name}`}
                    onClick={() => deleteLayer(layer)}
                    disabled={isSavingColorChanges}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
              <label className="configure-layer-contour">
                <span>Kontur (mm)</span>
                <input
                  type="number"
                  step="0.1"
                  className="input layer-contour-input"
                  value={layer.contourMm ?? 0}
                  aria-label={`Kontur warna ${layer.name} dalam milimeter`}
                  onChange={(event) => {
                    const raw = event.target.value;
                    if (raw.trim() === '') return;
                    const contourMm = Number(raw);
                    if (!Number.isFinite(contourMm)) return;
                    updateLayer(layer.id, { contourMm });
                  }}
                />
              </label>
            </article>
          );
        })}
      </div>

      {selectedIds.length >= 2 && (
        <div className="merge-bar">
          <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--accent-hover)' }}>
            {selectedIds.length} warna dipilih untuk digabung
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
              onClick={() => setSelectedIds([])}
            >
              Batal
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
