export type IndustryType = '건설현장' | '제조업' | '서비스업';

export type HazardType = string;

export type SourceType = 'FATALITY' | 'SIF' | 'CASE';

export type SourceFilterTab = 'ALL' | 'FATALITY' | 'SIF';

export type SidebarTabId = 'basic' | 'search' | 'site';

export type OutputFormat = 'ops' | 'slides' | 'cardnews';

export type ForeignLanguageCode = 'none' | 'en' | 'vi' | 'zh' | 'th' | 'km' | 'uz';

export type SeasonRiskId = 'always' | 'winter' | 'thaw' | 'monsoon' | 'heatwave';

export type VariationOption =
  | 'auto'
  | 'reconstruction'
  | 'kyt_quiz'
  | 'ox_compare';

export type PerspectiveMode =
  | 'reconstruction'
  | 'kyt_quiz'
  | 'ox_compare';

export type LayoutStyleId = 'poster_grid' | 'timeline_focus' | 'tbm_briefing';

export type SafetyThemeId =
  | 'safety_orange'
  | 'hazard_amber'
  | 'impact_crimson'
  | 'confined_blue';

export interface TimelineStep {
  step: string;
  label: string;
  detail: string;
}

export interface OXComparisonPair {
  wrong: string;
  right: string;
  note: string;
}

export interface KytQuiz {
  question: string;
  answers: [string, string, string];
}

export interface SifMetadata {
  cateSeNm?: string;
  sifLclsfNm?: string;
  sifMclsfNm?: string;
  sifSclsfNm?: string;
  orgtNm?: string;
  situation?: string | null;
}

export interface AccidentCase {
  id: string;
  source_type?: SourceType;
  facts_locked?: boolean;
  boardno?: string;
  atcflcnt?: number;
  occurred_date?: string;
  sort_ts?: string;
  region?: string;
  industry: IndustryType;
  process?: string;
  work_type: string;
  equipment: string;
  hazard_type: HazardType;
  season_tag?: string;
  severity?: string;
  title: string;
  overview_raw?: string;
  high_risk_work?: string;
  hazard_factor?: string;
  sif_meta?: SifMetadata;
  summary_3lines: [string, string, string];
  timeline: [TimelineStep, TimelineStep, TimelineStep, TimelineStep];
  direct_causes: [string, string, string];
  root_causes: [string, string];
  preventive_measures: string[];
  tbm_checklist: string[];
  ox_comparison: [OXComparisonPair, OXComparisonPair];
  kyt_quiz: KytQuiz;
  worker_slogan: string;
  legal_ref: string;
  related_work_types: string[];
  source_ref?: string;
  source_image_url?: string | null;
  disclaimer?: string;
  source?: 'builtin' | 'custom';
  is_standard_model?: boolean;
  /** True only when preventive_measures came verbatim from official KOSHA API (e.g. SIF reduction measures); false when auto-matched from equipment/standard templates. */
  has_official_measures?: boolean;
  /** Canonical equipment priority profile ID resolved in parseCasesData() (Single Source of Truth shared with Page 2 legalLoader). */
  matched_profile_id?: string;
  /** Structured 5-axis taxonomy metadata from kosha-shard-v4 pipeline (UI-ready, zero verbatim fact mutation). */
  trade_group?: string;
  sub_process?: string;
  equip_group?: string;
  risk_factor_code?: string;
  legal_group_key?: string;
  measure_source?: 'kosha_sif_official' | 'kosha_sif_matched' | 'equip_standard';
  sif_match_ref?: string;
  sif_match_score?: number;
  /** Original pre-reclassification KOSHA API classification provenance (`orig_ind|orig_wt|orig_sp_or_pr`). */
  orig_classification?: string;
  /** Auxiliary equipment inference provenance (e.g. `overview_situation_aux`). */
  eq_inferred_from?: string;
  /** Residual reason when equipment remained unmapped (e.g. `NO_MACHINERY_MENTION`). */
  eq_residual_reason?: string;
  /** Canonical `(equip_group::risk_factor_code)` composite hazard matrix key. */
  composite_hazard_key?: string;
  /** Source of composite hazard O·X / KYT / TBM enrichment. */
  composite_hazard_source?: 'explicit_matrix' | 'dynamic_combiner';
  /** Fine-grained equipment sub-group (kosha-shard-v4 `esg`). */
  eq_sub_grp?: string;
  /** Fine-grained equipment component / hazardous part (kosha-shard-v4 `ep`). */
  eq_part?: string;
  /** Detailed sub-process label (kosha-shard-v4 `spd`). */
  sub_process_detail?: string;
  /** Fine task action verb cluster (kosha-shard-v4 `ta`). */
  task_action?: string;
  /** Fine cause mechanism & statutory mapping (kosha-shard-v4 `cm`). */
  cause_mechanism?: string;
  /** Fine taxonomy mapping tier (kosha-shard-v4 `mt`). */
  mapping_tier?: 'fine' | 'parent_fallback' | 'ambiguous_deferred';
  /** Reason when fine mapping fell back or was deferred (kosha-shard-v4 `fr`). */
  fallback_reason?: string;
  /** True when a 45-sub-group fine hazard override was applied in parseCasesData(). */
  fine_measure_applied?: boolean;
}

