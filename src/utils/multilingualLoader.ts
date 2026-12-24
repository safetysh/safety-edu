import { useEffect, useState } from 'react';
import type { ForeignLanguageCode } from '../types/safety';
import type { ActiveForeignLang } from '../data/multilingualMeta';
import type { SingleLangTranslator } from '../data/i18nCore';

export type MultilingualDictModule = SingleLangTranslator;

const cache = new Map<ActiveForeignLang, SingleLangTranslator>();
const inflight = new Map<ActiveForeignLang, Promise<SingleLangTranslator>>();

function importLangModule(lang: ActiveForeignLang): Promise<{ translator: SingleLangTranslator }> {
  switch (lang) {
    case 'en':
      return import('../data/i18n/lang_en');
    case 'vi':
      return import('../data/i18n/lang_vi');
    case 'zh':
      return import('../data/i18n/lang_zh');
    case 'th':
      return import('../data/i18n/lang_th');
    case 'km':
      return import('../data/i18n/lang_km');
    case 'uz':
      return import('../data/i18n/lang_uz');
  }
}

/**
 * Dynamically imports ONLY the requested foreign language chunk (~40-65 kB raw)
 * instead of the combined 258 kB 6-language dictionary.
 */
export function loadMultilingualDict(lang: ActiveForeignLang): Promise<SingleLangTranslator> {
  const existing = cache.get(lang);
  if (existing) return Promise.resolve(existing);
  const pending = inflight.get(lang);
  if (pending) return pending;

  const promise = importLangModule(lang)
    .then((mod) => {
      cache.set(lang, mod.translator);
      inflight.delete(lang);
      return mod.translator;
    })
    .catch((err) => {
      inflight.delete(lang);
      throw err;
    });
  inflight.set(lang, promise);
  return promise;
}

export function getCachedMultilingualDict(
  foreignLanguage: ForeignLanguageCode
): SingleLangTranslator | null {
  if (foreignLanguage === 'none') return null;
  return cache.get(foreignLanguage) ?? null;
}

/**
 * Returns the loaded per-language translator when `foreignLanguage !== 'none'`,
 * or `null` immediately for Korean-only mode (triggers zero chunk download).
 */
export function useMultilingualDict(
  foreignLanguage: ForeignLanguageCode
): SingleLangTranslator | null {
  const [mod, setMod] = useState<SingleLangTranslator | null>(() =>
    getCachedMultilingualDict(foreignLanguage)
  );

  useEffect(() => {
    if (foreignLanguage === 'none') {
      return;
    }
    const cached = cache.get(foreignLanguage);
    if (cached) {
      setMod(cached);
      return;
    }
    let active = true;
    void loadMultilingualDict(foreignLanguage)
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

  if (foreignLanguage === 'none') return null;
  return mod && mod.lang === foreignLanguage ? mod : null;
}
