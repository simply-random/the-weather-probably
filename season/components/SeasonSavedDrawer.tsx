import { useRef } from 'react';
import { Icon } from '../../src/components/Icon';
import {
  exportFavorites,
  FAVORITES_FILE,
  MAX_FAVORITES_FILE,
  parseFavorites,
  type SavedLocation,
} from '../../src/weather/favorites';
import { st } from '../i18n';

export interface SavedPlaceChip {
  text: string;
  color?: string;
}

interface SeasonSavedDrawerProps {
  open: boolean;
  favorites: SavedLocation[];
  summaries: Record<string, SavedPlaceChip>;
  onPick: (loc: SavedLocation) => void;
  onRemove: (loc: SavedLocation) => void;
  onImport: (incoming: SavedLocation[]) => void;
  onToast: (msg: string) => void;
  onClose: () => void;
}

export function SeasonSavedDrawer({
  open,
  favorites,
  summaries,
  onPick,
  onRemove,
  onImport,
  onToast,
  onClose,
}: SeasonSavedDrawerProps) {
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
    if (!file || file.size > MAX_FAVORITES_FILE) {
      onToast(st('importFailed'));
      return;
    }
    const parsed = parseFavorites(await file.text());
    if (!parsed) {
      onToast(st('importFailed'));
      return;
    }
    onImport(parsed);
    onToast(st('importDone', { n: parsed.length }));
  };

  return (
    <div className="drawer-backdrop drawer-left">
      <aside className="drawer-sheet season-drawer" aria-label={st('savedPlaces')}>
        <div className="drawer-handle" />
        <div className="season-drawer-head">
          <h3>{st('savedPlaces')}</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={st('close')}>
            <Icon name="close" size={18} />
          </button>
        </div>

        <div className="season-dock-actions">
          <button type="button" className="season-pill-btn" onClick={() => fileRef.current?.click()}>
            {st('importPlaces')}
          </button>
          {favorites.length > 0 && (
            <button type="button" className="season-pill-btn" onClick={handleExport}>
              {st('exportPlaces')}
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
          <p className="season-note">{st('noSavedPlaces')}</p>
        ) : (
          <ul className="season-saved-list">
            {favorites.map((loc) => {
              const chip = summaries[loc.id];
              return (
                <li key={loc.id} className="season-saved-item">
                  <button type="button" className="season-saved-pick" onClick={() => onPick(loc)}>
                    <strong>{loc.name}</strong>
                    {loc.subtitle && <small>{loc.subtitle}</small>}
                  </button>
                  {chip && (
                    <span
                      className="season-mini-badge"
                      style={chip.color ? { background: chip.color, color: '#fff' } : undefined}
                    >
                      {chip.text}
                    </span>
                  )}
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => onRemove(loc)}
                    aria-label={st('remove')}
                    title={st('remove')}
                  >
                    <Icon name="close" size={16} />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </aside>
    </div>
  );
}