export type MeasureSourceFilter =
  | 'ALL'
  | 'kosha_sif_official'
  | 'kosha_sif_matched'
  | 'equip_standard';

export interface TaxonomyFilter {
  equipGroup: string;
  tradeGroup: string;
  riskFactorCode: string;
  subProcess: string;
}

export interface CaseEditableOverride {
  preventive_measures?: string[];
  tbm_checklist?: string[];
}

export interface SafetyThemeConfig {
  id: SafetyThemeId;
  name: string;
  primaryHex: string;
  darkHex: string;
  softBgHex: string;
  borderHex: string;
  accentTextHex: string;
  badgeBgHex: string;
  badgeTextHex: string;
  stripeClass: string;
  pptxPrimary: string;
  pptxDark: string;
  pptxSoftBg: string;
  pptxAccent: string;
}

export interface SourceBrandStyle {
  sourceType: SourceType;
  shortLabel: string;
  badgePrefix: string;
  primaryHex: string;
  darkHex: string;
  softBgHex: string;
  borderHex: string;
  textHex: string;
  pptxHex: string;
  pptxSoftBg: string;
  defaultSourceRef: string;
}

export const SOURCE_BRAND_STYLES: Record<SourceType, SourceBrandStyle> = {
  FATALITY: {
    sourceType: 'FATALITY',
    shortLabel: '최신 사망속보',
    badgePrefix: '최신 사망속보',
    primaryHex: '#C62828',
    darkHex: '#7F1D1D',
    softBgHex: '#FEF2F2',
    borderHex: '#FECACA',
    textHex: '#991B1B',
    pptxHex: 'C62828',
    pptxSoftBg: 'FEF2F2',
    defaultSourceRef: '한국산업안전보건공단 사고사망 속보',
  },
  SIF: {
    sourceType: 'SIF',
    shortLabel: '공단 SIF 공식 분석',
    badgePrefix: '공단 SIF 공식 분석',
    primaryHex: '#D97706',
    darkHex: '#78350F',
    softBgHex: '#FFFBEB',
    borderHex: '#FDE68A',
    textHex: '#92400E',
    pptxHex: 'D97706',
    pptxSoftBg: 'FFFBEB',
    defaultSourceRef: '한국산업안전보건공단 사망사고 고위험요인(SIF) 아카이브',
  },
  CASE: {
    sourceType: 'CASE',
    shortLabel: '유사 재해사례',
    badgePrefix: '유사 재해사례',
    primaryHex: '#1E293B',
    darkHex: '#0F172A',
    softBgHex: '#F8FAFC',
    borderHex: '#CBD5E1',
    textHex: '#1E293B',
    pptxHex: '1E293B',
    pptxSoftBg: 'F8FAFC',
    defaultSourceRef: '한국산업안전보건공단 국내재해사례',
  },
};

export interface LegalAppendixSections {
  laws: boolean;
  guides: boolean;
  mediaQr: boolean;
}

export type StalenessLevel = 'none' | 'info' | 'critical';

