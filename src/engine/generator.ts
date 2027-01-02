import {
  AccidentCase,
  GeneratedMaterial,
  HazardType,
  IndustryType,
  LAYOUT_LABELS,
  LayoutStyleId,
  OXComparisonPair,
  PERSPECTIVE_LABELS,
  PerspectiveMode,
  SAFETY_THEMES,
  SafetyThemeConfig,
  SafetyThemeId,
  SifMetadata,
  SourceFilterTab,
  SourceType,
  TaxonomyFilter,
  TimelineStep,
  VariationOption,
} from '../types/safety';
import {
  getEquipGroupLabel,
  hasActiveTaxonomyFilter,
  matchesTaxonomyFilter,
} from '../data/taxonomyDict';
import {
  HAZARD_CANONICAL_TBM,
  isContentCompatibleWithHazard,
  resolveAlignedOxAndKyt,
  resolveAlignedWorkerSlogan,
  resolveCompositeHazardContent,
} from '../data/compositeHazardMatrix';
import { resolveFineHazardContent } from '../data/fineHazardOverrides';
import {
  cleanFactualDisplayText,
  isStandardModelCase,
} from '../utils/textFit';

export interface GenerationHistoryState {
  version: number;
  lastMode?: PerspectiveMode;
  lastThemeId?: SafetyThemeId;
  lastLayoutId?: LayoutStyleId;
  lastPrimaryCaseId?: string;
  lastPrimaryTitle?: string;
  lastRelatedCaseId?: string;
  recentPrimaryIds?: string[];
  recentPrimaryTitles?: string[];
  recentRelatedIds?: string[];
}

const CARGO_VEHICLE_DISPLAY_RE =
  /트레일러|화물자동차|화물차량|화물차|덤프트럭|덤프|암롤|카고트럭|카고|탑차|윙바디|컨테이너\s*운반/;

const AERIAL_LADDER_TRUCK_RE =
  /사다리차|고소작업차|스카이차|차량탑재형\s*고소작업대/;

const MOBILE_SCAFFOLD_OR_LADDER_RE =
  /이동식\s*비계|B\/?T\s*비계|B\/?T\s*아시바|말비계|이동식\s*사다리|A형\s*사다리|사다리/i;

const SYSTEM_EXTERNAL_SCAFFOLD_RE =
  /시스템\s*비계|강관\s*비계|외부\s*비계|달비계|곤돌라|틀비계|쌍줄\s*비계|비계\s*(?:조립|해체|발판)|비계/;

/**
 * Returns the most accurate display work-type label for headers/exports without mutating sidebar filters.
 * - Routes vehicle/hydraulic repair cases to '차량·기계 정비·유압 작업'.
 * - Prevents cargo/trailer accidents from displaying misleading '지게차 작업' labels (unified name).
 * - Separates system/steel/external scaffolds from '이동식 비계·사다리 작업' while strictly protecting
 *   mobile scaffolds & ladders (Priority 1) and aerial ladder trucks from reverse misclassification.
 */
export function getDisplayWorkTypeForCase(c: AccidentCase, fallbackWorkType: string): string {
  const equip = (c.equipment || '').trim();
  const title = (c.title || '').trim();
  const eqTitle = `${equip} ${title}`;
  const base = (c.work_type || fallbackWorkType || '').trim();

  // Priority 0: Vehicle / hydraulic repair profile (Single Source of Truth with Page 2)
  if (c.matched_profile_id === 'vehicle_hydraulic_repair') {
    return '차량·기계 정비·유압 작업';
  }

  // Aerial ladder trucks / sky trucks stay on AWP rather than mobile ladder
  if (AERIAL_LADDER_TRUCK_RE.test(eqTitle)) {
    return '고소작업대·설비 보수';
  }

  // Priority 1: Mobile scaffold / ladder strictly stays '이동식 비계·사다리 작업' (or its original facility/ladder type)
  if (
    MOBILE_SCAFFOLD_OR_LADDER_RE.test(equip) ||
    MOBILE_SCAFFOLD_OR_LADDER_RE.test(title) ||
    (/비계/.test(eqTitle) && /이동식\s*비계|B\/?T\s*비계|B\/?T\s*아시바|말비계/i.test(c.overview_raw || ''))
  ) {
    return fallbackWorkType || base;
  }

  // Priority 2: System / steel / external / hanging scaffolds -> dedicated '시스템·강관·외부 비계 작업'
  if (SYSTEM_EXTERNAL_SCAFFOLD_RE.test(equip) || /시스템\s*비계|강관\s*비계|외부\s*비계|달비계|비계\s*(?:조립|해체)/.test(title)) {
    return '시스템·강관·외부 비계 작업';
  }

  if (
    CARGO_VEHICLE_DISPLAY_RE.test(eqTitle) &&
    !/지게차|포크리프트|굴착기|포크레인/.test(equip) &&
    (/지게차|물류창고|물류\s*하역|굴착·가시설/.test(base) ||
      /지게차|물류창고|물류\s*하역|굴착·가시설/.test(fallbackWorkType))
  ) {
    return '화물차·트레일러·운반차량 작업';
  }
  return fallbackWorkType || base;
}

const MECHANISM_GROUPS: Array<{ name: string; keywords: string[] }> = [
  {
    name: '고소·추락 메커니즘',
    keywords: ['비계', '사다리', '고소', '지붕', '철골', '조명', '고소작업대', '추락', '떨어짐'],
  },
  {
    name: '회전체·압축 끼임 메커니즘',
    keywords: ['컨베이어', '회전체', '프레스', '절곡', '전단', '파쇄', '압축기', '끼임', '협착', '절단', '조리'],
  },
  {
    name: '차량·운반장비 충돌·부딪힘 메커니즘',
    keywords: [
      '지게차',
      '트레일러',
      '화물차',
      '화물자동차',
      '덤프',
      '암롤',
      '운반차량',
      '물류',
      '상하차',
      '하역',
      '도크',
      '배달',
      '이륜차',
      '운행',
      '후진',
      '부딪힘',
      '충돌',
      '깔림',
    ],
  },
  {
    name: '밀폐·유해가스 질식·감전·화재 메커니즘',
    keywords: ['밀폐', '양생', '화학', '탱크', '질식', '중독', '감전', '화재', '폭발', '화상'],
  },
  {
    name: '굴착·지반 붕괴 메커니즘',
    keywords: ['굴착', '굴착기', '가시설', '토목', '붕괴', '무너짐', '매몰', '흙막이'],
  },
  {
    name: '양중·크레인 낙하·맞음 메커니즘',
    keywords: ['타워크레인', '크레인', '호이스트', '양중', '인양', '줄걸이', '펌프카', '붐대', '맞음', '낙하', '뒤집힘'],
  },
];

const ALL_MODES: PerspectiveMode[] = [
  'reconstruction',
  'ox_compare',
  'kyt_quiz',
];

const ALL_LAYOUTS: LayoutStyleId[] = [
  'poster_grid',
  'timeline_focus',
  'tbm_briefing',
];

const ALL_THEMES: SafetyThemeId[] = [
  'safety_orange',
  'hazard_amber',
  'impact_crimson',
  'confined_blue',
];

export function getNativeThemeForHazard(hazard: HazardType, sourceType?: SourceType): SafetyThemeId {
  if (sourceType === 'FATALITY') {
    return 'impact_crimson';
  }
  if (sourceType === 'SIF') {
    return 'hazard_amber';
  }
  const h = (hazard || '').trim();
  if (/질식|중독|감전|누전|산소|화학/.test(h)) {
    return 'confined_blue';
  }
  if (/끼임|협착|말림|깔림|뒤집힘|전도/.test(h)) {
    return 'hazard_amber';
  }
  if (/부딪힘|충돌|맞음|낙하|비래|붕괴|무너짐|매몰/.test(h)) {
    return 'impact_crimson';
  }
  if (/떨어짐|추락|화재|폭발|화상/.test(h)) {
    return 'safety_orange';
  }
  return 'safety_orange';
}

const caseMaskCache = new WeakMap<AccidentCase, number>();

function getMechanismMask(text: string): number {
  let mask = 0;
  for (let i = 0; i < MECHANISM_GROUPS.length; i++) {
    const kws = MECHANISM_GROUPS[i].keywords;
    for (let j = 0; j < kws.length; j++) {
      if (text.includes(kws[j])) {
        mask |= 1 << i;
        break;
      }
    }
  }
  return mask;
}

function getCaseFullMask(c: AccidentCase): number {
  let mask = caseMaskCache.get(c);
  if (mask === undefined) {
    mask = getMechanismMask(
      `${c.work_type} ${c.equipment} ${c.hazard_type} ${c.related_work_types.join(' ')}`
    );
    caseMaskCache.set(c, mask);
  }
  return mask;
}

function countBits5(mask: number): number {
  let n = mask;
  let c = 0;
  while (n) {
    c += n & 1;
    n >>= 1;
  }
  return c;
}

function firstGroupNameFromMask(mask: number): string {
  for (let i = 0; i < MECHANISM_GROUPS.length; i++) {
    if (mask & (1 << i)) return MECHANISM_GROUPS[i].name;
  }
  return '핵심 재해 메커니즘 유사 공정';
}

function tokenizeKorean(text: string): string[] {
  return text
    .replace(/[·/(),\-]/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);
}

interface ScoredCase {
  item: AccidentCase;
  score: number;
  isExact: boolean;
  reason: string;
}

function scoreCaseMatchFast(
  candidate: AccidentCase,
  industry: IndustryType,
  workType: string,
  targetMask: number,
  targetTokens: string[]
): ScoredCase {
  if (candidate.work_type === workType) {
    return {
      item: candidate,
      score: candidate.industry === industry ? 120 : 100,
      isExact: true,
      reason: '선택 작업유형 정확 일치',
    };
  }

  let score = 0;
  let reason = '';

  if (candidate.related_work_types.includes(workType)) {
    score += 72;
    reason = '유사공정 교차매핑 등록';
  }

  const sharedMask = targetMask & getCaseFullMask(candidate);
  if (sharedMask !== 0) {
    score += countBits5(sharedMask) * 28;
    const gName = firstGroupNameFromMask(sharedMask);
    reason = reason ? `${reason} · ${gName}` : gName;
  }

  if (targetTokens.length > 0) {
    const hay = `${candidate.work_type} ${candidate.equipment} ${candidate.hazard_type}`;
    let tokenHits = 0;
    for (let i = 0; i < targetTokens.length; i++) {
      if (hay.includes(targetTokens[i])) tokenHits++;
    }
    if (tokenHits > 0) {
      score += tokenHits * 10;
    }
  }

  if (candidate.industry === industry) {
    score += 8;
  }

  return {
    item: candidate,
    score,
    isExact: false,
    reason: reason || '핵심 재해 메커니즘 유사 공정',
  };
}

export function scoreCaseMatch(
  candidate: AccidentCase,
  industry: IndustryType,
  workType: string
): ScoredCase {
  if (candidate.work_type === workType) {
    return {
      item: candidate,
      score: candidate.industry === industry ? 120 : 100,
      isExact: true,
      reason: '선택 작업유형 정확 일치',
    };
  }
  return scoreCaseMatchFast(
    candidate,
    industry,
    workType,
    getMechanismMask(workType),
    tokenizeKorean(workType)
  );
}

function compareNewestFirst(a: AccidentCase, b: AccidentCase): number {
  const ad = a.occurred_date || '';
  const bd = b.occurred_date || '';
  if (bd !== ad) return bd > ad ? 1 : -1;
  const at = a.sort_ts || '';
  const bt = b.sort_ts || '';
  if (bt !== at) return bt > at ? 1 : -1;
  return 0;
}

interface CachedPrimaryPools {
  exactPool: ScoredCase[];
  similarPool: ScoredCase[];
  sameIndustryFallback: ScoredCase[];
}

interface AllCasesIndex {
  byId: Map<string, AccidentCase>;
  apiByIndustry: Record<IndustryType, AccidentCase[]>;
  apiByIndustrySource: Map<string, AccidentCase[]>;
  apiBySource: Record<SourceFilterTab, AccidentCase[]>;
  apiByIndEqNonVague: Map<string, AccidentCase[]>;
  apiByIndWtNonVague: Map<string, AccidentCase[]>;
  fallbackByIndustry: Record<IndustryType, AccidentCase[]>;
  otherIndustryApi: Record<IndustryType, AccidentCase[]>;
  otherIndustryFallback: Record<IndustryType, AccidentCase[]>;
  caseOrder: Map<AccidentCase, number>;
  caseEquipFamily: Map<AccidentCase, string>;
  caseHazardFamily: Map<AccidentCase, string>;
  caseIsVague: Set<AccidentCase>;
  primaryPools: Map<string, CachedPrimaryPools>;
  crossPools: Map<string, AccidentCase[]>;
}

const allCasesIndexCache = new WeakMap<AccidentCase[], AllCasesIndex>();

function safeNonNegInt(n: unknown, fallback = 0): number {
  if (typeof n !== 'number' || !Number.isFinite(n)) return fallback;
  return Math.abs(Math.trunc(n));
}

function getOrCreateCasesIndex(allCases: AccidentCase[]): AllCasesIndex {
  let idx = allCasesIndexCache.get(allCases);
  if (!idx) {
    const byId = new Map<string, AccidentCase>();
    const apiByIndustrySource = new Map<string, AccidentCase[]>();
    const apiByIndEqNonVague = new Map<string, AccidentCase[]>();
    const apiByIndWtNonVague = new Map<string, AccidentCase[]>();
    const caseOrder = new Map<AccidentCase, number>();
    const caseEquipFamily = new Map<AccidentCase, string>();
    const caseHazardFamily = new Map<AccidentCase, string>();
    const caseIsVague = new Set<AccidentCase>();
    const apiBySource: Record<SourceFilterTab, AccidentCase[]> = {
      ALL: [],
      FATALITY: [],
      SIF: [],
    };
    const fallbackByIndustry: Record<IndustryType, AccidentCase[]> = {
      건설현장: [],
      제조업: [],
      서비스업: [],
    };
    const apiByIndustry: Record<IndustryType, AccidentCase[]> = {
      건설현장: [],
      제조업: [],
      서비스업: [],
    };

    const pushBucket = (map: Map<string, AccidentCase[]>, key: string, c: AccidentCase) => {
      let arr = map.get(key);
      if (!arr) {
        arr = [];
        map.set(key, arr);
      }
      arr.push(c);
    };

    for (let i = 0; i < allCases.length; i++) {
      const c = allCases[i];
      byId.set(c.id, c);
      caseOrder.set(c, i);
      caseEquipFamily.set(c, getCrossEquipmentFamily(c));
      caseHazardFamily.set(c, getCrossHazardFamily(c.hazard_type));
      const titleVague = VAGUE_TITLE_OR_EQUIP_RE.test((c.title || '').trim());
      if (titleVague || VAGUE_EQUIP_ONLY_RE.test((c.equipment || '').trim())) {
        caseIsVague.add(c);
      }

      const isStd = isStandardModelCase(c);
      if (isStd) {
        fallbackByIndustry[c.industry].push(c);
      } else {
        apiByIndustry[c.industry].push(c);
        apiBySource.ALL.push(c);
        pushBucket(apiByIndustrySource, `${c.industry}|ALL`, c);
        if (!titleVague) {
          if (c.equip_group) {
            pushBucket(apiByIndEqNonVague, `${c.industry}|${c.equip_group}`, c);
          }
          if (c.work_type) {
            pushBucket(apiByIndWtNonVague, `${c.industry}|${c.work_type}`, c);
          }
        }
        const st = c.source_type || 'CASE';
        if (st === 'FATALITY') {
          apiBySource.FATALITY.push(c);
          pushBucket(apiByIndustrySource, `${c.industry}|FATALITY`, c);
        } else if (st === 'SIF') {
          apiBySource.SIF.push(c);
          pushBucket(apiByIndustrySource, `${c.industry}|SIF`, c);
        }
      }
    }

    const otherIndustryApi: Record<IndustryType, AccidentCase[]> = {
      건설현장: [...apiByIndustry['제조업'], ...apiByIndustry['서비스업']],
      제조업: [...apiByIndustry['건설현장'], ...apiByIndustry['서비스업']],
      서비스업: [...apiByIndustry['건설현장'], ...apiByIndustry['제조업']],
    };
    const otherIndustryFallback: Record<IndustryType, AccidentCase[]> = {
      건설현장: [...fallbackByIndustry['제조업'], ...fallbackByIndustry['서비스업']],
      제조업: [...fallbackByIndustry['건설현장'], ...fallbackByIndustry['서비스업']],
      서비스업: [...fallbackByIndustry['건설현장'], ...fallbackByIndustry['제조업']],
    };

    idx = {
      byId,
      apiByIndustry,
      apiByIndustrySource,
      apiBySource,
      apiByIndEqNonVague,
      apiByIndWtNonVague,
      fallbackByIndustry,
      otherIndustryApi,
      otherIndustryFallback,
      caseOrder,
      caseEquipFamily,
      caseHazardFamily,
      caseIsVague,
      primaryPools: new Map(),
      crossPools: new Map(),
    };
    allCasesIndexCache.set(allCases, idx);
  }
  return idx;
}

function getCachedPrimaryPools(
  allCases: AccidentCase[],
  index: AllCasesIndex,
  industry: IndustryType,
  workType: string,
  sourceFilter: SourceFilterTab
): CachedPrimaryPools {
  const cacheKey = `${industry}|${workType}|${sourceFilter}`;
  const hit = index.primaryPools.get(cacheKey);
  if (hit) return hit;

  // Fast O(bucket) lookup instead of scanning all cases across every industry
  const isAllWorkType = !workType || workType === 'ALL';
  const sameIndApi = index.apiByIndustrySource.get(`${industry}|${sourceFilter}`) ?? [];
  const exactSameIndApi: ScoredCase[] = [];
  for (let i = 0; i < sameIndApi.length; i++) {
    const c = sameIndApi[i];
    if (isAllWorkType || c.work_type === workType) {
      exactSameIndApi.push({
        item: c,
        score: 120,
        isExact: true,
        reason: isAllWorkType ? '선택 업종·기인물 기준 일치' : '선택 작업유형 정확 일치',
      });
    }
  }

  let exactPool: ScoredCase[] = exactSameIndApi;

  // Only check other-industry API cases or built-in fallback models when same-industry exact matches are empty
  if (exactPool.length === 0) {
    const allApiForSource = index.apiBySource[sourceFilter];
    const exactOtherIndApi: ScoredCase[] = [];
    if (!isAllWorkType) {
      for (let i = 0; i < allApiForSource.length; i++) {
        const c = allApiForSource[i];
        if (c.industry !== industry && c.work_type === workType) {
          exactOtherIndApi.push({
            item: c,
            score: 100,
            isExact: true,
            reason: '선택 작업유형 정확 일치',
          });
        }
      }
    }
    if (exactOtherIndApi.length > 0) {
      exactPool = exactOtherIndApi;
    } else if (sameIndApi.length === 0 && allApiForSource.length === 0) {
      // Strictly fallback to built-in standard models only when 0 API cases exist for this filter
      const sameIndFb = index.fallbackByIndustry[industry];
      const exactSameFb: ScoredCase[] = [];
      for (let i = 0; i < sameIndFb.length; i++) {
        const c = sameIndFb[i];
        if (isAllWorkType || c.work_type === workType) {
          exactSameFb.push({
            item: c,
            score: 120,
            isExact: true,
            reason: isAllWorkType ? '선택 업종·기인물 기준 일치' : '선택 작업유형 정확 일치',
          });
        }
      }
      exactPool = exactSameFb;
    }
  }

  if (exactPool.length > 1) {
    exactPool.sort((a, b) => compareNewestFirst(a.item, b.item));
  }

  const sameIndustryList =
    sameIndApi.length > 0 ? sameIndApi : index.fallbackByIndustry[industry];

  let similarPool: ScoredCase[] = [];
  let sameIndustryFallback: ScoredCase[] = [];

  // Only perform similarity scoring when exactPool has < 2 entries, scoped to same-industry bucket first
  if (exactPool.length < 2) {
    const targetMask = getMechanismMask(workType);
    const targetTokens = tokenizeKorean(workType);

    const scoringInput =
      sameIndApi.length > 0
        ? sameIndApi
        : index.apiBySource[sourceFilter].length > 0
          ? index.apiBySource[sourceFilter]
          : index.fallbackByIndustry[industry].length > 0
            ? index.fallbackByIndustry[industry]
            : allCases;

    const scoredAll = new Array<ScoredCase>(scoringInput.length);
    for (let i = 0; i < scoringInput.length; i++) {
      scoredAll[i] = scoreCaseMatchFast(
        scoringInput[i],
        industry,
        workType,
        targetMask,
        targetTokens
      );
    }
    scoredAll.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return compareNewestFirst(a.item, b.item);
    });

    const bestScore = scoredAll[0]?.score ?? 0;
    const minScore = Math.max(bestScore - 20, 10);
    similarPool = scoredAll.filter((s) => s.score >= minScore);
    if (sourceFilter === 'FATALITY' && similarPool.length > 1) {
      similarPool.sort((a, b) => compareNewestFirst(a.item, b.item));
    }
    sameIndustryFallback = scoredAll.filter((s) => s.item.industry === industry);
  } else {
    // Lightweight fallback list only used if exactPool ever collapses on regenerate
    const cap = Math.min(sameIndustryList.length, 60);
    sameIndustryFallback = new Array<ScoredCase>(cap);
    for (let i = 0; i < cap; i++) {
      const c = sameIndustryList[i];
      const isExact = c.work_type === workType;
      sameIndustryFallback[i] = {
        item: c,
        score: isExact ? 120 : 40,
        isExact,
        reason: isExact ? '선택 작업유형 정확 일치' : '동일 업종 유사 위험 사례',
      };
    }
  }

  const entry: CachedPrimaryPools = {
    exactPool,
    similarPool,
    sameIndustryFallback,
  };
  index.primaryPools.set(cacheKey, entry);
  return entry;
}

function getCrossEquipmentFamily(c: AccidentCase): string {
  const txt = `${c.equipment || ''} ${c.title || ''}`;
  if (/지게차|포크리프트/.test(txt)) {
    return 'forklift';
  }
  if (/트레일러|화물차|화물자동차|덤프|암롤|카고|탑차|윙바디|트럭|운반차량|차량/.test(txt)) {
    return 'cargo';
  }
  if (/크레인|펌프카|호이스트|붐대|인양물|줄걸이/.test(txt)) {
    return 'lifting';
  }
  if (/굴착기|포크레인|백호|롤러|로더|불도저|레미콘|항타기/.test(txt)) {
    return 'heavy_eq';
  }
  return 'general';
}

function getCrossHazardFamily(hz: string): string {
  const s = (hz || '').trim();
  if (/감전|누전/.test(s)) return 'electric';
  if (/화재|폭발|화상|화학물질/.test(s)) return 'fire_chem';
  if (/질식|중독|익사|산소/.test(s)) return 'confined_gas';
  if (/떨어짐|추락/.test(s)) return 'fall';
  if (/끼임|협착|말림/.test(s)) return 'caught';
  if (/부딪힘|충돌|맞음|깔림|뒤집힘|붕괴|무너짐/.test(s)) return 'impact_collapse';
  if (/넘어짐|미끄러짐/.test(s)) return 'slip';
  if (/절단|베임|찔림/.test(s)) return 'cut';
  return 'other';
}

function isCrossHazardCompatible(h1: string, h2: string): boolean {
  if (!h1 || !h2 || h1 === h2) return true;
  const f1 = getCrossHazardFamily(h1);
  const f2 = getCrossHazardFamily(h2);
  if (f1 === f2) return true;
  if (f1 === 'other' || f2 === 'other') return true;
  // Strict lethal-hazard isolation: never pair electrocution/confined-gas/fire-explosion with unrelated mechanical hazards
  if (f1 === 'electric' || f2 === 'electric') return false;
  if (f1 === 'confined_gas' || f2 === 'confined_gas') return false;
  if (f1 === 'fire_chem' || f2 === 'fire_chem') return false;
  // Closely related mechanical pairs allowed as secondary fallback
  if ((f1 === 'fall' && f2 === 'slip') || (f1 === 'slip' && f2 === 'fall')) return true;
  if ((f1 === 'caught' && f2 === 'cut') || (f1 === 'cut' && f2 === 'caught')) return true;
  if ((f1 === 'caught' && f2 === 'impact_collapse') || (f1 === 'impact_collapse' && f2 === 'caught')) return true;
  return false;
}

const VAGUE_TITLE_OR_EQUIP_RE = /^(?:분류\s*불가|분류불능|기타(?:\s*설비)?\s*·)/;
const VAGUE_EQUIP_ONLY_RE = /^분류\s*불가|분류불능/;

