import { useCallback, useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import { HUB_APP_META } from '../../shared/hubApps';
import { ht, syncHubLanguage, useHubLanguage, type HubMessageKey } from '../../shared/i18n';
import { useLanguage } from '../i18n';
import { loadHome } from '../weather/home';

const OPEN_DELAY_MS = 80;
const CLOSE_DELAY_MS = 200;

function currentCoordHash(): string {
  if (typeof window === 'undefined') return '';
  const match = window.location.hash.match(/^#(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);
  if (match) return `#${match[1]},${match[2]}`;
  const home = loadHome();
  return home ? `#${home.lat.toFixed(2)},${home.lon.toFixed(2)}` : '';
}

function supportsInterestFor(): boolean {
  return typeof HTMLAnchorElement !== 'undefined' && 'interestForElement' in HTMLAnchorElement.prototype;
}

function supportsPopover(): boolean {
  return typeof HTMLElement !== 'undefined' && Object.hasOwn(HTMLElement.prototype, 'popover');
}

function supportsPositionArea(): boolean {
  return typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && CSS.supports('position-area', 'block-end');
}

export function HubSwitcher() {
  const lang = useLanguage();
  useHubLanguage();
  useEffect(() => {
    void syncHubLanguage(lang);
  }, [lang]);

  const popoverId = useId();
  const triggerRef = useRef<HTMLAnchorElement | null>(null);
  const popoverRef = useRef<HTMLElement | null>(null);
  const openTimer = useRef<number | null>(null);
  const closeTimer = useRef<number | null>(null);

  const [coordHash, setCoordHash] = useState<string>(() => currentCoordHash());
  const [fallbackOpen, setFallbackOpen] = useState(false);

  const currentAppId = import.meta.env.BASE_URL.replace(/^\/|\/$/g, '');
  const nativeInterest = supportsInterestFor();

  const clearTimers = useCallback(() => {
    if (openTimer.current !== null) {
      window.clearTimeout(openTimer.current);
      openTimer.current = null;
    }
    if (closeTimer.current !== null) {
      window.clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
  }, []);

  const positionFallback = useCallback(() => {
    if (supportsPositionArea()) return;
    const trigger = triggerRef.current;
    const popover = popoverRef.current;
    if (!trigger || !popover) return;
    const rect = trigger.getBoundingClientRect();
    const width = Math.min(296, window.innerWidth - 24);
    const left = Math.max(12, Math.min(rect.left, window.innerWidth - width - 12));
    popover.style.top = `${Math.round(rect.bottom + 8)}px`;
    popover.style.left = `${Math.round(left)}px`;
  }, []);

  const showPopover = useCallback(() => {
    clearTimers();
    setCoordHash(currentCoordHash());
    positionFallback();
    const popover = popoverRef.current;
    const trigger = triggerRef.current;
    if (!popover) return;
    if (supportsPopover()) {
      try {
        if (!popover.matches(':popover-open')) {
          (popover as HTMLElement & { showPopover: (opts?: { source?: HTMLElement }) => void }).showPopover(
            trigger ? { source: trigger } : undefined,
          );
        }
      } catch {
        try {
          if (!popover.matches(':popover-open')) popover.showPopover();
        } catch {
          setFallbackOpen(true);
        }
      }
    } else {
      setFallbackOpen(true);
    }
  }, [clearTimers, positionFallback]);

  const hidePopover = useCallback(() => {
    clearTimers();
    const popover = popoverRef.current;
    if (popover && supportsPopover()) {
      try {
        if (popover.matches(':popover-open')) popover.hidePopover();
      } catch {
        // ignore if already closed
      }
    }
    setFallbackOpen(false);
  }, [clearTimers]);

  const scheduleOpen = useCallback(() => {
    if (closeTimer.current !== null) {
      window.clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
    const popover = popoverRef.current;
    const alreadyOpen = popover && supportsPopover() ? popover.matches(':popover-open') : fallbackOpen;
    if (alreadyOpen) return;
    if (openTimer.current === null) {
      openTimer.current = window.setTimeout(() => {
        openTimer.current = null;
        showPopover();
      }, OPEN_DELAY_MS);
    }
  }, [fallbackOpen, showPopover]);

  const scheduleClose = useCallback(() => {
    if (openTimer.current !== null) {
      window.clearTimeout(openTimer.current);
      openTimer.current = null;
    }
    if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => {
      closeTimer.current = null;
      hidePopover();
    }, CLOSE_DELAY_MS);
  }, [hidePopover]);

  useEffect(() => {
    const popover = popoverRef.current;
    if (!popover) return;

    const onToggle = (e: Event) => {
      const toggleEvent = e as ToggleEvent;
      if (toggleEvent.newState === 'open') {
        setCoordHash(currentCoordHash());
        positionFallback();
      }
    };
    popover.addEventListener('toggle', onToggle);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const isOpen = supportsPopover() ? popover.matches(':popover-open') : fallbackOpen;
      if (!isOpen) return;
      const focusInside = popover.contains(document.activeElement);
      hidePopover();
      if (focusInside) triggerRef.current?.focus();
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      clearTimers();
      popover.removeEventListener('toggle', onToggle);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [clearTimers, fallbackOpen, hidePopover, positionFallback]);

  const handlePointerEnter = (e: React.PointerEvent) => {
    if (nativeInterest || e.pointerType === 'touch') return;
    scheduleOpen();
  };

  const handlePointerLeave = (e: React.PointerEvent) => {
    if (nativeInterest || e.pointerType === 'touch') return;
    scheduleClose();
  };

  const handleFocus = () => {
    if (nativeInterest) return;
    showPopover();
  };

  const handleBlur = (e: React.FocusEvent) => {
    if (nativeInterest) return;
    const next = e.relatedTarget as Node | null;
    if (next && (triggerRef.current?.contains(next) || popoverRef.current?.contains(next))) return;
    hidePopover();
  };

  return (
    <div className="hub-switcher">
      <a
        ref={triggerRef}
        href="/"
        className="fab-circle hub-switcher-trigger"
        aria-label={ht('switcher.allApps')}
        onPointerEnter={handlePointerEnter}
        onPointerLeave={handlePointerLeave}
        onFocus={handleFocus}
        onBlur={handleBlur}
        {...({ interestfor: popoverId } as Record<string, string>)}
      >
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

      <nav
        ref={popoverRef}
        id={popoverId}
        aria-label={ht('switcher.allApps')}
        className={`hub-switcher-popover${fallbackOpen ? ' is-open' : ''}`}
        onPointerEnter={handlePointerEnter}
        onPointerLeave={handlePointerLeave}
        onFocus={handleFocus}
        onBlur={handleBlur}
        {...({ popover: 'hint' } as Record<string, string>)}
      >
        <div className="hub-switcher-head">
          <span>{ht('switcher.suite')}</span>
          <a href="/" className="hub-switcher-all">
            {ht('switcher.hub')}
          </a>
        </div>
        <ul className="hub-switcher-list">
          {HUB_APP_META.map((app) => {
            const isCurrent = app.id === currentAppId;
            return (
              <li key={app.id}>
                <a
                  href={`/${app.id}/${coordHash}`}
                  className={`hub-switcher-item${isCurrent ? ' is-current' : ''}`}
                  aria-current={isCurrent ? 'page' : undefined}
                  style={{ '--app-accent': app.accent } as CSSProperties}
                >
                  <img
                    className="hub-switcher-icon"
                    src={`/${app.id}/icon.svg`}
                    alt=""
                    width={26}
                    height={26}
                  />
                  <span className="hub-switcher-copy">
                    <strong>{ht(`app.${app.id}.name` as HubMessageKey)}</strong>
                    <small>{ht(`app.${app.id}.horizon` as HubMessageKey)}</small>
                  </span>
                  <span className="hub-switcher-dot" aria-hidden="true" />
                </a>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
