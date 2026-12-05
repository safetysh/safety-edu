import { ForeignLanguageCode } from '../types/safety';

/**
 * Lightweight foreign-language option metadata.
 * Kept separate from the heavy `multilingualDict` (~140KB translation tables) so the
 * sidebar/header can render language labels without pulling the full dictionary into
 * the initial bundle. `multilingualDict` re-exports these for backward compatibility.
 */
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

export function getForeignLanguageNativeLabel(lang: ForeignLanguageCode): string {
  return FOREIGN_LANGUAGE_OPTIONS.find((o) => o.code === lang)?.nativeLabel ?? '';
}
