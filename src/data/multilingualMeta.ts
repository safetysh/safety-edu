import type { ForeignLanguageCode } from '../types/safety';

export type ActiveForeignLang = Exclude<ForeignLanguageCode, 'none'>;

export interface ForeignLanguageOption {
  code: ForeignLanguageCode;
  label: string;
  nativeLabel: string;
}

export const FOREIGN_LANGUAGE_OPTIONS: ForeignLanguageOption[] = [
  { code: 'none', label: '병기 안 함 (한국어 단독)', nativeLabel: '한국어' },
  { code: 'en', label: '영어 병기 (English)', nativeLabel: 'English' },
  { code: 'vi', label: '베트남어 병기 (Tiếng Việt)', nativeLabel: 'Tiếng Việt' },
  { code: 'zh', label: '중국어 병기 (中文)', nativeLabel: '中文' },
  { code: 'th', label: '태국어 병기 (ภาษาไทย)', nativeLabel: 'ภาษาไทย' },
  { code: 'km', label: '캄보디아어 병기 (ភាសាខ្មែរ)', nativeLabel: 'ភាសាខ្មែរ' },
  { code: 'uz', label: '우즈베크어 병기 (Oʻzbekcha)', nativeLabel: 'Oʻzbekcha' },
];

export interface CaseTranslationPack {
  /** 1:1 matched translation for `worker_slogan`, or `null` if unmatched (never shows wrong equipment text). */
  slogan: string | null;
  /** 1:1 matched translation per `preventive_measures[i]`, or `null` if edited/added/unique API verbatim text. */
  measures: Array<string | null>;
  matchedMeasureCount: number;
  totalMeasureCount: number;
  /** True when at least one measure has no verified 1:1 translation (inline-edited, added, or unique KOSHA text). */
  hasPartialOrSkippedMeasures: boolean;
  /** Pre-verified 2-rule equipment core safety supplement when `matchedMeasureCount === 0` (unique KOSHA sentences). */
  fallbackCoreRules: Array<{ ko: string; translated: string }>;
  /** True when either 1:1 measure translations OR equipment core safety fallback rules are actually rendered. */
  hasRenderedMeasureTranslations: boolean;
  /** 1:1 matched translation per `tbm_checklist[i]`, or `null` if unmatched. */
  tbm: Array<string | null>;
  matchedTbmCount: number;
}

export function getForeignLanguageNativeLabel(lang: ForeignLanguageCode): string {
  return FOREIGN_LANGUAGE_OPTIONS.find((o) => o.code === lang)?.nativeLabel ?? '';
}
