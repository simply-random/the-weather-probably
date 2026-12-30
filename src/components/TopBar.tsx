import { useEffect, useRef, useState, type RefObject } from 'react';
import { t, useLanguage } from '../i18n';
import { loadCities, searchCities, searchMorePlaces, type CityResult } from '../weather/citySearch';
import { Icon } from './Icon';

const MORE_TIMEOUT_MS = 8000;

interface TopBarProps {
  searchRef: RefObject<HTMLInputElement | null>;
  favoriteCount: number;
  onPick: (city: CityResult) => void;
  onOpenFavorites: () => void;
  onLocate: () => void;
}

export function TopBar({ searchRef, favoriteCount, onPick, onOpenFavorites, onLocate }: TopBarProps) {
  const language = useLanguage();
  const [text, setText] = useState('');
  const [results, setResults] = useState<CityResult[] | null>(null);
  /** Result chosen with the arrow keys; Enter picks it. */
  const [active, setActive] = useState(0);
  const [more, setMore] = useState<'offer' | 'loading' | 'done' | 'failed'>('offer');
  const moreRequest = useRef<AbortController | null>(null);

  useEffect(() => {
    let live = true;
    setMore('offer');
    if (text.trim().length < 2) setResults(null);
    else {
      searchCities(text).then((found) => {
        if (live) setResults(found);
      });
    }
    return () => {
      live = false;
      moreRequest.current?.abort();
    };
  }, [text, language]);

  useEffect(() => setActive(0), [results]);

  const pick = (city: CityResult) => {
    setText('');
    onPick(city);
  };

  const searchMore = () => {
    if (more === 'loading') return;
    const ac = new AbortController();
    moreRequest.current = ac;
    let timedOut = false;
    const timer = window.setTimeout(() => {
      timedOut = true;
      ac.abort();
    }, MORE_TIMEOUT_MS);
    setMore('loading');
    searchMorePlaces(text, ac.signal)
      .then((found) => {
        if (ac.signal.aborted) return;
        setResults(found);
        setMore('done');
      })
      .catch(() => {
        if (!ac.signal.aborted || timedOut) setMore('failed');
      })
      .finally(() => window.clearTimeout(timer));
  };

  return (
    <header className="top-bar">
      {import.meta.env.BASE_URL !== '/' && (
        <a href="/" className="fab-circle" title="All Apps" aria-label="All Apps">
          <svg
            className="icon"
            width={18}
            height={18}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <rect x="3" y="3" width="7" height="7" rx="1.5" />
            <rect x="14" y="3" width="7" height="7" rx="1.5" />
            <rect x="3" y="14" width="7" height="7" rx="1.5" />
            <rect x="14" y="14" width="7" height="7" rx="1.5" />
          </svg>
        </a>
      )}
      <div className="search-box">
        <Icon name="search" size={17} className="search-icon" />
        <input
          ref={searchRef}
          type="search"
          value={text}
          onFocus={() => void loadCities().catch(() => {})}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setText('');
              e.currentTarget.blur();
              return;
            }
            if (!results) return;
            if (results.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
              e.preventDefault();
              const step = e.key === 'ArrowDown' ? 1 : -1;
              setActive((active + step + results.length) % results.length);
              return;
            }
            if (e.key !== 'Enter') return;
            e.preventDefault();
            if (results.length) pick(results[active] ?? results[0]);
            else if (more === 'offer') searchMore();
          }}
          placeholder={t('searchPlaceholder')}
          aria-label={t('searchLabel')}
        />
        {results && (
          <ul className="search-dropdown">
            {results.map((c, i) => (
              <li key={`${c.lon}-${c.lat}-${i}`}>
                <button type="button" className={i === active ? 'search-active' : ''} onClick={() => pick(c)}>
                  <strong>{c.name}</strong>
                  {c.subtitle && <span>{c.subtitle}</span>}
                </button>
              </li>
            ))}
            {more === 'done' ? (
              !results.length && <li className="search-note">{t('searchNone')}</li>
            ) : (
              <li>
                <button type="button" className="search-more" onClick={searchMore}>
                  {more === 'loading'
                    ? t('searching')
                    : more === 'failed'
                      ? t('searchFailed')
                      : t('searchMore')}
                </button>
              </li>
            )}
          </ul>
        )}
      </div>
      <button
        type="button"
        className="fab-circle fav-fab"
        onClick={onOpenFavorites}
        title={t('savedLocations')}
        aria-label={t('savedLocations')}
      >
        <Icon name="star" size={19} filled />
        {favoriteCount > 0 && <span className="fab-badge">{favoriteCount}</span>}
      </button>
      <button type="button" className="fab-circle" onClick={onLocate} title={t('myLocation')} aria-label={t('myLocation')}>
        <Icon name="locate" size={20} />
      </button>
    </header>
  );
}