export interface LegalRuleItem {
  id: string;
  doc_id: string;
  tier: 1;
  tier_label: string;
  law_name: string;
  article_no: string;
  title: string;
  short_label: string;
  latest_amended_date: string;
  content: string;
}

export interface LegalNoticeItem {
  id: string;
  doc_id: string;
  tier: 2;
  tier_label: string;
  title: string;
  latest_amended_date: string;
  content: string;
}

export interface KoshaGuideItem {
  no: string;
  name: string;
  published_date: string;
  download_url: string;
  file_format: string;
}

export interface KoshaGuideGroupRef {
  no: string;
  staleness_level: StalenessLevel;
  staleness_note: string;
}

export interface ResolvedKoshaGuide extends KoshaGuideItem {
  staleness_level: StalenessLevel;
  staleness_note: string;
}

export type MediaLangCode =
  | 'ko'
  | 'en'
  | 'vi'
  | 'zh'
  | 'th'
  | 'km'
  | 'uz'
  | 'multi'
  | 'other_foreign';

export interface KoshaMediaItem {
  doc_id: string;
  title: string;
  media_style: string;
  url: string;
  lang?: MediaLangCode;
}

export interface RefsMediaI18nData {
  format: string;
  synced_at: string;
  supported_langs: Array<Exclude<MediaLangCode, 'ko' | 'other_foreign'>>;
  stats: {
    groups_with_i18n: number;
    total_i18n_media: number;
  };
  groups: Record<string, Partial<Record<Exclude<MediaLangCode, 'ko' | 'other_foreign'>, KoshaMediaItem[]>>>;
}

export interface BlockedConflictItem {
  title: string;
  reason: string;
}

export interface LegalWorkGroupEntry {
  work_type: string;
  industry: IndustryType;
  match_keywords: string[];
  law_ids: string[];
  notice_ids: string[];
  blocked_conflicts: BlockedConflictItem[];
  guides: KoshaGuideGroupRef[];
  qr_media: KoshaMediaItem[];
  aux_media: KoshaMediaItem[];
}

export interface RefsLegalData {
  format: string;
  synced_at: string;
  law_portal_url: string;
  hierarchy_notice: string;
  stats: {
    groups_count: number;
    laws_count: number;
    notices_count: number;
    blocked_conflicts_count: number;
    guides_catalog_count: number;
    guides_mapped_count: number;
    media_mapped_count: number;
  };
  laws_by_id: Record<string, LegalRuleItem>;
  notices_by_id: Record<string, LegalNoticeItem>;
  guides_by_no: Record<string, KoshaGuideItem>;
  groups: Record<string, LegalWorkGroupEntry>;
}

export interface ResolvedLegalReference {
  matchedGroupKey: string;
  matchedIndustry: IndustryType;
  matchedBy: 'profile_hint' | 'case_keyword' | 'case_worktype' | 'selected_worktype';
  syncedAt: string;
  lawPortalUrl: string;
  hierarchyNotice: string;
  laws: LegalRuleItem[];
  notices: LegalNoticeItem[];
  blockedConflicts: BlockedConflictItem[];
  guides: ResolvedKoshaGuide[];
  qrMedia: KoshaMediaItem[];
  auxMedia: KoshaMediaItem[];
  industryFallbackKoMedia: KoshaMediaItem[];
  primaryLawShort: string;
  primaryGuideNo: string | null;
  latestAmendedDate: string;
}

export interface CustomSiteInfo {
  siteName: string;
  educationDate: string;
  instructorName: string;
  includeCrossProcess: boolean;
  foreignLanguage: ForeignLanguageCode;
  seasonRisk: SeasonRiskId;
  logoDataUrl: string | null;
  logoFileName: string;
  showTbmSignTable: boolean;
  tbmSignSlots: 4 | 10;
  showEvidenceSheet: boolean;
  inkSaverMode: boolean;
  showPage1LegalSummary: boolean;
  showPage2Appendix: boolean;
  appendixSections: LegalAppendixSections;
  showAdminMeta: boolean;
}

