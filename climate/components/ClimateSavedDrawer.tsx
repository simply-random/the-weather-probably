import { useRef } from 'react';
import { Icon } from '../../src/components/Icon';
import {
  exportFavorites,
  FAVORITES_FILE,
  MAX_FAVORITES_FILE,
  parseFavorites,
  type SavedLocation,
} from '../../src/weather/favorites';
import { ct } from '../i18n';

interface ClimateSavedDrawerProps {
  open: boolean;
  favorites: SavedLocation[];
  warmingById: Record<string, number>;
  unit: 'C' | 'F';
  onSelect: (loc: SavedLocation) => void;
  onRemove: (loc: SavedLocation) => void;
  onImport: (incoming: SavedLocation[]) => void;
  onClose: () => void;
}

function fmtDelta(c: number | undefined, unit: 'C' | 'F'): string {
  if (c === undefined || !Number.isFinite(c)) return '—';
  const v = unit === 'F' ? c * 1.8 : c;
  return `${v >= 0 ? '+' : ''}${v.toFixed(1)}°${unit}`;
}

export function ClimateSavedDrawer({
  open,
  favorites,
  warmingById,
  unit,
  onSelect,
  onRemove,
  onImport,
  onClose,
}: ClimateSavedDrawerProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  if (!open) return null;

  const handleExport = () => {
    const blob = new Blob([exportFavorites(favorites)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = FAVORITES_FILE;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleFile = async (file: File | undefined) => {
    if (!file || file.size > MAX_FAVORITES_FILE) return;
    const parsed = parseFavorites(await file.text());
    if (parsed?.length) onImport(parsed);
  };

  return (
    <div className="drawer-backdrop drawer-left">
      <aside className="drawer-sheet season-drawer" aria-label={ct('savedPlaces')}>
        <div className="drawer-handle" />
        <div className="season-drawer-head">
          <h3>{ct('savedPlaces')}</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={ct('close')}>
            <Icon name="close" size={18} />
          </button>
        </div>

        <div className="season-dock-actions">
          <button type="button" className="season-pill-btn" onClick={() => fileRef.current?.click()}>
            Import
          </button>
          {favorites.length > 0 && (
            <button type="button" className="season-pill-btn" onClick={handleExport}>
              Export
            </button>
          )}
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => {
              void handleFile(e.target.files?.[0]);
              e.currentTarget.value = '';
            }}
          />
        </div>

        {favorites.length === 0 ? (
          <p className="season-note">{ct('noSavedPlaces')}</p>
        ) : (
          <div className="season-saved-list">
            {favorites.map((loc) => (
              <div key={loc.id} className="season-saved-row">
                <button
                  type="button"
                  className="season-saved-pick"
                  onClick={() => {
                    onSelect(loc);
                    onClose();
                  }}
                >
                  <span className="season-saved-name">{loc.name}</span>
                  <span className="season-saved-chip">{fmtDelta(warmingById[loc.id], unit)}</span>
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => onRemove(loc)}
                  aria-label={ct('close')}
                >
                  <Icon name="close" size={16} />
                </button>
              </div>
            ))}
          </div>
        )}
      </aside>
    </div>
  );
}