function findCrossProcessCase(
  allCases: AccidentCase[],
  index: AllCasesIndex,
  primary: AccidentCase,
  seed: number,
  recentRelatedIds: string[] = []
): AccidentCase | null {
  if (allCases.length <= 1) return null;

  const primaryFamily = index.caseEquipFamily.get(primary) ?? getCrossEquipmentFamily(primary);
  const primaryHzFam = index.caseHazardFamily.get(primary) ?? getCrossHazardFamily(primary.hazard_type);
  const pEqGrp = primary.equip_group || '';
  const pRfCat = primary.risk_factor_code || '';
  const crossKey = `${primary.industry}|${primary.work_type}|${primary.hazard_type}|${primaryFamily}|${pEqGrp}|${pRfCat}`;
  let topPool = index.crossPools.get(crossKey);

  if (!topPool) {
    const pMask = getCaseFullMask(primary);
    const pRelated = primary.related_work_types;

    // Decision 2 (Same-Industry First -> Cross-Industry Fallback) via O(1) pre-bucketed maps:
    // 1) Prefer same-industry KOSHA API cases sharing equip_group/work_type + same hazard family
    // 2) Only scan broader same-industry or cross-industry buckets when strongSameInd < 2
    const strongSameInd: AccidentCase[] = [];
    const eqBucket = pEqGrp
      ? index.apiByIndEqNonVague.get(`${primary.industry}|${pEqGrp}`)
      : undefined;
    const wtBucket = primary.work_type
      ? index.apiByIndWtNonVague.get(`${primary.industry}|${primary.work_type}`)
      : undefined;

    if (eqBucket && wtBucket) {
      const seenStrong = new Set<AccidentCase>();
      for (let i = 0; i < eqBucket.length; i++) {
        const c = eqBucket[i];
        if (
          c.hazard_type === primary.hazard_type ||
          index.caseHazardFamily.get(c) === primaryHzFam
        ) {
          seenStrong.add(c);
          strongSameInd.push(c);
        }
      }
      let addedFromWt = false;
      for (let i = 0; i < wtBucket.length; i++) {
        const c = wtBucket[i];
        if (
          !seenStrong.has(c) &&
          (c.hazard_type === primary.hazard_type ||
            index.caseHazardFamily.get(c) === primaryHzFam)
        ) {
          seenStrong.add(c);
          strongSameInd.push(c);
          addedFromWt = true;
        }
      }
      if (addedFromWt && strongSameInd.length > 1) {
        strongSameInd.sort((a, b) => (index.caseOrder.get(a) ?? 0) - (index.caseOrder.get(b) ?? 0));
      }
    } else {
      const singleBucket = eqBucket ?? wtBucket;
      if (singleBucket) {
        for (let i = 0; i < singleBucket.length; i++) {
          const c = singleBucket[i];
          if (
            c.hazard_type === primary.hazard_type ||
            index.caseHazardFamily.get(c) === primaryHzFam
          ) {
            strongSameInd.push(c);
          }
        }
      }
    }

    let effectivePool: AccidentCase[];
    if (strongSameInd.length >= 2) {
      effectivePool = strongSameInd;
    } else {
      const indApi = index.apiByIndustry[primary.industry] ?? [];
      const sameIndustryApi: AccidentCase[] = [];
      for (let i = 0; i < indApi.length; i++) {
        const c = indApi[i];
        if (isCrossHazardCompatible(primary.hazard_type, c.hazard_type)) {
          sameIndustryApi.push(c);
        }
      }
      if (sameIndustryApi.length >= 2) {
        effectivePool = sameIndustryApi;
      } else {
        const otherApi = index.otherIndustryApi[primary.industry] ?? [];
        const crossCompatApi: AccidentCase[] = [];
        for (let i = 0; i < otherApi.length; i++) {
          const c = otherApi[i];
          if (isCrossHazardCompatible(primary.hazard_type, c.hazard_type)) {
            crossCompatApi.push(c);
          }
        }
        if (crossCompatApi.length >= 2) {
          effectivePool = crossCompatApi;
        } else if (otherApi.length >= 2) {
          effectivePool = otherApi;
        } else if ((index.otherIndustryFallback[primary.industry]?.length ?? 0) >= 2) {
          effectivePool = index.otherIndustryFallback[primary.industry];
        } else {
          effectivePool = allCases;
        }
      }
    }

    let topScore = -999;
    const scores = new Int16Array(effectivePool.length);

    for (let i = 0; i < effectivePool.length; i++) {
      const c = effectivePool[i];
      let score = c.industry === primary.industry ? 40 : 10;
      if (c.hazard_type === primary.hazard_type) {
        score += 52;
      } else if ((index.caseHazardFamily.get(c) ?? getCrossHazardFamily(c.hazard_type)) === primaryHzFam) {
        score += 24;
      }
      if (pEqGrp && c.equip_group && c.equip_group === pEqGrp) {
        score += 56;
      }
      if (pRfCat && c.risk_factor_code && c.risk_factor_code === pRfCat) {
        score += 34;
      }
      if (c.work_type === primary.work_type) {
        score += 22;
      } else if (
        pRelated.includes(c.work_type) ||
        c.related_work_types.includes(primary.work_type)
      ) {
        score += 18;
      }
      const overlap = countBits5(pMask & getCaseFullMask(c));
      if (overlap > 0) score += overlap * 14;

      const candFamily = index.caseEquipFamily.get(c) ?? getCrossEquipmentFamily(c);
      if (primaryFamily !== 'general') {
        if (candFamily === primaryFamily) {
          score += 32;
        } else if (
          (primaryFamily === 'cargo' && candFamily === 'forklift') ||
          (primaryFamily === 'forklift' && candFamily === 'cargo')
        ) {
          score -= 18;
        } else if (
          (primaryFamily === 'cargo' || primaryFamily === 'forklift') &&
          candFamily === 'lifting'
        ) {
          score -= 35;
        } else if (
          primaryFamily === 'lifting' &&
          (candFamily === 'cargo' || candFamily === 'forklift')
        ) {
          score -= 35;
        }
      }

      // Deprioritize vague "분류 불가 · ..." headlines so Section 03 always presents a concrete case
      if (index.caseIsVague.has(c)) {
        score -= 55;
      }

      scores[i] = score;
      if (score > topScore) topScore = score;
    }

    const threshold = Math.max(topScore - 18, -20);
    const collected: AccidentCase[] = [];
    for (let i = 0; i < effectivePool.length; i++) {
      if (scores[i] >= threshold) {
        collected.push(effectivePool[i]);
      }
    }

    if (collected.length >= 2) {
      topPool = collected;
    } else if (effectivePool.length >= 2) {
      // Keep top-scoring candidates so skipping `primary.id` never leaves an empty shared pool
      const rankedIndices = Array.from({ length: effectivePool.length }, (_, i) => i).sort(
        (a, b) => scores[b] - scores[a]
      );
      topPool = rankedIndices.slice(0, 30).map((idx) => effectivePool[idx]);
    } else {
      topPool = collected.length > 0 ? collected : effectivePool.slice(0, 30);
    }
    index.crossPools.set(crossKey, topPool);
  }

  const recentSet = recentRelatedIds.length > 0 ? new Set(recentRelatedIds) : null;
  const primaryTitleNorm = (primary.title || '').trim();
  const safeSeed = safeNonNegInt(seed, 0);

  const len = topPool.length;
  let fallbackAny: AccidentCase | null = null;
  let fallbackDiffTitle: AccidentCase | null = null;

  if (len > 0) {
    const startIdx = safeSeed % len;
    for (let offset = 0; offset < len; offset++) {
      const cand = topPool[(startIdx + offset) % len];
      if (!cand || cand.id === primary.id) continue;
      if (!fallbackAny) fallbackAny = cand;
      const isDiffTitle = (cand.title || '').trim() !== primaryTitleNorm;
      if (isDiffTitle && !fallbackDiffTitle) fallbackDiffTitle = cand;
      if (isDiffTitle && (!recentSet || !recentSet.has(cand.id))) {
        return cand;
      }
    }
  }

  if (fallbackDiffTitle) return fallbackDiffTitle;
  if (fallbackAny) return fallbackAny;

  // 5-tier guarded fallback (never jumps straight to unfiltered allCases[0])
  const allStartIdx = safeSeed % allCases.length;
  const pickFromCandidates = (predicate: (c: AccidentCase) => boolean): AccidentCase | null => {
    let sameEquipMatch: AccidentCase | null = null;
    let firstDiffTitle: AccidentCase | null = null;
    let firstAny: AccidentCase | null = null;
    for (let i = 0; i < allCases.length; i++) {
      const cand = allCases[(allStartIdx + i) % allCases.length];
      if (!cand || cand.id === primary.id || !predicate(cand)) continue;
      if (!firstAny) firstAny = cand;
      const isDiffTitle = (cand.title || '').trim() !== primaryTitleNorm;
      if (isDiffTitle && !firstDiffTitle) firstDiffTitle = cand;
      if (pEqGrp && cand.equip_group === pEqGrp && isDiffTitle) {
        sameEquipMatch = cand;
        break;
      }
    }
    return sameEquipMatch || firstDiffTitle || firstAny;
  };

  return (
    pickFromCandidates(
      (c) => c.industry === primary.industry && c.hazard_type === primary.hazard_type
    ) ||
    pickFromCandidates(
      (c) =>
        c.industry === primary.industry &&
        isCrossHazardCompatible(primary.hazard_type, c.hazard_type)
    ) ||
    pickFromCandidates((c) => c.hazard_type === primary.hazard_type) ||
    pickFromCandidates((c) => isCrossHazardCompatible(primary.hazard_type, c.hazard_type)) ||
    pickFromCandidates((c) => c.industry === primary.industry) ||
    allCases.find((c) => c.id !== primary.id) ||
    null
  );
}

function pickNextNonRepeating<T>(
  pool: T[],
  previous: T | undefined,
  seed: number
): T {
  const filtered =
    previous !== undefined && pool.length > 1
      ? pool.filter((item) => item !== previous)
      : pool;
  return filtered[safeNonNegInt(seed, 0) % filtered.length];
}

function pickCaseFromPool(
  pool: ScoredCase[],
  recentIds: string[],
  recentTitles: string[],
  lastId: string | undefined,
  lastTitle: string | undefined,
  isRegenerate: boolean,
  seed: number,
  regenNonce: number
): ScoredCase {
  if (pool.length <= 1) return pool[0];
  if (!isRegenerate) return pool[0];

  const len = pool.length;
  const safeSeed = safeNonNegInt(seed, 0);
  const safeNonce = safeNonNegInt(regenNonce, 0);
  const entropy = safeNonce > 0 ? safeNonce : safeSeed;
  const startIdx = safeNonNegInt(safeSeed * 73 + entropy * 131 + len * 17, 0) % len;

  const recentIdSet = new Set(recentIds);
  const recentTitleSet = new Set(recentTitles.map((t) => t.trim()).filter(Boolean));
  const normLastTitle = (lastTitle || '').trim();

  // Fast single-pass priority probe starting from mixed index:
  // Priority 1: unseen ID + unseen title (instant return on first hit — usually 1~3 iterations!)
  // Priority 2: unseen ID + not last title
  // Priority 3: unseen ID
  // Priority 4: not last ID
  let fallbackP2: ScoredCase | null = null;
  let fallbackP3: ScoredCase | null = null;
  let fallbackP4: ScoredCase | null = null;

  for (let offset = 0; offset < len; offset++) {
    const cand = pool[(startIdx + offset) % len];
    const id = cand.item.id;
    if (id === lastId) continue;

    if (!fallbackP4) fallbackP4 = cand;

    if (!recentIdSet.has(id)) {
      if (!fallbackP3) fallbackP3 = cand;
      const t = cand.item.title.trim();
      if (t !== normLastTitle) {
        if (!fallbackP2) fallbackP2 = cand;
        if (!recentTitleSet.has(t)) {
          return cand;
        }
      }
    }
  }

  return fallbackP2 ?? fallbackP3 ?? fallbackP4 ?? pool[0];
}

export function generateEducationMaterial(params: {
  allCases: AccidentCase[];
  industry: IndustryType;
  workType: string;
  sourceFilter?: SourceFilterTab;
  taxonomyFilter?: TaxonomyFilter | null;
  pinnedCaseId?: string | null;
  variationOption: VariationOption;
  includeCrossProcess: boolean;
  history: GenerationHistoryState;
  isRegenerate: boolean;
  preservePrimaryCase?: boolean;
  regenNonce?: number;
}): { material: GeneratedMaterial; nextHistory: GenerationHistoryState } {
  const {
    allCases,
    industry,
    workType,
    sourceFilter = 'ALL',
    taxonomyFilter = null,
    pinnedCaseId = null,
    variationOption,
    includeCrossProcess,
    history,
    isRegenerate,
    preservePrimaryCase = false,
    regenNonce = 0,
  } = params;

  const isTaxonomyActive = hasActiveTaxonomyFilter(taxonomyFilter);
  const shouldPreserve = preservePrimaryCase && !isRegenerate;
  const safeHistVersion = safeNonNegInt(history?.version, 0);
  const safeNonce = safeNonNegInt(regenNonce, 0);
  const nextVersion =
    shouldPreserve && safeHistVersion > 0 ? safeHistVersion : safeHistVersion + 1;
  const seedHash =
    nextVersion * 37 + workType.length * 13 + industry.length * 7 + (safeNonce % 997);

  const index = getOrCreateCasesIndex(allCases);

  const recentPrimary =
    history?.recentPrimaryIds ?? (history?.lastPrimaryCaseId ? [history.lastPrimaryCaseId] : []);
  const recentPrimaryTitles =
    history?.recentPrimaryTitles ?? (history?.lastPrimaryTitle ? [history.lastPrimaryTitle] : []);
  const recentRelated =
    history?.recentRelatedIds ?? (history?.lastRelatedCaseId ? [history.lastRelatedCaseId] : []);

  const pinnedMatch =
    !isRegenerate && pinnedCaseId
      ? index.byId.get(pinnedCaseId)
      : undefined;

  const preservedItem =
    !pinnedMatch && shouldPreserve && history?.lastPrimaryCaseId
      ? index.byId.get(history.lastPrimaryCaseId)
      : undefined;
  const preservedValidForSource =
    preservedItem &&
    (sourceFilter === 'ALL' || (preservedItem.source_type || 'CASE') === sourceFilter) &&
    (!isTaxonomyActive || matchesTaxonomyFilter(preservedItem, taxonomyFilter));

  let chosen: ScoredCase;

  if (pinnedMatch) {
    const sc = scoreCaseMatch(pinnedMatch, pinnedMatch.industry, pinnedMatch.work_type);
    chosen = {
      ...sc,
      isExact: true,
      reason: '사용자 직접 검색·선택 고정 사례',
    };
  } else if (preservedValidForSource && preservedItem) {
    chosen = scoreCaseMatch(preservedItem, industry, workType);
  } else {
    const poolWorkType = taxonomyFilter?.equipGroup ? 'ALL' : workType;
    const pools = getCachedPrimaryPools(allCases, index, industry, poolWorkType, sourceFilter);

    const exactTaxonomyPool = isTaxonomyActive
      ? pools.exactPool.filter((s) => matchesTaxonomyFilter(s.item, taxonomyFilter))
      : pools.exactPool;

    const widenPoolIfSingleOnRegen = (initialPool: ScoredCase[]): ScoredCase[] => {
      if (!isRegenerate) return initialPool;
      if (isTaxonomyActive && initialPool.length > 0) return initialPool;
      if (initialPool.length > 1) return initialPool;
      if (initialPool.length === 1 && initialPool[0].item.id !== history?.lastPrimaryCaseId) {
        return initialPool;
      }

      if (pools.sameIndustryFallback.some((s) => s.item.id !== history?.lastPrimaryCaseId)) {
        return pools.sameIndustryFallback;
      }
      if (pools.similarPool.some((s) => s.item.id !== history?.lastPrimaryCaseId)) {
        return pools.similarPool;
      }
      // Widen to same-source or allCases fallback
      const wide = allCases.slice(0, 60).map((c) => scoreCaseMatch(c, industry, workType));
      return wide.length > 0 ? wide : initialPool;
    };

    if (exactTaxonomyPool.length > 0) {
      const primaryPool = widenPoolIfSingleOnRegen(exactTaxonomyPool);
      chosen = pickCaseFromPool(
        primaryPool,
        recentPrimary,
        recentPrimaryTitles,
        history?.lastPrimaryCaseId,
        history?.lastPrimaryTitle,
        isRegenerate,
        seedHash,
        safeNonce
      );
    } else if (isTaxonomyActive) {
      const fallbackTaxPool = pools.sameIndustryFallback.filter((s) =>
        matchesTaxonomyFilter(s.item, taxonomyFilter)
      );
      const activePool =
        fallbackTaxPool.length > 0
          ? fallbackTaxPool
          : pools.exactPool.length > 0
            ? widenPoolIfSingleOnRegen(pools.exactPool)
            : widenPoolIfSingleOnRegen(pools.similarPool);
      chosen = pickCaseFromPool(
        activePool,
        recentPrimary,
        recentPrimaryTitles,
        history?.lastPrimaryCaseId,
        history?.lastPrimaryTitle,
        isRegenerate,
        seedHash,
        safeNonce
      );
    } else {
      const topSimilar = widenPoolIfSingleOnRegen(pools.similarPool);
      chosen = pickCaseFromPool(
        topSimilar,
        recentPrimary,
        recentPrimaryTitles,
        history?.lastPrimaryCaseId,
        history?.lastPrimaryTitle,
        isRegenerate,
        seedHash,
        safeNonce
      );
    }
  }

  // 2. Perspective mode
  let perspectiveMode: PerspectiveMode;
  if (variationOption === 'auto') {
    perspectiveMode =
      shouldPreserve && history?.lastMode
        ? history.lastMode
        : pickNextNonRepeating(ALL_MODES, history?.lastMode, seedHash);
  } else {
    perspectiveMode = variationOption;
  }

  // 3. Header/Visual style
  const layoutStyle: LayoutStyleId =
    shouldPreserve && history?.lastLayoutId
      ? history.lastLayoutId
      : pickNextNonRepeating(
          ALL_LAYOUTS,
          isRegenerate ? history?.lastLayoutId : undefined,
          seedHash + 1
        );

  // 4. Safety color theme
  const nativeThemeId = getNativeThemeForHazard(chosen.item.hazard_type, chosen.item.source_type);
  let themeId: SafetyThemeId;
  if (shouldPreserve && history?.lastThemeId) {
    themeId = history.lastThemeId;
  } else if (!isRegenerate) {
    themeId = nativeThemeId;
  } else {
    const orderedPool: SafetyThemeId[] = [
      nativeThemeId,
      ...ALL_THEMES.filter((t) => t !== nativeThemeId),
    ];
    themeId = pickNextNonRepeating(orderedPool, history?.lastThemeId, nextVersion);
  }

  const theme: SafetyThemeConfig = SAFETY_THEMES[themeId];

  // 5. Cross-process related case
  let relatedCase: AccidentCase | null = null;
  if (includeCrossProcess) {
    const preservedRelatedCandidate =
      shouldPreserve && history?.lastRelatedCaseId
        ? index.byId.get(history.lastRelatedCaseId)
        : undefined;
    const preservedRelated =
      preservedRelatedCandidate && preservedRelatedCandidate.id !== chosen.item.id
        ? preservedRelatedCandidate
        : null;
    relatedCase =
      preservedRelated ??
      findCrossProcessCase(
        allCases,
        index,
        chosen.item,
        seedHash + nextVersion * 11,
        isRegenerate ? recentRelated : []
      );
  }

  // Materialize lazy detail fields on the selected primary & related cases so
  // React views, object spreads (`{ ...baseCase }`), and exports always see plain own properties.
  materializeCase(chosen.item);
  if (relatedCase) {
    materializeCase(relatedCase);
  }

  const nextRecentPrimary =
    recentPrimary[recentPrimary.length - 1] === chosen.item.id
      ? recentPrimary
      : [...recentPrimary.slice(-30), chosen.item.id];
  const nextRecentTitles =
    recentPrimaryTitles[recentPrimaryTitles.length - 1] === chosen.item.title
      ? recentPrimaryTitles
      : [...recentPrimaryTitles.slice(-30), chosen.item.title];
  const nextRecentRelated =
    relatedCase && recentRelated[recentRelated.length - 1] !== relatedCase.id
      ? [...recentRelated.slice(-24), relatedCase.id]
      : recentRelated;

  const baseWorkType = pinnedMatch
    ? chosen.item.work_type
    : taxonomyFilter?.equipGroup
      ? getEquipGroupLabel(taxonomyFilter.equipGroup)
      : !workType || workType === 'ALL'
        ? chosen.item.equip_group
          ? getEquipGroupLabel(chosen.item.equip_group)
          : chosen.item.work_type
        : workType;
  const displayWorkType =
    !pinnedMatch && (taxonomyFilter?.equipGroup || !workType || workType === 'ALL')
      ? baseWorkType
      : getDisplayWorkTypeForCase(chosen.item, baseWorkType);

  const material: GeneratedMaterial = {
    version: nextVersion,
    selectedIndustry: pinnedMatch ? chosen.item.industry : industry,
    selectedWorkType: displayWorkType,
    primaryCase: chosen.item,
    relatedCase,
    isExactMatch: chosen.isExact,
    matchScore: chosen.score,
    matchReason: chosen.reason,
    perspectiveMode,
    perspectiveLabel: PERSPECTIVE_LABELS[perspectiveMode],
    theme,
    layoutStyle,
    layoutLabel: LAYOUT_LABELS[layoutStyle],
    generatedAt: new Date().toISOString(),
    seedHash,
  };

  return {
    material,
    nextHistory: {
      version: nextVersion,
      lastMode: perspectiveMode,
      lastThemeId: themeId,
      lastLayoutId: layoutStyle,
      lastPrimaryCaseId: chosen.item.id,
      lastPrimaryTitle: chosen.item.title,
      lastRelatedCaseId: relatedCase?.id,
      recentPrimaryIds: nextRecentPrimary,
      recentPrimaryTitles: nextRecentTitles,
      recentRelatedIds: nextRecentRelated,
    },
  };
}

function pickStringArray(primaryVal: unknown, fallbackVal: unknown): string[] {
  if (Array.isArray(primaryVal) && primaryVal.length > 0) {
    const cleaned = primaryVal.map((v) => String(v ?? '').trim()).filter(Boolean);
    if (cleaned.length > 0) return cleaned;
  }
  if (Array.isArray(fallbackVal) && fallbackVal.length > 0) {
    return fallbackVal.map((v) => String(v ?? '').trim()).filter(Boolean);
  }
  return [];
}

function pickString(primaryVal: unknown, fallbackVal: unknown, defaultVal: string): string {
  if (typeof primaryVal === 'string' && primaryVal.trim()) return primaryVal.trim();
  if (typeof fallbackVal === 'string' && fallbackVal.trim()) return fallbackVal.trim();
  return defaultVal;
}

function normalizeOxPair(raw: unknown): OXComparisonPair {
  if (Array.isArray(raw)) {
    return {
      wrong: String(raw[0] ?? '편의 위주로 안전절차를 생략하고 작업한다.').trim(),
      right: String(raw[1] ?? '사전 안전점검과 방호조치 완료 후 작업을 시작한다.').trim(),
      note: String(raw[2] ?? '안전수칙 생략은 중대재해로 직결됩니다.').trim(),
    };
  }
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    wrong: String(
      obj.wrong ?? obj.x ?? obj.practice ?? '편의 위주로 안전절차를 생략하고 작업한다.'
    ).trim(),
    right: String(
      obj.right ?? obj.o ?? obj.principle ?? '사전 안전점검과 방호조치 완료 후 작업을 시작한다.'
    ).trim(),
    note: String(
      obj.note ?? obj.reason ?? '안전수칙 생략은 중대재해로 직결됩니다.'
    ).trim(),
  };
}

const CLAUSE_LOC_RE =
  /^(.+?소재\s+[^\s]+(?:\s+[^\s]+){0,3}(?:에서|내에서|현장에서|공장에서|창고에서|사업장에서|야적장에서|농장에서|적재장에서|공사장에서))[,]?\s+(.+)$/;
const CLAUSE_ACTION_RE =
  /^(.+?(?:작업\s*중|이동\s*중|운반\s*중|운전\s*중|도중|과정에서|순간|하던\s*중|하다가|추락하자|되어|되면서|하자|발생하여))[,]?(?=\s+)(?:\s+)(.+)$/;
const KOSHA_GLOSSARY_FOOTNOTE_RE =
  /\s+\*\s*[가-힣][^*\n()]{3,70}(?:부품|장치|장비|설비|기계|도구|의미|말함|뜻함|지칭)[^*\n()]*$/;

function hasBalancedParens(s: string): boolean {
  let d1 = 0;
  let d2 = 0;
  let d3 = 0;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '(') d1++;
    else if (ch === ')') d1--;
    else if (ch === '[') d2++;
    else if (ch === ']') d2--;
    else if (ch === '『') d3++;
    else if (ch === '』') d3--;
    if (d1 < 0 || d2 < 0 || d3 < 0) return false;
  }
  return d1 === 0 && d2 === 0 && d3 === 0;
}

/**
 * Finds the nearest split point (`', '` or `' '`) strictly at parenthesis/bracket depth 0
 * so parenthetical measurements like `(L≒190, 2차선)` or `(용접실, 깊이 2m)` are never torn apart.
 */
function findSafeSplitOutsideParens(
  text: string,
  targetIdx: number,
  minIdx: number,
  maxIdx: number,
  preferComma: boolean
): number {
  let d1 = 0;
  let d2 = 0;
  let d3 = 0;
  let bestComma = -1;
  let bestCommaDist = Infinity;
  let bestSpace = -1;
  let bestSpaceDist = Infinity;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '(') d1++;
    else if (ch === ')') d1 = Math.max(0, d1 - 1);
    else if (ch === '[') d2++;
    else if (ch === ']') d2 = Math.max(0, d2 - 1);
    else if (ch === '『') d3++;
    else if (ch === '』') d3 = Math.max(0, d3 - 1);

    if (d1 !== 0 || d2 !== 0 || d3 !== 0) continue;
    if (i < minIdx || i > maxIdx) continue;

    if (preferComma && ch === ',' && text[i + 1] === ' ') {
      const dist = Math.abs(i - targetIdx);
      if (dist < bestCommaDist) {
        bestCommaDist = dist;
        bestComma = i + 1; // keep comma on left side
      }
    } else if (ch === ' ') {
      const dist = Math.abs(i - targetIdx);
      if (dist < bestSpaceDist) {
        bestSpaceDist = dist;
        bestSpace = i;
      }
    }
  }

  if (bestComma !== -1 && bestCommaDist <= 42) return bestComma;
  return bestSpace;
}

const DEFAULT_PREVENTIVE_MEASURES = [
  '작업 전 설비·방호장치 이상 유무 필수 점검 및 보완',
  '위험구역 출입 통제 및 2인 1조 안전작업 실시',
  '작업 특성에 맞는 개인보호구 올바른 착용 확인',
  '작업 중 이상 징후 발견 시 즉시 작업중지 및 보고',
];

const DEFAULT_TBM_CHECKLIST = [
  '작업 전 위험요인과 안전대책을 팀원 모두가 공유했는가?',
  '방호장치·안전설비·출입통제 조치가 완료되었는가?',
  '필수 개인보호구를 올바르게 착용했는가?',
  '비상정지장치 및 응급 대피 경로를 확인했는가?',
  '이상 발생 시 즉시 작업을 멈추고 보고할 체계가 확인되었는가?',
];

const DEFAULT_ROOT_CAUSES: [string, string] = [
  '작업 전 위험성평가 및 작업계획서 현장 이행 확인 미흡',
  '비정형·고위험 작업 관리감독 및 작업 전 TBM 교육 부족',
];

const DEFAULT_OX_PAIR: [OXComparisonPair, OXComparisonPair] = [
  normalizeOxPair(undefined),
  normalizeOxPair(undefined),
];

function splitRestVerbatim(rest: string, title: string): [string, string] {
  const cleaned = rest.replace(KOSHA_GLOSSARY_FOOTNOTE_RE, '').trim();
  const m2 = CLAUSE_ACTION_RE.exec(cleaned);
  if (
    m2 &&
    m2[1].length >= 8 &&
    m2[2].length >= 6 &&
    hasBalancedParens(m2[1]) &&
    hasBalancedParens(m2[2])
  ) {
    return [m2[1].trim(), m2[2].trim()];
  }
  if (cleaned.length > 72) {
    const mid = Math.floor(cleaned.length / 2);
    const splitAt = findSafeSplitOutsideParens(
      cleaned,
      mid,
      Math.max(16, Math.floor(cleaned.length * 0.25)),
      cleaned.length - 14,
      true
    );
    if (splitAt > 14 && splitAt < cleaned.length - 12) {
      return [cleaned.slice(0, splitAt).trim(), cleaned.slice(splitAt).trim()];
    }
  }
  return [cleaned, `${title} 재해 발생`];
}