export interface GeneratedMaterial {
  version: number;
  selectedIndustry: IndustryType;
  selectedWorkType: string;
  primaryCase: AccidentCase;
  relatedCase: AccidentCase | null;
  isExactMatch: boolean;
  matchScore: number;
  matchReason: string;
  perspectiveMode: PerspectiveMode;
  perspectiveLabel: string;
  theme: SafetyThemeConfig;
  layoutStyle: LayoutStyleId;
  layoutLabel: string;
  generatedAt: string;
  seedHash: number;
  isCustomEdited?: boolean;
  isMeasuresEdited?: boolean;
  isTbmEdited?: boolean;
}

export interface FatalityHeadlineItem {
  id: string;
  industry: IndustryType;
  work_type: string;
  hazard_type: string;
  equipment: string;
  occurred_date: string;
  region?: string;
  title: string;
}

export interface MetaSummaryData {
  format: string;
  updated_at: string;
  shards: Record<IndustryType, string>;
  ext_shards?: Partial<Record<IndustryType, string>>;
  totals: {
    all: number;
    by_industry: Record<IndustryType, number>;
    by_source: Record<SourceType, number>;
  };
  industry_source_counts: Record<
    IndustryType,
    {
      file: string;
      ext_file?: string;
      size_kb: number;
      ext_size_kb?: number;
      total: number;
      FATALITY: number;
      SIF: number;
      CASE: number;
    }
  >;
  recent_fatalities: FatalityHeadlineItem[];
}

export const INDUSTRY_WORK_TYPES: Record<IndustryType, string[]> = {
  건설현장: [
    '이동식 비계·사다리 작업',
    '시스템·강관·외부 비계 작업',
    '달비계·곤돌라 외벽 작업',
    '지붕·채광창·외부마감 작업',
    '철골·고소 구조물 작업',
    '거푸집·동바리·철근 콘크리트 작업',
    '굴착·흙막이·토공 장비 작업',
    '철거·해체 작업',
    '타워크레인·이동식크레인 양중 작업',
    '밀폐공간·양생·방수 작업',
    '전기·기계설비·배관 작업',
  ],
  제조업: [
    '컨베이어·회전체 점검/청소',
    '프레스·절곡·전단기 작업',
    '천장크레인·호이스트 양중 작업',
    '지게차·물류 하역 작업',
    '고소작업대·설비 보수',
    '화학물질·밀폐탱크 작업',
    '화기·용접·가열설비 작업',
  ],
  서비스업: [
    '물류창고 상하차·지게차 작업',
    '화물차·운수·항만 하역 작업',
    '건물 시설관리·조명 교체',
    '차량·기계 정비·주차·승강기 작업',
    '임업·벌목·조경·농축산 작업',
    '폐기물 파쇄·압축기 작업',
    '주방·조리실 화상/절단 작업',
    '배달·이륜차 운행 작업',
  ],
};

const LEGACY_WORK_TYPE_ALIASES: Record<string, string> = {
  '화물차·트레일러 운반·하역 작업': '화물차·운수·항만 하역 작업',
  '화물차·트레일러·운반차량 작업': '화물차·운수·항만 하역 작업',
  '비계·사다리 작업': '이동식 비계·사다리 작업',
  '시스템 비계 작업': '시스템·강관·외부 비계 작업',
  '외부 비계 작업': '시스템·강관·외부 비계 작업',
  '철골·지붕 고소 작업': '철골·고소 구조물 작업',
  '굴착·가시설 토목 작업': '굴착·흙막이·토공 장비 작업',
  '타워크레인·양중 작업': '타워크레인·이동식크레인 양중 작업',
  '밀폐공간·양생 작업': '밀폐공간·양생·방수 작업',
  '차량·기계 정비·유압 작업': '차량·기계 정비·주차·승강기 작업',
};

/**
 * Normalizes any persisted/legacy/uploaded workType string into a valid option
 * within `INDUSTRY_WORK_TYPES[industry]` so legacy bookmarks/history never break or yield empty pools.
 */
