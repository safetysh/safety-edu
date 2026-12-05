import { useEffect, useSyncExternalStore } from 'react';
import { ForeignLanguageCode } from '../types/safety';

/**
 * On-demand loader for the heavy multilingual translation dictionary.
 *
 * The dictionary is only required when a foreign language (병기) is selected, so it is
 * split into its own chunk and loaded lazily. After the first paint it is also
 * prefetched on idle so the chunk is warmed into the PWA runtime cache for offline use.
 */
export type MultilingualDictModule = typeof import('./multilingualDict');

let loadedModule: MultilingualDictModule | null = null;
let pendingLoad: Promise<MultilingualDictModule> | null = null;
const listeners = new Set<() => void>();

function notify() {
  listeners.forEach((l) => l());
}

export function loadMultilingualDict(): Promise<MultilingualDictModule> {
  if (loadedModule) return Promise.resolve(loadedModule);
  if (!pendingLoad) {
    pendingLoad = import('./multilingualDict')
      .then((mod) => {
        loadedModule = mod;
        notify();
        return mod;
      })
      .catch((err) => {
        // Allow a later retry (e.g. after network recovery)
        pendingLoad = null;
        throw err;
      });
  }
  return pendingLoad;
}

export function getLoadedMultilingualDict(): MultilingualDictModule | null {
  return loadedModule;
}

/** Loads the dictionary only when a foreign language is actually needed. */
export async function loadMultilingualDictFor(
  lang: ForeignLanguageCode
): Promise<MultilingualDictModule | null> {
  if (lang === 'none') return null;
  return loadMultilingualDict();
}

/** Warm the chunk during browser idle time (non-blocking, errors ignored). */
export function prefetchMultilingualDictOnIdle(): void {
  if (loadedModule || pendingLoad || typeof window === 'undefined') return;
  const run = () => {
    loadMultilingualDict().catch(() => undefined);
  };
  const ric = (window as Window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
  }).requestIdleCallback;
  if (ric) ric(run, { timeout: 5000 });
  else window.setTimeout(run, 2500);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * React hook: returns the dictionary module once loaded (or `null` while loading / when
 * `lang === 'none'`). Triggers the lazy load when a foreign language is selected.
 */
export function useMultilingualDict(lang: ForeignLanguageCode): MultilingualDictModule | null {
  const mod = useSyncExternalStore(subscribe, getLoadedMultilingualDict, getLoadedMultilingualDict);
  useEffect(() => {
    if (lang !== 'none' && !loadedModule) {
      loadMultilingualDict().catch(() => undefined);
    }
  }, [lang]);
  return lang === 'none' ? null : mod;
}
