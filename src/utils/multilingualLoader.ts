import { useEffect, useState } from 'react';
import type { ForeignLanguageCode } from '../types/safety';

export type MultilingualDictModule = typeof import('../data/multilingualDict');

let cachedModule: MultilingualDictModule | null = null;
let inflightPromise: Promise<MultilingualDictModule> | null = null;

/**
 * Dynamically imports the 6-language offline safety dictionary (~171 KB) only when
 * a foreign language option is actually selected, keeping the Korean initial bundle lean.
 */
export function loadMultilingualDict(): Promise<MultilingualDictModule> {
  if (cachedModule) return Promise.resolve(cachedModule);
  if (inflightPromise) return inflightPromise;
  inflightPromise = import('../data/multilingualDict')
    .then((mod) => {
      cachedModule = mod;
      return mod;
    })
    .catch((err) => {
      inflightPromise = null;
      throw err;
    });
  return inflightPromise;
}

export function getCachedMultilingualDict(): MultilingualDictModule | null {
  return cachedModule;
}

/**
 * Returns the loaded dictionary module when `foreignLanguage !== 'none'`,
 * or `null` immediately for Korean-only mode (triggers zero chunk download).
 */
export function useMultilingualDict(
  foreignLanguage: ForeignLanguageCode
): MultilingualDictModule | null {
  const [mod, setMod] = useState<MultilingualDictModule | null>(() =>
    foreignLanguage === 'none' ? null : cachedModule
  );

  useEffect(() => {
    if (foreignLanguage === 'none') {
      return;
    }
    if (cachedModule) {
      setMod(cachedModule);
      return;
    }
    let active = true;
    void loadMultilingualDict()
      .then((loaded) => {
        if (active) setMod(loaded);
      })
      .catch(() => {
        // Leave null silently; Korean content remains intact
      });
    return () => {
      active = false;
    };
  }, [foreignLanguage]);

  return foreignLanguage === 'none' ? null : mod;
}