export function normalizeWorkTypeForIndustry(
  industry: IndustryType,
  rawWorkType?: string | null
): string {
  const validList = INDUSTRY_WORK_TYPES[industry];
  const trimmed = (rawWorkType || '').trim();
  if (trimmed === 'ALL') return 'ALL';
  if (!trimmed) return validList[0];

  const aliased = LEGACY_WORK_TYPE_ALIASES[trimmed] ?? trimmed;
  if (validList.includes(aliased)) return aliased;

  if (industry === '건설현장') {
    if (/달비계|곤돌라|외벽\s*로프/.test(aliased)) return '달비계·곤돌라 외벽 작업';
    if (/시스템|강관|외부\s*비계/.test(aliased)) return '시스템·강관·외부 비계 작업';
    if (/사다리|이동식\s*비계|말비계/.test(aliased)) return '이동식 비계·사다리 작업';
    if (/지붕|채광창|슬레이트|태양광|판넬|패널|외부\s*마감/.test(aliased))
      return '지붕·채광창·외부마감 작업';
    if (/철거|해체|발파/.test(aliased)) return '철거·해체 작업';
    if (/거푸집|동바리|알폼|갱폼|철근|콘크리트\s*타설/.test(aliased))
      return '거푸집·동바리·철근 콘크리트 작업';
    if (/굴착|흙막이|토목|토공|롤러|로울러|항타/.test(aliased))
      return '굴착·흙막이·토공 장비 작업';
    if (/크레인|양중|호이스트|줄걸이/.test(aliased))
      return '타워크레인·이동식크레인 양중 작업';
    if (/밀폐|양생|방수|질식/.test(aliased)) return '밀폐공간·양생·방수 작업';
    if (/전기|기계설비|배관|덕트|소방|승강기|활선|용접/.test(aliased))
      return '전기·기계설비·배관 작업';
    if (/철골|개구부|단부|고소\s*구조물/.test(aliased)) return '철골·고소 구조물 작업';
  } else if (industry === '제조업') {
    if (/천장\s*크레인|천정\s*크레인|호이스트|양중|크레인/.test(aliased))
      return '천장크레인·호이스트 양중 작업';
    if (/화물차|트레일러|운반차량|지게차|하역|물류/.test(aliased))
      return '지게차·물류 하역 작업';
    if (/프레스|절곡|전단|금형|사출/.test(aliased)) return '프레스·절곡·전단기 작업';
    if (/컨베이어|회전체|로봇|혼합기|교반기/.test(aliased))
      return '컨베이어·회전체 점검/청소';
    if (/화기|용접|용단|가열|폭발|화재/.test(aliased))
      return '화기·용접·가열설비 작업';
    if (/화학|탱크|밀폐|유해물질|질식/.test(aliased)) return '화학물질·밀폐탱크 작업';
    if (/고소작업대|보수|정비|수리/.test(aliased)) return '고소작업대·설비 보수';
  } else {
    if (/벌목|임업|조경|농업|축산|예초기|수목/.test(aliased))
      return '임업·벌목·조경·농축산 작업';
    if (/정비|수리|유압|주차|승강기|엘리베이터|카센터/.test(aliased))
      return '차량·기계 정비·주차·승강기 작업';
    if (/화물차|트레일러|운반차량|운수|항만|부두|덤프/.test(aliased))
      return '화물차·운수·항만 하역 작업';
    if (/물류|상하차|지게차|창고/.test(aliased)) return '물류창고 상하차·지게차 작업';
    if (/파쇄|압축|폐기물|진개차/.test(aliased)) return '폐기물 파쇄·압축기 작업';
    if (/주방|조리|화상/.test(aliased)) return '주방·조리실 화상/절단 작업';
    if (/배달|이륜차|오토바이/.test(aliased)) return '배달·이륜차 운행 작업';
    if (/시설관리|조명|청소|미화/.test(aliased)) return '건물 시설관리·조명 교체';
  }

  return validList[0];
}

export const PERSPECTIVE_LABELS: Record<PerspectiveMode, string> = {
  reconstruction: '사고 재구성형',
  kyt_quiz: '위험예지 KYT 퀴즈형',
  ox_compare: '관행 vs 원칙 O·X 대조형',
};