function balanceVerbatimTriple(
  cleaned: string,
  triple: [string, string, string]
): [string, string, string] {
  const maxLen = Math.max(triple[0].length, triple[1].length, triple[2].length);
  if (cleaned.length <= 210 || maxLen <= 135) {
    return triple;
  }
  const s1 = findSafeSplitOutsideParens(
    cleaned,
    Math.floor(cleaned.length / 3),
    Math.max(24, Math.floor(cleaned.length * 0.22)),
    Math.floor(cleaned.length * 0.45),
    true
  );
  const s2 = findSafeSplitOutsideParens(
    cleaned,
    Math.floor((cleaned.length * 2) / 3),
    Math.max(s1 + 24, Math.floor(cleaned.length * 0.55)),
    Math.floor(cleaned.length * 0.82),
    true
  );
  if (s1 > 20 && s2 > s1 + 20 && s2 < cleaned.length - 16) {
    return [
      cleaned.slice(0, s1).trim(),
      cleaned.slice(s1, s2).trim(),
      cleaned.slice(s2).trim(),
    ];
  }
  return triple;
}

function splitVerbatimClausesFast(
  txt: string,
  title: string,
  workType: string
): [string, string, string] {
  const cleaned = cleanFactualDisplayText(txt).replace(KOSHA_GLOSSARY_FOOTNOTE_RE, '').trim();
  if (!cleaned) {
    return [
      `${workType} 수행 중 위험요인 노출로 사고가 발생함.`,
      '사전 안전조치 및 방호설비 확인이 요구됨.',
      '동종 재해 예방을 위해 핵심 안전수칙 준수가 필수적임.',
    ];
  }
  if (cleaned.includes('소재')) {
    const m = CLAUSE_LOC_RE.exec(cleaned);
    if (m && hasBalancedParens(m[1])) {
      const p1 = m[1].trim();
      const rest = m[2].trim();
      const [p2, p3] = splitRestVerbatim(rest, title);
      return balanceVerbatimTriple(cleaned, [p1, p2, p3]);
    }
  }
  // Allow action-clause split for medium-length cases (>= 52 chars) so Step 2/3 stay verbatim instead of boilerplate
  if (cleaned.length >= 52) {
    const m1 = CLAUSE_ACTION_RE.exec(cleaned);
    if (
      m1 &&
      m1[1].length >= 14 &&
      m1[2].length >= 12 &&
      hasBalancedParens(m1[1]) &&
      hasBalancedParens(m1[2])
    ) {
      const p1 = m1[1].trim();
      const [p2, p3] = splitRestVerbatim(m1[2].trim(), title);
      return balanceVerbatimTriple(cleaned, [p1, p2, p3]);
    }
  }
  if (cleaned.length > 85) {
    const split1 = findSafeSplitOutsideParens(
      cleaned,
      Math.floor(cleaned.length * 0.34),
      18,
      cleaned.length - 28,
      true
    );
    if (split1 > 16 && split1 < cleaned.length - 24) {
      const p1 = cleaned.slice(0, split1).trim();
      const [p2, p3] = splitRestVerbatim(cleaned.slice(split1).trim(), title);
      return balanceVerbatimTriple(cleaned, [p1, p2, p3]);
    }
  }
  return [cleaned, `사고유형: ${title}`, '작업 전 위험요인 점검 및 핵심 방호조치 필수'];
}

interface EquipmentPriorityGuide {
  id: string;
  equipRe: RegExp;
  titleRe?: RegExp;
  workTypeRe?: RegExp;
  preventive_measures: string[];
  tbm_checklist: string[];
  ox_comparison: [OXComparisonPair, OXComparisonPair];
  worker_slogan: string;
}

export const EQUIPMENT_PRIORITY_GUIDES: EquipmentPriorityGuide[] = [
  {
    id: 'mobile_scaffold',
    equipRe: /이동식\s*비계|B\/?T\s*비계/i,
    titleRe: /이동식\s*비계|B\/?T\s*비계/i,
    workTypeRe: /이동식\s*비계/,
    preventive_measures: [
      '이동식 비계 바퀴 브레이크·쐐기 완전 잠금 및 아웃트리거(전도방지 지지대) 설치·구조물 고정',
      '비계 최상부 작업발판 수평 고정 및 상부·중간 안전난간·발끝막이판 빠짐없이 설치',
      '작업발판 위 받침대·사다리 추가 사용 및 안전난간 딛고 작업 절대 금지',
      '승강용 전용 사다리 이용, 작업자 탑승 상태 이동 금지 및 최대적재하중(250kg) 준수',
    ],
    tbm_checklist: [
      '이동식 비계 바퀴 브레이크·쐐기 잠금 및 아웃트리거 전개·고정 상태를 확인했는가?',
      '최상부 작업발판 안전난간(상부·중간난간) 및 발판 이탈방지 고정을 점검했는가?',
      '작업발판 위에서 사다리·받침대를 올려 쓰거나 난간을 딛지 않도록 주지했는가?',
      '전용 승강 사다리를 사용하고 비계 이동 시 작업자 완전 하차 원칙을 준수하는가?',
      '안전모 턱끈 체결 및 높이 2m 이상 작업 시 안전대 착용·부착설비 체결 준비가 되었는가?',
    ],
    ox_comparison: [
      {
        wrong: '“작업발판 높이가 조금 모자라니 비계 위에 사다리를 올려놓고 작업하자.”',
        right: '비계 발판 위 사다리·받침대 사용을 엄금하고 규정 높이로 비계를 조립한다.',
        note: '안전보건규칙 제68조는 작업발판 위 사다리·받침대 사용 및 난간 딛기를 명시적으로 금지합니다.',
      },
      {
        wrong: '“잠깐 옆으로 옮길 건데 위에서 내리지 말고 그대로 밀고 이동하자.”',
        right: '이동식 비계 이동 전 작업자는 반드시 하차하고 이동 후 바퀴·아웃트리거를 재고정한다.',
        note: '탑승 이동 중 바퀴 걸림·바닥 단차로 비계가 전도되어 치명적 추락으로 이어집니다.',
      },
    ],
    worker_slogan: '바퀴 잠금! 아웃트리거 고정! 비계 위 사다리·탑승 이동 절대 금지!',
  },
  {
    id: 'hanging_scaffold',
    equipRe: /달비계|곤돌라/,
    titleRe: /달비계|곤돌라|외벽\s*로프/,
    preventive_measures: [
      '작업용 로프와 별도로 독립 고정점에 결속된 수직 구명줄(안전대 부착설비) 필수 설치',
      '로프 마모·절단 상태 점검 및 건물 모서리·돌출부 접촉 구간 마모방지 보호대 설치',
      '작업자 안전대 추락방지대(로프그랩) 수직 구명줄 체결 및 안전모 턱끈 고정 철저',
      '작업 하부 통행 금지 구역 설정 및 강풍·강우 등 악천후 시 즉시 작업 중지',
    ],
    tbm_checklist: [
      '작업용 로프와 별도의 수직 구명줄을 서로 다른 견고한 고정점에 결속했는가?',
      '로프 풀림·마모 여부와 건물 모서리 보호대(패드) 설치 상태를 확인했는가?',
      '안전대와 추락방지대(로프그랩)를 수직 구명줄에 올바르게 체결했는가?',
      '작업대(의자) 결속 상태 및 공구 낙하방지 끈 체결을 확인했는가?',
      '하부 보행자 출입 통제 및 기상(풍속·우천) 이상 유무를 확인했는가?',
    ],
    ox_comparison: [
      {
        wrong: '“작업용 로프가 튼튼하니 수직 구명줄 없이 작업 로프에만 걸고 내려가자.”',
        right: '반드시 작업용 로프와 독립된 고정점에 별도 수직 구명줄을 설치해 추락방지대를 체결한다.',
        note: '작업 로프 파단·풀림 시 독립 구명줄만이 추락 사망을 막을 수 있습니다.',
      },
      {
        wrong: '“난간 모서리에 로프가 조금 닿아도 금방 끝나니 보호대 없이 진행하자.”',
        right: '로프가 구조물 모서리에 닿는 모든 지점에 마모방지 보호대를 반드시 설치한다.',
        note: '콘크리트·철재 모서리 마찰은 하중이 걸린 로프를 수 분 만에 절단시킵니다.',
      },
    ],
    worker_slogan: '독립 구명줄 필수! 모서리 보호대 확인! 추락방지대 체결 후 하강!',
  },
  {
    id: 'system_scaffold',
    equipRe: /시스템\s*비계|강관\s*비계|외부\s*비계|비계/,
    titleRe: /시스템\s*비계|강관\s*비계|비계\s*(?:조립|해체|발판)/,
    preventive_measures: [
      '비계 조립·해체 작업계획서 작성 및 관리감독자 지휘 하에 순서 준수(임의 선해체 금지)',
      '작업발판 틈새 3cm 이하 밀착 고정 및 상부·중간 안전난간·발끝막이판 설치 확인',
      '벽이음(벽체 연결철물) 규정 간격 유지 및 해체 작업 전 임의 제거 절대 금지',
      '안전대 부착설비 확보, 안전고리 2중 걸이 상시 체결 및 하부 출입통제 구역 설정',
    ],
    tbm_checklist: [
      '비계 조립·해체 순서와 관리감독자 배치 여부를 작업자 전원이 숙지했는가?',
      '작업발판 이탈·뒤집힘 방지 고정 상태 및 안전난간 설치 여부를 확인했는가?',
      '벽이음·가새 등 구조 보강재가 임의로 해체되지 않고 정상 고정되어 있는가?',
      '안전모 턱끈 체결 및 안전대 부착설비(고리 상시 체결) 상태를 점검했는가?',
      '비계 자재 낙하 방지용 하부 출입통제선 및 신호수 배치가 완료되었는가?',
    ],
    ox_comparison: [
      {
        wrong: '“해체 속도를 높이려고 벽이음과 난간부터 미리 떼어내고 발판을 철거하자.”',
        right: '비계 해체는 상부에서 하부로 순서대로 진행하며 벽이음·난간은 해당 단 해체 직전 제거한다.',
        note: '벽이음·난간 선해체는 비계 도괴 및 고소 추락 사망사고의 주요 원인입니다.',
      },
      {
        wrong: '“비계 위에서 이동할 때 거추장스러우니 안전고리를 풀고 걸어가자.”',
        right: '비계 이동·해체 전 구간에서 안전고리를 부착설비에 상시 체결(2중 고리 교대)한다.',
        note: '단 1초의 발 헛디딤·발판 이탈도 고소 추락으로 직결됩니다.',
      },
    ],
    worker_slogan: '벽이음 임의 해체 금지! 발판 고정·안전고리 상시 체결!',
  },
  {
    id: 'awp',
    equipRe: /고소작업대|고소작업차|사다리차|시저형|굴절식|스카이/,
    titleRe: /고소작업대|고소작업차|사다리차|시저형|스카이/,
    workTypeRe: /고소작업대/,
    preventive_measures: [
      '작업 전 평탄 지반 확인·아웃트리거 완전 전개 및 과상승방지장치·비상정지장치 정상 점검',
      '작업대 붐대 상승 상태에서 탑승자 작업대 이탈 금지(불가피 시 안전대 부착설비 체결)',
      '상부 구조물·전로(전선) 근접 구간 작업감시자 배치 및 끼임·감전 위험 사전 확인',
      '정격하중 초과 적재·조작스위치 임의 고정 금지 및 탑승자 전원 안전모·안전대 착용',
    ],
    tbm_checklist: [
      '설치 바닥의 평탄·지반 침하 여부 및 아웃트리거 완전 전개 상태를 확인했는가?',
      '과상승방지장치(압착방지바)·비상정지장치·경보음이 정상 작동하는지 시험했는가?',
      '상부 구조물(보·배관) 끼임 위험과 주변 전로(전선) 이격거리를 사전 확인했는가?',
      '정격하중 준수 및 붐대 상승 중 작업대 밖 이탈 금지 수칙을 공유했는가?',
      '탑승자 전원이 안전모 턱끈 및 안전대 고리를 작업대 전용 고리에 체결했는가?',
    ],
    ox_comparison: [
      {
        wrong: '“작업대가 구조물에 살짝 안 닿으니 난간을 밟고 철골 위로 넘어가자.”',
        right: '붐대 상승 중 작업대 이탈 및 난간 밟기를 엄금하고 안전 위치로 장비를 재조정한다.',
        note: '안전보건규칙 제186조는 작업대 이탈 금지(예외 시 안전대 부착설비 체결)를 규정합니다.',
      },
      {
        wrong: '“과상승방지장치가 천장에 자주 걸려 불편하니 묶어두고 상승시키자.”',
        right: '과상승방지장치·전환스위치 임의 고정을 절대 금지하고 상부 장애물을 상시 확인한다.',
        note: '방호장치 무력화는 작업대 난간과 상부 구조물 사이 치명적 협착 사망으로 이어집니다.',
      },
    ],
    worker_slogan: '과상승방지 정상 작동! 작업대 이탈 금지! 안전고리 전용 고리 체결!',
  },
  {
    id: 'ladder',
    equipRe: /^(?!.*사다리차).*사다리/,
    titleRe: /^(?!.*사다리차).*사다리/,
    preventive_measures: [
      '평탄·견고하고 미끄럽지 않은 바닥에 설치하고 바닥면 높이 3.5m 이하 경작업에만 제한 사용',
      '전도 방지를 위해 견고한 시설물 고정·아웃트리거 설치 또는 2인 1조(보조자 지지) 필수',
      '이동식 사다리 최상부 발판 및 그 하단 디딤대 올라서기 금지(최대사용하중 준수)',
      '안전모 필수 착용 및 작업 높이 2m 이상 시 안전모·안전대 동시 착용·체결(제42조 ④항)',
    ],
    tbm_checklist: [
      '사다리 설치 바닥이 평탄·미끄럽지 않으며 작업 높이가 3.5m 이하인지 확인했는가?',
      '시설물 고정·아웃트리거 설치 또는 2인 1조 보조자 지지 조치가 완료되었는가?',
      '사다리 최상부 발판 및 바로 아래 디딤대에 올라서지 않도록 교육했는가?',
      '사다리 변형·파손·미끄럼방지 고무패드·펼침방지 철물 이상 유무를 점검했는가?',
      '안전모 턱끈 체결 및 높이 2m 이상 작업 시 안전대 동시 착용·체결을 확인했는가?',
    ],
    ox_comparison: [
      {
        wrong: '“간단한 교체 작업이니 혼자 A형 사다리 맨 꼭대기에 올라가서 처리하자.”',
        right: '최상부·차상부 디딤대 탑승을 금지하고 2인 1조 지지 또는 아웃트리거 고정 후 작업한다.',
        note: '2024.06.28 신설 안전보건규칙 제42조 ④항은 3.5m 이하 제한·전도방지·최상부 탑승금지를 의무화합니다.',
      },
      {
        wrong: '“사다리 높이가 2m 남짓이니 안전모만 쓰고 안전대는 생략하자.”',
        right: '작업 높이 2m 이상 사다리 작업 시 안전모와 안전대를 반드시 함께 착용·체결한다.',
        note: '2~3m 높이 추락도 머리 충격으로 사망사고가 빈번히 발생합니다.',
      },
    ],
    worker_slogan: '3.5m 이하 경작업만! 2인 1조·아웃트리거 고정! 최상부 탑승 금지!',
  },
  {
    id: 'roof_skylight',
    equipRe: /채광창|선라이트|슬레이트|지붕/,
    titleRe: /채광창|선라이트|슬레이트|지붕/,
    preventive_measures: [
      '지붕 채광창(선라이트)·슬레이트 상부 견고한 덮개 설치 및 폭 30cm 이상 안전발판 확보',
      '지붕 단부 안전난간 설치 또는 하부 추락방호망 설치 후 안전대 부착설비(구명줄) 체결',
      '취약 지붕재 직접 밟기 엄금 및 지정된 보행용 안전발판·통로로만 이동 준수',
      '우천·강풍·결로 등 미끄럼 위험 기상 시 지붕 작업 즉시 중지 및 2인 1조 작업',
    ],
    tbm_checklist: [
      '채광창·슬레이트 등 취약 부재에 견고한 덮개 또는 폭 30cm 이상 발판을 설치했는가?',
      '지붕 단부 안전난간 또는 하부 추락방호망 설치 상태를 확인했는가?',
      '안전대 부착설비(수평 구명줄) 설치 및 안전고리 상시 체결 준비가 되었는가?',
      '지붕 위 자재 이동 시 취약 부재를 밟지 않도록 지정 이동통로를 확인했는가?',
      '안전모 턱끈 체결 및 미끄럼 방지 안전화를 착용했는가?',
    ],
    ox_comparison: [
      {
        wrong: '“채광창 가장자리 쪽으로 살살 밟고 지나가면 깨지지 않을 것이다.”',
        right: '채광창·슬레이트는 절대 밟지 않고 덮개·폭 30cm 이상 안전발판 위로만 이동한다.',
        note: '노후 채광창과 슬레이트는 사람 체중을 견디지 못하고 예고 없이 즉시 파손됩니다.',
      },
      {
        wrong: '“지붕 누수만 잠깐 확인하고 내려올 건데 안전고리는 생략하자.”',
        right: '단시간 지붕 점검이라도 구명줄·안전고리 체결 및 하부 방호조치 후 올라간다.',
        note: '지붕 추락 사망사고의 상당수가 10분 이내 단시간 보수·점검 중 발생합니다.',
      },
    ],
    worker_slogan: '채광창 밟기 엄금! 폭 30cm 발판·덮개 확보 및 안전고리 체결!',
  },
  {
    id: 'edge_opening',
    equipRe: /개구부|데크플레이트|단부|피트|승강기/,
    titleRe: /개구부|단부|피트|데크플레이트|바닥\s*구멍|승강기\s*통로/,
    preventive_measures: [
      '개구부·피트·작업발판 단부에 견고한 안전난간 또는 이탈방지 고정 덮개(위험표지) 우선 설치',
      '덮개·안전난간 일시 해체 시 관리감독자 승인 하에 안전대 부착설비 확보 및 안전고리 체결',
      '작업 종료 및 중단 시 해체한 개구부 덮개·안전난간 즉시 원상복구 확인',
      '어두운 피트·통로 적정 조도 확보, 단부 접근 경계표시 및 안전모 턱끈 착용 철저',
    ],
    tbm_checklist: [
      '작업구간 주변 모든 단부·개구부에 안전난간 또는 고정형 덮개가 설치되어 있는가?',
      '개구부 덮개가 뒤집히거나 밀리지 않도록 고정되고 ‘추락주의’ 표지가 부착되었는가?',
      '단부 근접 작업 시 안전대 부착설비 설치 및 안전고리 체결 상태를 확인했는가?',
      '작업 중 일시 해체한 난간·덮개의 즉시 복구 책임자가 지정되어 있는가?',
      '작업장 적정 조도 확보 및 안전모 턱끈·안전화 착용 상태를 점검했는가?',
    ],
    ox_comparison: [
      {
        wrong: '“잠시 자재를 내리려고 개구부 덮개를 열어두었는데 끝난 뒤 한꺼번에 닫자.”',
        right: '개구부·단부 방호시설은 작업 중단 즉시 복구하고 개방 중에는 감시자·안전고리를 필수 적용한다.',
        note: '미복구·미고정 개구부는 뒷걸음질이나 자재 운반 중 추락 사망으로 직결됩니다.',
      },
      {
        wrong: '“피트 가장자리에서 잠깐 철물만 고정할 건데 안전고리 없이 조심해서 하자.”',
        right: '단부·피트 주변 작업 시 반드시 안전난간을 확보하거나 안전대 고리를 체결한다.',
        note: '2~4m 높이의 피트·단부 추락도 바닥 구조물 충격으로 치명적 사망사고를 유발합니다.',
      },
    ],
    worker_slogan: '단부 안전난간·개구부 덮개 완전 고정! 안전고리 체결 후 작업!',
  },
  {
    id: 'vehicle_hydraulic_repair',
    equipRe: /유압\s*적재함|차량\s*적재함|덤프\s*적재함|유압장치|차량\s*리프트|자동차\s*리프트|안전지주|안전블록|유압\s*(?:실린더|호스|잭|리프트)/,
    titleRe:
      /(?:차량공업사|정비소|카센터|차량\s*정비|차량\s*수리|자동차\s*정비|하부\s*(?:수리|정비|점검))|(?:적재함|덤프|덤프트럭|화물차|트럭|차량|건설기계).{0,24}(?:수리|정비|유압|실린더|안전지주|안전블록|안전지지대|하강)|(?:유압\s*(?:적재함|장치|실린더|호스|배관|리프트|잭).{0,20}(?:하강|낙하|끼임|깔림|수리|정비|점검))/,
    preventive_measures: [
      '차량·기계 하부 정비·수리 전 반드시 원동기(시동)·주전원 차단, 주차브레이크 체결 및 바퀴 고임목 설치',
      '상승된 적재함·붐·암·차량 리프트 하부 작업 시 안전지주·안전블록(안전지지대) 2중 체결 후 진입(제176조·제205조)',
      '유압 실린더·유압 호스·밸브 누유 및 잔압 제거 상태 사전 확인 후 수리·교체 작업 실시',
      '정비·수리 작업지휘자 지정 및 작업 중 오조작 방지 운전석 시동키 분리·‘수리 중 조작금지’ 표지 부착',
    ],
    tbm_checklist: [
      '정비·수리 전 차량·기계 시동 정지(시동키 분리)·주차브레이크 체결 및 바퀴 고임목 설치를 확인했는가?',
      '상승된 적재함·리프트·붐 하부 진입 전 안전지주·안전블록(안전지지대)을 견고히 체결했는가?',
      '유압 호스·실린더 누유·파손 여부와 유압 계통 잔압 제거 상태를 사전 점검했는가?',
      '운전석 및 조작 레버에 ‘정비 중 조작금지’ 표지판을 부착하고 작업지휘자를 지정했는가?',
      '안전지지대 미체결 상태의 적재함·차량 하부 신체 진입 금지 원칙을 작업자 전원이 숙지했는가?',
    ],
    ox_comparison: [
      {
        wrong: '“유압이 적재함을 잘 받치고 있고 잠깐 볼트만 조일 거니 안전지주 없이 아래로 들어가자.”',
        right: '상승된 적재함·붐·차량 리프트 하부 진입 전 반드시 안전지주·안전블록을 체결한다.',
        note: '안전보건규칙 제176조·제205조는 수리·점검 시 안전지주·안전블록 사용을 의무화합니다.',
      },
      {
        wrong: '“시동만 켜두고 기어 중립 상태로 두면 바로 테스트하기 편하니 운전석에 키를 꽂아두자.”',
        right: '정비 전 원동기 정지·시동키 분리 및 ‘수리 중 조작금지’ 표지 부착 후 작업지휘자 통제 하에 작업한다.',
        note: '유압 밸브 오조작이나 호스 파손 시 상승된 적재함이 순식간에 하강해 끼임·깔림 사망으로 이어집니다.',
      },
    ],
    worker_slogan: '시동 차단·키 분리! 적재함 하부 진입 전 안전지주·안전블록 필수 체결!',
  },
  {
    id: 'forklift',
    equipRe: /지게차/,
    titleRe: /지게차/,
    workTypeRe: /지게차/,
    preventive_measures: [
      '지게차 작업구역과 보행자 통로 물리적 분리, 작업반경 출입 통제 및 유도자 배치',
      '지게차 포크 위 근로자 탑승·작업 및 상승된 포크·화물 하부 출입 절대 금지',
      '운전자 좌석 안전띠 필수 착용, 제한속도 준수 및 후진 경보음·후방감지기 정상 작동 확인',
      '적재 화물 편하중·과적 방지, 시야 가림 시 후진 주행 또는 유도자 신호에 따라 서행',
    ],
    tbm_checklist: [
      '지게차 작업구역 내 보행자 통로 분리 및 출입통제 조치가 되어 있는가?',
      '지게차 후진 경보음·경광등·후방감지기·제동장치가 정상 작동하는가?',
      '운전자 자격 확인 및 좌석 안전띠 착용·제한속도 준수 원칙을 확인했는가?',
      '포크 위 탑승 금지 및 화물 하부 접근 금지 원칙을 전원 숙지했는가?',
      '적재물 높이로 시야가 가릴 때 유도자 배치 또는 후진 서행 수칙을 확인했는가?',
    ],
    ox_comparison: [
      {
        wrong: '“높은 선반 물건만 잠깐 내릴 건데 지게차 포크(팔레트) 위에 올라타서 작업하자.”',
        right: '지게차 포크 탑승을 절대 금지하고 전용 고소작업대 또는 안전한 작업발판을 사용한다.',
        note: '포크·팔레트 위 탑승 작업은 지게차 추락·협착 중대재해의 대표적 원인입니다.',
      },
      {
        wrong: '“지게차가 지나갈 때 옆으로 비켜 서 있으면 부딪히지 않을 것이다.”',
        right: '지게차 작업반경 내 보행자 진입을 통제하고 운전자와 눈 맞춤·정지 확인 후 이동한다.',
        note: '적재물 사각지대와 후륜 조향 회전반경 때문에 보행자 충돌·깔림 사고가 빈번합니다.',
      },
    ],
    worker_slogan: '보행자 통로 분리! 포크 탑승 금지! 사각지대 유도자·서행 필수!',
  },
  {
    id: 'crane',
    equipRe: /크레인|호이스트|섬유로프|슬링벨트|와이어로프/,
    titleRe: /크레인|호이스트|섬유로프|슬링벨트|인양물|줄걸이/,
    workTypeRe: /크레인|양중/,
    preventive_measures: [
      '인양 전 와이어로프·섬유로프·슬링벨트·샤클 손상·파단 위험 및 정격하중·안전계수 점검',
      '인양물 하부 출입금지 구역 설정, 신호수 배치 및 운전자·신호수 간 표준 신호체계 통일',
      '훅 해지장치(이탈방지) 정상 작동 확인 및 중량물 2점 이상 균형 줄걸이·모서리 보호대 설치',
      '인양 중 급정지·급선회 금지 및 인양물 손으로 직접 잡기 금지(보조 유도 로프 사용)',
    ],
    tbm_checklist: [
      '와이어로프·섬유로프·슬링벨트의 마모·절단·변형 여부와 정격하중을 점검했는가?',
      '크레인 훅 해지장치·권과방지장치·비상정지장치가 정상 작동하는가?',
      '인양물 이동 경로 및 하부에 작업자 출입금지 통제선을 설정했는가?',
      '지정 신호수를 배치하고 운전자와 표준 수신호·무선통신을 통일했는가?',
      '인양물 유도 시 맨손 접촉 대신 보조 로프를 사용하고 급선회를 금지했는가?',
    ],
    ox_comparison: [
      {
        wrong: '“줄걸이 로프·슬링벨트가 조금 닳았지만 가벼운 자재니 한 번만 더 인양하자.”',
        right: '손상·마모된 와이어로프·섬유로프·슬링벨트는 즉시 폐기하고 안전계수 충족 줄걸이만 사용한다.',
        note: '손상된 줄걸이 파단은 인양물 낙하로 하부 작업자 즉사 사고로 이어집니다.',
      },
      {
        wrong: '“인양물이 흔들리니 아래에서 손으로 직접 붙잡아 방향을 맞추자.”',
        right: '인양물 하부 접근을 엄금하고 안전거리 밖에서 보조 유도 로프로 방향을 제어한다.',
        note: '중량물 흔들림·클램프 이탈 시 회피할 시간 없이 맞음·깔림 재해가 발생합니다.',
      },
    ],
    worker_slogan: '줄걸이 손상 사전 폐기! 인양물 하부 출입 금지! 신호수 통일 신호!',
  },
  {
    id: 'cargo_vehicle',
    equipRe: /트레일러|화물자동차|화물차량|화물차|덤프트럭|덤프|암롤|카고트럭|카고|탑차|윙바디|컨테이너\s*운반/,
    titleRe: /트레일러|화물자동차|화물차량|화물차|덤프트럭|덤프|암롤|운행\s*중인\s*차량|후진하는\s*차량/,
    preventive_measures: [
      '화물차·트레일러 운행·상하차 구역과 보행자 통로 물리적 분리 및 우회전·후진 사각지대 출입 통제',
      '후진·우회전·교차 구간 전담 유도자(신호수) 배치 및 운전자·유도자 간 표준 신호체계 통일',
      '후방카메라·후진 경보장치·사각지대 반사경·제동장치 일일 점검 및 구내 제한속도 서행 준수',
      '정차·적재함 작업 시 시동 정지·주차브레이크 체결·바퀴 고임목 설치 및 적재 화물 결속 상태 확인',
    ],
    tbm_checklist: [
      '화물차·트레일러 이동 경로와 보행자 통로가 명확히 분리되고 출입 통제가 되었는가?',
      '후진·우회전 사각지대 구간에 전담 유도자(신호수)가 배치되고 신호가 통일되었는가?',
      '차량 후방카메라·후진 경보음·경광등·제동장치가 정상 작동하는지 점검했는가?',
      '정차 및 하차·점검 시 시동 정지·주차브레이크 체결·바퀴 고임목 설치 원칙을 확인했는가?',
      '적재 화물 편하중·이탈 방지를 위한 결속 상태 및 적재함 주변 안전거리를 확인했는가?',
    ],
    ox_comparison: [
      {
        wrong: '“트레일러·화물차가 천천히 우회전·후진하니 유도자 없이 백미러만 보고 이동하자.”',
        right: '대형 운반차량 우회전·후진 시 반드시 보행자 통행을 차단하고 전담 유도자 신호에 따라 이동한다.',
        note: '트레일러·화물차 우회전 내륜차 및 후진 사각지대는 보행자 부딪힘·깔림 사망의 최다 원인입니다.',
      },
      {
        wrong: '“잠깐 적재함만 확인하고 다시 출발할 거니 시동을 켠 채 고임목 없이 세워두자.”',
        right: '운전자 하차·정차 시 반드시 시동을 끄고 주차브레이크 체결과 바퀴 고임목을 설치한다.',
        note: '경사로·부두·야적장에서 브레이크 풀림·밀림으로 인한 끼임·깔림 사망사고가 빈번합니다.',
      },
    ],
    worker_slogan: '우회전·후진 사각지대 출입 금지! 유도자 배치·고임목 체결 필수!',
  },
  {
    id: 'excavator',
    equipRe: /굴착기|포크레인|백호/,
    titleRe: /굴착기|포크레인|백호/,
    preventive_measures: [
      '굴착기 작업계획서 작성 및 선회·작업반경 내 근로자 출입 통제·전담 유도자 배치',
      '굴착기 퀵커플러 안전핀 체결 확인 및 버킷·붐대 용도 외 사용(자재 인양·근로자 탑승) 금지',
      '후방카메라·후진 경보장치·회전 경고등 정상 작동 확인 및 사각지대 보행·휴식 절대 금지',
      '경사지·연약지반 전도 방지 지반 보강 및 주정차 시 버킷 지면 안착·시동 정지·안전레버 잠금',
    ],
    tbm_checklist: [
      '굴착기 작업반경·선회 구간 출입 통제선 설치 및 전담 유도자가 배치되었는가?',
      '굴착기 퀵커플러 안전핀 체결 상태와 버킷·어태치먼트 이탈 방지 조치를 점검했는가?',
      '후진 경보음·후방카메라·회전 경고등 및 제동장치가 정상 작동하는가?',
      '버킷·붐대 용도 외 사용 금지 및 굴착기 사각지대 접근 금지 원칙을 공유했는가?',
      '작업 지반 침하 여부 확인 및 정차 시 버킷 지면 안착·시동 정지·안전레버 잠금을 준수하는가?',
    ],
    ox_comparison: [
      {
        wrong: '“작업 공간이 좁으니 유도자 없이 굴착기 운전석 미러만 보고 선회·후진하자.”',
        right: '굴착기 선회·후진 시 반드시 작업반경 출입을 통제하고 전담 유도자를 배치한다.',
        note: '굴착기 후방·측면 선회 사각지대는 부딪힘·끼임 사망사고의 최다 발생 지점입니다.',
      },
      {
        wrong: '“굴착기 버킷을 잠깐 들어 올려 자재를 매달거나 이동 발판으로 쓰자.”',
        right: '굴착기의 주용도 외 사용을 금지하고 정격 인양장비·작업발판을 사용한다.',
        note: '안전보건규칙 제200조는 차량계 건설기계의 주용도 외 사용을 엄격히 제한합니다.',
      },
    ],
    worker_slogan: '굴착기 반경 출입 금지! 퀵커플러 안전핀 체결! 용도 외 사용 엄금!',
  },
  {
    id: 'construction_machinery',
    equipRe:
      /타이어\s*롤러|진동\s*롤러|로드\s*롤러|도로\s*롤러|도로포장용?\s*롤러|로울러|로더|불도저|항타기|천공기|레미콘|펌프카|그레이더|아스팔트\s*피니셔/,
    titleRe:
      /타이어\s*롤러|진동\s*롤러|로드\s*롤러|도로\s*롤러|도로포장용?\s*롤러|로울러|로더|불도저|항타기|천공기|레미콘|펌프카|그레이더|아스팔트\s*피니셔/,
    preventive_measures: [
      '차량계 건설기계 작업계획서 작성 및 작업반경 내 근로자 출입 통제·전담 유도자 배치',
      '후진 경보장치·후방카메라·제동장치 정상 작동 확인 및 장비 사각지대 보행·휴식 절대 금지',
      '경사지·연약지반 전도 방지 지반 보강·아웃트리거 전개 및 장비 주용도 외 사용 금지',
      '운전자 이탈·주정차 시 원동기 정지·주차브레이크 체결 및 바퀴 고임목 설치 철저',
    ],
    tbm_checklist: [
      '건설기계 작업반경 내 근로자 출입 통제선과 전담 유도자가 배치되었는가?',
      '장비 후진 경보음·후방카메라·브레이크 및 회전 경고등이 정상 작동하는가?',
      '장비 이동·설치 구간의 지반 지지력과 경사·아웃트리거 전개 상태를 점검했는가?',
      '장비 사각지대 접근 금지 및 작업자 휴식 구역 분리를 전원 주지했는가?',
      '운전자 이탈·주정차 시 원동기 정지·주차브레이크·고임목 설치 원칙을 준수하는가?',
    ],
    ox_comparison: [
      {
        wrong: '“장비 작업 반경이 좁으니 유도자 없이 운전자 백미러만 보고 후진하자.”',
        right: '건설기계 후진 및 선회 시 반드시 작업반경 출입을 통제하고 전담 유도자를 배치한다.',
        note: '롤러·로더·레미콘 후진 사각지대는 부딪힘·깔림 사망사고의 최다 발생 지점입니다.',
      },
      {
        wrong: '“연약한 지반이지만 잠깐 작업할 거니 지반 보강이나 고임목 없이 세워두자.”',
        right: '작업 전 지반 지지력 보강·아웃트리거 전개를 확인하고 정차 시 시동 정지·고임목을 체결한다.',
        note: '지반 침하·경사지 밀림은 대형 건설기계 전도 및 협착 중대재해로 직결됩니다.',
      },
    ],
    worker_slogan: '장비 작업반경 출입 금지! 후진 시 유도자 필수! 사각지대 접근 엄금!',
  },
  {
    id: 'press',
    equipRe: /프레스|절곡|전단/,
    titleRe: /프레스|절곡기|전단기/,
    workTypeRe: /프레스|절곡|전단기/,
    preventive_measures: [
      '광전자식·양수조작식 방호장치 상시 정상 작동 유지 및 임의 해제·우회 엄격 금지',
      '금형 점검·청소·교체 시 주전원 차단(LOTO) 후 안전블록(Safety Block) 반드시 삽입',
      '금형 내부 이물질 제거 시 맨손 진입 절대 금지 및 전용 긴 집게·에어건 사용',
      '풋스위치(발판) 오조작 방지 견고한 덮개 설치 및 양수조작 모드 우선 적용',
    ],
    tbm_checklist: [
      '광전자식·양수조작식 방호장치가 정상 작동하는지 작업 전 시험 확인했는가?',
      '금형 점검·조치용 안전블록이 설비 옆 지정 위치에 비치·사용되고 있는가?',
      '스크랩·이물질 제거용 전용 긴 집게와 수공구가 준비되어 있는가?',
      '풋스위치 오조작 방지 덮개가 파손 없이 견고히 고정되어 있는가?',
      '금형 내 손 진입 절대 금지 원칙을 작업자 전원이 숙지했는가?',
    ],
    ox_comparison: [
      {
        wrong: '“센서가 자주 걸려 작업 속도가 느리니 방호장치를 끄고 작업하자.”',
        right: '방호장치 정상 작동 없이 프레스를 가동하지 않으며 이상 시 즉시 관리자에게 보고한다.',
        note: '방호장치 해제는 프레스 협착·절단 중대재해의 1순위 직접 원인입니다.',
      },
      {
        wrong: '“금형에 낀 조각만 손으로 재빨리 꺼내고 다시 페달을 밟자.”',
        right: '설비 정지·안전블록 삽입 후 반드시 전용 집게 등 수공구로 이물질을 제거한다.',
        note: '슬라이드 하강 속도는 사람의 손 회피 반응속도보다 훨씬 빠릅니다.',
      },
    ],
    worker_slogan: '방호장치 해제 금지! 금형 안엔 손 대신 집게와 안전블록!',
  },
  {
    id: 'conveyor_rotary',
    equipRe: /컨베이어|배합기|혼합기|파쇄기|분쇄기|압축기|선반|절단기(?!구)|회전체/,
    titleRe: /컨베이어|배합기|혼합기|파쇄기|분쇄기|압축기|회전체/,
    workTypeRe: /컨베이어|회전체|파쇄·압축기/,
    preventive_measures: [
      '정비·청소·이물질 제거·점검 전 반드시 설비 운전 정지 및 주전원 차단·LOTO 잠금 부착',
      '회전축·벨트·물림점 덮개·울 및 덮개 개방 시 자동정지 연동장치(인터록) 정상 유지',
      '비상정지 스위치(풀코드 등) 위치·작동 확인 및 설비 가동 중 신체 접근·손 진입 엄금',
      '회전체 말림 위험 면장갑·느슨한 작업복 착용 금지 및 전용 수공구 사용 철저',
    ],
    tbm_checklist: [
      '정비·청소·이물질 제거 전 설비 정지 및 전원 차단·LOTO(잠금·표지) 절차를 확인했는가?',
      '회전부·물림점 덮개·울 및 연동장치(인터록)가 임의 해제 없이 정상 작동하는가?',
      '비상정지장치(스위치·풀코드) 위치와 정상 작동 상태를 작업 전 점검했는가?',
      '가동 중 설비 내부 진입 금지 및 전용 수공구 사용 원칙을 공유했는가?',
      '회전체 말림 우려 장갑·옷소매 단속 등 복장 상태를 확인했는가?',
    ],
    ox_comparison: [
      {
        wrong: '“설비를 세우면 재가동이 번거로우니 회전·가동 중인 상태로 이물질만 털어내자.”',
        right: '정비·청소·이물질 제거 시 반드시 운전을 정지하고 전원 차단·LOTO를 체결한다.',
        note: '안전보건규칙 제92조·제87조는 정비 시 운전정지 및 분쇄기·혼합기 연동장치를 의무화합니다.',
      },
      {
        wrong: '“점검 덮개를 자주 열어야 하니 인터록 센서를 테이프로 고정해두자.”',
        right: '덮개 연동장치·감응형 방호장치는 절대 무력화하지 않고 정상 작동 상태를 유지한다.',
        note: '연동장치 해제는 타인의 오조작·자동 재가동 시 끼임 사망으로 직결됩니다.',
      },
    ],
    worker_slogan: '정비·청소 전 무조건 운전정지! 전원 차단·LOTO 확인 후 진입!',
  },
  {
    id: 'excavation_shoring',
    equipRe: /굴착\s*사면|가시설|흙막이|거푸집|동바리|석축|옹벽/,
    titleRe: /토사가\s*무너|굴착면|터파기|석축이\s*무너|거푸집|동바리|(?:토사|사면|지반|흙막이|거푸집|동바리|옹벽|석축|굴착면).*붕괴/,
    workTypeRe: /굴착·가시설/,
    preventive_measures: [
      '굴착 깊이 1.5m 이상 시 지질에 맞는 굴착면 기울기 준수 또는 흙막이 지보공 우선 설치',
      '작업 시작 전 및 우천·해빙 후 굴착면 균열·용수·지반 이완 상태 관리감독자 사전 점검',
      '굴착면 상부 가장자리 토사·장비·중량물 적재 금지 및 가시설 부재 임의 해체 엄금',
      '거푸집·동바리 조립도 준수·수평연결재 고정 및 콘크리트 타설 시 편심하중 방지',
    ],
    tbm_checklist: [
      '굴착면 기울기 확보 또는 흙막이 지보공·버팀대 설치 상태를 확인했는가?',
      '작업 전 굴착 사면의 균열·누수·토사 흘러내림 등 붕괴 징후를 점검했는가?',
      '굴착면 상부 가장자리에 굴착 토사·자재·장비가 근접 적재되지 않았는가?',
      '거푸집·동바리 수직도·수평연결재 고정 및 임의 해체 금지 원칙을 확인했는가?',
      '지반 이상·붕괴 징후 발견 시 즉시 대피 경로와 작업중지 신호를 공유했는가?',
    ],
    ox_comparison: [
      {
        wrong: '“터파기 구간이 깊지 않고 금방 관로만 확인하고 나올 거니 지보공 없이 들어가자.”',
        right: '깊이 1.5m 이상 굴착 시 기울기 확보 또는 간이 흙막이 설치 후에만 작업자가 진입한다.',
        note: '수직 굴착면 토사는 예고 없이 한순간에 무너져 매몰·질식 사망을 유발합니다.',
      },
      {
        wrong: '“파낸 흙을 바로 옆 굴착면 가장자리에 쌓아두어야 되메우기가 편하다.”',
        right: '굴착 토사와 중량물은 굴착면 상부에서 충분한 안전거리 밖으로 이격 적재한다.',
        note: '상부 적재 하중은 사면 토압을 급증시켜 붕괴의 직접 원인이 됩니다.',
      },
    ],
    worker_slogan: '기울기·흙막이 확보 전 굴착면 진입 금지! 상부 적재 엄금!',
  },
  {
    id: 'confined_space',
    equipRe: /밀폐공간|저장탱크|맨홀|정화조|집수정|양생|갈탄|오폐수/,
    titleRe: /밀폐공간|질식|산소\s*결핍|유해가스|갈탄|양생|저장탱크\s*내부/,
    workTypeRe: /밀폐공간|화학물질·밀폐탱크/,
    preventive_measures: [
      '밀폐공간(탱크·맨홀·정화조·양생장) 출입 전 지정 측정자가 산소(18~23.5%)·유해가스 농도 측정',
      '작업 전·작업 중 강제 급·배기 환기장치 지속 가동 및 적정공기 유지 상태 실시간 모니터링',
      '유해가스 잔류·환기 곤란 시 공기호흡기·송기마스크 필수 착용(방독마스크 대체 금지)',
      '외부 감시인 상시 배치, 출입 인원 점검 및 이상 발생 시 보호구 없이 단독 구조 진입 엄금',
    ],
    tbm_checklist: [
      '작업 시작 전 지정 측정자가 산소·황화수소·일산화탄소 등 가스 농도를 측정했는가?',
      '급·배기 환기팬이 작업 전부터 종료 시까지 연속 가동되도록 설치되었는가?',
      '공기호흡기·송기마스크 및 구명줄·비상연락장비가 현장 입구에 비치되었는가?',
      '외부 감시인이 배치되어 출입 인원과 내부 작업자 상태를 상시 확인하는가?',
      '내부 쓰러짐 발생 시 호흡보호구 미착용 구조 진입 금지 수칙을 전원 숙지했는가?',
    ],
    ox_comparison: [
      {
        wrong: '“어제도 들어갔던 탱크·맨홀이니 냄새가 안 나면 측정 없이 바로 들어가자.”',
        right: '일시 중단 후 재진입 포함 매 작업 전 산소·유해가스 농도를 반드시 측정·평가한다.',
        note: '일산화탄소·질소·산소결핍은 무색·무취로 단 한 번의 호흡만으로 의식을 잃습니다.',
      },
      {
        wrong: '“동료가 안에서 쓰러졌으니 빨리 맨몸으로 뛰어들어 구해내자.”',
        right: '즉시 119 신고 및 환기를 가동하고 공기호흡기 착용 구조대가 안전하게 구조한다.',
        note: '보호구 없는 2차 구조 진입은 동반 질식 사망으로 이어지는 최악의 패턴입니다.',
      },
    ],
    worker_slogan: '출입 전 농도 측정! 연속 환기! 공기호흡기 없이 구조 진입 금지!',
  },
  {
    id: 'electrical',
    equipRe: /전로|배전반|분전반|변압기|케이블|전기(?!로|톱|자전거)/,
    titleRe: /감전|활선|충전부|배전반|전로|변압기/,
    preventive_measures: [
      '전기설비 점검·보수 전 전원 차단, 개폐기 잠금장치(LOTO)·통전금지 표지판 및 검전기 무전압 확인',
      '충전부 근접 작업 시 절연용 방호구 설치 및 해당 전압 정격 절연장갑·절연화·절연모 착용',
      '단락접지기구 설치로 잔류전하 방전 및 유자격자 외 고압 충전부 접근한계거리 엄수',
      '젖은 손·습윤 장소 전기기계기구 취급 금지 및 누전차단기·접지 상태 작업 전 점검',
    ],
    tbm_checklist: [
      '작업 대상 전로의 전원 차단 및 개폐기 잠금(LOTO)·표지판 부착을 완료했는가?',
      '검전기로 충전 여부를 직접 확인(무전압 확인)하고 잔류전하를 방전했는가?',
      '정격 절연장갑·절연화·절연용 방호구 등 전기 보호구 손상 유무를 점검했는가?',
      '충전전로 인근 접근한계거리 유지 및 작업감시자 배치가 완료되었는가?',
      '이동형 전동기구 외함 접지 및 누전차단기 정상 작동 상태를 확인했는가?',
    ],
    ox_comparison: [
      {
        wrong: '“차단기를 내렸으니 검전기 확인 없이 바로 전선 작업을 시작하자.”',
        right: '차단기 개방·잠금(LOTO) 후 반드시 검전기로 무전압을 직접 확인하고 작업한다.',
        note: '회로 오인·역전압·잔류전하로 인해 차단 후에도 감전 사망사고가 발생합니다.',
      },
      {
        wrong: '“저압 배전반이라 괜찮으니 일반 면장갑을 끼고 단자를 조이자.”',
        right: '전원 차단 원칙을 준수하며 불가피한 충전부 근접 시 정격 절연장갑·절연공구를 사용한다.',
        note: '220V/380V 저압 전로도 습기·땀이 있을 경우 치명적 심실세동 감전을 유발합니다.',
      },
    ],
    worker_slogan: '전원 차단! LOTO 잠금! 검전기 무전압 확인 전 접촉 절대 금지!',
  },
];

