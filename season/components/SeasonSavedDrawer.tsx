import { useMemo, useRef, useState } from 'react';
import { Icon } from '../../src/components/Icon';
import {
  exportFavorites,
  FAVORITES_FILE,
  MAX_FAVORITES_FILE,
  parseFavorites,
  type SavedLocation,
} from '../../src/weather/favorites';
import type { TempUnit } from '../../src/weather/units';
import { formatAnomaly, summarizeTercile, type PlacePeriodOutlooks } from '../data/client';
import { chipTint } from '../data/ramps';
import { st } from '../i18n';
import type { SeasonVar } from '../types';

export interface SavedPlaceChip {
  text: string;
  color?: string;
}

export interface SavedCompareEntry {
  outlooks: PlacePeriodOutlooks | null;
  histMeanC?: number | null;
  histTrendDecadeC?: number | null;
}

const COMPARE_PERIODS = ['w34', 'm1', 'm2', 'm3', 's1', 's2', 's3'] as const;

interface SeasonSavedDrawerProps {
  open: boolean;
  favorites: SavedLocation[];
  summaries: Record<string, SavedPlaceChip>;
  compareData: Record<string, SavedCompareEntry>;
  activePeriodId: string;
  variable: SeasonVar;
  tempUnit: TempUnit;
  onPick: (loc: SavedLocation) => void;
  onRemove: (loc: SavedLocation) => void;
  onImport: (incoming: SavedLocation[]) => void;
  onToast: (msg: string) => void;
  onClose: () => void;
}

function shortOutlook(v: SeasonVar, outlooks: PlacePeriodOutlooks | null, pid: string, tempUnit: TempUnit): string {
  const o = outlooks?.[pid]?.[v];
  if (!o) return '—';
  const s = summarizeTercile(o);
  if (s.category === 'equal') return '—';
  if (s.category === 'near') return `${s.prob}%`;
  const arrow = s.category === 'above' ? '▲' : '▼';
  return `${arrow}${s.prob}% (${formatAnomaly(v, s.anom, tempUnit)})`;
}

export function SeasonSavedDrawer({
  open,
  favorites,
  summaries,
  compareData,
  activePeriodId,
  variable,
  tempUnit,
  onPick,
  onRemove,
  onImport,
  onToast,
  onClose,
}: SeasonSavedDrawerProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [comparing, setComparing] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const pickedPlaces = useMemo(() => {
    const valid = selectedIds.filter((id) => favorites.some((f) => f.id === id));
    const ids = valid.length >= 2 ? valid : favorites.slice(0, 3).map((f) => f.id);
    return ids.map((id) => favorites.find((f) => f.id === id)!).filter(Boolean);
  }, [favorites, selectedIds]);

  if (!open) return null;

  const togglePlace = (id: string) => {
    setSelectedIds((prev) => {
      const base = prev.length >= 2 ? prev : favorites.slice(0, 3).map((f) => f.id);
      if (base.includes(id)) {
        return base.length > 2 ? base.filter((x) => x !== id) : base;
      }
      return [...base.slice(-2), id];
    });
  };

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

  const fmtC = (val: number | null | undefined) => {
    if (val === null || val === undefined || !Number.isFinite(val)) return '—';
    const scaled = tempUnit === 'F' ? val * 1.8 : val;
    return `${scaled >= 0 ? '+' : ''}${scaled.toFixed(1)} °${tempUnit}`;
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
          {favorites.length >= 2 && (
            <button
              type="button"
              className={`season-pill-btn ${comparing ? 'active' : ''}`}
              onClick={() => setComparing((v) => !v)}
            >
              {comparing ? st('savedPlaces') : st('historyModeDiff')}
            </button>
          )}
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
        ) : comparing && favorites.length >= 2 ? (
          <div className="season-compare-wrap">
            {favorites.length > 3 && (
              <div className="season-chips">
                {favorites.map((loc) => {
                  const active = pickedPlaces.some((p) => p.id === loc.id);
                  return (
                    <button
                      key={loc.id}
                      type="button"
                      className={`season-chip ${active ? 'active' : ''}`}
                      onClick={() => togglePlace(loc.id)}
                    >
                      {loc.name}
                    </button>
                  );
                })}
              </div>
            )}

            <table className="season-compare-table">
              <thead>
                <tr>
                  <th />
                  {pickedPlaces.map((loc) => (
                    <th key={loc.id}>
                      <button type="button" className="season-compare-place" onClick={() => onPick(loc)}>
                        {loc.name}
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>{st('varTemp')}</td>
                  {pickedPlaces.map((loc) => (
                    <td key={loc.id}>
                      {shortOutlook('temp', compareData[loc.id]?.outlooks ?? null, activePeriodId, tempUnit)}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td>{st('varPrecip')}</td>
                  {pickedPlaces.map((loc) => (
                    <td key={loc.id}>
                      {shortOutlook('precip', compareData[loc.id]?.outlooks ?? null, activePeriodId, tempUnit)}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td>10y avg</td>
                  {pickedPlaces.map((loc) => (
                    <td key={loc.id}>{fmtC(compareData[loc.id]?.histMeanC)}</td>
                  ))}
                </tr>
                <tr>
                  <td>10y trend</td>
                  {pickedPlaces.map((loc) => (
                    <td key={loc.id}>
                      {compareData[loc.id]?.histTrendDecadeC !== undefined &&
                      compareData[loc.id]?.histTrendDecadeC !== null
                        ? `${fmtC(compareData[loc.id]?.histTrendDecadeC)}/10y`
                        : '—'}
                    </td>
                  ))}
                </tr>
                {COMPARE_PERIODS.map((pid) => (
                  <tr key={pid}>
                    <td>{pid.toUpperCase()}</td>
                    {pickedPlaces.map((loc) => {
                      const o = compareData[loc.id]?.outlooks?.[pid]?.[variable];
                      const tint = o ? chipTint(variable, o.pBelow, o.pAbove) : undefined;
                      const s = o ? summarizeTercile(o) : null;
                      const label =
                        !s || s.category === 'equal'
                          ? '—'
                          : s.category === 'near'
                            ? `${s.prob}%`
                            : `${s.category === 'above' ? '▲' : '▼'}${s.prob}%`;
                      return (
                        <td key={loc.id}>
                          <span
                            className="season-compare-badge"
                            style={tint ? { background: tint, color: '#fff' } : undefined}
                          >
                            {label}
                          </span>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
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
