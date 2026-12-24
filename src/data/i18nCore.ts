import type { AccidentCase, SeasonRiskId } from '../types/safety';
import type { ActiveForeignLang, CaseTranslationPack } from './multilingualMeta';

export interface SingleLangDictData {
  lang: ActiveForeignLang;
  measures: ReadonlyArray<readonly [string, string]>;
  slogans: ReadonlyArray<readonly [string, string]>;
  tbm: ReadonlyArray<readonly [string, string]>;
  equipCore: Readonly<Record<string, ReadonlyArray<{ ko: string; translated: string }>>>;
  seasonal: Readonly<Record<Exclude<SeasonRiskId, 'always'>, string>>;
}

export interface SingleLangTranslator {
  lang: ActiveForeignLang;
  translateMeasureVerbatim: (koMeasure: string) => string | null;
  translateSloganVerbatim: (koSlogan: string) => string | null;
  translateTbmVerbatim: (koTbm: string) => string | null;
  getCaseTranslations: (
    accidentCase: AccidentCase,
    lang?: string
  ) => CaseTranslationPack | null;
  getSeasonalTranslation: (
    season: SeasonRiskId,
    lang?: string
  ) => string | null;
}

export function normalizeKoKey(text: string): string {
  return (text || '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/[\s·ㆍ/,\-—–+'"‘’“”`.,!?]+/g, '')
    .trim();
}

function buildSingleMap(
  entries: ReadonlyArray<readonly [string, string]>
): Map<string, string> {
  const map = new Map<string, string>();
  for (let i = 0; i < entries.length; i++) {
    const [ko, val] = entries[i];
    const key = normalizeKoKey(ko);
    if (key && val && !map.has(key)) {
      map.set(key, val);
    }
  }
  return map;
}

/**
 * Creates a lightweight per-language offline safety translator so selecting one
 * language only downloads ~45 kB instead of the combined 258 kB 6-language dictionary.
 */
export function createSingleLangTranslator(
  data: SingleLangDictData
): SingleLangTranslator {
  const measureMap = buildSingleMap(data.measures);
  const sloganMap = buildSingleMap(data.slogans);
  const tbmMap = buildSingleMap(data.tbm);

  const translateMeasureVerbatim = (koMeasure: string): string | null => {
    const key = normalizeKoKey(koMeasure);
    return key ? measureMap.get(key) ?? null : null;
  };

  const translateSloganVerbatim = (koSlogan: string): string | null => {
    const key = normalizeKoKey(koSlogan);
    return key ? sloganMap.get(key) ?? null : null;
  };

  const translateTbmVerbatim = (koTbm: string): string | null => {
    const key = normalizeKoKey(koTbm);
    return key ? tbmMap.get(key) ?? null : null;
  };

  return {
    lang: data.lang,
    translateMeasureVerbatim,
    translateSloganVerbatim,
    translateTbmVerbatim,
    getCaseTranslations: (accidentCase: AccidentCase): CaseTranslationPack => {
      const koMeasures = accidentCase.preventive_measures || [];
      const measures = koMeasures.map((m) => translateMeasureVerbatim(m));
      const matchedMeasureCount = measures.filter((t): t is string => Boolean(t)).length;
      const totalMeasureCount = koMeasures.length;
      const slogan = translateSloganVerbatim(accidentCase.worker_slogan || '');
      const fallbackCoreRules =
        matchedMeasureCount === 0 && accidentCase.equip_group
          ? [...(data.equipCore[accidentCase.equip_group] ?? [])]
          : [];
      const koTbm = accidentCase.tbm_checklist || [];
      const tbm = koTbm.map((item) => translateTbmVerbatim(item));
      const matchedTbmCount = tbm.filter((t): t is string => Boolean(t)).length;

      return {
        slogan,
        measures,
        matchedMeasureCount,
        totalMeasureCount,
        hasPartialOrSkippedMeasures:
          totalMeasureCount > 0 && matchedMeasureCount < totalMeasureCount,
        fallbackCoreRules,
        hasRenderedMeasureTranslations:
          matchedMeasureCount > 0 || fallbackCoreRules.length > 0,
        tbm,
        matchedTbmCount,
      };
    },
    getSeasonalTranslation: (season: SeasonRiskId): string | null => {
      if (season === 'always') return null;
      return data.seasonal[season] ?? null;
    },
  };
}