const ROAD_PAVING_ROLLER_RE =
  /타이어\s*롤러|진동\s*롤러|로드\s*롤러|도로\s*롤러|도로포장용?\s*롤러|로울러|(?:아스콘|도로|포장|다짐).{0,24}롤러/;

function matchEquipmentPriorityGuide(
  equipment: string,
  title: string,
  _workType: string,
  hazardType: string,
  industry?: IndustryType,
  overview?: string
): EquipmentPriorityGuide | null {
  const eq = (equipment || '').trim();
  const ti = (title || '').trim();
  const hz = (hazardType || '').trim();
  const ov = (overview || '').trim();
  const eqTi = `${eq} ${ti}`;
  const eqTiOv = `${eqTi} ${ov}`;

  // Priority 0: Fire & explosion cases should use dedicated fire/explosion template (T10)
  // rather than being hijacked by mechanical/fall/vehicle guides (e.g. gas-cutter or press oil-vapor explosions),
  // except genuine electrical arc-flash / short-circuit fires.
  if (/화재|폭발/.test(hz)) {
    if (/배전반|분전반|배전실|변압기|전로|누전|합선|단락|전기\s*불꽃|아크/.test(eqTiOv)) {
      const elecGuide = EQUIPMENT_PRIORITY_GUIDES.find((g) => g.id === 'electrical');
      if (elecGuide) return elecGuide;
    }
    return null;
  }

  // Priority 0a: Road-paving roller negative guard (Condition 3) -> ALWAYS construction_machinery, NEVER conveyor_rotary
  const isRoadPavingRoller =
    ROAD_PAVING_ROLLER_RE.test(eqTi) ||
    (industry === '건설현장' && /롤러/.test(eqTi) && !/컨베이어/.test(eqTi));
  if (isRoadPavingRoller) {
    const cmGuide = EQUIPMENT_PRIORITY_GUIDES.find((g) => g.id === 'construction_machinery');
    if (cmGuide) return cmGuide;
  }

  // Priority 0b: Aerial ladder truck / sky truck -> ALWAYS awp, NEVER mobile ladder
  if (AERIAL_LADDER_TRUCK_RE.test(eqTi)) {
    const awpGuide = EQUIPMENT_PRIORITY_GUIDES.find((g) => g.id === 'awp');
    if (awpGuide) return awpGuide;
  }

  // Priority 0c: Vehicle / hydraulic cargo-bed / lift repair disambiguation
  // (Exclude non-repair collisions where another heavy machine like an excavator strikes near a cargo bed)
  const repairGuide = EQUIPMENT_PRIORITY_GUIDES.find((g) => g.id === 'vehicle_hydraulic_repair');
  const hasRepairOrHydraulicCue =
    /수리|정비|유압|안전지주|안전블록|안전지지대|하강|차량공업사|정비소|카센터/.test(eqTiOv);
  if (
    repairGuide &&
    hasRepairOrHydraulicCue &&
    (repairGuide.equipRe.test(eq) ||
      (repairGuide.titleRe && repairGuide.titleRe.test(ti)) ||
      (/차량공업사|정비소|카센터/.test(ov) && /수리|정비|유압|적재함|리프트/.test(eqTiOv)) ||
      (/적재함|덤프|리프트|실린더|유압/.test(eqTi) && /하부\s*(?:수리|정비)|안전지주|안전블록|유압.*하강|적재함.*하강/.test(eqTiOv)))
  ) {
    return repairGuide;
  }

  // Priority 0d: Plain '비계' whose verbatim overview explicitly specifies '이동식 비계'
  if (
    /비계/.test(eqTi) &&
    !/시스템\s*비계|강관\s*비계|외부\s*비계|달비계/.test(eqTi) &&
    /이동식\s*비계|B\/?T\s*비계|B\/?T\s*아시바|말비계/i.test(ov)
  ) {
    const mobileGuide = EQUIPMENT_PRIORITY_GUIDES.find((g) => g.id === 'mobile_scaffold');
    if (mobileGuide) return mobileGuide;
  }

  // Priority 0e: Confined-space structure (e.g. 정화조 피트) where the actual accident is falling off an edge/opening
  if (/떨어짐|추락/.test(hz) && /단부|개구부|피트/.test(eqTi) && !/채광창|지붕|사다리|비계|고소작업대/.test(eqTi)) {
    const edgeGuide = EQUIPMENT_PRIORITY_GUIDES.find((g) => g.id === 'edge_opening');
    if (edgeGuide) return edgeGuide;
  }

  // Priority 1: Exact Equipment (기인물) match
  if (eq) {
    for (let i = 0; i < EQUIPMENT_PRIORITY_GUIDES.length; i++) {
      const g = EQUIPMENT_PRIORITY_GUIDES[i];
      if (g.id === 'vehicle_hydraulic_repair' && !hasRepairOrHydraulicCue) continue;
      if (g.equipRe.test(eq)) {
        if (g.id === 'confined_space' && /떨어짐|추락/.test(hz)) continue;
        return g;
      }
    }
  }

  // Priority 2: Case Title (사고 제목 내 기인물·작업 키워드) match
  if (ti) {
    for (let i = 0; i < EQUIPMENT_PRIORITY_GUIDES.length; i++) {
      const g = EQUIPMENT_PRIORITY_GUIDES[i];
      if (g.id === 'vehicle_hydraulic_repair' && !hasRepairOrHydraulicCue) continue;
      if (g.titleRe && g.titleRe.test(ti)) {
        if (g.id === 'confined_space' && /떨어짐|추락/.test(hz)) continue;
        return g;
      }
    }
  }

  // NOTE: Broad workTypeRe Priority 3 fallback intentionally removed so cases without
  // matching equipment cleanly use purified generic TEMPLATES without equipment contamination.
  return null;
}

type IndustryEquipOverride = {
  preventive_measures: string[];
  tbm_checklist: string[];
  ox_comparison: [OXComparisonPair, OXComparisonPair];
  worker_slogan: string;
};

const INDUSTRY_EQUIP_OVERRIDES: Partial<
  Record<IndustryType, Partial<Record<string, IndustryEquipOverride>>>
