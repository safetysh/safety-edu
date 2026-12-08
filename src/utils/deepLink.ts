import {
  ForeignLanguageCode,
  IndustryType,
  OutputFormat,
  SeasonRiskId,
  VariationOption,
} from '../types/safety';

export interface DeepLinkState {
  caseId?: string;
  industry?: IndustryType;
  outputFormat?: OutputFormat;
  variationOption?: VariationOption;
  foreignLanguage?: ForeignLanguageCode;
  seasonRisk?: SeasonRiskId;
  showPage2Appendix?: boolean;
  showEvidenceSheet?: boolean;
}

const VALID_INDUSTRIES = new Set<IndustryType>(['건설현장', '제조업', '서비스업']);
const VALID_FORMATS = new Set<OutputFormat>(['ops', 'slides', 'cardnews']);
const VALID_VARIATIONS = new Set<VariationOption>([
  'auto',
  'reconstruction',
  'kyt_quiz',
  'ox_compare',
]);
const VALID_LANGS = new Set<ForeignLanguageCode>(['none', 'en', 'vi', 'zh', 'th', 'km', 'uz']);
const VALID_SEASONS = new Set<SeasonRiskId>(['always', 'winter', 'thaw', 'monsoon', 'heatwave']);

/**
 * Parses shareable deep-link query params (?case=...&ind=...&fmt=...&lang=...&p2=1&ev=1).
 * Strictly ignores unknown/invalid values and never stores PII (site/instructor/logo).
 */
export function parseDeepLinkParams(search: string): DeepLinkState {
  if (!search) return {};
  try {
    const params = new URLSearchParams(search);
    const out: DeepLinkState = {};

    const caseId = (params.get('case') || '').trim();
    if (caseId && /^[A-Za-z0-9_-]{3,48}$/.test(caseId)) {
      out.caseId = caseId;
    }

    const ind = (params.get('ind') || '').trim() as IndustryType;
    if (VALID_INDUSTRIES.has(ind)) {
      out.industry = ind;
    }

    const fmt = (params.get('fmt') || params.get('format') || '').trim() as OutputFormat;
    if (VALID_FORMATS.has(fmt)) {
      out.outputFormat = fmt;
    }

    const rawVariation = (params.get('var') || '').trim();
    if (rawVariation === 'tbm_practice') {
      // Legacy shared link compatibility after TBM checklist styling was merged into all modes
      out.variationOption = 'reconstruction';
    } else if (VALID_VARIATIONS.has(rawVariation as VariationOption)) {
      out.variationOption = rawVariation as VariationOption;
    }

    const lang = (params.get('lang') || '').trim() as ForeignLanguageCode;
    if (VALID_LANGS.has(lang)) {
      out.foreignLanguage = lang;
    }

    const season = (params.get('season') || '').trim() as SeasonRiskId;
    if (VALID_SEASONS.has(season)) {
      out.seasonRisk = season;
    }

    const p2 = params.get('p2') ?? params.get('page2');
    if (p2 === '1' || p2 === 'true') out.showPage2Appendix = true;
    if (p2 === '0' || p2 === 'false') out.showPage2Appendix = false;

    const ev = params.get('ev') ?? params.get('evidence');
    if (ev === '1' || ev === 'true') out.showEvidenceSheet = true;
    if (ev === '0' || ev === 'false') out.showEvidenceSheet = false;

    return out;
  } catch {
    return {};
  }
}

/**
 * Builds a clean, reproducible zero-PII deep-link URL for sharing today's exact TBM topic
 * and output settings in team chats (KakaoTalk, Band, Teams).
 */
export function buildDeepLinkUrl(state: {
  caseId: string;
  industry: IndustryType;
  outputFormat: OutputFormat;
  variationOption: VariationOption;
  foreignLanguage: ForeignLanguageCode;
  seasonRisk: SeasonRiskId;
  showPage2Appendix: boolean;
  showEvidenceSheet: boolean;
}): string {
  if (typeof window === 'undefined') return '';
  const url = new URL(window.location.href);
  const params = new URLSearchParams();

  params.set('case', state.caseId);
  params.set('ind', state.industry);
  if (state.outputFormat !== 'ops') params.set('fmt', state.outputFormat);
  if (state.variationOption !== 'auto') params.set('var', state.variationOption);
  if (state.foreignLanguage !== 'none') params.set('lang', state.foreignLanguage);
  if (state.seasonRisk !== 'always') params.set('season', state.seasonRisk);
  if (state.showPage2Appendix) params.set('p2', '1');
  if (state.showEvidenceSheet) params.set('ev', '1');

  url.search = params.toString();
  url.hash = '';
  return url.toString();
}