export const LAYOUT_LABELS: Record<LayoutStyleId, string> = {
  poster_grid: '네이비 헤더 포스터',
  timeline_focus: '안전색 강조 헤더',
  tbm_briefing: '고대비 현장 브리핑',
};

export const SAFETY_THEMES: Record<SafetyThemeId, SafetyThemeConfig> = {
  safety_orange: {
    id: 'safety_orange',
    name: '안전 주황 테마',
    primaryHex: '#C2410C',
    darkHex: '#7C2D12',
    softBgHex: '#FFF7ED',
    borderHex: '#FDBA74',
    accentTextHex: '#9A3412',
    badgeBgHex: '#EA580C',
    badgeTextHex: '#FFFFFF',
    stripeClass: 'hazard-stripe-orange',
    pptxPrimary: 'C2410C',
    pptxDark: '7C2D12',
    pptxSoftBg: 'FFF7ED',
    pptxAccent: 'EA580C',
  },
  hazard_amber: {
    id: 'hazard_amber',
    name: '경고 황흑 테마',
    primaryHex: '#B45309',
    darkHex: '#18181B',
    softBgHex: '#FEFCE8',
    borderHex: '#FDE047',
    accentTextHex: '#854D0E',
    badgeBgHex: '#FACC15',
    badgeTextHex: '#18181B',
    stripeClass: 'hazard-stripe-amber',
    pptxPrimary: 'B45309',
    pptxDark: '18181B',
    pptxSoftBg: 'FEFCE8',
    pptxAccent: 'CA8A04',
  },
  impact_crimson: {
    id: 'impact_crimson',
    name: '충돌 적갈 테마',
    primaryHex: '#991B1B',
    darkHex: '#450A0A',
    softBgHex: '#FEF2F2',
    borderHex: '#FCA5A5',
    accentTextHex: '#991B1B',
    badgeBgHex: '#B91C1C',
    badgeTextHex: '#FFFFFF',
    stripeClass: 'hazard-stripe-crimson',
    pptxPrimary: '991B1B',
    pptxDark: '450A0A',
    pptxSoftBg: 'FEF2F2',
    pptxAccent: 'DC2626',
  },
  confined_blue: {
    id: 'confined_blue',
    name: '지시 안전청 테마',
    primaryHex: '#1D4ED8',
    darkHex: '#1E3A8A',
    softBgHex: '#EFF6FF',
    borderHex: '#93C5FD',
    accentTextHex: '#1E40AF',
    badgeBgHex: '#1D4ED8',
    badgeTextHex: '#FFFFFF',
    stripeClass: 'hazard-stripe-blue',
    pptxPrimary: '1D4ED8',
    pptxDark: '1E3A8A',
    pptxSoftBg: 'EFF6FF',
    pptxAccent: '2563EB',
  },
};

export type EducationType = 'tbm' | 'regular' | 'special';

export const EDUCATION_TYPE_LABELS: Record<EducationType, string> = {
  tbm: '5분 TBM',
  regular: '정기교육',
  special: '특별교육',
};

/**
 * Education Completion Record (stored exclusively on user PC / linked company drive).
 * Backward-compatible schema_version: 1 with Phase 2 session type, time, and evidence flags.
 */
export interface EducationHistoryRecord {
  schema_version: 1;
  record_id: string;
  recorded_at: string;
  site_name: string;
  education_date: string;
  instructor_name: string;
  attendee_count: number | null;
  notes: string;
  case_id: string;
  case_title: string;
  industry: IndustryType;
  work_type: string;
  equipment: string;
  hazard_type: HazardType;
  output_format: OutputFormat;
  foreign_language: ForeignLanguageCode;
  is_custom_edited: boolean;
  custom_measures?: string[];
  custom_tbm?: string[];
  // Phase 2 fields (optional for 100% backward compatibility with Phase 1 saved JSON files)
  education_type?: EducationType;
  education_time?: string;
  evidence_flags?: {
    has_sign_sheet?: boolean;
    has_photos?: boolean;
  };
}

export interface SiteEducationHistoryFile {
  schema_version: 1;
  site_name: string;
  updated_at: string;
  records: EducationHistoryRecord[];
  deleted_ids: string[];
}