> = {
  건설현장: {
    forklift: {
      preventive_measures: [
        '건설현장 비포장·경사 구간 지게차 이동 시 지반 다짐 및 전도 방지 주행경로 확보',
        '건설자재 적재·하역 시 전담 신호수 배치 및 포크·화물 하부 근로자 출입 통제',
        '지게차 운전석 안전벨트 체결, 좌석 이탈 시 포크 하강·시동 정지 및 주차브레이크 체결',
        '적재물 시야 가림 시 후진 주행 및 후방 경광등·경보장치 정상 작동 확인',
      ],
      tbm_checklist: [
        '건설현장 이동 구간 지반 침하·요철·경사 구간 사전 정비 여부를 확인했는가?',
        '지게차 작업반경 내 보행 근로자 출입 통제 및 전담 신호수를 배치했는가?',
        '지게차 안전벨트 착용 및 하차 시 포크 하강·키 제거 원칙을 공유했는가?',
      ],
      ox_comparison: [
        {
          wrong: '“건설현장 자재만 잠깐 옮기니 경사지에서도 지게차 포크를 든 채 이동하자.”',
          right: '자재 적재 상태에서는 포크를 지면 15cm 이내로 낮추고 평탄한 지정 통로로 서행한다.',
          note: '비포장·경사지에서의 포크 상승 주행은 지게차 전도 사망사고의 핵심 원인입니다.',
        },
        {
          wrong: '“신호수 없이 작업자가 지게차 포크 옆에서 자재를 손으로 잡으며 이동하자.”',
          right: '지게차 작업반경 내 근로자 접근을 금지하고 전담 신호수 유도 하에 하역한다.',
          note: '적재물 낙하 및 바퀴 협착으로 치명적 깔림·부딪힘 재해가 발생합니다.',
        },
      ],
      worker_slogan: '현장 지게차! 지반 확인 · 신호수 배치 · 포크 하부 접근 절대 금지!',
    },
    ladder: {
      preventive_measures: [
        '건설현장 고소작업 시 사다리 대신 작업발판·이동식비계·고소작업대 우선 사용',
        '경작업 A형 사다리 불가피 사용 시 3.5m 초과 금지 및 아웃트리거·전도방지장치 설치',
        '개구부·단부 인근 사다리 설치 금지 및 2인 1조 하부 지지·안전모 착용 필수',
        '사다리 최상단 발판 올라서기 및 몸을 과도하게 내미는 작업 금지',
      ],
      tbm_checklist: [
        '사다리 대신 이동식비계·작업발판으로 대체 가능한지 작업 전 검토했는가?',
        'A형 사다리 아웃트리거 전개 및 2인 1조 하부 지지 인원을 배치했는가?',
        '안전모 턱끈 체결 및 2m 이상 구간 안전대 부착설비 체결 여부를 확인했는가?',
      ],
      ox_comparison: [
        {
          wrong: '“건설현장 마감 작업이 급하니 A형 사다리 맨 위 발판에 올라서서 작업하자.”',
          right: '작업발판·이동식비계를 우선 사용하고, 사다리 최상단 발판 디딤을 금지한다.',
          note: '사다리 최상단 작업은 무게중심 이탈로 2m 이하에서도 사망 추락을 유발합니다.',
        },
        {
          wrong: '“바닥에 자재가 조금 있지만 사다리 다리만 맞춰 세우고 혼자 작업하자.”',
          right: '바닥 정리·평탄화 후 아웃트리거를 고정하고 반드시 2인 1조로 하부를 지지한다.',
          note: '건설현장 바닥 단차·자재 위 사다리 설치는 미끄러짐·전도 추락으로 직결됩니다.',
        },
      ],
      worker_slogan: '현장 사다리! 작업발판 우선 · 2인 1조 지지 · 최상단 디딤 금지!',
    },
    crane: {
      preventive_measures: [
        '타워크레인·이동식크레인 양중 작업계획서 작성 및 전담 신호수 지정·표준신호 통일',
        '이동식크레인 아웃트리거 최대 인출 및 지반 침하 방지용 깔판·철판 설치',
        '훅 해지장치·권과방지장치 점검 및 와이어로프·슬링벨트 2줄 걸기·손상 여부 확인',
        '인양물 하부·선회 반경 내 출입금지 구역 설정 및 매달린 자재 하부 통행 금지',
      ],
      tbm_checklist: [
        '크레인 아웃트리거 최대 인출 및 지반 침하 방지 깔판 설치를 확인했는가?',
        '줄걸이 와이어로프·슬링벨트 파손 여부 및 훅 해지장치 정상 작동을 점검했는가?',
        '전담 신호수 배치 및 인양물 하부·선회반경 출입 통제를 완료했는가?',
      ],
      ox_comparison: [
        {
          wrong: '“단단해 보이는 흙바닥이니 깔판 없이 아웃트리거를 반만 펴고 인양하자.”',
          right: '지반 지지력을 확인하고 철판·깔판 위에 아웃트리거를 최대 인출 후 양중한다.',
          note: '지반 침하 및 아웃트리거 불완전 인출은 이동식크레인 전도 사고의 주원인입니다.',
        },
        {
          wrong: '“자재가 천천히 올라가니 인양물 아래로 잠깐 지나가서 작업을 준비하자.”',
          right: '인양물 하부 및 선회 반경 출입을 전면 통제하고 신호수 통제 하에 대기한다.',
          note: '줄걸이 파단·탈락 시 인양물 낙하로 즉사하는 중대재해가 반복됩니다.',
        },
      ],
      worker_slogan: '건설 양중! 깔판·아웃트리거 최대 인출 · 인양물 하부 출입 절대 금지!',
    },
    cargo_vehicle: {
      preventive_measures: [
        '건설현장 덤프트럭·자재 운반차량 후진 시 전담 유도자 배치 및 사각지대 진입 금지',
        '현장 가설도로 제한속도 준수, 경사지 주차 시 고임목 설치 및 주차브레이크 체결',
        '화물 적재함 상부 작업 시 추락방지대·안전대 체결 및 승하강 전용 사다리 사용',
        '적재물 하역 전 결속 로프·체결 상태 확인 및 자재 무너짐 위험 구역 대기 금지',
      ],
      tbm_checklist: [
        '덤프·화물차 후진 구간 유도자 배치 및 후방 경보음 정상 작동을 확인했는가?',
        '경사지·하역장 정차 시 시동 정지, 주차브레이크 및 바퀴 고임목을 설치했는가?',
        '적재함 상부 작업 시 전용 승하강 사다리 및 추락방호조치를 확보했는가?',
      ],
      ox_comparison: [
        {
          wrong: '“현장 안이라 차가 느리게 후진하니 유도자 없이 뒤에서 자재를 정리하자.”',
          right: '차량 후진 시 전담 유도자를 배치하고 운전자의 시야 밖 사각지대 출입을 금지한다.',
          note: '덤프트럭·화물차 후방 사각지대 협착·부딪힘은 건설현장 다발 사망유형입니다.',
        },
        {
          wrong: '“적재함 높이가 얼마 안 되니 타이어를 밟고 올라가 결속줄을 풀자.”',
          right: '전용 승하강 사다리를 사용하고 자재 무너짐 방향에서 벗어나 결속을 해제한다.',
          note: '타이어 발판 미끄러짐 추락과 결속 해제 시 자재 낙하 깔림이 빈발합니다.',
        },
      ],
      worker_slogan: '현장 차량! 후진 유도자 필수 · 고임목 체결 · 적재함 추락·낙하 주의!',
    },
    awp: {
      preventive_measures: [
        '건설현장 고소작업대(스카이차·시저리프트) 지반 평탄화·경사도 확인 및 아웃트리거 완전 고정',
        '작업대 탑승 시 안전모·안전대 착용 및 작업대 지정 고리에 안전대 고리 체결',
        '상부 보·슬래브·배관 끼임 예방을 위한 과상승방지장치 설치 및 감시자 배치',
        '작업대 상승 상태에서 이동 금지 및 안전난간 밟고 올라서기·임의 해체 금지',
      ],
      tbm_checklist: [
        '고소작업대 설치 지반 침하·경사 여부 및 아웃트리거 고정을 확인했는가?',
        '과상승방지장치 작동 상태와 상부 구조물 끼임 위험 구간을 점검했는가?',
        '탑승자 안전대 고리를 작업대 내부 지정 고리에 체결했는가?',
      ],
      ox_comparison: [
        {
          wrong: '“천장 배관에 손이 살짝 안 닿으니 작업대 난간을 밟고 올라서서 작업하자.”',
          right: '작업대 바닥에만 서서 안전대를 체결하고 필요 시 작업대 위치를 재조정한다.',
          note: '안전난간 밟고 작업 중 중심 상실 추락 및 상부 구조물 끼임 사망이 다발합니다.',
        },
        {
          wrong: '“과상승방지봉이 걸리적거리니 떼어내고 천장 가까이 바짝 올려 작업하자.”',
          right: '과상승방지장치를 정상 장착하고 상부 구조물과의 이격거리를 상시 감시한다.',
          note: '과상승방지장치 해제는 제어반 오조작 시 작업자 압사 사고로 직결됩니다.',
        },
      ],
      worker_slogan: '현장 고소작업대! 과상승방지장치 필수 · 난간 밟기 금지 · 안전대 체결!',
    },
  },
  제조업: {
    forklift: {
      preventive_measures: [
        '공장 내 지게차 주행 통로와 근로자 보행 통로 물리적 분리 및 바닥 구획선 표시',
        '공장 내 제한속도(10km/h 이하) 준수, 교차로·출입구 일시정지 및 경광등·블루스팟 점등',
        '화물 적재 후 포크 지면 15cm 이내 유지, 시야 차단 시 후진 주행 및 유도자 배치',
        '운전석 이탈 시 포크 완전 하강, 주차브레이크 체결 및 시동 키 분리(무단 운행 방지)',
      ],
      tbm_checklist: [
        '공장 내 보행자 통로와 지게차 주행 통로 구분 및 교차로 일시정지를 준수하는가?',
        '지게차 경광등·후진 경보음·제동장치·안전벨트 이상 유무를 점검했는가?',
        '지게차 하차 시 포크 하강·시동 정지·키 제거 원칙을 철저히 지키는가?',
      ],
      ox_comparison: [
        {
          wrong: '“공장 안이 익숙하니 시야가 가리는 대형 팔레트도 전진으로 천천히 몰고 가자.”',
          right: '전방 시야가 가리면 반드시 후진 주행하거나 전담 유도자의 신호를 받아 운행한다.',
          note: '공장 통로·코너 사각지대 보행자 충돌은 제조업 지게차 사망사고 1위 원인입니다.',
        },
        {
          wrong: '“잠시 서류만 확인하고 올 테니 시동을 켜둔 채 운전석에서 잠깐 내리자.”',
          right: '운전석 이탈 시 포크를 바닥에 내리고 시동 정지·주차브레이크·키 분리를 완료한다.',
          note: '시동 유지 상태 이탈 시 지게차 밀림·오조작으로 운전자 본인 협착이 발생합니다.',
        },
      ],
      worker_slogan: '공장 지게차! 보행통로 분리 · 10km/h 서행 · 하차 시 포크 하강·시동 OFF!',
    },
    ladder: {
      preventive_measures: [
        '공장 설비 점검·보수 시 사다리 대신 전용 점검발판·이동식 작업대 우선 사용',
        '설비 상부 사다리 접근 전 해당 설비 전원 차단 및 LOTO(잠금장치·표지판) 부착',
        '불가피한 A형 사다리 경작업 시 평탄 바닥 설치, 아웃트리거 고정 및 2인 1조 하부 지지',
        '기름·분진으로 미끄러운 공장 바닥 사전 청소 및 절연 안전화·안전모 착용',
      ],
      tbm_checklist: [
        '공장 바닥 유분·물기 제거 및 사다리 미끄럼방지 고무패드 상태를 확인했는가?',
        '인근 가동 설비 전원 차단(LOTO) 및 2인 1조 사다리 하부 지지를 확보했는가?',
        '사다리 최상단 디딤 금지 및 안전모 턱끈 체결 여부를 확인했는가?',
      ],
      ox_comparison: [
        {
          wrong: '“공장 설비 센서만 잠깐 닦으면 되니 설비 가동 중 사다리를 기대고 올라가자.”',
          right: '설비 운전을 정지하고 LOTO 잠금 후 전용 점검발판 또는 2인 1조로 점검한다.',
          note: '가동 설비 접촉·충격으로 사다리가 전도되면 추락과 끼임 복합 재해가 발생합니다.',
        },
        {
          wrong: '“바닥에 절삭유가 조금 묻어 있지만 사다리를 조심해서 밟으면 괜찮다.”',
          right: '바닥 유분·이물질을 완전히 제거하고 미끄럼방지 패드·아웃트리거를 고정한다.',
          note: '공장 바닥 유분 위 사다리 미끄러짐은 순식간에 두부 강타 추락으로 이어집니다.',
        },
      ],
      worker_slogan: '공장 설비 점검! LOTO 차단 우선 · 바닥 유분 제거 · 2인 1조 안전지지!',
    },
    crane: {
      preventive_measures: [
        '천장크레인·호이스트 작업 전 과부하방지장치·권과방지장치·훅 해지장치 정상 작동 점검',
        '정격하중 초과 인양 금지, 줄걸이 와이어로프·슬링벨트 손상 점검 및 달기 각도 60° 이내 준수',
        '인양물 이동 시 경보음 작동, 하부 통행금지 구역 확보 및 손으로 직접 인양물 지지 금지(보조 로프 사용)',
        '크레인 점검·수리 시 주전원 차단(LOTO) 및 인접 크레인 충돌방지 스토퍼 설치',
      ],
      tbm_checklist: [
        '천장크레인 훅 해지장치·권과방지장치 및 리모컨 비상정지 버튼을 점검했는가?',
        '줄걸이 와이어로프·샤클 손상 여부 및 인양 각도(60° 이내)를 확인했는가?',
        '인양물 이동 경로 하부 작업자 대피 및 유도용 보조 로프 사용을 준비했는가?',
      ],
      ox_comparison: [
        {
          wrong: '“중량물이 흔들리지 않게 인양물 바로 옆에서 손으로 직접 잡아 균형을 맞추자.”',
          right: '인양물 하부·측면 협착 반경에서 벗어나 유도용 보조 로프(태그라인)로 방향을 제어한다.',
          note: '인양물 흔들림·줄걸이 파단 시 주변 설비와 인양물 사이에 끼여 사망합니다.',
        },
        {
          wrong: '“훅 해지장치 스프링이 망가졌지만 급하니 줄걸이를 깊숙이 걸고 바로 들자.”',
          right: '해지장치 파손 시 즉시 작업을 중지하고 교체·수리 후 인양 작업을 재개한다.',
          note: '해지장치 미작동 시 와이어로프가 훅에서 이탈해 중량물 낙하 재해가 발생합니다.',
        },
      ],
      worker_slogan: '천장크레인! 훅 해지장치 확인 · 정격하중 준수 · 인양물 하부 접근 금지!',
    },
    cargo_vehicle: {
      preventive_measures: [
        '공장 출하장·도크 화물차 상하차 시 시동 정지, 주차브레이크 체결 및 바퀴 고임목 설치',
        '상하차 작업 중 차량 불시 출발 방지를 위해 운전석 시동 키를 작업책임자 또는 도크 보관함에 보관',
        '코일·철판·팔레트 등 중량 화물 결속·해체 시 화물 낙하 방향 측면 대피 및 구름방지 쐐기 설치',
        '출하장 차량 후진 시 유도자 배치 및 도크와 차량 사이 근로자 진입 절대 금지',
      ],
      tbm_checklist: [
        '출하장 정차 화물차 시동 정지·주차브레이크·바퀴 고임목 설치를 확인했는가?',
        '중량물 결속 해체 전 적재물 쏠림·구름방지 쐐기 상태를 점검했는가?',
        '차량 후진 및 도크 접안 시 근로자 사각지대 진입 통제를 완료했는가?',
      ],
      ox_comparison: [
        {
          wrong: '“출하장에서 금방 싣고 나갈 거니 시동을 켠 채 고임목 없이 상하차하자.”',
          right: '시동 정지·주차브레이크·바퀴 고임목 체결 및 키 보관 후 상하차를 진행한다.',
          note: '상하차 중 차량 밀림·오출발은 도크 추락 및 차량 사이 끼임 사망을 유발합니다.',
        },
        {
          wrong: '“적재함 결속 벨트를 풀면 알아서 서 있겠지 하고 화물 바로 아래에서 벨트를 풀자.”',
          right: '결속 해체 전 적재물 기울어짐을 확인하고 낙하 반경 밖 안전한 위치에서 작업한다.',
          note: '운송 중 이동한 철판·코일·자재가 결속 해제 순간 쏟아져 깔림 재해가 빈발합니다.',
        },
      ],
      worker_slogan: '공장 출하장! 시동 OFF·고임목 필수 · 결속 해체 시 낙하 반경 이탈!',
    },
    awp: {
      preventive_measures: [
        '공장 천장 배관·조명·설비 보수 시 인접 천장크레인 주전원 차단(LOTO) 및 충돌방지 조치',
        '고소작업대 과상승방지장치 정상 장착 확인 및 상부 트러스·배관 끼임 감시자 배치',
        '공장 바닥 평탄 확인, 바퀴 스토퍼 고정 및 작업대 탑승 중 안전대 고리 지정 위치 체결',
        '작업대 상승 상태 이동 금지 및 정격 적재하중(인원·공구 포함) 초과 금지',
      ],
      tbm_checklist: [
        '작업 구간 상부 천장크레인 주전원 차단(LOTO) 및 운행 중지 표지판을 부착했는가?',
        '고소작업대 과상승방지장치 작동 및 비상하강밸브 위치를 확인했는가?',
        '안전모·안전대 착용 및 작업대 내부 지정 고리 체결을 완료했는가?',
      ],
      ox_comparison: [
        {
          wrong: '“천장크레인이 반대편에 있으니 전원 차단 없이 고소작업대를 올려 보수하자.”',
          right: '천장크레인 주전원을 LOTO 차단하고 스토퍼를 설치한 뒤 고소작업대를 상승시킨다.',
          note: '가동 중인 천장크레인이 고소작업대와 충돌해 전도·추락하는 중대재해가 발생합니다.',
        },
        {
          wrong: '“조금만 옆으로 옮기면 되니 작업대를 올린 채로 주행 레버를 조작해 이동하자.”',
          right: '반드시 작업대를 완전히 하강시킨 뒤 바닥 장애물을 확인하고 이동한다.',
          note: '상승 상태 이동 시 바닥 단차·트렌치 걸림으로 작업대가 전도됩니다.',
        },
      ],
      worker_slogan: '공장 고소보수! 천장크레인 LOTO 선행 · 과상승방지장치 · 상승 이동 금지!',
    },
  },
  서비스업: {
    forklift: {
      preventive_measures: [
        '물류창고 도크·보관랙 통로 지게차 사각지대 반사경 점검 및 보행자 통로 엄격 분리',
        '도크 레벨러 및 접안 화물차 고임목 고정 확인 후 창고 지게차 진입',
        '창고 랙 적재 시 정격 하중 준수 및 포크 상승 상태 급회전·과속 금지',
        '운전석 이탈 시 포크 하강·주차브레이크 체결·키 제거 및 무자격자 운행 금지',
      ],
      tbm_checklist: [
        '물류창고 교차로 일시정지, 경광등·블루스팟 및 후방 경보음 작동을 확인했는가?',
        '화물차 도크 접안 시 고임목 및 도크 레벨러 고정 상태를 점검했는가?',
        '보관랙 통로 내 피킹 작업자와 지게차 동선 분리 원칙을 공유했는가?',
      ],
      ox_comparison: [
        {
          wrong: '“물류센터 피킹 물량이 밀렸으니 랙 통로에서 보행자 옆을 빠르게 지나가자.”',
          right: '보행자 동선과 지게차 통로를 분리하고 교차로 일시정지·10km/h 이하 서행을 지킨다.',
          note: '물류창고 랙 사각지대 보행자 충돌·끼임은 서비스업 물류 사망사고의 핵심입니다.',
        },
        {
          wrong: '“화물차가 도크에 붙었으니 고임목 확인 없이 바로 지게차로 싣자.”',
          right: '화물차 시동 정지·바퀴 고임목·도크 고정 확인 후 지게차 상하차를 시작한다.',
          note: '상하차 중 화물차 이탈 시 지게차가 도크 아래로 추락하는 중대재해가 발생합니다.',
        },
      ],
      worker_slogan: '물류 지게차! 도크 고임목 확인 · 교차로 일시정지 · 보행자 동선 분리!',
    },
    ladder: {
      preventive_measures: [
        '상가·빌딩 조명·간판·CCTV 보수 시 반드시 분전반 차단기 개방(정전) 후 작업',
        '평탄한 바닥에 A형 사다리 설치, 아웃트리거 전개 및 2인 1조 하부 지지 실시',
        '안전모 턱끈 체결 필수, 2m 이상 고소작업 시 이동식 작업발판 또는 소형 고소작업대 사용',
        '사다리 최상단 발판 디딤 금지 및 출입문·통로 앞 작업 시 통행 차단 표지판 설치',
      ],
      tbm_checklist: [
        '조명·전기설비 보수 전 분전반 전원 차단 및 검전기 무전압 확인을 완료했는가?',
        '사다리 아웃트리거 전개, 바닥 미끄럼 확인 및 2인 1조 하부 지지를 확보했는가?',
        '건물 출입문·통로 개폐 충돌 방지용 안전콘·작업 중 표지판을 설치했는가?',
      ],
      ox_comparison: [
        {
          wrong: '“형광등 하나만 갈면 되니 출입문 앞에 사다리를 세우고 혼자 빠르게 올라가자.”',
          right: '출입문 개폐를 통제하고 전원 차단 후 2인 1조 하부 지지 상태에서 작업한다.',
          note: '출입문 충격이나 감전 놀람으로 사다리에서 추락해 두부 손상 사망이 빈발합니다.',
        },
        {
          wrong: '“실내 건물 관리라 안전모는 불편하니 쓰지 말고 A형 사다리에 올라가자.”',
          right: '실내라도 사다리 작업 시 반드시 안전모 턱끈을 체결하고 최상단 발판을 밟지 않는다.',
          note: '실내 석재·콘크리트 바닥은 1.5~2m 추락에서도 안전모 미착용 시 치명적입니다.',
        },
      ],
      worker_slogan: '시설관리 사다리! 전원 차단 · 출입문 통제 · 안전모·2인 1조 필수!',
    },
    crane: {
      preventive_measures: [
        '항만·물류·야적장 크레인 하역 시 전담 신호수 배치 및 인양 반경 외부인·보행자 통제',
        '훅 해지장치·와이어로프·슬링벨트 손상 여부 사전 점검 및 정격하중 준수',
        '매달린 컨테이너·중량 화물 하부 통행 금지 및 보조 로프(태그라인)로 흔들림 제어',
        '강풍(순간풍속 10m/s 이상 등) 악천후 시 양중 작업 즉시 중지 및 붐 고정',
      ],
      tbm_checklist: [
        '하역 크레인 신호수 배치 및 인양 반경 보행자·차량 진입 통제를 완료했는가?',
        '와이어로프·슬링벨트·훅 해지장치 이상 유무를 작업 전 점검했는가?',
        '화물 하부 접근 금지 및 보조 로프 사용 원칙을 작업자에게 전달했는가?',
      ],
      ox_comparison: [
        {
          wrong: '“하역 시간이 촉박하니 인양 중인 화물 밑에서 다음 팔레트를 미리 정리하자.”',
          right: '인양물이 완전히 바닥에 안착하고 줄걸이가 풀릴 때까지 하부 구역에 진입하지 않는다.',
          note: '슬링 파단·화물 이탈 시 피할 틈 없이 낙하물에 맞아 치명적 사고가 발생합니다.',
        },
        {
          wrong: '“약간 낡은 슬링벨트지만 무게가 가벼우니 한 번만 더 쓰고 교체하자.”',
          right: '마모·절단·변형이 확인된 슬링벨트와 와이어로프는 즉시 폐기하고 정품으로 교체한다.',
          note: '손상된 줄걸이는 정격하중 이하에서도 갑작스럽게 파단됩니다.',
        },
      ],
      worker_slogan: '하역 크레인! 신호수 통제 · 줄걸이 사전점검 · 인양 하부 출입 금지!',
    },
    cargo_vehicle: {
      preventive_measures: [
        '물류센터·항만·도로 화물차 정차 시 시동 정지, 주차브레이크 체결 및 바퀴 고임목 설치',
        '적재함 개폐·덮개 작업 시 안전모 착용, 전용 승하강 발판 사용 및 화물 낙하 반경 이탈',
        '화물차 후진·접안 시 유도자 배치 및 차량과 벽·도크 사이 사각지대 진입 절대 금지',
        '도로변 정차 하역 시 비상등 점등, 안전삼각대·안전콘 설치 및 고시인성 반사조끼 착용',
      ],
      tbm_checklist: [
        '화물차 정차 시 주차브레이크·고임목 설치 및 시동 정지 상태를 확인했는가?',
        '적재함 문·결속 벨트 해제 전 내부 화물 쏠림·낙하 위험을 점검했는가?',
        '후진 유도자 배치 및 도로변 작업 시 반사조끼·안전콘을 설치했는가?',
      ],
      ox_comparison: [
        {
          wrong: '“경사가 거의 없는 물류 마당이니 기어만 넣고 고임목 없이 적재함 뒤로 가자.”',
          right: '평지라도 하차 시 시동 정지·주차브레이크·바퀴 고임목을 반드시 체결한다.',
          note: '미세 경사 차량 밀림으로 벽·도크 사이에 끼이는 사망사고가 반복됩니다.',
        },
        {
          wrong: '“적재함 덮개를 빨리 치려고 적재물 위를 밟고 걸어가며 로프를 묶자.”',
          right: '지상 자동개폐장치 또는 추락방호 설비·안전대를 갖추고 안전 발판에서 작업한다.',
          note: '적재물 위 미끄러짐 추락은 2.5~3.5m 높이에서 바닥으로 직격하는 중대재해입니다.',
        },
      ],
      worker_slogan: '운수·화물차! 고임목 체결 · 후방 사각지대 금지 · 적재함 낙하·추락 주의!',
    },
    awp: {
      preventive_measures: [
        '간판·가로등·수목 정비 고소작업차 작업 시 도로 안전콘·신호수 배치로 통과 차량 방호',
        '아웃트리거 최대 인출 및 아스팔트·맨홀 침하 방지용 받침판 설치',
        '주변 가공배전선(특고압선) 이격거리 확보 및 전력선 근접 시 한전 방호관 설치 요청',
        '탑승자 안전모·안전대 착용 및 작업대 지정 고리 체결, 정격하중 초과 금지',
      ],
      tbm_checklist: [
        '도로변 고소작업차 주변 안전콘·유도등 설치 및 신호수를 배치했는가?',
        '아웃트리거 최대 인출·받침판 설치 및 상부 고압선 이격거리를 확인했는가?',
        '탑승자 안전대 고리 체결 및 붐대 과상승·전도 방지 상태를 점검했는가?',
      ],
      ox_comparison: [
        {
          wrong: '“도로 갓길 간판 수리가 금방 끝나니 안전콘·신호수 없이 작업차를 세우자.”',
          right: '차량 진행 방향 전방에 안전콘·주의 표지판과 유도자를 배치해 추돌을 차단한다.',
          note: '통과 차량이 고소작업차·아웃트리거를 추돌하면 탑승자 추락 사망으로 이어집니다.',
        },
        {
          wrong: '“전선이 조금 가까워 보이지만 안 닿게 조심해서 붐대를 뻗으면 된다.”',
          right: '고압선 이격거리를 확보하고 불가피 시 전력회사 절연 방호관 설치 후 작업한다.',
          note: '고압선은 직접 접촉하지 않아도 근접 섬락(아크)으로 감전 사망할 수 있습니다.',
        },
      ],
      worker_slogan: '도로·외벽 고소작업차! 차량 방호 · 고압선 이격 · 아웃트리거 완전 고정!',
    },
  },
};

