import { useRef } from 'react';
import { Icon } from '../../src/components/Icon';
import { exportFavorites, FAVORITES_FILE, parseFavorites, type SavedLocation } from '../../src/weather/favorites';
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

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      const parsed = parseFavorites(await f.text());
      if (parsed?.length) onImport(parsed);
    } catch {
      // ignore invalid file
    }
    e.target.value = '';
  };

  return (
    <section className="season-drawer" role="dialog" aria-label={ct('savedPlaces')}>
      <div className="season-drawer-head">
        <strong>{ct('savedPlaces')}</strong>
        <div style={{ display: 'flex', gap: 6 }}>
          <button type="button" className="season-pill-btn" onClick={handleExport} disabled={favorites.length === 0}>
            Export
          </button>
          <button type="button" className="season-pill-btn" onClick={() => fileRef.current?.click()}>
            Import
          </button>
          <input ref={fileRef} type="file" accept="application/json" hidden onChange={handleFile} />
          <button type="button" className="icon-btn" onClick={onClose} aria-label={ct('close')}>
            <Icon name="close" size={16} />
          </button>
        </div>
      </div>

      <div className="season-drawer-body">
        {favorites.length === 0 ? (
          <p className="season-muted">{ct('noSavedPlaces')}</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {favorites.map((loc) => (
              <div
                key={loc.id}
                className="climate-sister-link"
                style={{ cursor: 'pointer' }}
                onClick={() => {
                  onSelect(loc);
                  onClose();
                }}
              >
                <span>{loc.name}</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <strong>{fmtDelta(warmingById[loc.id], unit)}</strong>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemove(loc);
                    }}
                    aria-label={ct('close')}
                  >
                    <Icon name="close" size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
