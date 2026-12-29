import { Icon } from '../../src/components/Icon';
import type { SavedLocation } from '../../src/weather/favorites';
import { st } from '../i18n';

interface SeasonSavedDrawerProps {
  open: boolean;
  favorites: SavedLocation[];
  onPick: (loc: SavedLocation) => void;
  onRemove: (loc: SavedLocation) => void;
  onClose: () => void;
}

export function SeasonSavedDrawer({ open, favorites, onPick, onRemove, onClose }: SeasonSavedDrawerProps) {
  if (!open) return null;

  return (
    <div className="season-drawer-backdrop" onClick={onClose}>
      <aside className="season-drawer" onClick={(e) => e.stopPropagation()} aria-label={st('savedPlaces')}>
        <div className="season-drawer-head">
          <h3>{st('savedPlaces')}</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={st('close')}>
            <Icon name="close" size={18} />
          </button>
        </div>

        {favorites.length === 0 ? (
          <p className="season-note">{st('noSavedPlaces')}</p>
        ) : (
          <ul className="season-saved-list">
            {favorites.map((loc) => (
              <li key={loc.id} className="season-saved-item">
                <button type="button" className="season-saved-pick" onClick={() => onPick(loc)}>
                  <strong>{loc.name}</strong>
                  {loc.subtitle && <small>{loc.subtitle}</small>}
                </button>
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
            ))}
          </ul>
        )}
      </aside>
    </div>
  );
}