const EXTRA_EQUIP_GUIDES: Record<string, EquipmentPriorityGuide> = {
  forestry_agri: {
    id: 'forestry_agri',
    equipRe: /벌목|벌도목|임업|예초기|조경|트랙터|경운기|농기계/,
    preventive_measures: [
      '벌목 작업 시 수고(나무 높이)의 2배 이상 안전거리 확보 및 작업반경 출입 통제',
      '수목 기울기·풍향 확인 후 정확한 수구(노치) 및 추구 절단, 대피로 사전 확보',
      '걸린 나무(안긴 나무) 밑 진입 및 받침목 직접 절단 금지(윈치·장비 활용 제거)',
      '예초기·체인톱 작업 시 안전모·안면보호구·베임방지 보호복·안전화 착용',
    ],
    tbm_checklist: [
      '벌목 대상 수목의 기울기·풍향 및 수고 2배 이상 안전대피로를 확보했는가?',
      '걸린 나무(안긴 나무) 발생 시 하부 접근 금지 원칙을 전원에게 공유했는가?',
      '안전모·안면보호구·베임방지 보호구 등 임업·조경 전용 보호구를 착용했는가?',
    ],
    ox_comparison: [
      {
        wrong: '“걸린 나무가 살짝만 흔들면 떨어질 것 같으니 밑에 들어가 받침 가지를 자르자.”',
        right: '걸린 나무 아래 진입을 절대 금지하고 윈치·견인장비를 사용해 안전거리 밖에서 제거한다.',
        note: '벌도목·걸린 나무 불시 낙하 맞음은 임업 사망사고의 압도적 1위 원인입니다.',
      },
      {
        wrong: '“경사가 완만하니 작업자끼리 가까운 거리에서 동시에 여러 그루를 벌목하자.”',
        right: '벌목 작업자 간 수고의 2배 이상 이격거리를 유지하고 신호 후 순차 벌목한다.',
        note: '인접 벌목 중 수목이 예상 외 방향으로 쓰러져 동료 작업자를 가격할 수 있습니다.',
      },
    ],
    worker_slogan: '임업·벌목! 수고 2배 안전거리 · 대피로 선확보 · 걸린 나무 접근 절대 금지!',
  },
  kitchen_food: {
    id: 'kitchen_food',
    equipRe: /주방|조리|식당|튀김|열탕|육절기|절단기|덤웨이터/,
    preventive_measures: [
      '주방 바닥 물기·기름기 즉시 제거 및 미끄럼방지 안전화 착용으로 전도·화상 예방',
      '열탕·튀김기·압력솥 취급 시 내열장갑·앞치마 착용 및 고온 용기 2인 운반 원칙 준수',
      '육절기·분쇄기·반죽기 청소·이물질 제거 시 전원 차단 및 플러그 분리 후 작업',
      '주방용 소형 화물승강기(덤웨이터) 문 열림 상태 내부 머리·손 진입 절대 금지',
    ],
    tbm_checklist: [
      '조리실 바닥 물기·유분 제거 및 미끄럼방지 안전화 착용 상태를 확인했는가?',
      '육절기·분쇄기 청소 전 전원 차단·플러그 분리 원칙을 준수하는가?',
      '덤웨이터 인터록(문열림 정지장치) 정상 작동 및 내부 진입 금지를 확인했는가?',
    ],
    ox_comparison: [
      {
        wrong: '“분쇄기 안에 재료가 살짝 끼었으니 스위치를 켠 채 숟가락으로 밀어 넣자.”',
        right: '반드시 전원을 끄고 콘센트 플러그를 뽑은 뒤 전용 도구를 사용해 제거한다.',
        note: '가동 중인 식품가공기계 손 끼임·절단은 돌이킬 수 없는 중상해를 유발합니다.',
      },
      {
        wrong: '“덤웨이터 안에 그릇이 걸렸으니 문이 열린 채 머리를 넣어 꺼내자.”',
        right: '비상정지 버튼을 누르고 주전원을 차단한 뒤 외부에서 안전하게 조치한다.',
        note: '덤웨이터 갑작스러운 승강으로 인한 목·머리 협착 사망사고가 반복됩니다.',
      },
    ],
    worker_slogan: '주방·식품 안전! 바닥 물기 제거 · 청소 시 플러그 분리 · 덤웨이터 진입 금지!',
  },
  motorcycle_delivery: {
    id: 'motorcycle_delivery',
    equipRe: /이륜차|오토바이|배달|퀵서비스|라이더/,
    preventive_measures: [
      '배달 이륜차 운행 시 KC 인증 안전모 턱끈 체결 및 보호장구·야간 반사조끼 착용',
      '신호위반·중앙선 침범·차로 사이 끼어들기 금지 및 교차로 우회전 대형차 사각지대 회피',
      '우천·결빙·야간 악천후 시 감속 운행, 횡단보도·맨홀·페인트 노면 급제동 금지',
      '주행 중 스마트폰 콜 수락·내비게이션 조작 절대 금지(완전 정차 후 확인)',
    ],
    tbm_checklist: [
      '이륜차 제동장치·전조등·후미등·타이어 마모 상태를 출발 전 점검했는가?',
      '안전모 턱끈 체결 및 주행 중 스마트폰 조작 금지 원칙을 준수하는가?',
      '교차로 대형 화물차·버스 우회전 사각지대 방어운전 수칙을 확인했는가?',
    ],
    ox_comparison: [
      {
        wrong: '“배달 시간이 촉박하니 주행하면서 스마트폰으로 다음 콜을 수락하자.”',
        right: '반드시 안전한 장소에 완전 정차한 뒤 스마트폰과 배달 경로를 확인한다.',
        note: '주행 중 전방 주시 태만은 교차로 추돌 및 급제동 전도 사망사고의 핵심입니다.',
      },
      {
        wrong: '“우회전하려는 대형 트럭 오른쪽 틈이 넓으니 먼저 빠르게 추월하자.”',
        right: '대형차 우회전 시 내륜차 사각지대를 벗어나 뒤쪽에서 충분히 이격 후 진행한다.',
        note: '대형차 우회전 내륜차 구역 진입은 이륜차 치명적 깔림 사고로 직결됩니다.',
      },
    ],
    worker_slogan: '배달 이륜차! 안전모 턱끈 · 정차 후 스마트폰 확인 · 대형차 사각지대 회피!',
  },
  elevator_lift: {
    id: 'elevator_lift',
    equipRe: /승강기|엘리베이터|건설용\s*리프트|기계식\s*주차|주차설비|화물용\s*리프트|호이스트카/,
    preventive_measures: [
      '승강기·리프트·기계식 주차설비 점검·수리 전 주전원 차단(LOTO) 및 조작반 잠금·표지판 부착',
      '승강로·피트 내부 진입 전 카(운반구) 추락방지 안전지주·안전블록 설치 및 비상정지 스위치 작동 확인',
      '승강로 개구부·층별 승강장 안전난간 및 문열림 인터록(연동장치) 임의 해제 절대 금지',
      '점검 운전 시 2인 1조 배치 및 무전·신호 체계 확보, 카 상부 작업 시 안전대 고리 체결 필수',
    ],
    tbm_checklist: [
      '승강기·리프트·주차설비 주전원 차단(LOTO) 및 조작금지 표지판 부착을 확인했는가?',
      '피트·승강로 하부 진입 전 안전지주·비상정지 스위치 정상 작동을 점검했는가?',
      '승강장 문열림 인터록 및 승강로 개구부 추락방호 조치가 유지되고 있는가?',
    ],
    ox_comparison: [
      {
        wrong: '“기계식 주차설비·승강기 피트에 잠깐 내려가 이물질만 뺄 건데 전원 끄지 말고 빨리 하자.”',
        right: '반드시 주전원을 차단·잠금(LOTO)하고 비상정지 스위치를 누른 뒤 2인 1조로 진입한다.',
        note: '전원 미차단 상태 승강로·주차설비 불시 기동은 치명적 끼임·압사 사망사고의 핵심 원인입니다.',
      },
      {
        wrong: '“리프트 문열림 안전장치가 자꾸 걸리니 스위치를 테이프로 고정해 놓고 자재를 올리자.”',
        right: '인터록(연동장치) 임의 해제를 절대 금지하고, 고장 시 즉시 운행을 중지한 뒤 정비한다.',
        note: '인터록 해제는 개방된 승강로 추락 및 운반구 협착 사고로 직결됩니다.',
      },
    ],
    worker_slogan: '승강기·리프트! 점검 전 주전원 LOTO · 인터록 해제 금지 · 2인 1조 확인!',
  },
  formwork_shoring: {
    id: 'formwork_shoring',
    equipRe: /거푸집|동바리|알폼|갱폼|슬립폼|시스템\s*서포트|철근|콘크리트\s*타설/,
    preventive_measures: [
      '거푸집·동바리 조립도 사전 작성·검토 및 수평연결재·가새·전용 철물(핀·클램프) 규격 체결 철저',
      '콘크리트 타설 시 편심·집중하중 방지(분산 타설) 및 하부 동바리 변형·침하 감시자 상시 배치',
      '갱폼·거푸집 인양·해체 전 볼트·앵커 체결 상태 확인 및 인양 고리 결속 전 선해체 절대 금지',
      '콘크리트 설계기준강도 확보 전 동바리·거푸집 조기 해체 금지 및 하부 출입통제 구역 설정',
    ],
    tbm_checklist: [
      '거푸집·동바리 조립도대로 수평연결재·가새·깔판·전용 핀이 빠짐없이 체결되었는가?',
      '갱폼 인양·해체 시 인양 와이어 결속 완료 후 앵커볼트를 해체하는 절차를 준수하는가?',
      '타설·해체 구역 하부 출입금지 표지 및 안전감시자가 배치되었는가?',
    ],
    ox_comparison: [
      {
        wrong: '“갱폼 해체 시간을 줄이기 위해 크레인 줄걸이 전에 아래쪽 앵커볼트를 미리 풀어 두자.”',
        right: '반드시 크레인 인양 줄걸이 결속과 인장 상태를 확인한 뒤에만 앵커볼트를 해체한다.',
        note: '인양 결속 전 앵커볼트 선해체는 갱폼 낙하 및 작업자 동반 추락 사망사고의 대표 원인입니다.',
      },
      {
        wrong: '“콘크리트 타설이 급하니 한곳에 몰아 붓고 동바리 수평연결재는 일부 생략하자.”',
        right: '조립도 기준 수평연결재·가새를 전수 체결하고 편심하중 없이 분산 타설한다.',
        note: '동바리 수평연결재 누락과 집중 타설은 슬래브·거푸집 연쇄 붕괴로 이어집니다.',
      },
    ],
    worker_slogan: '거푸집·동바리! 조립도 준수 · 결속 전 선해체 금지 · 분산타설·조기해체 금지!',
  },
  waste_crusher: {
    id: 'waste_crusher',
    equipRe: /파쇄기|분쇄기|압축기|선별기|압축진개|진개차|폐기물\s*수거|재활용/,
    preventive_measures: [
      '폐기물 파쇄기·압축기·선별기 이물질 제거·걸림 해소 전 반드시 주전원 차단 및 LOTO 잠금 체결',
      '파쇄기·압축기 투입구 덮개·안전울·연동장치(인터록) 정상 작동 유지 및 투입구 상부 진입 금지',
      '압축진개차(청소차) 적재함 덮개(테일게이트) 하부 작업 시 안전지주·안전블록 이중 설치 필수',
      '폐기물 수거·상하차 구역 차량 후진 시 유도자(신호수) 배치 및 차량 적재함 상부 탑승 금지',
    ],
    tbm_checklist: [
      '파쇄기·압축기 이물질 제거 전 주전원 차단·LOTO 잠금 및 완전 정지를 확인했는가?',
      '투입구 방호울·덮개 인터록이 정상 작동하며 투입구 상부 발판 접근을 통제하는가?',
      '진개차 덮개 점검·청소 시 안전지주 설치 및 수거차량 후진 유도자를 배치했는가?',
    ],
    ox_comparison: [
      {
        wrong: '“파쇄기 투입구에 폐기물이 살짝 걸렸으니 가동 상태에서 발이나 막대로 밀어 넣자.”',
        right: '반드시 설비 주전원을 차단·잠금(LOTO)하고 완전 정지 확인 후 전용 도구로 제거한다.',
        note: '가동 중 파쇄기·압축기 투입구 접근은 빨려 들어감·치명적 협착 사망사고로 직결됩니다.',
      },
      {
        wrong: '“진개차 뒷덮개가 유압으로 열려 있으니 안전지주 없이 바로 아래 들어가 청소하자.”',
        right: '반드시 안전지주·안전블록을 체결해 덮개 불시 하강을 물리적으로 차단한 뒤 작업한다.',
        note: '유압 호스 파손이나 오조작 시 수백 kg 적재함 덮개가 즉시 낙하해 협착 사망을 유발합니다.',
      },
    ],
    worker_slogan: '폐기물 설비! 이물질 제거 전 LOTO 정지 · 투입구 진입 금지 · 진개차 안전지주 필수!',
  },
  steel_structure: {
    id: 'steel_structure',
    equipRe: /철골|H형강|H빔|트러스|강구조|거더|데크플레이트|보\s*상부/,
    preventive_measures: [
      '철골 건립 전 지상에 안전대 부착설비(주강선 구명줄)·수직승강로 사전 설치 후 인양 원칙 준수',
      '철골 보·트러스·데크플레이트 상부 이동 시 2줄걸이 안전대 상시 체결 및 보 위 도보 이동 금지',
      '철골 작업 하부 추락방호망 설치 및 낙하물 위험구역 출입통제선·신호수 배치 철저',
      '강풍(풍속 10m/s 이상)·강우·결빙 시 철골 인양·고소 조립 작업 즉시 중지 및 가볼트 체결 기준 준수',
    ],
    tbm_checklist: [
      '철골 부재 인양 전 지상에서 구명줄(주강선)과 안전대 부착설비를 선설치했는가?',
      '철골 상부 작업자 전원 2줄걸이 안전대 착용 및 상시 고리 체결 원칙을 준수하는가?',
      '철골 하부 추락방호망 설치 및 볼트·공구 낙하방지 조치와 출입통제를 확인했는가?',
    ],
    ox_comparison: [
      {
        wrong: '“철골 보 위에서 다음 기둥까지 몇 걸음 안 되니 안전고리를 풀고 빠르게 걸어가자.”',
        right: '2줄걸이 안전대를 주강선(구명줄)에 교대 체결하며 이동하고, 가능하면 고소작업대를 활용한다.',
        note: '철골 보 상부 안전고리 미체결 이동은 건설업 고소 추락 사망사고의 핵심 원인입니다.',
      },
      {
        wrong: '“철골을 먼저 세워 놓고 나중에 올라가서 구명줄과 추락방호망을 설치하자.”',
        right: '인양 전 지상에서 구명줄을 선설치하고, 하부 추락방호망을 확보한 뒤 고소 조립한다.',
        note: '지상 선설치 원칙을 어기면 무방호 상태에서 고소 작업이 불가피해집니다.',
      },
    ],
    worker_slogan: '철골 고소작업! 지상 구명줄 선설치 · 2줄걸이 상시 체결 · 하부 방호망 확보!',
  },
  hot_work_fire: {
    id: 'hot_work_fire',
    equipRe: /용접|용단|가스토치|화기|가열로|연료통|드럼통|유증기|인화성|신너|시너|방수/,
    preventive_measures: [
      '화기·용접·용단 작업 전 화기작업허가서 승인 및 주변 반경 11m 이내 가연물·인화성 물질 완전 격리',
      '인화성 액체·유증기 잔류 우려 탱크·드럼통·배관은 내부 세척·불활성가스 치환·가스농도 측정 후 작업',
      '용접 불티 비산방지포(방염포) 설치, 소화기 비치 및 화재감시자 지정 배치(작업 종료 후 잔불 감시)',
      '도장·우레탄 방수 등 유기용제 취급 구역과 용접·그라인더 화기 작업의 동시·혼재 작업 절대 금지',
    ],
    tbm_checklist: [
      '화기작업허가서 발급 및 주변 11m 이내 가연물 격리·불티 비산방지포 설치를 확인했는가?',
      '드럼통·탱크·배관 절단 전 잔류 유증기·가연성 가스 농도 측정 및 세척·환기를 완료했는가?',
      '소화기 현장 비치, 화재감시자 배치 및 도장·방수 작업과의 혼재 차단을 확인했는가?',
    ],
    ox_comparison: [
      {
        wrong: '“빈 드럼통·폐탱크이니 겉이 말라 있어 바로 산소절단기·그라인더로 잘라도 괜찮다.”',
        right: '잔류 유증기 폭발 위험이 극도로 높으므로 세척·수충전·가스농도 측정 완료 전 화기 작업을 금지한다.',
        note: '빈 용기·드럼통 내부 잔류 유증기는 작은 불티 하나로도 치명적 폭발 사고를 일으킵니다.',
      },
      {
        wrong: '“공기를 맞추려면 옆 구역에서 우레탄 방수·도장을 하면서 이쪽에서 용접을 같이 진행하자.”',
        right: '유기용제 도장·방수 작업과 용접·절단 화기 작업은 시간·공간을 완전히 분리해 동시 작업을 금지한다.',
        note: '유증기 체류 구역 내 화기 혼재 작업은 대형 화재·질식·폭발 중대재해의 대표 원인입니다.',
      },
    ],
    worker_slogan: '화기·폭발 예방! 유증기 사전 측정 · 불티 방염포·감시자 배치 · 도장·화기 혼재 금지!',
  },
  overhead_hoist: {
    id: 'overhead_hoist',
    equipRe: /천장\s*크레인|천정\s*크레인|호이스트|겐트리|지브\s*크레인|체인블록|윈치/,
    preventive_measures: [
      '천장크레인·호이스트 작업 전 훅 해지장치·권과방지장치·브레이크 및 무선리모컨 비상정지 정상 작동 점검',
      '중량물 인양 시 정격하중 준수, 2줄 이상 균형 줄걸이(60° 이내) 및 모서리 보호대 설치로 줄걸이 파단 방지',
      '인양물 하부 출입금지 구획 설정, 중량물 직접 손 지지 금지(보조 로프·갈고리 사용) 및 신호수 신호 일원화',
      '주행 레일·크레인 거더 상부 점검·보수 시 주전원 차단(LOTO), 스토퍼·충돌방지장치 작동 및 추락방지대 체결',
    ],
    tbm_checklist: [
      '천장크레인·호이스트 훅 해지장치·권과방지장치·브레이크 이상 유무를 점검했는가?',
      '슬링벨트·와이어로프 손상 여부 확인 및 인양물 무게중심·줄걸이 각도(60° 이내)를 준수했는가?',
      '인양물 하부 출입 통제 및 이동 경로상 끼임·충돌 위험 구역을 사전 확보했는가?',
      '중량물을 손으로 직접 잡지 않고 보조 로프·갈고리로 유도하며 신호 체계를 통일했는가?',
      '레일·설비 보수 시 주전원 차단(LOTO) 및 인접 크레인 충돌방지 조치를 완료했는가?',
    ],
    ox_comparison: [
      {
        wrong: '“잠깐 옮기는 중량물이니 훅 해지장치가 느슨해도 슬링 한 줄로 빠르게 끌어올리자.”',
        right: '훅 해지장치·권과방지장치 정상 확인 후 2줄 이상 균형 줄걸이와 모서리 보호대를 반드시 체결한다.',
        note: '천장크레인·호이스트 중대재해의 상당수는 해지장치 불량·편하중 줄걸이 이탈로 인한 낙하·깔림입니다.',
      },
      {
        wrong: '“인양물이 흔들리니 바로 밑에서 손으로 잡아 중심을 맞추며 내리자.”',
        right: '인양물 하부와 벽체·적재물 사이 협착 위험 구역 출입을 금지하고 보조 로프·갈고리로 유도한다.',
        note: '중량물 하부 접근 및 직접 손 지지는 즉사 수준의 깔림·협착 사고로 직결됩니다.',
      },
    ],
    worker_slogan: '천장크레인·호이스트! 해지장치 확인 · 균형 줄걸이 · 인양물 하부 출입 절대 금지!',
  },
  mixer_machine_tool: {
    id: 'mixer_machine_tool',
    equipRe: /혼합기|배합기|교반기|선반|밀링|연삭기|CNC|머시닝|산업용\s*로봇|둥근톱|절단기|압연|롤러기|원심기/,
    preventive_measures: [
      '혼합기·교반기·공작기계·로봇 정비·청소·이물질 제거 시 주전원 차단 및 잠금·표지(LOTO) 선행 후 작업',
      '회전축·척·날·교반 날개·기어 등 위험부 덮개·울 및 연동형 안전문(인터록) 정상 작동 확인(임의 해제 금지)',
      '선반·드릴·밀링·절단기 운전 중 면장갑 착용 금지 및 회전부·가공물 손 접근 차단(전용 지그·밀대 사용)',
      '산업용 로봇·자동화 설비 작동 반경 내 방호울·안전매트·광전자식 감응장치 설치 및 교시 작업 시 감시인 배치',
    ],
    tbm_checklist: [
      '혼합기·공작기계·로봇 점검·청소·이물질 제거 전 주전원 차단 및 LOTO 체결을 확인했는가?',
      '덮개·안전울·연동형 안전문(인터록) 및 비상정지 스위치의 정상 작동 상태를 점검했는가?',
      '회전체 가공 작업 시 면장갑 미착용·소매 단정 및 전용 지그·집게·밀대 사용을 준수하는가?',
      '로봇·자동화 설비 작동 반경 출입 통제 및 교시·조정 작업 시 외부 감시인을 배치했는가?',
      '칩·파편 비산 대비 보안경·안전모 등 필수 보호구를 올바르게 착용했는가?',
    ],
    ox_comparison: [
      {
        wrong: '“혼합기·선반에 걸린 이물질만 잠깐 꺼내면 되니 안전문 인터록을 풀고 운전 상태로 손을 넣자.”',
        right: '비정형 청소·이물질 제거·점검은 반드시 주전원 차단(LOTO)과 회전 완전 정지 확인 후 실시한다.',
        note: '회전 기계·로봇의 인터록 임의 해제와 운전 중 손 접근은 말림·협착 사망사고의 1순위 원인입니다.',
      },
      {
        wrong: '“선반·드릴 가공 시 손이 베이지 않도록 두꺼운 면장갑을 끼고 작업하자.”',
        right: '회전 공구·척 말림 위험이 큰 가공 작업에서는 면장갑을 착용하지 않고 전용 지그·집게를 사용한다.',
        note: '회전체에 면장갑이 감기면 순식간에 손·팔 전체가 말려들어 중대재해로 이어집니다.',
      },
    ],
    worker_slogan: '회전기계·로봇 안전! 운전정지·LOTO 필수 · 인터록 해제 금지 · 회전체 면장갑 금지!',
  },
};

const EQUIPMENT_PRIORITY_GUIDES_BY_ID = new Map<string, EquipmentPriorityGuide>(
  EQUIPMENT_PRIORITY_GUIDES.map((g) => [g.id, g])
);
const INDUSTRY_CONTEXT_CACHE = new Map<string, EquipmentPriorityGuide>();

function applyIndustryEquipmentContext(
  guide: EquipmentPriorityGuide | null,
  industry: IndustryType
): EquipmentPriorityGuide | null {
  if (!guide) return null;
  const override = INDUSTRY_EQUIP_OVERRIDES[industry]?.[guide.id];
  if (!override) return guide;
  const key = `${industry}|${guide.id}`;
  const cached = INDUSTRY_CONTEXT_CACHE.get(key);
  if (cached) return cached;
  const merged: EquipmentPriorityGuide = {
    ...guide,
    preventive_measures: override.preventive_measures,
    tbm_checklist: override.tbm_checklist,
    ox_comparison: override.ox_comparison,
    worker_slogan: override.worker_slogan,
  };
  INDUSTRY_CONTEXT_CACHE.set(key, merged);
  return merged;
}

/**
 * Single Source of Truth mapper from v4 5-axis taxonomy (`equip_group`, `risk_factor_code`)
 * to canonical Page 1 `EQUIPMENT_PRIORITY_GUIDES` profile (with industry-specific context)
 * so Page 1 and Page 2 never split-brain and identical equipment reflects each industry's reality.
 */
function resolveEquipmentProfileFromTaxonomy(
  equipGroup: string,
  riskFactorCode: string,
  equipment: string,
  title: string,
  overview: string,
  industry: IndustryType
): EquipmentPriorityGuide | null {
  if (riskFactorCode === 'RF_FIRE_EXPLOSION_VAPOR' || equipGroup === 'hot_work_fire') {
    return applyIndustryEquipmentContext(EXTRA_EQUIP_GUIDES.hot_work_fire, industry);
  }
  const byId = (id: string) =>
    applyIndustryEquipmentContext(EQUIPMENT_PRIORITY_GUIDES_BY_ID.get(id) || null, industry);
  if (riskFactorCode === 'RF_ELECTRIC_ARC_SHOCK' || equipGroup === 'electrical') {
    return byId('electrical');
  }
  switch (equipGroup) {
    case 'system_scaffold':
      return /달비계|곤돌라/.test(`${equipment} ${title} ${overview}`)
        ? byId('hanging_scaffold')
        : byId('system_scaffold');
    case 'hanging_scaffold':
      return byId('hanging_scaffold');
    case 'mobile_scaffold':
      return byId('mobile_scaffold');
    case 'ladder':
      return byId('ladder');
    case 'awp':
      return byId('awp');
    case 'roof_skylight':
      return byId('roof_skylight');
    case 'steel_structure':
      return applyIndustryEquipmentContext(EXTRA_EQUIP_GUIDES.steel_structure, industry);
    case 'edge_opening':
      return !riskFactorCode || riskFactorCode.startsWith('RF_FALL_') ? byId('edge_opening') : null;
    case 'vehicle_hydraulic_repair':
      return byId('vehicle_hydraulic_repair');
    case 'crane_rigging':
      return byId('crane');
    case 'overhead_hoist':
      return applyIndustryEquipmentContext(EXTRA_EQUIP_GUIDES.overhead_hoist, industry);
    case 'elevator_lift':
      return applyIndustryEquipmentContext(EXTRA_EQUIP_GUIDES.elevator_lift, industry);
    case 'forklift':
      return byId('forklift');
    case 'cargo_vehicle':
      return byId('cargo_vehicle');
    case 'motorcycle_delivery':
      return EXTRA_EQUIP_GUIDES.motorcycle_delivery;
    case 'forestry_agri':
      return EXTRA_EQUIP_GUIDES.forestry_agri;
    case 'kitchen_food':
      return EXTRA_EQUIP_GUIDES.kitchen_food;
    case 'excavator':
      return byId('excavator');
    case 'construction_machinery':
      return byId('construction_machinery');
    case 'excavation_shoring':
      return byId('excavation_shoring');
    case 'formwork_shoring':
      return applyIndustryEquipmentContext(EXTRA_EQUIP_GUIDES.formwork_shoring, industry);
    case 'press_forming':
      return byId('press');
    case 'waste_crusher':
      return applyIndustryEquipmentContext(EXTRA_EQUIP_GUIDES.waste_crusher, industry);
    case 'conveyor_rotary':
      return byId('conveyor_rotary');
    case 'mixer_machine_tool':
      return applyIndustryEquipmentContext(EXTRA_EQUIP_GUIDES.mixer_machine_tool, industry);
    case 'confined_space':
      return byId('confined_space');
    default:
      return null;
  }
}

