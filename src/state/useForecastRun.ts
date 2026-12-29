import { useCallback, useEffect, useRef, useState } from 'react';
import { t } from '../i18n';
import { fetchManifest } from '../weather/client';
import { modelRunLabel } from '../weather/place';
import { EXTRA_MODELS, MODELS, type WeatherManifest } from '../weather/types';

const REFRESH_MS = 10 * 60 * 1000;

type Runs = Record<string, WeatherManifest>;

/** The published runs of all models, kept current, and the one for the map, chosen by `pick`. */
export function useForecastRun(
  pick: (runs: Runs, checkedMs: number) => string,
  flash: (msg: string) => void,
  onRefresh: () => void,
) {
  const [runs, setRuns] = useState<Runs>({});
  const [checkedMs, setCheckedMs] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const lastRefresh = useRef(Date.now());
  const onRefreshRef = useRef(onRefresh);
  useEffect(() => {
    onRefreshRef.current = onRefresh;
  });

  const model = pick(runs, checkedMs);
  const manifest = runs[model] ?? null;
  const shown = useRef(manifest);
  useEffect(() => {
    shown.current = manifest;
  });

  /** Add what was found; says so when it replaces the run on the map. Resolves to true if it does. */
  const accept = useCallback(
    (found: WeatherManifest[]): boolean => {
      setRuns((prev) =>
        found.every((m) => prev[m.model]?.dir === m.dir)
          ? prev
          : { ...prev, ...Object.fromEntries(found.map((m) => [m.model, m])) },
      );
      const old = shown.current;
      const fresh = old && found.find((m) => m.model === old.model && m.dir !== old.dir);
      if (fresh) flash(t('updatedTo', { run: modelRunLabel(fresh) }));
      return Boolean(fresh);
    },
    [flash],
  );

  useEffect(() => {
    const ac = new AbortController();
    setError(null);
    fetchManifest(model, ac.signal)
      .then((m) => {
        if (!ac.signal.aborted) accept([m]);
      })
      .catch(() => {
        if (!ac.signal.aborted) setError(t('modelFailed', { model: model.toUpperCase() }));
      });
    return () => ac.abort();
  }, [model, accept]);

  const lookUp = useCallback(
    async (force: boolean): Promise<boolean> => {
      const list = await Promise.all(
        [...MODELS, ...EXTRA_MODELS].map((m) => fetchManifest(m.id, undefined, force).catch(() => null)),
      );
      const found = list.filter((m) => m !== null);
      // Offline: nothing was learned about which runs are overdue
      if (found.length || !force) setCheckedMs(Date.now());
      return accept(found);
    },
    [accept],
  );
  useEffect(() => void lookUp(false), [lookUp]);

  /** Look for newer runs now. Resolves to true if there was one for the map. */
  const refresh = useCallback(() => lookUp(true), [lookUp]);

  // An installed app can come back to the foreground hours later
  useEffect(() => {
    const check = () => {
      if (document.visibilityState !== 'visible' || Date.now() - lastRefresh.current < REFRESH_MS) return;
      lastRefresh.current = Date.now();
      void refresh();
      onRefreshRef.current();
    };
    document.addEventListener('visibilitychange', check);
    const id = window.setInterval(check, 60 * 1000);
    return () => {
      document.removeEventListener('visibilitychange', check);
      window.clearInterval(id);
    };
  }, [refresh]);

  return { model, manifest, runs, checkedMs, error: manifest ? null : error, refresh };
}