const FATALITY_LOC_PRIMARY_RE = /^(.+?소[재개]\s+.{1,45}?(?:에서|내에서))\s*(.+)$/;
const FATALITY_LOC_SECONDARY_RE =
  /^(.+?(?:경|시|군|구)\s+.{1,45}?(?:현장에서|사업장에서|공장에서|창고에서|야적장에서|적재장에서|작업장에서|시에서|군에서|구에서|현장(?=\s*재해자)))\s*(.+)$/;
const FATALITY_VICTIM_PAREN_RE = /\(([^()]*(?:사망|부상|중상|경상)[^()]*)\)/;
const FATALITY_HEIGHT_PAREN_RE = /\((\s*(?:높이[:\s]*)?\d+(?:\.\d+)?\s*m\s*)\)/i;

function buildFatalityTimeline(params: {
  overviewVerbatim: string;
  occurredDate: string;
  region: string;
  title: string;
  equipment: string;
  hazardType: string;
  firstMeasure: string;
}): [TimelineStep, TimelineStep, TimelineStep, TimelineStep] {
  const { overviewVerbatim, occurredDate, region, title, equipment, hazardType, firstMeasure } =
    params;
  const raw = (overviewVerbatim || '').trim();

  // Strip optional trailing KOSHA footnote (*용어설명...) from step text (overview_raw itself stays untouched)
  const withoutFootnote = raw.replace(/\s*\*[^*]+$/, '').trim();

  // Extract victim & optional separate height parentheticals
  const victimMatch = FATALITY_VICTIM_PAREN_RE.exec(withoutFootnote);
  let victimNote = victimMatch ? victimMatch[1].replace(/\s*:\s*/g, ' ').trim() : '';

  let body = withoutFootnote
    .replace(/\s*\([^()]*(?:사망|부상|중상|경상)[^()]*\)\s*/g, ' ')
    .trim();

  if (victimNote && !/높이|\dm/i.test(victimNote)) {
    const heightMatch = FATALITY_HEIGHT_PAREN_RE.exec(body);
    if (heightMatch) {
      const hVal = heightMatch[1].trim();
      victimNote = `${victimNote}, ${/^높이/.test(hVal) ? hVal : `높이 ${hVal}`}`;
      body = body.replace(heightMatch[0], '').trim();
    }
  }

  // Split into [1단계: 발생 일시·장소] and [2단계: 작업·사고 경위]
  let step1Detail = '';
  let step2Detail = '';

  const m1 = FATALITY_LOC_PRIMARY_RE.exec(body);
  if (m1 && m1[2].trim().length >= 6) {
    step1Detail = m1[1].trim().replace(/(?:내에서|에서)$/, '').trim();
    step2Detail = m1[2].trim();
  } else {
    const m2 = FATALITY_LOC_SECONDARY_RE.exec(body);
    if (m2 && m2[2].trim().length >= 6) {
      step1Detail = m2[1].trim().replace(/(?:내에서|에서)$/, '').trim();
      step2Detail = m2[2].trim();
    } else {
      step1Detail =
        [occurredDate, region].filter(Boolean).join(' · ') || '중대재해 발생 현장';
      step2Detail = body || title;
    }
  }

  // Clean trailing punctuation noise in step 2
  step2Detail = step2Detail.replace(/[,.\s]+$/, '').trim();
  if (!step2Detail) step2Detail = title;

  // Compose rich, self-contained [3단계: 피해·위험 결과] — never a dangling "(사망 1명)" alone
  const equipClean = (equipment || '').trim();
  const equipSuffix =
    equipClean && equipClean !== '현장 작업 설비 및 기구'
      ? ` · 기인물: ${equipClean}`
      : '';
  const step3Detail = victimNote
    ? `${hazardType} 중대재해 (${victimNote})${equipSuffix}`
    : `${hazardType} 사망·중대재해 발생${equipSuffix}`;

  return [
    { step: '1단계', label: '발생 일시·장소', detail: step1Detail },
    { step: '2단계', label: '작업·사고 경위', detail: step2Detail },
    { step: '3단계', label: '피해·위험 결과', detail: step3Detail },
    { step: '4단계', label: '골든타임 예방', detail: firstMeasure },
  ];
}

interface PreNormalizedTemplate {
  raw: Record<string, unknown>;
  preventive_measures: string[];
  tbm_checklist: string[];
  root_causes: [string, string];
  ox_comparison: [OXComparisonPair, OXComparisonPair];
  related_work_types: string[];
  worker_slogan: string;
  legal_ref: string;
}

interface LazyHydrationContext {
  entry: Record<string, unknown>;
  preTpl: PreNormalizedTemplate | undefined;
  mDict: string[];
  isV3Format: boolean;
  source: 'builtin' | 'custom';
  sourceType: SourceType;
  industry: IndustryType;
  workType: string;
  hazardType: HazardType;
  title: string;
  equipmentVal: string;
  processVal: string;
  highRiskWorkVal: string;
  hazardFactorVal: string;
  overviewVerbatim: string;
  occurredDateVal: string;
  regionVal: string;
  equipGroupVal: string;
  riskFactorCodeVal: string;
  eqSubGrpVal: string;
  eqPartVal: string;
  taskActionVal: string;
  causeMechanismVal: string;
  mappingTierVal: 'fine' | 'parent_fallback' | 'ambiguous_deferred' | undefined;
  entrySummaryRaw: string[];
}

interface HydratedCaseDetails {
  summary_3lines: [string, string, string];
  timeline: [TimelineStep, TimelineStep, TimelineStep, TimelineStep];
  direct_causes: [string, string, string];
  root_causes: [string, string];
  preventive_measures: string[];
  tbm_checklist: string[];
  ox_comparison: [OXComparisonPair, OXComparisonPair];
  kyt_quiz: AccidentCase['kyt_quiz'];
  worker_slogan: string;
  has_official_measures: boolean;
  matched_profile_id: string | undefined;
  measure_source: 'kosha_sif_official' | 'kosha_sif_matched' | 'equip_standard';
  composite_hazard_key: string | undefined;
  composite_hazard_source: 'explicit_matrix' | 'dynamic_combiner' | undefined;
  fine_measure_applied: boolean;
}

const PLACEHOLDER_MEASURE_RE = /^원인\s*미상$|^미상$|^조사\s*중$|^해당\s*없음$/;

function hydrateCaseDetails(ctx: LazyHydrationContext): HydratedCaseDetails {
  const {
    entry,
    preTpl,
    mDict,
    isV3Format,
    source,
    sourceType,
    industry,
    workType,
    hazardType,
    title,
    equipmentVal,
    processVal,
    highRiskWorkVal,
    hazardFactorVal,
    overviewVerbatim,
    occurredDateVal,
    regionVal,
    equipGroupVal,
    riskFactorCodeVal,
    eqSubGrpVal,
    eqPartVal,
    taskActionVal,
    causeMechanismVal,
    mappingTierVal,
    entrySummaryRaw,
  } = ctx;

  const tpl: Record<string, unknown> = preTpl ? preTpl.raw : {};
  const overviewForTimeline = cleanFactualDisplayText(overviewVerbatim) || overviewVerbatim;

  let summary_3lines: [string, string, string];
  if (entrySummaryRaw.length >= 3) {
    summary_3lines = [
      cleanFactualDisplayText(entrySummaryRaw[0]) || entrySummaryRaw[0],
      cleanFactualDisplayText(entrySummaryRaw[1]) || entrySummaryRaw[1],
      cleanFactualDisplayText(entrySummaryRaw[2]) || `${hazardType} 중대재해 발생`,
    ];
  } else if (sourceType === 'SIF' && overviewVerbatim) {
    summary_3lines = [
      overviewForTimeline,
      highRiskWorkVal || `기인물: ${equipmentVal}`,
      hazardFactorVal || `${hazardType} 사망·중대재해 위험`,
    ];
  } else {
    const fallback3 = splitVerbatimClausesFast(overviewForTimeline, title, workType);
    summary_3lines = [
      cleanFactualDisplayText(entrySummaryRaw[0] || '') || fallback3[0],
      cleanFactualDisplayText(entrySummaryRaw[1] || '') || fallback3[1],
      cleanFactualDisplayText(entrySummaryRaw[2] || '') || fallback3[2],
    ];
  }

  const directRaw = Array.isArray(entry.direct_causes)
    ? pickStringArray(entry.direct_causes, undefined)
    : [];
  const root_causes: [string, string] = Array.isArray(entry.root_causes)
    ? (() => {
        const r = pickStringArray(entry.root_causes, undefined);
        return [r[0] || DEFAULT_ROOT_CAUSES[0], r[1] || DEFAULT_ROOT_CAUSES[1]];
      })()
    : preTpl
      ? preTpl.root_causes
      : DEFAULT_ROOT_CAUSES;

  const eqPriorityGuide = equipGroupVal
    ? resolveEquipmentProfileFromTaxonomy(
        equipGroupVal,
        riskFactorCodeVal,
        equipmentVal,
        title,
        overviewVerbatim,
        industry
      )
    : applyIndustryEquipmentContext(
        matchEquipmentPriorityGuide(
          equipmentVal,
          title,
          workType,
          hazardType,
          industry,
          overviewVerbatim
        ),
        industry
      );

  let preventive_measures: string[];
  let hasOfficialMeasures = false;
  let measureSource: 'kosha_sif_official' | 'kosha_sif_matched' | 'equip_standard' =
    'equip_standard';
  if (isV3Format && Array.isArray(entry.pm) && entry.pm.length > 0) {
    const decodedPm: string[] = [];
    for (let mIdx = 0; mIdx < entry.pm.length; mIdx++) {
      const ref = entry.pm[mIdx];
      const sentence =
        typeof ref === 'number' && ref >= 0 && ref < mDict.length
          ? mDict[ref]
          : String(ref ?? '').trim();
      if (sentence && !PLACEHOLDER_MEASURE_RE.test(sentence)) {
        decodedPm.push(sentence);
      }
    }
    if (decodedPm.length > 0) {
      preventive_measures = decodedPm;
      if (entry.ms === 'M' || (sourceType === 'FATALITY' && entry.ms !== 'O')) {
        measureSource = 'kosha_sif_matched';
        hasOfficialMeasures = false;
      } else {
        measureSource = 'kosha_sif_official';
        hasOfficialMeasures = true;
      }
    } else {
      preventive_measures = eqPriorityGuide
        ? eqPriorityGuide.preventive_measures
        : preTpl
          ? preTpl.preventive_measures
          : DEFAULT_PREVENTIVE_MEASURES;
    }
  } else if (Array.isArray(entry.preventive_measures)) {
    const p = pickStringArray(entry.preventive_measures, undefined);
    if (p.length > 0) {
      preventive_measures = p;
      hasOfficialMeasures = source === 'builtin' && sourceType !== 'FATALITY';
      measureSource = hasOfficialMeasures ? 'kosha_sif_official' : 'equip_standard';
    } else {
      preventive_measures = eqPriorityGuide
        ? eqPriorityGuide.preventive_measures
        : preTpl
          ? preTpl.preventive_measures
          : DEFAULT_PREVENTIVE_MEASURES;
    }
  } else {
    preventive_measures = eqPriorityGuide
      ? eqPriorityGuide.preventive_measures
      : preTpl
        ? preTpl.preventive_measures
        : DEFAULT_PREVENTIVE_MEASURES;
  }

  const baseTbmChecklist: string[] = Array.isArray(entry.tbm_checklist)
    ? (() => {
        const t = pickStringArray(entry.tbm_checklist, undefined);
        return t.length > 0
          ? t
          : eqPriorityGuide
            ? eqPriorityGuide.tbm_checklist
            : preTpl
              ? preTpl.tbm_checklist
              : DEFAULT_TBM_CHECKLIST;
      })()
    : eqPriorityGuide
      ? eqPriorityGuide.tbm_checklist
      : preTpl
        ? preTpl.tbm_checklist
        : DEFAULT_TBM_CHECKLIST;

  const hasCustomTbm = Array.isArray(entry.tbm_checklist) && entry.tbm_checklist.length > 0;
  const hasSifOriginMeasures =
    sourceType === 'SIF' ||
    hasOfficialMeasures ||
    measureSource === 'kosha_sif_official' ||
    measureSource === 'kosha_sif_matched';

  // Decision 3: Sync top 1~3 official KOSHA SIF reduction measures directly into 5-min TBM checklist
  const tbm_checklist: string[] = (() => {
    if (hasCustomTbm || !hasSifOriginMeasures || preventive_measures.length === 0) {
      return baseTbmChecklist;
    }

    const toTbmQuestion = (rawMeasure: string): string => {
      const clean = rawMeasure.replace(/[.。!?\s]+$/, '').trim();
      if (!clean || clean.length < 6 || clean.length > 68) return '';
      if (/(?:금지|제한)$/.test(clean)) return `${clean} 원칙을 작업자 전원에게 주지했는가?`;
      if (/(?:설치|부착|구비|배치|구획)$/.test(clean)) return `${clean} 상태를 작업 전 확인했는가?`;
      if (/(?:착용|체결|지급)$/.test(clean)) return `${clean} 여부를 작업 전 점검했는가?`;
      if (/(?:점검|확인|측정|조사)$/.test(clean)) return `${clean}을(를) 작업 전 완료했는가?`;
      if (/(?:준수|유지|확보|관리)$/.test(clean)) return `${clean} 여부를 사전에 확인했는가?`;
      if (/(?:실시|수행|시행|이행|조치)$/.test(clean)) return `${clean} 준비 및 이행 상태를 확인했는가?`;
      return `${clean} 조치가 작업 전 완료되었는가?`;
    };

    const normCore = (s: string) => s.replace(/[^가-힣a-zA-Z0-9]/g, '').slice(0, 14);
    const synced: string[] = [];
    const seenCores = new Set<string>();

    for (let i = 0; i < Math.min(3, preventive_measures.length); i++) {
      const q = toTbmQuestion(preventive_measures[i]);
      if (!q) continue;
      const core = normCore(preventive_measures[i]);
      if (core && !seenCores.has(core)) {
        seenCores.add(core);
        synced.push(q);
      }
    }

    if (synced.length === 0) {
      return baseTbmChecklist.filter((item) =>
        isContentCompatibleWithHazard(item, hazardType, riskFactorCodeVal)
      );
    }

    const targetCount = Math.min(5, Math.max(4, baseTbmChecklist.length));
    for (const item of baseTbmChecklist) {
      if (synced.length >= targetCount) break;
      if (!isContentCompatibleWithHazard(item, hazardType, riskFactorCodeVal)) continue;
      const itemCore = normCore(item);
      const dup = synced.some((sq) => {
        const sqCore = normCore(sq);
        return (
          sq === item ||
          (sqCore.length >= 6 &&
            itemCore.length >= 6 &&
            (sqCore.includes(itemCore.slice(0, 8)) || itemCore.includes(sqCore.slice(0, 8))))
        );
      });
      if (!dup) synced.push(item);
    }
    return synced;
  })();

  const direct_causes: [string, string, string] =
    directRaw.length >= 3
      ? [directRaw[0], directRaw[1], directRaw[2]]
      : sourceType === 'SIF'
        ? [
            directRaw[0] || hazardFactorVal || overviewVerbatim,
            directRaw[1] ||
              (highRiskWorkVal ? `고위험작업·상황: ${highRiskWorkVal}` : `기인물: ${equipmentVal}`),
            directRaw[2] || (processVal ? `업종·공종 분류: ${processVal}` : `재해유형: ${hazardType}`),
          ]
        : sourceType === 'FATALITY'
          ? [
              directRaw[0] || `[속보 확인] ${title}`,
              directRaw[1] || `기인물(${equipmentVal}) 관련 ${hazardType} 위험 통제 필요`,
              directRaw[2] || '세부 발생원인은 공단·관계기관 조사 결과에 따름',
            ]
          : [
              directRaw[0] || `기인물(${equipmentVal}) 관련 ${hazardType} 방호조치 확인 필요`,
              directRaw[1] || '작업 전 위험요인 사전 점검 및 표준 안전작업절차 준수 필요',
              directRaw[2] || '위험구역 출입 통제 및 작업 특성별 개인보호구 착용 철저',
            ];

  const rawTimeline =
    Array.isArray(entry.timeline) && entry.timeline.length > 0
      ? entry.timeline
      : Array.isArray(tpl.timeline) && tpl.timeline.length > 0
        ? tpl.timeline
        : null;

  let timeline: [TimelineStep, TimelineStep, TimelineStep, TimelineStep];
  if (rawTimeline) {
    const defaultLabels = ['작업 상황', '위험 요인', '사고 발생', '골든타임 예방'];
    const makeStep = (idx: number): TimelineStep => {
      const raw = rawTimeline[idx];
      if (raw && typeof raw === 'object') {
        const obj = raw as Record<string, unknown>;
        return {
          step: String(obj.step || `${idx + 1}단계`).trim(),
          label: String(obj.label || defaultLabels[idx]).trim(),
          detail: String(
            obj.detail || (idx < 3 ? summary_3lines[idx] : preventive_measures[0])
          ).trim(),
        };
      }
      return {
        step: `${idx + 1}단계`,
        label: defaultLabels[idx],
        detail:
          typeof raw === 'string' && raw.trim()
            ? raw.trim()
            : idx < 3
              ? summary_3lines[idx]
              : preventive_measures[0],
      };
    };
    timeline = [makeStep(0), makeStep(1), makeStep(2), makeStep(3)];
  } else if (sourceType === 'SIF') {
    timeline = [
      { step: '1단계', label: '고위험 작업', detail: highRiskWorkVal || workType },
      { step: '2단계', label: '재해유발요인', detail: hazardFactorVal || summary_3lines[1] },
      { step: '3단계', label: '재해 결과', detail: `${hazardType} 사망·중대재해 위험` },
      { step: '4단계', label: '핵심 감소대책', detail: preventive_measures[0] },
    ];
  } else if (sourceType === 'FATALITY') {
    timeline = buildFatalityTimeline({
      overviewVerbatim,
      occurredDate: occurredDateVal,
      region: regionVal,
      title,
      equipment: equipmentVal,
      hazardType,
      firstMeasure: preventive_measures[0],
    });
  } else {
    timeline = [
      { step: '1단계', label: '작업 상황', detail: summary_3lines[0] },
      { step: '2단계', label: '위험 경위', detail: summary_3lines[1] },
      { step: '3단계', label: '재해 발생', detail: summary_3lines[2] },
      { step: '4단계', label: '골든타임 예방', detail: preventive_measures[0] },
    ];
  }

  timeline = [
    { ...timeline[0], detail: cleanFactualDisplayText(timeline[0].detail) || timeline[0].detail },
    { ...timeline[1], detail: cleanFactualDisplayText(timeline[1].detail) || timeline[1].detail },
    {
      ...timeline[2],
      detail: cleanFactualDisplayText(timeline[2].detail) || `${hazardType} 중대재해 발생`,
    },
    { ...timeline[3], detail: cleanFactualDisplayText(timeline[3].detail) || timeline[3].detail },
  ];

  const hasCustomOx = Array.isArray(entry.ox_comparison) && entry.ox_comparison.length > 0;
  const baseOxComparison: [OXComparisonPair, OXComparisonPair] = hasCustomOx
    ? [
        normalizeOxPair((entry.ox_comparison as unknown[])[0]),
        normalizeOxPair(
          (entry.ox_comparison as unknown[])[1] ?? (entry.ox_comparison as unknown[])[0]
        ),
      ]
    : eqPriorityGuide
      ? eqPriorityGuide.ox_comparison
      : preTpl
        ? preTpl.ox_comparison
        : DEFAULT_OX_PAIR;

  const hasCustomKyt = Boolean(entry.kyt_quiz && typeof entry.kyt_quiz === 'object');
  const rawKyt = hasCustomKyt
    ? (entry.kyt_quiz as Record<string, unknown>)
    : tpl.kyt_quiz && typeof tpl.kyt_quiz === 'object'
      ? (tpl.kyt_quiz as Record<string, unknown>)
      : null;

  const rawKytAns =
    rawKyt && Array.isArray(rawKyt.answers)
      ? rawKyt.answers.map((a) => String(a ?? '').trim()).filter(Boolean)
      : [];

  const kytQuestion =
    rawKyt && typeof rawKyt.question === 'string' && rawKyt.question.trim()
      ? rawKyt.question.trim()
      : `“${title}” 유사 작업 시작 전, 반드시 점검해야 할 핵심 안전조치 3가지는?`;

  const kytFallbackPool = [
    ...rawKytAns,
    ...preventive_measures,
    ...(eqPriorityGuide?.preventive_measures ?? []),
    ...(preTpl?.preventive_measures ?? []),
    '작업 전 핵심 방호장치 및 안전시설 설치 상태 확인',
    '위험구역 출입 통제 및 작업지휘자·신호수 배치 확인',
    '작업 특성별 필수 개인보호구 착용 및 체결 상태 점검',
  ];
  const uniqueKytAns: string[] = [];
  const seenKytNorm = new Set<string>();
  for (const cand of kytFallbackPool) {
    const t = String(cand || '').trim();
    if (!t || t === '원인미상' || t.length < 6) continue;
    const nk = t.replace(/[\s·•\-.,()]+/g, '');
    if (seenKytNorm.has(nk)) continue;
    seenKytNorm.add(nk);
    uniqueKytAns.push(t);
    if (uniqueKytAns.length >= 3) break;
  }
  const baseKytQuiz = {
    question: kytQuestion,
    answers: [
      uniqueKytAns[0] || '작업 전 핵심 방호장치 확인',
      uniqueKytAns[1] || '위험구역 출입 통제 및 신호수 배치',
      uniqueKytAns[2] || '필수 개인보호구 착용 점검',
    ] as [string, string, string],
  };

  const compositeHazard =
    !hasCustomOx ||
    !hasCustomKyt ||
    (!hasCustomTbm && (measureSource === 'equip_standard' || tbm_checklist.length < 3))
      ? resolveCompositeHazardContent(
          equipGroupVal || eqPriorityGuide?.id || undefined,
          riskFactorCodeVal || undefined,
          baseOxComparison,
          baseKytQuiz,
          tbm_checklist,
          hazardType
        )
      : null;

  const fineOverride =
    mappingTierVal === 'fine'
      ? resolveFineHazardContent({
          eqGrp: equipGroupVal,
          eqSubGrp: eqSubGrpVal,
          eqPart: eqPartVal,
          taskAction: taskActionVal,
          causeMechanism: causeMechanismVal,
          mappingTier: mappingTierVal,
        })
      : null;

  // CE-4 (Invariant I4b): Guarantee O·X and KYT never leak electrical/confined/fire rules
  // onto incompatible physical accidents while prioritizing hazard-compatible fine overrides.
  const alignedOxKyt =
    !hasCustomOx || !hasCustomKyt
      ? resolveAlignedOxAndKyt({
          candidateOxSources: [
            fineOverride?.ox_comparison,
            compositeHazard?.ox_comparison,
            baseOxComparison,
          ],
          candidateKytSources: [
            fineOverride?.kyt_quiz,
            compositeHazard?.kyt_quiz,
            baseKytQuiz,
          ],
          hazardType,
          rfCat: riskFactorCodeVal || undefined,
          preventiveMeasures: preventive_measures,
          title,
        })
      : null;

  const fineMeasureApplied = Boolean(
    fineOverride && (!hasCustomOx || !hasCustomKyt) && alignedOxKyt?.usedFirstSource
  );

  const ox_comparison: [OXComparisonPair, OXComparisonPair] = hasCustomOx
    ? baseOxComparison
    : alignedOxKyt
      ? alignedOxKyt.ox_comparison
      : baseOxComparison;
  const kyt_quiz = hasCustomKyt
    ? baseKytQuiz
    : alignedOxKyt
      ? alignedOxKyt.kyt_quiz
      : baseKytQuiz;

  // Preserve all official/matched SIF-synced 5-min TBM items while stripping cross-domain padding.
  const finalTbmChecklist: string[] = (() => {
    if (hasCustomTbm) return tbm_checklist;
    const safeCurrent = tbm_checklist.filter((s) =>
      isContentCompatibleWithHazard(s, hazardType, riskFactorCodeVal)
    );
    if (hasSifOriginMeasures && safeCurrent.length >= 3) {
      return safeCurrent;
    }
    const candidates: string[] = [];
    if (hasSifOriginMeasures) {
      candidates.push(...safeCurrent);
    }
    if (fineOverride) {
      candidates.push(...fineOverride.tbm_supplement);
    }
    if (compositeHazard) {
      candidates.push(...compositeHazard.tbm_supplement);
      candidates.push(...compositeHazard.tbm_checklist);
    }
    candidates.push(...safeCurrent);
    if (HAZARD_CANONICAL_TBM[hazardType]) {
      candidates.push(...HAZARD_CANONICAL_TBM[hazardType]);
    }

    const merged: string[] = [];
    const seen = new Set<string>();
    for (const raw of candidates) {
      const s = String(raw || '').trim();
      if (!s || !isContentCompatibleWithHazard(s, hazardType, riskFactorCodeVal)) continue;
      const norm = s.replace(/[\s·•\-.,()?!]+/g, '');
      if (seen.has(norm)) continue;
      seen.add(norm);
      merged.push(s);
      if (merged.length >= 5) break;
    }
    if (merged.length >= 3) return merged;
    const fallbackPool = HAZARD_CANONICAL_TBM[hazardType] || DEFAULT_TBM_CHECKLIST;
    for (const fb of fallbackPool) {
      const norm = fb.replace(/[\s·•\-.,()?!]+/g, '');
      if (!seen.has(norm)) {
        seen.add(norm);
        merged.push(fb);
        if (merged.length >= 3) break;
      }
    }
    return merged.length > 0 ? merged : fallbackPool;
  })();

  const worker_slogan = resolveAlignedWorkerSlogan({
    customSlogan: typeof entry.worker_slogan === 'string' ? entry.worker_slogan : undefined,
    eqPrioritySlogan: eqPriorityGuide?.worker_slogan,
    templateSlogan: preTpl?.worker_slogan,
    rfCat: riskFactorCodeVal || undefined,
    hazardType,
  });

  return {
    summary_3lines,
    timeline,
    direct_causes,
    root_causes,
    preventive_measures,
    tbm_checklist: finalTbmChecklist,
    ox_comparison,
    kyt_quiz,
    worker_slogan,
    has_official_measures: hasOfficialMeasures,
    matched_profile_id: eqPriorityGuide?.id,
    measure_source: measureSource,
    composite_hazard_key: compositeHazard?.composite_hazard_key,
    composite_hazard_source: compositeHazard?.composite_hazard_source,
    fine_measure_applied: fineMeasureApplied,
  };
}

const lazyHydrationCtxMap = new WeakMap<AccidentCase, LazyHydrationContext>();

interface LazyShardMeta {
  mDict: string[];
  isV3Format: boolean;
  source: 'builtin' | 'custom';
}

interface LazyShardBinding {
  meta: LazyShardMeta;
  entry: Record<string, unknown>;
  preTpl: PreNormalizedTemplate | undefined;
  rawProcess: string;
  entrySummaryRaw: string[];
}

const lazyBindingMap = new WeakMap<AccidentCase, LazyShardBinding>();

/**
 * Materializes all lazy derived fields (timeline, measures, TBM, O·X, KYT, slogan, profile)
 * onto `c` as plain own enumerable data properties. Idempotent and O(1) once materialized.
 */
export function materializeCase(c: AccidentCase): AccidentCase {
  const binding = lazyBindingMap.get(c);
  if (binding) {
    lazyBindingMap.delete(c);
    const details = hydrateCaseDetails({
      entry: binding.entry,
      preTpl: binding.preTpl,
      mDict: binding.meta.mDict,
      isV3Format: binding.meta.isV3Format,
      source: binding.meta.source,
      sourceType: c.source_type || 'CASE',
      industry: c.industry,
      workType: c.work_type,
      hazardType: c.hazard_type,
      title: c.title,
      equipmentVal: c.equipment,
      processVal: binding.rawProcess,
      highRiskWorkVal: c.high_risk_work || '',
      hazardFactorVal: c.hazard_factor || '',
      overviewVerbatim: c.overview_raw || '',
      occurredDateVal: c.occurred_date || '',
      regionVal: c.region || '',
      equipGroupVal: c.equip_group || '',
      riskFactorCodeVal: c.risk_factor_code || '',
      eqSubGrpVal: c.eq_sub_grp || '',
      eqPartVal: c.eq_part || '',
      taskActionVal: c.task_action || '',
      causeMechanismVal: c.cause_mechanism || '',
      mappingTierVal: c.mapping_tier,
      entrySummaryRaw: binding.entrySummaryRaw,
    });
    Object.assign(c, details);
    return c;
  }
  const ctx = lazyHydrationCtxMap.get(c);
  if (!ctx) return c;
  lazyHydrationCtxMap.delete(c);
  const details = hydrateCaseDetails(ctx);
  Object.assign(c, details);
  return c;
}

class LazyAccidentCase {
  id!: string;
  source_type?: SourceType;
  facts_locked?: boolean;
  boardno?: string;
  atcflcnt?: number;
  occurred_date?: string;
  sort_ts?: string;
  region?: string;
  industry!: IndustryType;
  process?: string;
  work_type!: string;
  equipment!: string;
  hazard_type!: HazardType;
  season_tag!: string;
  severity!: string;
  title!: string;
  overview_raw?: string;
  high_risk_work?: string;
  hazard_factor?: string;
  sif_meta?: SifMetadata;
  legal_ref!: string;
  related_work_types!: string[];
  source_ref?: string;
  source_image_url?: string | null;
  disclaimer?: string;
  source?: 'builtin' | 'custom';
  has_official_measures?: boolean;
  trade_group?: string;
  sub_process?: string;
  equip_group?: string;
  risk_factor_code?: string;
  legal_group_key?: string;
  measure_source?: 'kosha_sif_official' | 'kosha_sif_matched' | 'equip_standard';
  sif_match_ref?: string;
  sif_match_score?: number;
  orig_classification?: string;
  eq_inferred_from?: string;
  eq_residual_reason?: string;
  eq_sub_grp?: string;
  eq_part?: string;
  sub_process_detail?: string;
  task_action?: string;
  cause_mechanism?: string;
  mapping_tier?: 'fine' | 'parent_fallback' | 'ambiguous_deferred';
  fallback_reason?: string;
}

const LAZY_DETAIL_KEYS: ReadonlyArray<keyof HydratedCaseDetails> = [
  'summary_3lines',
  'timeline',
  'direct_causes',
  'root_causes',
  'preventive_measures',
  'tbm_checklist',
  'ox_comparison',
  'kyt_quiz',
  'worker_slogan',
  'matched_profile_id',
  'composite_hazard_key',
  'composite_hazard_source',
  'fine_measure_applied',
];
for (const propKey of LAZY_DETAIL_KEYS) {
  Object.defineProperty(LazyAccidentCase.prototype, propKey, {
    enumerable: false,
    configurable: true,
    get(this: AccidentCase) {
      materializeCase(this);
      return this[propKey];
    },
    set(this: AccidentCase, value: unknown) {
      Object.defineProperty(this, propKey, {
        value,
        writable: true,
        enumerable: true,
        configurable: true,
      });
    },
  });
}

const EMPTY_STRING_ARR: string[] = [];

/**
 * Hydrates `kosha-shard-v4`, `kosha-shard-v3`, `kosha-shard-v2`, `kosha-lite-v1`, AND
 * standard JSON arrays into normalized AccidentCase records while preserving 100% of
 * Read-Only factual KOSHA fields. Built-in v3/v4 shards use 2-stage lazy detail hydration
 * (monomorphic V8 `LazyAccidentCase` metadata + on-demand `materializeCase`).
 */
export function parseCasesData(
  parsed: unknown,
  source: 'builtin' | 'custom' = 'custom',
  options?: { eager?: boolean }
): { cases: AccidentCase[]; error?: string; isLiteFormat: boolean } {
  const rootObj =
    parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;

  const isV3Format = Boolean(
    rootObj && (rootObj.format === 'kosha-shard-v3' || rootObj.format === 'kosha-shard-v4')
  );
  const isLiteFormat = Boolean(
    rootObj &&
      (isV3Format ||
        rootObj.format === 'kosha-shard-v2' ||
        rootObj.format === 'kosha-lite-v1' ||
        (rootObj.templates && typeof rootObj.templates === 'object' && Array.isArray(rootObj.cases)))
  );

  const sDict: string[] =
    isV3Format && Array.isArray(rootObj?.s_dict) ? (rootObj.s_dict as string[]) : [];
  const fDict: string[] =
    isV3Format && Array.isArray(rootObj?.f_dict) ? (rootObj.f_dict as string[]) : [];
  const mDict: string[] =
    isV3Format && Array.isArray(rootObj?.m_dict) ? (rootObj.m_dict as string[]) : [];
  const imgPrefix: string =
    isV3Format && typeof rootObj?.img_prefix === 'string' && rootObj.img_prefix
      ? rootObj.img_prefix
      : 'https://portal.kosha.or.kr/api/compn24/auth/stdtboard/getImage.do?bbsId=B2025021314108&pstNo=';
  const rootIndustryDefault =
    typeof rootObj?.industry === 'string' && rootObj.industry.trim()
      ? rootObj.industry.trim()
      : '건설현장';

  const lookupDictString = (val: unknown): string => {
    if (typeof val === 'number' && val >= 0 && val < sDict.length) {
      return sDict[val];
    }
    return typeof val === 'string' ? val.trim() : '';
  };

  const lookupFactorString = (val: unknown): string => {
    if (typeof val === 'number' && val >= 0 && val < fDict.length) {
      return fDict[val];
    }
    return typeof val === 'string' ? val.trim() : '';
  };

  const templatesMap: Record<string, Record<string, unknown>> =
    rootObj && rootObj.templates && typeof rootObj.templates === 'object'
      ? (rootObj.templates as Record<string, Record<string, unknown>>)
      : {};

  // Pre-normalize each shared template ONCE instead of per-record (4,000+ times)
  const normalizedTemplates: Record<string, PreNormalizedTemplate> = {};
  for (const [tid, rawTpl] of Object.entries(templatesMap)) {
    if (!rawTpl || typeof rawTpl !== 'object') continue;
    const prev = pickStringArray(rawTpl.preventive_measures, undefined);
    const tbm = pickStringArray(rawTpl.tbm_checklist, undefined);
    const root = pickStringArray(rawTpl.root_causes, undefined);
    const oxRaw = Array.isArray(rawTpl.ox_comparison) ? rawTpl.ox_comparison : [];
    normalizedTemplates[tid] = {
      raw: rawTpl,
      preventive_measures: prev.length > 0 ? prev : DEFAULT_PREVENTIVE_MEASURES,
      tbm_checklist: tbm.length > 0 ? tbm : DEFAULT_TBM_CHECKLIST,
      root_causes: [
        root[0] || DEFAULT_ROOT_CAUSES[0],
        root[1] || DEFAULT_ROOT_CAUSES[1],
      ],
      ox_comparison:
        oxRaw.length > 0
          ? [normalizeOxPair(oxRaw[0]), normalizeOxPair(oxRaw[1] ?? oxRaw[0])]
          : DEFAULT_OX_PAIR,
      related_work_types: pickStringArray(rawTpl.related_work_types, undefined),
      worker_slogan: pickString(
        rawTpl.worker_slogan,
        undefined,
        '안전조치 확인 전 작업 시작 금지! 원칙이 생명을 지킨다!'
      ),
      legal_ref: pickString(
        rawTpl.legal_ref,
        undefined,
        '산업안전보건기준에 관한 규칙 관련 조항 준수'
      ),
    };
  }

  const list: unknown[] = Array.isArray(parsed)
    ? parsed
    : Array.isArray(rootObj?.cases)
      ? (rootObj.cases as unknown[])
      : rootObj
        ? [rootObj]
        : [];

  if (!list.length) {
    return {
      cases: [],
      error: 'JSON 파일에 사고사례 데이터가 비어 있습니다.',
      isLiteFormat,
    };
  }

  const validIndustries = new Set<string>(['건설현장', '제조업', '서비스업']);
  const validSourceTypes = new Set<string>(['FATALITY', 'SIF', 'CASE']);
  const v3SourceMap: Record<string, SourceType> = {
    F: 'FATALITY',
    S: 'SIF',
    C: 'CASE',
  };
  const useLazy = source === 'builtin' && isV3Format && !options?.eager;
  const shardMeta: LazyShardMeta = { mDict, isV3Format, source };
  const normalized: AccidentCase[] = [];

  for (let i = 0; i < list.length; i++) {
    const entry = list[i] as Record<string, unknown>;
    if (!entry || typeof entry !== 'object') continue;

    const tplKeyRaw = entry.t ?? entry.template ?? entry.template_key;
    const preTpl =
      tplKeyRaw !== undefined && tplKeyRaw !== null
        ? normalizedTemplates[String(tplKeyRaw)]
        : undefined;
    const tpl: Record<string, unknown> = preTpl ? preTpl.raw : {};

    const hazardFactorVal = isV3Format
      ? lookupFactorString(entry.hf) || pickString(entry.hazard_factor, undefined, '')
      : pickString(entry.hazard_factor, undefined, '');

    const title = isV3Format
      ? lookupFactorString(entry.ti) || pickString(entry.title, undefined, '') || hazardFactorVal
      : pickString(entry.title, tpl.title, '');
    const workType = isV3Format
      ? lookupDictString(entry.w) || pickString(entry.work_type, tpl.work_type, '')
      : pickString(entry.work_type, tpl.work_type, '');
    if (!title || !workType) continue;

    const rawIndustry = isV3Format
      ? typeof entry.industry === 'string' && entry.industry
        ? entry.industry.trim()
        : rootIndustryDefault
      : pickString(entry.industry, tpl.industry, rootIndustryDefault);
    const industry: IndustryType = validIndustries.has(rawIndustry)
      ? (rawIndustry as IndustryType)
      : '건설현장';

    const rawSrcType = isV3Format
      ? (v3SourceMap[String(entry.st ?? '')] ?? pickString(entry.source_type, undefined, 'CASE'))
      : pickString(entry.source_type, tpl.source_type, 'CASE');
    const sourceType: SourceType = validSourceTypes.has(rawSrcType)
      ? (rawSrcType as SourceType)
      : 'CASE';

    const hazardType: HazardType = isV3Format
      ? lookupDictString(entry.h) || pickString(entry.hazard_type, tpl.hazard_type, '중대재해')
      : pickString(entry.hazard_type, tpl.hazard_type, '중대재해');

    const rawSummarySrc = isV3Format ? (entry.s3 ?? entry.summary_3lines) : entry.summary_3lines;
    const entrySummaryRaw = Array.isArray(rawSummarySrc)
      ? pickStringArray(rawSummarySrc, undefined)
      : EMPTY_STRING_ARR;
    const overviewVerbatim = pickString(
      isV3Format ? (entry.ov ?? entry.overview_raw) : entry.overview_raw,
      undefined,
      entrySummaryRaw.length > 0 ? entrySummaryRaw.join(' ').trim() : ''
    );

    const equipmentVal = isV3Format
      ? lookupDictString(entry.e) || pickString(entry.equipment, tpl.equipment, '현장 작업 설비 및 기구')
      : pickString(entry.equipment, tpl.equipment, '현장 작업 설비 및 기구');
    const processVal = isV3Format
      ? lookupDictString(entry.pr) || pickString(entry.process, undefined, '')
      : pickString(entry.process, undefined, '');
    const highRiskWorkVal = isV3Format
      ? lookupDictString(entry.hw) || pickString(entry.high_risk_work, undefined, '')
      : pickString(entry.high_risk_work, undefined, '');

    const equipGroupVal = isV3Format ? lookupDictString(entry.eg) : '';
    const riskFactorCodeVal = isV3Format ? lookupDictString(entry.rf) : '';
    const eqSubGrpVal = isV3Format ? lookupDictString(entry.esg) : '';
    const eqPartVal = isV3Format ? lookupDictString(entry.ep) : '';
    const subProcessDetailVal = isV3Format ? lookupDictString(entry.spd) : '';
    const taskActionVal = isV3Format ? lookupDictString(entry.ta) : '';
    const causeMechanismVal = isV3Format ? lookupDictString(entry.cm) : '';
    const rawMappingTier = isV3Format ? lookupDictString(entry.mt) : '';
    const mappingTierVal: 'fine' | 'parent_fallback' | 'ambiguous_deferred' | undefined =
      rawMappingTier === 'fine' ||
      rawMappingTier === 'parent_fallback' ||
      rawMappingTier === 'ambiguous_deferred'
        ? rawMappingTier
        : undefined;
    const fallbackReasonVal = isV3Format ? lookupDictString(entry.fr) : '';

    const occurredDateVal = pickString(
      isV3Format ? (entry.od ?? entry.occurred_date) : entry.occurred_date,
      undefined,
      ''
    );
    const regionVal = isV3Format
      ? lookupDictString(entry.rg) || pickString(entry.region, undefined, '')
      : pickString(entry.region, undefined, '');

    // Fast O(1) eager resolution of measure_source & has_official_measures for badges/filters
    let eagerHasOfficialMeasures = false;
    let eagerMeasureSource: 'kosha_sif_official' | 'kosha_sif_matched' | 'equip_standard' =
      'equip_standard';
    if (isV3Format && Array.isArray(entry.pm) && entry.pm.length > 0) {
      let hasValidPm = false;
      for (let mIdx = 0; mIdx < entry.pm.length; mIdx++) {
        const ref = entry.pm[mIdx];
        const sentence =
          typeof ref === 'number' && ref >= 0 && ref < mDict.length
            ? mDict[ref]
            : String(ref ?? '').trim();
        if (sentence && !PLACEHOLDER_MEASURE_RE.test(sentence)) {
          hasValidPm = true;
          break;
        }
      }
      if (hasValidPm) {
        if (entry.ms === 'M' || (sourceType === 'FATALITY' && entry.ms !== 'O')) {
          eagerMeasureSource = 'kosha_sif_matched';
          eagerHasOfficialMeasures = false;
        } else {
          eagerMeasureSource = 'kosha_sif_official';
          eagerHasOfficialMeasures = true;
        }
      }
    }

    const relatedWorkTypes = Array.isArray(entry.related_work_types)
      ? pickStringArray(entry.related_work_types, undefined)
      : preTpl
        ? preTpl.related_work_types
        : EMPTY_STRING_ARR;
    const idVal = String(entry.id || `KOSHA-${i + 1}`);
    const boardnoRaw = isV3Format ? (entry.bn ?? entry.boardno) : entry.boardno;
    const boardnoVal = typeof boardnoRaw === 'string' && boardnoRaw ? boardnoRaw : undefined;
    const atcflcntRaw = isV3Format ? (entry.af ?? entry.atcflcnt) : entry.atcflcnt;

    const defaultSourceRef =
      sourceType === 'SIF'
        ? '한국산업안전보건공단 사망사고 고위험요인(SIF) 아카이브'
        : sourceType === 'FATALITY'
          ? `한국산업안전보건공단 사고사망 속보 (${idVal.replace(/^FATAL-/, '')})`
          : boardnoVal
            ? `한국산업안전보건공단 국내재해사례 (${boardnoVal})`
            : '';

    const defaultDisclaimer =
      sourceType === 'FATALITY'
        ? '※ 위 내용은 신고 및 현재 파악된 내용으로 조사결과에 따라 변경될 수 있습니다.'
        : '';

    const iaToken = isV3Format && typeof entry.ia === 'string' && entry.ia ? entry.ia : '';
    const imgRaw = isV3Format
      ? (entry.img ??
        (iaToken ? `${imgPrefix}${idVal.replace(/^FATAL-/, '')}&bbsAtcflNo=${iaToken}` : undefined) ??
        entry.source_image_url)
      : entry.source_image_url;

    const ptArr = isV3Format && Array.isArray(entry.pt) ? (entry.pt as unknown[]) : null;
    const p1Val = ptArr ? lookupDictString(ptArr[0]) : isV3Format ? lookupDictString(entry.p1) : '';
    const p2Val = ptArr ? lookupDictString(ptArr[1]) : isV3Format ? lookupDictString(entry.p2) : '';
    const p3Val = ptArr ? lookupDictString(ptArr[2]) : isV3Format ? lookupDictString(entry.p3) : '';
    const rebuiltProcessVal =
      processVal ||
      (p1Val || p2Val || p3Val
        ? [p1Val, p2Val, p3Val].filter(Boolean).join(' > ')
        : sourceType === 'FATALITY'
          ? `${industry} · ${workType}`
          : '');
    const subProcessVal =
      (isV3Format ? lookupDictString(entry.sp) : '') || highRiskWorkVal || workType;
    const tradeGroupVal = isV3Format ? lookupDictString(entry.tg) : '';
    const legalGroupKeyVal =
      (isV3Format ? lookupDictString(entry.lg) : '') || (isV3Format && equipGroupVal ? workType : '');
    const eqInferredFromVal = isV3Format
      ? lookupDictString(entry.eif) || pickString(entry.eq_inferred_from, undefined, '')
      : pickString(entry.eq_inferred_from, undefined, '');
    const eqResidualReasonVal = isV3Format
      ? lookupDictString(entry.err) || pickString(entry.eq_residual_reason, undefined, '')
      : pickString(entry.eq_residual_reason, undefined, '');

    const hydratedSifMeta: SifMetadata | undefined =
      entry.sif_meta && typeof entry.sif_meta === 'object'
        ? (entry.sif_meta as SifMetadata)
        : sourceType === 'SIF' && (p1Val || p2Val || p3Val)
          ? {
              sifLclsfNm: p1Val || undefined,
              sifMclsfNm: p2Val || undefined,
              sifSclsfNm: p3Val || undefined,
              orgtNm: equipmentVal || undefined,
              situation: highRiskWorkVal || null,
            }
          : undefined;

    const legalRefVal =
      typeof entry.legal_ref === 'string' && entry.legal_ref.trim()
        ? entry.legal_ref.trim()
        : preTpl
          ? preTpl.legal_ref
          : '산업안전보건기준에 관한 규칙 관련 조항 준수';
    const sortTsVal = pickString(isV3Format ? (entry.ts ?? entry.sort_ts) : entry.sort_ts, undefined, '');
    const seasonTagVal = pickString(isV3Format ? (entry.sn ?? entry.season_tag) : entry.season_tag, undefined, '상시');
    const severityVal = pickString(
      isV3Format ? (entry.sv ?? entry.severity) : entry.severity,
      undefined,
      isV3Format ? '사망' : '중대재해'
    );
    const sourceRefVal = pickString(
      isV3Format ? (entry.sr ?? entry.source_ref) : entry.source_ref,
      undefined,
      defaultSourceRef
    );
    const sourceImageVal =
      typeof imgRaw === 'string' && /^https?:\/\//i.test(imgRaw.trim()) ? imgRaw.trim() : null;
    const disclaimerVal =
      pickString(isV3Format ? (entry.dc ?? entry.disclaimer) : entry.disclaimer, undefined, defaultDisclaimer) ||
      undefined;
    const factsLockedVal =
      entry.facts_locked !== undefined ? Boolean(entry.facts_locked) : source === 'builtin';
    const atcflcntVal = typeof atcflcntRaw === 'number' ? atcflcntRaw : undefined;
    const origClassVal = isV3Format ? lookupDictString(entry.oc) || undefined : undefined;
    const sifMatchRefVal = typeof entry.sr_id === 'string' ? entry.sr_id : undefined;
    const sifMatchScoreVal = typeof entry.sc === 'number' ? entry.sc : undefined;

    if (useLazy) {
      const rec = new LazyAccidentCase();
      rec.id = idVal;
      rec.source_type = sourceType;
      rec.facts_locked = factsLockedVal;
      rec.boardno = boardnoVal;
      rec.atcflcnt = atcflcntVal;
      rec.occurred_date = occurredDateVal;
      rec.sort_ts = sortTsVal;
      rec.region = regionVal;
      rec.industry = industry;
      rec.process = rebuiltProcessVal;
      rec.work_type = workType;
      rec.equipment = equipmentVal;
      rec.hazard_type = hazardType;
      rec.season_tag = seasonTagVal;
      rec.severity = severityVal;
      rec.title = title;
      rec.overview_raw = overviewVerbatim || undefined;
      rec.high_risk_work = highRiskWorkVal || undefined;
      rec.hazard_factor = hazardFactorVal || undefined;
      rec.sif_meta = hydratedSifMeta;
      rec.legal_ref = legalRefVal;
      rec.related_work_types = relatedWorkTypes;
      rec.source_ref = sourceRefVal;
      rec.source_image_url = sourceImageVal;
      rec.disclaimer = disclaimerVal;
      rec.source = source;
      rec.has_official_measures = eagerHasOfficialMeasures;
      rec.trade_group = tradeGroupVal || undefined;
      rec.sub_process = subProcessVal || undefined;
      rec.equip_group = equipGroupVal || undefined;
      rec.risk_factor_code = riskFactorCodeVal || undefined;
      rec.legal_group_key = legalGroupKeyVal || undefined;
      rec.measure_source = eagerMeasureSource;
      rec.sif_match_ref = sifMatchRefVal;
      rec.sif_match_score = sifMatchScoreVal;
      rec.orig_classification = origClassVal;
      rec.eq_inferred_from = eqInferredFromVal || undefined;
      rec.eq_residual_reason = eqResidualReasonVal || undefined;
      rec.eq_sub_grp = eqSubGrpVal || undefined;
      rec.eq_part = eqPartVal || undefined;
      rec.sub_process_detail = subProcessDetailVal || undefined;
      rec.task_action = taskActionVal || undefined;
      rec.cause_mechanism = causeMechanismVal || undefined;
      rec.mapping_tier = mappingTierVal;
      rec.fallback_reason = fallbackReasonVal || undefined;

      const lazyCase = rec as unknown as AccidentCase;
      lazyBindingMap.set(lazyCase, {
        meta: shardMeta,
        entry,
        preTpl,
        rawProcess: processVal,
        entrySummaryRaw,
      });
      normalized.push(lazyCase);
    } else {
      const details = hydrateCaseDetails({
        entry,
        preTpl,
        mDict,
        isV3Format,
        source,
        sourceType,
        industry,
        workType,
        hazardType,
        title,
        equipmentVal,
        processVal,
        highRiskWorkVal,
        hazardFactorVal,
        overviewVerbatim,
        occurredDateVal,
        regionVal,
        equipGroupVal,
        riskFactorCodeVal,
        eqSubGrpVal,
        eqPartVal,
        taskActionVal,
        causeMechanismVal,
        mappingTierVal,
        entrySummaryRaw,
      });
      normalized.push({
        id: idVal,
        source_type: sourceType,
        facts_locked: factsLockedVal,
        boardno: boardnoVal,
        atcflcnt: atcflcntVal,
        occurred_date: occurredDateVal,
        sort_ts: sortTsVal,
        region: regionVal,
        industry,
        process: rebuiltProcessVal,
        work_type: workType,
        equipment: equipmentVal,
        hazard_type: hazardType,
        season_tag: seasonTagVal,
        severity: severityVal,
        title,
        overview_raw: overviewVerbatim || undefined,
        high_risk_work: highRiskWorkVal || undefined,
        hazard_factor: hazardFactorVal || undefined,
        sif_meta: hydratedSifMeta,
        legal_ref: legalRefVal,
        related_work_types: relatedWorkTypes,
        source_ref: sourceRefVal,
        source_image_url: sourceImageVal,
        disclaimer: disclaimerVal,
        source,
        trade_group: tradeGroupVal || undefined,
        sub_process: subProcessVal || undefined,
        equip_group: equipGroupVal || undefined,
        risk_factor_code: riskFactorCodeVal || undefined,
        legal_group_key: legalGroupKeyVal || undefined,
        sif_match_ref: sifMatchRefVal,
        sif_match_score: sifMatchScoreVal,
        orig_classification: origClassVal,
        eq_inferred_from: eqInferredFromVal || undefined,
        eq_residual_reason: eqResidualReasonVal || undefined,
        eq_sub_grp: eqSubGrpVal || undefined,
        eq_part: eqPartVal || undefined,
        sub_process_detail: subProcessDetailVal || undefined,
        task_action: taskActionVal || undefined,
        cause_mechanism: causeMechanismVal || undefined,
        mapping_tier: mappingTierVal,
        fallback_reason: fallbackReasonVal || undefined,
        ...details,
      });
    }
  }

  if (normalized.length === 0) {
    return {
      cases: [],
      error: '유효한 사고사례 항목을 찾지 못했습니다. title, work_type 필드를 확인해 주세요.',
      isLiteFormat,
    };
  }

  return { cases: normalized, isLiteFormat };
}

export function parseUploadedCasesJson(
  rawText: string,
  source: 'builtin' | 'custom' = 'custom'
): {
  cases: AccidentCase[];
  error?: string;
  isLiteFormat?: boolean;
} {
  try {
    const parsed = JSON.parse(rawText);
    return parseCasesData(parsed, source);
  } catch {
    return {
      cases: [],
      error: 'JSON 형식이 올바르지 않습니다. UTF-8 JSON 파일인지 확인해 주세요.',
    };
  }
}
