import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  FileText,
  Presentation,
  LayoutGrid,
  RefreshCw,
  Building2,
  Factory,
  Briefcase,
  Globe,
  CloudAlert,
  ImagePlus,
  Trash2,
  ArrowUpRight,
  Search,
  SlidersHorizontal,
  Printer,
  Pin,
  X,
  Plus,
  Loader2,
  CheckCircle2,
  RotateCcw,
  Filter,
  Upload,
  Download,
  CalendarDays,
} from 'lucide-react';
import {
  AccidentCase,
  CustomSiteInfo,
  ForeignLanguageCode,
  INDUSTRY_WORK_TYPES,
  IndustryType,
  MeasureSourceFilter,
  MetaSummaryData,
  OutputFormat,
  SeasonRiskId,
  SidebarTabId,
  SOURCE_BRAND_STYLES,
  SourceFilterTab,
  SourceType,
  TaxonomyFilter,
  VariationOption,
  normalizeWorkTypeForIndustry,
} from '../types/safety';
import { FOREIGN_LANGUAGE_OPTIONS } from '../data/multilingualDict';
import { SEASONAL_RISKS, SEASONAL_RISK_LIST } from '../data/seasonalRisks';
import {
  EMPTY_TAXONOMY_FILTER,
  MEASURE_SOURCE_FILTER_OPTIONS,
  computeTaxonomyFacets,
  countActiveTaxonomyFilters,
  countPrecisionSubFilters,
  getEquipGroupLabel,
  getIndustryProcessAxisLabels,
  getRiskFactorLabel,
  hasActiveTaxonomyFilter,
  matchesTaxonomyFilter,
  pruneTaxonomyFilter,
} from '../data/taxonomyDict';
import {
  formatOccurredDateLabel,
  isOccurredWithinDays,
  isStandardModelCase,
} from '../utils/textFit';

const searchHeadCache = new WeakMap<AccidentCase, string>();
const searchBodyCache = new WeakMap<AccidentCase, string>();

function getSearchHead(c: AccidentCase): string {
  let head = searchHeadCache.get(c);
  if (head === undefined) {
    head = `${c.title} ${c.equipment}`.toLowerCase();
    searchHeadCache.set(c, head);
  }
  return head;
}

function getSearchBody(c: AccidentCase): string {
  let body = searchBodyCache.get(c);
  if (body === undefined) {
    body = `${c.industry} ${c.hazard_type} ${c.work_type} ${c.trade_group || ''} ${c.sub_process || ''} ${getEquipGroupLabel(c.equip_group)} ${getRiskFactorLabel(c.risk_factor_code)} ${c.legal_group_key || ''} ${c.region || ''} ${c.overview_raw || ''} ${c.high_risk_work || ''}`.toLowerCase();
    searchBodyCache.set(c, body);
  }
  return body;
}

interface ControlSidebarProps {
  industry: IndustryType;
  workType: string;
  sourceFilter: SourceFilterTab;
  taxonomyFilter: TaxonomyFilter;
  pinnedCaseId: string | null;
  activeCase: AccidentCase;
  activeCaseId: string;
  outputFormat: OutputFormat;
  variationOption: VariationOption;
  siteInfo: CustomSiteInfo;
  casesPool: AccidentCase[];
  metaSummary: MetaSummaryData | null;
  isShardLoading: boolean;
  isSearchShardsLoading?: boolean;
  totalDbCount: number;
  customDbCount: number;
  measurePresets: string[];
  onSelectIndustry: (industry: IndustryType) => void;
  onSelectWorkType: (workType: string) => void;
  onChangeSourceFilter: (tab: SourceFilterTab) => void;
  onChangeTaxonomyFilter: (next: TaxonomyFilter) => void;
  onPinCase: (caseItem: AccidentCase, onApplied?: () => void) => void;
  onClearPinnedCase: () => void;
  onApplyRecommendedCase: (
    industry: IndustryType,
    workType: string,
    seasonId?: SeasonRiskId
  ) => void;
  onEnsureAllShardsLoaded?: () => void;
  onChangeOutputFormat: (format: OutputFormat) => void;
  onChangeVariation: (variation: VariationOption) => void;
  onUpdateSiteInfo: (patch: Partial<CustomSiteInfo>) => void;
  onRegenerate: () => void;
  onOpenWeeklyPackage: () => void;
  onAppendPresetMeasure: (presetText: string) => void;
  onAddMeasurePreset: (presetText: string) => void;
  onRemoveMeasurePreset: (index: number) => void;
  onUploadJsonFile: (file: File) => void;
  onUploadLogoFile: (file: File) => void;
  onRemoveLogo: () => void;
  onDownloadSampleJson: () => void;
  siteFocusRequest?: { field: 'site' | 'instructor'; nonce: number } | null;
  className?: string;
}

const INDUSTRIES: Array<{ id: IndustryType; label: string; icon: React.ReactNode }> = [
  { id: '건설현장', label: '건설현장', icon: <Building2 className="w-3.5 h-3.5" /> },
  { id: '제조업', label: '제조업', icon: <Factory className="w-3.5 h-3.5" /> },
  { id: '서비스업', label: '서비스업', icon: <Briefcase className="w-3.5 h-3.5" /> },
];

const VARIATION_CHOICES: Array<{ id: VariationOption; label: string; desc: string }> = [
  { id: 'auto', label: '자동 다양화 (추천)', desc: '제작마다 02번 관점·안전테마·헤더·사례 자동 회전' },
  { id: 'reconstruction', label: '사고 재구성형', desc: '발생경위·고위험요인·근본원인 심층 분석 중심' },
  { id: 'ox_compare', label: '관행 vs 원칙 O·X 대조형', desc: '잘못된 관행과 안전원칙 대비' },
  { id: 'kyt_quiz', label: '위험예지 KYT 퀴즈형', desc: '근로자 토의 질문·모범 안전조치 강조' },
];

const SEARCH_PAGE_SIZE = 5;
const PRESETS_PER_PAGE = 5;

function getCaseShortBadge(item: AccidentCase): { label: string; color: string } {
  const isStd = isStandardModelCase(item);
  const st: SourceType = item.source_type || 'CASE';
  const brand = SOURCE_BRAND_STYLES[st];
  if (isStd) {
    return { label: '표준 모델', color: '#475569' };
  }
  return {
    label: st === 'FATALITY' ? '사망속보' : st === 'SIF' ? 'SIF' : '사례',
    color: brand.primaryHex,
  };
}

export const ControlSidebar: React.FC<ControlSidebarProps> = ({
  industry,
  workType,
  sourceFilter,
  taxonomyFilter,
  pinnedCaseId,
  activeCase,
  activeCaseId,
  outputFormat,
  variationOption,
  siteInfo,
  casesPool,
  metaSummary,
  isShardLoading,
  isSearchShardsLoading = false,
  totalDbCount,
  customDbCount,
  measurePresets,
  onSelectIndustry,
  onSelectWorkType,
  onChangeSourceFilter,
  onChangeTaxonomyFilter,
  onPinCase,
  onClearPinnedCase,
  onApplyRecommendedCase,
  onEnsureAllShardsLoaded,
  onChangeOutputFormat,
  onChangeVariation,
  onUpdateSiteInfo,
  onRegenerate,
  onOpenWeeklyPackage,
  onAppendPresetMeasure,
  onAddMeasurePreset,
  onRemoveMeasurePreset,
  onUploadJsonFile,
  onUploadLogoFile,
  onRemoveLogo,
  onDownloadSampleJson,
  siteFocusRequest = null,
  className = '',
}) => {
  // Preserve original 3-tab navigation: 제작 설정 / 사례 검색 / 출력 옵션
  const [activeTab, setActiveTab] = useState<SidebarTabId>('basic');

  // 5-axis taxonomy drill-down accordion state (collapsed by default -> zero initial clutter)
  const [basicTaxOpen, setBasicTaxOpen] = useState(false);

  // Search tab state (preserved across tab switches & auto-collapse/reopen)
  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const [searchIndustryFilter, setSearchIndustryFilter] = useState<'ALL' | IndustryType>('ALL');
  const [searchSourceFilter, setSearchSourceFilter] = useState<'ALL' | SourceType>('ALL');
  const [searchMeasureFilter, setSearchMeasureFilter] = useState<MeasureSourceFilter>('ALL');
  const [searchTaxFilter, setSearchTaxFilter] = useState<TaxonomyFilter>(EMPTY_TAXONOMY_FILTER);
  const [searchTaxOpen, setSearchTaxOpen] = useState(false);
  const [searchPage, setSearchPage] = useState(1);
  const [isSearchCollapsed, setIsSearchCollapsed] = useState(false);

  // Site info & logo accordion state (default collapsed on [제작 설정] & [사례 검색] tabs)
  const [basicSiteInfoOpen, setBasicSiteInfoOpen] = useState(false);
  const [searchSiteInfoOpen, setSearchSiteInfoOpen] = useState(false);
  const [customJsonOpen, setCustomJsonOpen] = useState(false);

  // Output Options presets state
  const [newPresetInput, setNewPresetInput] = useState('');
  const [presetPage, setPresetPage] = useState(1);

  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const jsonFileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!siteFocusRequest) return;
    setBasicSiteInfoOpen(true);
    setSearchSiteInfoOpen(true);
    const targetId = siteFocusRequest.field === 'instructor' ? 'instructor-name' : 'site-name';
    const timer = window.setTimeout(() => {
      const el = document.getElementById(targetId) as HTMLInputElement | null;
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el.focus();
      }
    }, 60);
    return () => window.clearTimeout(timer);
  }, [siteFocusRequest]);

  const totalPresetPages = Math.max(1, Math.ceil(measurePresets.length / PRESETS_PER_PAGE));
  const safePresetPage = Math.min(presetPage, totalPresetPages);
  const presetPageStart = (safePresetPage - 1) * PRESETS_PER_PAGE;
  const visibleMeasurePresets = measurePresets.slice(
    presetPageStart,
    presetPageStart + PRESETS_PER_PAGE
  );

  const activeSeason = SEASONAL_RISKS[siteInfo.seasonRisk];

  const { industryApiCases } = useMemo(() => {
    const apiForInd: AccidentCase[] = [];
    for (let i = 0; i < casesPool.length; i++) {
      const c = casesPool[i];
      if (c.industry === industry && !isStandardModelCase(c)) {
        apiForInd.push(c);
      }
    }
    return { industryApiCases: apiForInd };
  }, [casesPool, industry]);

  // Scoped cases for TAB 1 Step 3 equipment-first primary dropdown + 3-axis precision drill-down (industry + sourceFilter)
  const basicScopedCases = useMemo(() => {
    if (sourceFilter === 'ALL') return industryApiCases;
    const out: AccidentCase[] = [];
    for (let i = 0; i < industryApiCases.length; i++) {
      const c = industryApiCases[i];
      if ((c.source_type || 'CASE') === sourceFilter) {
        out.push(c);
      }
    }
    return out;
  }, [industryApiCases, sourceFilter]);

  const primaryEquipOptions = useMemo(
    () => computeTaxonomyFacets(basicScopedCases, EMPTY_TAXONOMY_FILTER, 0).equipGroups,
    [basicScopedCases]
  );

  const basicFacets = useMemo(
    () => computeTaxonomyFacets(basicScopedCases, taxonomyFilter),
    [basicScopedCases, taxonomyFilter]
  );

  const basicAxisLabels = useMemo(
    () => getIndustryProcessAxisLabels(industry),
    [industry]
  );

  const basicTaxActiveCount = countPrecisionSubFilters(taxonomyFilter);

  const sourceCounts = useMemo(() => {
    const shardMeta = metaSummary?.industry_source_counts?.[industry];
    let localFatality = 0;
    let localSif = 0;
    for (let i = 0; i < industryApiCases.length; i++) {
      const st = industryApiCases[i].source_type;
      if (st === 'FATALITY') localFatality += 1;
      else if (st === 'SIF') localSif += 1;
    }
    const localAll = industryApiCases.length;

    return {
      FATALITY: Math.max(localFatality, shardMeta?.FATALITY || 0),
      SIF: Math.max(localSif, shardMeta?.SIF || 0),
      ALL: Math.max(localAll, shardMeta?.total || 0),
    };
  }, [industryApiCases, metaSummary, industry]);

  const hasRecentFatalityNewBadge = useMemo(() => {
    if (
      industryApiCases.some(
        (c) => c.source_type === 'FATALITY' && isOccurredWithinDays(c.occurred_date, 30)
      )
    ) {
      return true;
    }
    return Boolean(
      metaSummary?.recent_fatalities?.some(
        (f) => f.industry === industry && isOccurredWithinDays(f.occurred_date, 30)
      )
    );
  }, [industryApiCases, metaSummary, industry]);

  // Pre-sort searchable cases across selected scope (ALL industries or single industry)
  const searchableDateSorted = useMemo(() => {
    if (activeTab !== 'search') return [];
    const apiCases: AccidentCase[] = [];
    const stdCases: AccidentCase[] = [];
    for (let i = 0; i < casesPool.length; i++) {
      const c = casesPool[i];
      if (searchIndustryFilter !== 'ALL' && c.industry !== searchIndustryFilter) {
        continue;
      }
      if (isStandardModelCase(c)) {
        stdCases.push(c);
      } else {
        apiCases.push(c);
      }
    }
    const base = apiCases.length > 0 ? apiCases : stdCases;
    return [...base].sort((a, b) => {
      const ad = a.occurred_date || '';
      const bd = b.occurred_date || '';
      return bd !== ad ? (bd > ad ? 1 : -1) : 0;
    });
  }, [activeTab, casesPool, searchIndustryFilter]);

  // Scoped base for TAB 2 taxonomy facets (reflects industry + source + measureSource)
  const searchFacetBaseCases = useMemo(() => {
    if (activeTab !== 'search') return [];
    if (searchSourceFilter === 'ALL' && searchMeasureFilter === 'ALL') {
      return searchableDateSorted;
    }
    const out: AccidentCase[] = [];
    for (let i = 0; i < searchableDateSorted.length; i++) {
      const c = searchableDateSorted[i];
      if (searchSourceFilter !== 'ALL' && (c.source_type || 'CASE') !== searchSourceFilter) {
        continue;
      }
      if (searchMeasureFilter !== 'ALL' && (c.measure_source || 'equip_standard') !== searchMeasureFilter) {
        continue;
      }
      out.push(c);
    }
    return out;
  }, [activeTab, searchableDateSorted, searchSourceFilter, searchMeasureFilter]);

  const effectiveSearchTaxFilter = useMemo(
    () =>
      activeTab === 'search'
        ? pruneTaxonomyFilter(searchFacetBaseCases, searchTaxFilter)
        : EMPTY_TAXONOMY_FILTER,
    [activeTab, searchFacetBaseCases, searchTaxFilter]
  );

  const searchFacets = useMemo(
    () =>
      activeTab === 'search'
        ? computeTaxonomyFacets(searchFacetBaseCases, effectiveSearchTaxFilter)
        : { equipGroups: [], tradeGroups: [], riskFactors: [], subProcesses: [], matchedCount: 0 },
    [activeTab, searchFacetBaseCases, effectiveSearchTaxFilter]
  );

  const searchAxisLabels = useMemo(
    () =>
      getIndustryProcessAxisLabels(
        searchIndustryFilter === 'ALL' ? undefined : searchIndustryFilter
      ),
    [searchIndustryFilter]
  );

  const searchPrecisionActiveCount =
    countActiveTaxonomyFilters(effectiveSearchTaxFilter) + (searchMeasureFilter !== 'ALL' ? 1 : 0);

  const filteredSearchResults = useMemo(() => {
    if (activeTab !== 'search') return [];
    const q = deferredSearchQuery.trim().toLowerCase();
    const tokens = q ? q.split(/\s+/).filter(Boolean) : [];
    const taxActive = hasActiveTaxonomyFilter(effectiveSearchTaxFilter);

    if (tokens.length === 0) {
      if (searchSourceFilter === 'ALL') {
        const fatalities: AccidentCase[] = [];
        const others: AccidentCase[] = [];
        for (let i = 0; i < searchFacetBaseCases.length; i++) {
          const c = searchFacetBaseCases[i];
          if (taxActive && !matchesTaxonomyFilter(c, effectiveSearchTaxFilter)) continue;
          if (c.source_type === 'FATALITY') {
            fatalities.push(c);
          } else {
            others.push(c);
          }
        }
        return [...fatalities, ...others];
      }

      if (!taxActive) return searchFacetBaseCases;
      const out: AccidentCase[] = [];
      for (let i = 0; i < searchFacetBaseCases.length; i++) {
        const c = searchFacetBaseCases[i];
        if (matchesTaxonomyFilter(c, effectiveSearchTaxFilter)) {
          out.push(c);
        }
      }
      return out;
    }

    // Multi-token AND match (e.g. "제조업 끼임", "유압 정비") with title/equipment head-hit priority
    const headHits: AccidentCase[] = [];
    const bodyHits: AccidentCase[] = [];
    for (let i = 0; i < searchFacetBaseCases.length; i++) {
      const c = searchFacetBaseCases[i];
      if (taxActive && !matchesTaxonomyFilter(c, effectiveSearchTaxFilter)) {
        continue;
      }
      const head = getSearchHead(c);
      const combined = `${head} ${getSearchBody(c)}`;
      let allMatch = true;
      let anyHeadHit = false;
      for (let t = 0; t < tokens.length; t++) {
        const tok = tokens[t];
        if (!combined.includes(tok)) {
          allMatch = false;
          break;
        }
        if (head.includes(tok)) {
          anyHeadHit = true;
        }
      }
      if (!allMatch) continue;
      if (anyHeadHit) {
        headHits.push(c);
      } else {
        bodyHits.push(c);
      }
    }

    return [...headHits, ...bodyHits];
  }, [activeTab, searchFacetBaseCases, deferredSearchQuery, searchSourceFilter, effectiveSearchTaxFilter]);

  const totalSearchPages = Math.max(1, Math.ceil(filteredSearchResults.length / SEARCH_PAGE_SIZE));
  const safeSearchPage = Math.min(searchPage, totalSearchPages);
  const searchPageStart = (safeSearchPage - 1) * SEARCH_PAGE_SIZE;
  const visibleSearchResults = filteredSearchResults.slice(
    searchPageStart,
    searchPageStart + SEARCH_PAGE_SIZE
  );

  const activeSearchIndex = useMemo(() => {
    if (activeTab !== 'search' || filteredSearchResults.length === 0) return -1;
    return filteredSearchResults.findIndex((c) => c.id === activeCaseId);
  }, [activeTab, filteredSearchResults, activeCaseId]);

  const pinnedCaseObj = useMemo(
    () => (pinnedCaseId ? casesPool.find((c) => c.id === pinnedCaseId) ?? null : null),
    [casesPool, pinnedCaseId]
  );

  const handleSwitchSidebarTab = (tab: SidebarTabId) => {
    setActiveTab(tab);
    if (tab === 'search') {
      onEnsureAllShardsLoaded?.();
    }
  };

  const handleSelectSearchCase = (item: AccidentCase) => {
    onPinCase(item, () => {
      setIsSearchCollapsed(true);
    });
  };

  const handleStepSearchResult = (delta: -1 | 1) => {
    if (filteredSearchResults.length <= 1) return;
    const baseIdx = activeSearchIndex >= 0 ? activeSearchIndex : 0;
    const nextIdx = baseIdx + delta;
    if (nextIdx < 0 || nextIdx >= filteredSearchResults.length) return;
    const nextItem = filteredSearchResults[nextIdx];
    onPinCase(nextItem, () => {
      setSearchPage(Math.floor(nextIdx / SEARCH_PAGE_SIZE) + 1);
      setIsSearchCollapsed(true);
    });
  };

  const handleLogoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onUploadLogoFile(file);
      e.target.value = '';
    }
  };

  const handleSubmitNewPreset = () => {
    const trimmed = newPresetInput.trim();
    if (!trimmed) return;
    onAddMeasurePreset(trimmed);
    setNewPresetInput('');
    setPresetPage(1);
  };

  const activeBadge = getCaseShortBadge(activeCase);

  const renderOutputFormatBlock = (label: string) => (
    <div className="space-y-1.5">
      <span className="block text-[12px] font-bold text-slate-700">{label}</span>
      <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
        <button
          type="button"
          onClick={() => onChangeOutputFormat('ops')}
          className={`min-h-[44px] lg:min-h-0 flex items-center justify-center gap-1 py-2 px-1.5 rounded-md text-[12px] font-semibold transition-[color,background-color,box-shadow] whitespace-nowrap cursor-pointer ${
            outputFormat === 'ops'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <FileText className="w-3.5 h-3.5 shrink-0" />
          <span>OPS (A4)</span>
        </button>
        <button
          type="button"
          onClick={() => onChangeOutputFormat('slides')}
          className={`min-h-[44px] lg:min-h-0 flex items-center justify-center gap-1 py-2 px-1.5 rounded-md text-[12px] font-semibold transition-[color,background-color,box-shadow] whitespace-nowrap cursor-pointer ${
            outputFormat === 'slides'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Presentation className="w-3.5 h-3.5 shrink-0" />
          <span>슬라이드</span>
        </button>
        <button
          type="button"
          onClick={() => onChangeOutputFormat('cardnews')}
          className={`min-h-[44px] lg:min-h-0 flex items-center justify-center gap-1 py-2 px-1.5 rounded-md text-[12px] font-semibold transition-[color,background-color,box-shadow] whitespace-nowrap cursor-pointer ${
            outputFormat === 'cardnews'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
          <span>카드뉴스</span>
        </button>
      </div>
    </div>
  );

  const renderVariationOptionBlock = (label: string, selectId: string) => (
    <div className="space-y-1.5">
      <label htmlFor={selectId} className="block text-[12px] font-bold text-slate-700">
        {label}
      </label>
      <div className="relative">
        <select
          id={selectId}
          value={variationOption}
          onChange={(e) => onChangeVariation(e.target.value as VariationOption)}
          className="w-full min-h-[44px] lg:min-h-0 appearance-none rounded-lg border border-slate-300 bg-white px-3 py-2 pr-9 text-base lg:text-[12px] font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900 cursor-pointer"
        >
          {VARIATION_CHOICES.map((opt) => (
            <option key={opt.id} value={opt.id}>
              {opt.label}
            </option>
          ))}
        </select>
        <ChevronDown className="w-4 h-4 text-slate-500 pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
      </div>
      <p className="text-[11px] text-slate-500">
        {VARIATION_CHOICES.find((o) => o.id === variationOption)?.desc}
      </p>
    </div>
  );

  const renderSeasonalRiskBlock = () => (
    <div className="space-y-2">
      <span className="inline-flex items-center gap-1.5 text-[12px] font-bold text-slate-700">
        <CloudAlert className="w-3.5 h-3.5 text-slate-500" />
        <span>계절·기상 리스크 경고 필터</span>
      </span>
      <div className="grid grid-cols-5 gap-1 p-1 bg-slate-100 rounded-lg">
        {SEASONAL_RISK_LIST.map((s) => {
          const active = siteInfo.seasonRisk === s.id;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => onUpdateSiteInfo({ seasonRisk: s.id as SeasonRiskId })}
              className={`min-h-[40px] lg:min-h-0 py-1.5 px-1 rounded-md text-[11px] font-semibold transition-[color,background-color,box-shadow] whitespace-nowrap cursor-pointer ${
                active
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {s.shortLabel}
            </button>
          );
        })}
      </div>
      {activeSeason.id !== 'always' && (
        <div
          className="rounded-md border px-2.5 py-2 text-[11px] space-y-1.5"
          style={{
            backgroundColor: activeSeason.bgHex,
            borderColor: activeSeason.borderHex,
            color: activeSeason.textHex,
          }}
        >
          <p className="font-bold leading-snug">{activeSeason.badgeText}</p>
          {activeSeason.recommendedIndustry && activeSeason.recommendedWorkType && (
            <button
              type="button"
              onClick={() =>
                onApplyRecommendedCase(
                  activeSeason.recommendedIndustry!,
                  activeSeason.recommendedWorkType!,
                  activeSeason.id
                )
              }
              className="inline-flex items-center gap-1 font-bold underline underline-offset-2 hover:opacity-80 cursor-pointer"
            >
              <span>
                대표 계절재해(
                {activeSeason.id === 'heatwave'
                  ? '온열질환·폭염'
                  : activeSeason.id === 'monsoon'
                    ? '전기·감전'
                    : activeSeason.recommendedEquipGroup
                      ? getEquipGroupLabel(activeSeason.recommendedEquipGroup)
                      : activeSeason.recommendedWorkType}
                ) 바로 적용
              </span>
              <ArrowUpRight className="w-3 h-3 shrink-0" />
            </button>
          )}
        </div>
      )}
    </div>
  );

  const renderForeignLanguageBlock = (selectId: string) => (
    <div className="space-y-1.5">
      <label
        htmlFor={selectId}
        className="inline-flex items-center gap-1.5 text-[12px] font-bold text-slate-700"
      >
        <Globe className="w-3.5 h-3.5 text-slate-500" />
        <span>외국어 병기 (무API 내장사전)</span>
      </label>
      <div className="relative">
        <select
          id={selectId}
          value={siteInfo.foreignLanguage}
          onChange={(e) =>
            onUpdateSiteInfo({ foreignLanguage: e.target.value as ForeignLanguageCode })
          }
          className="w-full min-h-[44px] lg:min-h-0 appearance-none rounded-lg border border-slate-300 bg-white px-3 py-2 pr-9 text-base lg:text-[12px] font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900 cursor-pointer"
        >
          {FOREIGN_LANGUAGE_OPTIONS.map((opt) => (
            <option key={opt.code} value={opt.code}>
              {opt.label}
            </option>
          ))}
        </select>
        <ChevronDown className="w-4 h-4 text-slate-500 pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
      </div>
      <p className="text-[11px] text-slate-500">
        핵심 구호와 예방대책 아래에 선택 외국어를 즉시 병기합니다.
      </p>
    </div>
  );

  const renderPrintLayoutSettings = () => (
    <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
      <span className="block text-[12px] font-extrabold text-slate-800">
        인쇄 · 레이아웃 설정
      </span>

      {/* Ink-Saver Monochrome Mode */}
      <label className="flex items-center justify-between gap-3 py-1 cursor-pointer select-none">
        <div>
          <span className="block text-[12px] font-bold text-slate-900">
            흑백 인쇄 (토너 절약) 모드
          </span>
          <span className="block text-[11px] text-slate-500">
            짙은 배경 제거 · 고대비 검정 선으로 인쇄·PNG·복사 출력
          </span>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={siteInfo.inkSaverMode}
          onClick={() => onUpdateSiteInfo({ inkSaverMode: !siteInfo.inkSaverMode })}
          className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
            siteInfo.inkSaverMode ? 'bg-slate-900' : 'bg-slate-300'
          }`}
        >
          <span
            className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
              siteInfo.inkSaverMode ? 'translate-x-6' : 'translate-x-1'
            }`}
          />
        </button>
      </label>

      {/* TBM Signature Table + 4/10 Slot Selector */}
      <div className="border-t border-slate-200/80 pt-2 space-y-1.5">
        <label className="flex items-center justify-between gap-3 py-1 cursor-pointer select-none">
          <div>
            <span className="block text-[12px] font-semibold text-slate-800">
              TBM 교육 참석자 서명란 ({siteInfo.tbmSignSlots === 4 ? '4칸' : '10칸'})
            </span>
            <span className="block text-[11px] text-slate-500">
              OPS/A4 인쇄 하단에 교육일자·강사·서명 표 추가
            </span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={siteInfo.showTbmSignTable}
            onClick={() => onUpdateSiteInfo({ showTbmSignTable: !siteInfo.showTbmSignTable })}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
              siteInfo.showTbmSignTable ? 'bg-slate-900' : 'bg-slate-300'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                siteInfo.showTbmSignTable ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </label>

        {siteInfo.showTbmSignTable && (
          <div className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-slate-200/75">
            {(
              [
                { value: 4 as const, label: '4칸 (소규모)' },
                { value: 10 as const, label: '10칸 (기본)' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => onUpdateSiteInfo({ tbmSignSlots: opt.value })}
                className={`py-1 px-2 rounded-md text-[11px] font-bold transition-[color,background-color,box-shadow] cursor-pointer ${
                  (siteInfo.tbmSignSlots === 4 ? 4 : 10) === opt.value
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'text-slate-700 hover:text-slate-950'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Cross-Process Toggle */}
      <label className="flex items-center justify-between gap-3 py-1 cursor-pointer select-none border-t border-slate-200/80 pt-2">
        <div>
          <span className="block text-[12px] font-semibold text-slate-800">
            유사공정 교차사례 포함
          </span>
          <span className="block text-[11px] text-slate-500">
            타 업종의 동일 위험 메커니즘 사례 함께 제시
          </span>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={siteInfo.includeCrossProcess}
          onClick={() =>
            onUpdateSiteInfo({ includeCrossProcess: !siteInfo.includeCrossProcess })
          }
          className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
            siteInfo.includeCrossProcess ? 'bg-slate-900' : 'bg-slate-300'
          }`}
        >
          <span
            className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
              siteInfo.includeCrossProcess ? 'translate-x-6' : 'translate-x-1'
            }`}
          />
        </button>
      </label>

      {/* Phase 2 Toggle 1: Page 1 Legal & Guide Summary Badge */}
      <label className="flex items-center justify-between gap-3 py-1 cursor-pointer select-none border-t border-slate-200/80 pt-2">
        <div>
          <span className="block text-[12px] font-semibold text-slate-800">
            1면 법령·지침 요약 표기
          </span>
          <span className="block text-[11px] text-slate-500">
            OPS 1면 헤더에 관계법령·권고 지침 번호 1줄 표기
          </span>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={siteInfo.showPage1LegalSummary}
          onClick={() =>
            onUpdateSiteInfo({ showPage1LegalSummary: !siteInfo.showPage1LegalSummary })
          }
          className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
            siteInfo.showPage1LegalSummary ? 'bg-slate-900' : 'bg-slate-300'
          }`}
        >
          <span
            className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
              siteInfo.showPage1LegalSummary ? 'translate-x-6' : 'translate-x-1'
            }`}
          />
        </button>
      </label>

      {/* Phase 2 Toggle 2: Page 2 Reference Appendix Sheet + Conditional Accordion */}
      <div className="border-t border-slate-200/80 pt-2 space-y-2">
        <label className="flex items-center justify-between gap-3 py-1 cursor-pointer select-none">
          <div>
            <span className="block text-[12px] font-semibold text-slate-800">
              2면 참고 별지 출력 (법령·지침·영상 QR)
            </span>
            <span className="block text-[11px] text-slate-500">
              A4 2면 별지 및 PPTX 참고 슬라이드 자동 추가
            </span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={siteInfo.showPage2Appendix}
            onClick={() =>
              onUpdateSiteInfo({ showPage2Appendix: !siteInfo.showPage2Appendix })
            }
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
              siteInfo.showPage2Appendix ? 'bg-slate-900' : 'bg-slate-300'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                siteInfo.showPage2Appendix ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </label>

        {siteInfo.showPage2Appendix && (
          <div className="rounded-md border border-slate-200 bg-white px-2.5 py-2 space-y-1.5 text-[11px] text-slate-800">
            <span className="block text-[10px] font-bold text-slate-500">
              2면 별지 포함 항목 선택
            </span>
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={siteInfo.appendixSections.laws}
                onChange={(e) =>
                  onUpdateSiteInfo({
                    appendixSections: {
                      ...siteInfo.appendixSections,
                      laws: e.target.checked,
                    },
                  })
                }
                className="rounded border-slate-300 text-slate-900 focus:ring-slate-900 cursor-pointer"
              />
              <span className="font-semibold">최신 법령 조문 (강제 법규 1순위)</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={siteInfo.appendixSections.guides}
                onChange={(e) =>
                  onUpdateSiteInfo({
                    appendixSections: {
                      ...siteInfo.appendixSections,
                      guides: e.target.checked,
                    },
                  })
                }
                className="rounded border-slate-300 text-slate-900 focus:ring-slate-900 cursor-pointer"
              />
              <span className="font-semibold">기술지원규정 (코샤가이드)</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={siteInfo.appendixSections.mediaQr}
                onChange={(e) =>
                  onUpdateSiteInfo({
                    appendixSections: {
                      ...siteInfo.appendixSections,
                      mediaQr: e.target.checked,
                    },
                  })
                }
                className="rounded border-slate-300 text-slate-900 focus:ring-slate-900 cursor-pointer"
              />
              <span className="font-semibold">공단 교육영상·OPS QR코드</span>
            </label>
          </div>
        )}
      </div>

      {/* TBM Evidence Sheet Toggle (20-slot attendance + 2-slot field photo grid) */}
      <label className="flex items-center justify-between gap-3 py-1 cursor-pointer select-none border-t border-slate-200/80 pt-2">
        <div>
          <span className="block text-[12px] font-semibold text-slate-800">
            TBM 증빙 별지 출력 (20인 서명부 · 사진 대지)
          </span>
          <span className="block text-[11px] text-slate-500">
            현장 증빙 사진 2컷 + 20인 참석자 서명부 A4 별지 추가
          </span>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={siteInfo.showEvidenceSheet}
          onClick={() =>
            onUpdateSiteInfo({ showEvidenceSheet: !siteInfo.showEvidenceSheet })
          }
          className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
            siteInfo.showEvidenceSheet ? 'bg-slate-900' : 'bg-slate-300'
          }`}
        >
          <span
            className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
              siteInfo.showEvidenceSheet ? 'translate-x-6' : 'translate-x-1'
            }`}
          />
        </button>
      </label>
    </div>
  );

  const renderSiteMetadataBlock = (options?: {
    collapsible?: boolean;
    panelId?: string;
    isOpen?: boolean;
    onToggle?: () => void;
  }) => {
    const collapsible = Boolean(options?.collapsible);
    const isOpen = collapsible ? Boolean(options?.isOpen) : true;
    const panelId = options?.panelId || 'site-metadata-panel';

    const trimmedSite = siteInfo.siteName.trim();
    const trimmedInstructor = siteInfo.instructorName.trim();
    const summaryParts: string[] = [];
    if (trimmedSite) summaryParts.push(trimmedSite);
    if (trimmedInstructor) summaryParts.push(trimmedInstructor);
    if (summaryParts.length === 0) summaryParts.push('미입력');
    if (siteInfo.educationDate) summaryParts.push(siteInfo.educationDate);
    if (siteInfo.logoDataUrl) summaryParts.push('로고 ✓');
    const siteSummaryText = summaryParts.join(' · ');

    const fieldsContent = (
      <>
        <div>
          <label htmlFor="site-name" className="block text-[11px] font-semibold text-slate-600 mb-1">
            현장명 / 사업장명
          </label>
          <input
            id="site-name"
            type="text"
            value={siteInfo.siteName}
            onChange={(e) => onUpdateSiteInfo({ siteName: e.target.value })}
            placeholder="예: (주)대한건설 성수동 신축현장"
            className="w-full rounded-md border border-slate-300 px-3 py-2 lg:py-1.5 text-base lg:text-[12px] text-slate-900 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-900"
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label htmlFor="edu-date" className="block text-[11px] font-semibold text-slate-600 mb-1">
              교육일자
            </label>
            <input
              id="edu-date"
              type="date"
              value={siteInfo.educationDate}
              onChange={(e) => onUpdateSiteInfo({ educationDate: e.target.value })}
              className="w-full rounded-md border border-slate-300 px-2.5 py-2 lg:py-1.5 text-base lg:text-[12px] text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </div>
          <div>
            <label htmlFor="instructor-name" className="block text-[11px] font-semibold text-slate-600 mb-1">
              교육강사명
            </label>
            <input
              id="instructor-name"
              type="text"
              value={siteInfo.instructorName}
              onChange={(e) => onUpdateSiteInfo({ instructorName: e.target.value })}
              placeholder="예: 김안전 과장"
              className="w-full rounded-md border border-slate-300 px-2.5 py-2 lg:py-1.5 text-base lg:text-[12px] text-slate-900 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </div>
        </div>

        {/* Company / Site Logo Upload */}
        <div className="space-y-1.5">
          <span className="block text-[11px] font-semibold text-slate-600">
            회사·현장 로고 이미지 (PNG/JPG/SVG/WebP · 자동 압축)
          </span>
          <input
            ref={logoInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/svg+xml,.svg,.webp"
            onChange={handleLogoChange}
            className="hidden"
          />
          {siteInfo.logoDataUrl ? (
            <div className="flex items-center justify-between gap-2 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-2">
              <div className="flex items-center gap-2 min-w-0">
                <img
                  src={siteInfo.logoDataUrl}
                  alt="업로드된 현장 로고"
                  className="h-7 max-w-[84px] object-contain bg-white border border-slate-200 rounded-sm px-1"
                />
                <span className="text-[11px] font-medium text-slate-700 truncate">
                  {siteInfo.logoFileName || '로고 적용됨'}
                </span>
              </div>
              <button
                type="button"
                onClick={onRemoveLogo}
                aria-label="로고 삭제"
                className="min-w-[40px] min-h-[40px] lg:min-w-0 lg:min-h-0 flex items-center justify-center text-slate-500 hover:text-red-700 p-1 transition-colors cursor-pointer shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => logoInputRef.current?.click()}
              className="w-full min-h-[44px] lg:min-h-0 py-2 px-3 rounded-md border border-dashed border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-700 text-[12px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <ImagePlus className="w-3.5 h-3.5 shrink-0" />
              <span>로고 업로드 (SVG·WebP·고화질 자동 압축)</span>
            </button>
          )}
        </div>
      </>
    );

    if (!collapsible) {
      return (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[12px] font-bold text-slate-800">
              현장명(사업장명) 및 현장로고 등 삽입
            </span>
            <span className="text-[11px] text-emerald-700 font-semibold">자동저장</span>
          </div>
          {fieldsContent}
        </div>
      );
    }

    return (
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <button
          type="button"
          onClick={options?.onToggle}
          aria-expanded={isOpen}
          aria-controls={panelId}
          className="w-full min-h-[48px] px-3 py-2.5 text-left hover:bg-slate-50 active:bg-slate-100/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-slate-900 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12px] font-bold text-slate-800 truncate">
              현장명(사업장명) 및 현장로고 등 삽입
            </span>
            <div className="inline-flex items-center gap-1.5 shrink-0">
              <span className="text-[11px] text-emerald-700 font-semibold whitespace-nowrap">
                자동저장
              </span>
              <span
                className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md border text-[11px] font-bold whitespace-nowrap transition-colors ${
                  isOpen
                    ? 'border-slate-300 bg-slate-900 text-white'
                    : 'border-slate-200 bg-slate-100 text-slate-700'
                }`}
              >
                <span>{isOpen ? '접기' : '펼치기'}</span>
                {isOpen ? (
                  <ChevronUp className="w-3 h-3 shrink-0" />
                ) : (
                  <ChevronDown className="w-3 h-3 shrink-0" />
                )}
              </span>
            </div>
          </div>
          {!isOpen && (
            <p className="mt-1 text-[11px] font-medium text-slate-500 truncate tabular-nums">
              {siteSummaryText}
            </p>
          )}
        </button>

        <div
          id={panelId}
          aria-hidden={!isOpen}
          className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out ${
            isOpen
              ? 'grid-rows-[1fr] opacity-100 visible'
              : 'grid-rows-[0fr] opacity-0 invisible'
          }`}
        >
          <div className="overflow-hidden">
            <div className="px-3 pb-3 pt-2.5 border-t border-slate-200/80 space-y-2.5">
              {fieldsContent}
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <aside
      className={`no-print w-full lg:w-[365px] xl:w-[390px] shrink-0 bg-white border-b lg:border-b-0 lg:border-r border-slate-200 flex-col ${className || 'flex'}`}
    >
      {/* Original Top 3-Tab Navigation: 제작 설정 / 사례 검색 / 출력 옵션 (100% preserved) */}
      <div className="shrink-0 bg-white lg:bg-slate-50/80 border-b border-slate-200 px-2 lg:px-3.5 lg:pt-2.5 lg:pb-2">
        <div className="grid grid-cols-3 lg:gap-1 lg:p-1 lg:bg-slate-200/80 lg:rounded-lg">
          <button
            type="button"
            onClick={() => handleSwitchSidebarTab('basic')}
            className={`min-h-[42px] lg:min-h-0 flex items-center justify-center gap-1 py-2 lg:py-1.5 px-1.5 border-b-2 lg:border-b-0 lg:rounded-md text-[12px] font-bold transition-[color,background-color,border-color,box-shadow] whitespace-nowrap cursor-pointer ${
              activeTab === 'basic'
                ? 'border-slate-900 text-slate-950 lg:bg-white lg:shadow-xs'
                : 'border-transparent text-slate-500 lg:text-slate-600 hover:text-slate-900'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
            <span>제작 설정</span>
          </button>
          <button
            type="button"
            onClick={() => handleSwitchSidebarTab('search')}
            className={`min-h-[42px] lg:min-h-0 flex items-center justify-center gap-1 py-2 lg:py-1.5 px-1.5 border-b-2 lg:border-b-0 lg:rounded-md text-[12px] font-bold transition-[color,background-color,border-color,box-shadow] whitespace-nowrap cursor-pointer ${
              activeTab === 'search'
                ? 'border-slate-900 text-slate-950 lg:bg-white lg:shadow-xs'
                : 'border-transparent text-slate-500 lg:text-slate-600 hover:text-slate-900'
            }`}
          >
            <Search className="w-3.5 h-3.5 shrink-0" />
            <span>사례 검색</span>
            {pinnedCaseId && (
              <span
                className="w-2 h-2 rounded-full bg-orange-700 shrink-0"
                aria-label="검색 사례 적용 중"
              />
            )}
          </button>
          <button
            type="button"
            onClick={() => handleSwitchSidebarTab('site')}
            className={`min-h-[42px] lg:min-h-0 flex items-center justify-center gap-1 py-2 lg:py-1.5 px-1.5 border-b-2 lg:border-b-0 lg:rounded-md text-[12px] font-bold transition-[color,background-color,border-color,box-shadow] whitespace-nowrap cursor-pointer ${
              activeTab === 'site'
                ? 'border-slate-900 text-slate-950 lg:bg-white lg:shadow-xs'
                : 'border-transparent text-slate-500 lg:text-slate-600 hover:text-slate-900'
            }`}
          >
            <Printer className="w-3.5 h-3.5 shrink-0" />
            <span>출력 옵션</span>
            {siteInfo.inkSaverMode && (
              <span className="w-2 h-2 rounded-full bg-slate-900 shrink-0" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {/* Main Sidebar Body (flows naturally with page; no cramped inner scroll trap) */}
      <div className="p-3.5 space-y-3 flex-1 min-w-0">
        {/* ================================================================ */}
        {/* TAB 1: 제작 설정 (기존 구성 100% 보존)                            */}
        {/* ================================================================ */}
        {activeTab === 'basic' && (
          <>
            {/* Top 1~3 Recommendation Selection Block (visually dimmed when a searched case is pinned, yet remains 100% clickable) */}
            <div className="space-y-2.5">
              {pinnedCaseObj && (
                <div className="flex items-center justify-between gap-2 px-2 py-1 rounded-md bg-slate-100 border border-slate-200 text-[11px] font-bold text-slate-600">
                  <span className="inline-flex items-center gap-1 truncate">
                    <Pin className="w-3 h-3 text-orange-700 shrink-0" />
                    <span className="truncate">검색 사례 고정 중 · 클릭 시 추천 전환</span>
                  </span>
                </div>
              )}

              <div
                data-recommendation-controls="true"
                data-pinned-dimmed={pinnedCaseObj ? 'true' : 'false'}
                className={`space-y-3 transition-opacity ${
                  pinnedCaseObj
                    ? 'opacity-60 hover:opacity-100 focus-within:opacity-100'
                    : 'opacity-100'
                }`}
              >
                {/* 1. Industry Selection */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-[12px] font-bold text-slate-700">1. 업종 선택</label>
                    {isShardLoading && (
                      <span className="inline-flex items-center gap-1 text-[11px] text-orange-700 font-semibold">
                        <Loader2 className="w-3 h-3 animate-spin" />
                        <span>업종 DB 로드 중</span>
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
                    {INDUSTRIES.map((item) => {
                      const active = industry === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => onSelectIndustry(item.id)}
                          className={`min-h-[44px] lg:min-h-0 flex items-center justify-center gap-1.5 py-2 px-2 rounded-md text-[12px] font-semibold transition-[color,background-color,box-shadow] whitespace-nowrap cursor-pointer ${
                            active
                              ? 'bg-slate-900 text-white shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {item.icon}
                          <span>{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 2. KOSHA Source Filter Tabs: FATALITY / SIF / ALL */}
                <div className="space-y-1.5">
                  <span className="block text-[12px] font-bold text-slate-700">
                    2. 공단 데이터 출처 선택 ({industry})
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      onClick={() => onChangeSourceFilter('FATALITY')}
                      className={`relative rounded-lg border px-2 py-2 text-left transition-[color,background-color,border-color,box-shadow] cursor-pointer ${
                        sourceFilter === 'FATALITY'
                          ? 'border-[#C62828] bg-[#FEF2F2] ring-1 ring-[#C62828]'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="text-[11px] font-extrabold text-[#C62828] whitespace-nowrap">
                        최신 사망속보
                      </div>
                      <div className="flex items-center justify-between gap-1 mt-0.5">
                        <span className="text-[11px] font-bold text-slate-600 tabular-nums">
                          {sourceCounts.FATALITY.toLocaleString('ko-KR')}건
                        </span>
                        {hasRecentFatalityNewBadge && (
                          <span className="px-1 py-0.2 rounded bg-[#C62828] text-white text-[10px] font-extrabold leading-tight shrink-0">
                            NEW
                          </span>
                        )}
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => onChangeSourceFilter('SIF')}
                      className={`rounded-lg border px-2 py-2 text-left transition-[color,background-color,border-color,box-shadow] cursor-pointer ${
                        sourceFilter === 'SIF'
                          ? 'border-[#D97706] bg-[#FFFBEB] ring-1 ring-[#D97706]'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="text-[11px] font-extrabold text-[#B45309] whitespace-nowrap">
                        SIF 공식 분석
                      </div>
                      <div className="text-[11px] font-bold text-slate-600 tabular-nums mt-0.5">
                        {sourceCounts.SIF.toLocaleString('ko-KR')}건
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => onChangeSourceFilter('ALL')}
                      className={`rounded-lg border px-2 py-2 text-left transition-[color,background-color,border-color,box-shadow] cursor-pointer ${
                        sourceFilter === 'ALL'
                          ? 'border-[#1E293B] bg-slate-100 ring-1 ring-[#1E293B]'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                      }`}
                    >
                      <div className="text-[11px] font-extrabold text-slate-900 whitespace-nowrap">
                        전체 재해사례
                      </div>
                      <div className="text-[11px] font-bold text-slate-600 tabular-nums mt-0.5">
                        {sourceCounts.ALL.toLocaleString('ko-KR')}건
                      </div>
                    </button>
                  </div>
                </div>

                {/* 3. Equipment-First Primary Dropdown + Collapsible 3-Axis Precision Drill-Down (공종·세부공정·위험요인) */}
                <div className="space-y-2">
                  <label htmlFor="work-type-select" className="block text-[13px] font-bold text-slate-800">
                    3. 기인물 기준 분류
                  </label>
                  <div className="relative">
                    <select
                      id="work-type-select"
                      aria-label="기인물 기준 1차 분류"
                      value={taxonomyFilter.equipGroup}
                      onChange={(e) =>
                        onChangeTaxonomyFilter({
                          ...EMPTY_TAXONOMY_FILTER,
                          equipGroup: e.target.value,
                        })
                      }
                      className="w-full min-h-[44px] lg:min-h-0 appearance-none rounded-lg border border-slate-300 bg-white px-3 py-2.5 pr-9 text-base lg:text-[13px] font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900 cursor-pointer"
                    >
                      <option value="">
                        전체 기인물 ({Math.max(basicScopedCases.length, sourceCounts[sourceFilter] || 0).toLocaleString('ko-KR')}건)
                      </option>
                      {primaryEquipOptions.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label} ({opt.count.toLocaleString('ko-KR')}건)
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="w-4 h-4 text-slate-500 pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
                  </div>

                  {/* Collapsible 3-Axis Precision Drill-Down (surface-tinted, zero card-in-card nesting) */}
                  {basicScopedCases.length > 0 && (
                    <div className="rounded-lg bg-slate-50/90 border border-slate-200/90 overflow-hidden">
                      <button
                        type="button"
                        aria-expanded={basicTaxOpen}
                        aria-controls="basic-taxonomy-drilldown-panel"
                        onClick={() => setBasicTaxOpen((prev) => !prev)}
                        className="w-full min-h-[40px] lg:min-h-0 px-3 py-2 flex items-center justify-between gap-2 text-left hover:bg-slate-100/80 transition-colors cursor-pointer"
                      >
                        <span className="inline-flex items-center gap-1.5 min-w-0 text-[12.5px] font-bold text-slate-800">
                          <Filter className="w-3.5 h-3.5 text-orange-700 shrink-0" />
                          <span className="truncate">
                            정밀 필터 ({basicAxisLabels.tradeLabel}·{basicAxisLabels.subProcessLabel}·위험요인)
                          </span>
                        </span>
                        <span className="inline-flex items-center gap-1.5 shrink-0">
                          {basicTaxActiveCount > 0 ? (
                            <span className="text-[12px] font-extrabold text-orange-800 tabular-nums">
                              {basicTaxActiveCount}개 · {basicFacets.matchedCount.toLocaleString('ko-KR')}건
                            </span>
                          ) : (
                            <span className="text-[12px] font-semibold text-slate-500 tabular-nums">
                              {basicFacets.matchedCount.toLocaleString('ko-KR')}건
                            </span>
                          )}
                          {basicTaxOpen ? (
                            <ChevronUp className="w-4 h-4 text-slate-500" />
                          ) : (
                            <ChevronDown className="w-4 h-4 text-slate-500" />
                          )}
                        </span>
                      </button>

                      {!basicTaxOpen && basicTaxActiveCount > 0 && (
                        <div className="px-3 py-2 flex items-start justify-between gap-2 border-t border-slate-200/80 bg-orange-50/40">
                          <p className="text-[12px] font-semibold text-slate-800 leading-snug keep-all min-w-0">
                            {[
                              taxonomyFilter.tradeGroup
                                ? `${basicAxisLabels.tradeLabel}: ${taxonomyFilter.tradeGroup}`
                                : '',
                              taxonomyFilter.subProcess
                                ? `${basicAxisLabels.subProcessLabel}: ${taxonomyFilter.subProcess}`
                                : '',
                              taxonomyFilter.riskFactorCode
                                ? `위험요인: ${getRiskFactorLabel(taxonomyFilter.riskFactorCode)}`
                                : '',
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                          <button
                            type="button"
                            onClick={() =>
                              onChangeTaxonomyFilter({
                                ...EMPTY_TAXONOMY_FILTER,
                                equipGroup: taxonomyFilter.equipGroup,
                              })
                            }
                            className="text-[12px] font-bold text-orange-800 hover:underline shrink-0 cursor-pointer"
                          >
                            초기화
                          </button>
                        </div>
                      )}

                      {basicTaxOpen && (
                        <div
                          id="basic-taxonomy-drilldown-panel"
                          className="px-3 pb-3 pt-2.5 border-t border-slate-200/80 space-y-2.5"
                        >
                          <div className="space-y-1">
                            <label htmlFor="tax-trade-select" className="block text-[12px] font-bold text-slate-700">
                              {basicAxisLabels.tradeLabel} (대분류)
                            </label>
                            <div className="relative">
                              <select
                                id="tax-trade-select"
                                value={taxonomyFilter.tradeGroup}
                                onChange={(e) =>
                                  onChangeTaxonomyFilter(
                                    pruneTaxonomyFilter(basicScopedCases, {
                                      ...taxonomyFilter,
                                      tradeGroup: e.target.value,
                                    })
                                  )
                                }
                                className="w-full min-h-[42px] lg:min-h-0 appearance-none rounded-md border border-slate-300 bg-white px-2.5 py-2 pr-8 text-base lg:text-[12.5px] font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900 cursor-pointer"
                              >
                                <option value="">전체 {basicAxisLabels.tradeLabel}</option>
                                {basicFacets.tradeGroups.map((opt) => (
                                  <option key={opt.value} value={opt.value}>
                                    {opt.label} ({opt.count.toLocaleString('ko-KR')}건)
                                  </option>
                                ))}
                              </select>
                              <ChevronDown className="w-3.5 h-3.5 text-slate-500 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                            </div>
                          </div>

                          <div className="space-y-1">
                            <label htmlFor="tax-subproc-select" className="block text-[12px] font-bold text-slate-700">
                              {basicAxisLabels.subProcessLabel === '세부공정'
                                ? '세부공정 · 단위작업'
                                : basicAxisLabels.subProcessLabel}
                            </label>
                            <div className="relative">
                              <select
                                id="tax-subproc-select"
                                value={taxonomyFilter.subProcess}
                                onChange={(e) =>
                                  onChangeTaxonomyFilter(
                                    pruneTaxonomyFilter(basicScopedCases, {
                                      ...taxonomyFilter,
                                      subProcess: e.target.value,
                                    })
                                  )
                                }
                                className="w-full min-h-[42px] lg:min-h-0 appearance-none rounded-md border border-slate-300 bg-white px-2.5 py-2 pr-8 text-base lg:text-[12.5px] font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900 cursor-pointer"
                              >
                                <option value="">전체 {basicAxisLabels.subProcessLabel}</option>
                                {basicFacets.subProcesses.map((opt) => (
                                  <option key={opt.value} value={opt.value}>
                                    {opt.label} ({opt.count.toLocaleString('ko-KR')}건)
                                  </option>
                                ))}
                              </select>
                              <ChevronDown className="w-3.5 h-3.5 text-slate-500 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                            </div>
                          </div>

                          <div className="space-y-1">
                            <label htmlFor="tax-risk-select" className="block text-[12px] font-bold text-slate-700">
                              핵심 위험요인
                            </label>
                            <div className="relative">
                              <select
                                id="tax-risk-select"
                                value={taxonomyFilter.riskFactorCode}
                                onChange={(e) =>
                                  onChangeTaxonomyFilter(
                                    pruneTaxonomyFilter(basicScopedCases, {
                                      ...taxonomyFilter,
                                      riskFactorCode: e.target.value,
                                    })
                                  )
                                }
                                className="w-full min-h-[42px] lg:min-h-0 appearance-none rounded-md border border-slate-300 bg-white px-2.5 py-2 pr-8 text-base lg:text-[12.5px] font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900 cursor-pointer"
                              >
                                <option value="">전체 위험요인</option>
                                {basicFacets.riskFactors.map((opt) => (
                                  <option key={opt.value} value={opt.value}>
                                    {opt.label} ({opt.count.toLocaleString('ko-KR')}건)
                                  </option>
                                ))}
                              </select>
                              <ChevronDown className="w-3.5 h-3.5 text-slate-500 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                            </div>
                          </div>

                          <div className="pt-0.5 flex items-center justify-between gap-2 text-[12px]">
                            <span className="font-semibold text-slate-600 tabular-nums">
                              조건 일치 <strong className="text-slate-900">{basicFacets.matchedCount.toLocaleString('ko-KR')}건</strong>
                            </span>
                            {basicTaxActiveCount > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  onChangeTaxonomyFilter({
                                    ...EMPTY_TAXONOMY_FILTER,
                                    equipGroup: taxonomyFilter.equipGroup,
                                  })
                                }
                                className="inline-flex items-center gap-1 text-orange-800 hover:underline font-bold cursor-pointer"
                              >
                                <RotateCcw className="w-3 h-3" />
                                <span>세부 필터 초기화</span>
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Pinned Case Indicator (if active from Search tab) */}
            {pinnedCaseObj && (
              <div className="rounded-lg border border-orange-300 bg-orange-50 px-3 py-2 space-y-1.5 text-[11px]">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 font-extrabold text-orange-800">
                    <Pin className="w-3 h-3 shrink-0" />
                    <span>직접 선택 사례 고정 중 ({pinnedCaseObj.industry})</span>
                  </span>
                  <button
                    type="button"
                    onClick={onClearPinnedCase}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white border border-orange-300 text-orange-900 hover:bg-orange-100 text-[11px] font-extrabold shrink-0 cursor-pointer"
                  >
                    <RotateCcw className="w-2.5 h-2.5" />
                    <span>추천 사례로 전환</span>
                  </button>
                </div>
                <p className="text-slate-800 font-semibold leading-snug keep-all">
                  {pinnedCaseObj.title}
                </p>
              </div>
            )}

            {/* Primary Generate CTA */}
            <div className="space-y-2">
              <button
                type="button"
                onClick={onRegenerate}
                className="w-full min-h-[46px] lg:min-h-0 py-2.5 px-4 rounded-lg bg-orange-700 hover:bg-orange-800 active:scale-[0.99] text-white font-bold text-[13px] flex items-center justify-center gap-2 shadow-xs transition-[background-color,transform,box-shadow] cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className={`w-4 h-4 shrink-0 ${isShardLoading ? 'animate-spin' : ''}`} />
                <span>다른 사례로 새로운 교육자료 제작</span>
              </button>

              <button
                type="button"
                onClick={onOpenWeeklyPackage}
                className="w-full min-h-[42px] lg:min-h-0 py-2 px-3.5 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-800 font-bold text-[12.5px] flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                <CalendarDays className="w-3.5 h-3.5 text-orange-700 shrink-0" />
                <span>주간 5일분(월~금) TBM 패키지</span>
              </button>
            </div>

            <hr className="border-slate-200" />

            {/* Unified 6 Common Options (identical order to [사례 검색] STEP 2) */}
            {renderOutputFormatBlock('4. 출력 형식')}

            {renderVariationOptionBlock('5. 교육 구성 변주 옵션', 'variation-select')}

            {renderPrintLayoutSettings()}

            {renderSiteMetadataBlock({
              collapsible: true,
              panelId: 'basic-site-info-panel',
              isOpen: basicSiteInfoOpen,
              onToggle: () => setBasicSiteInfoOpen((prev) => !prev),
            })}

            <hr className="border-slate-200" />

            {renderSeasonalRiskBlock()}

            {renderForeignLanguageBlock('foreign-lang-select')}
          </>
        )}

        {/* ================================================================ */}
        {/* TAB 2: 사례 검색 (STEP 1 자동 닫힘/재클릭 복원 + STEP 2 제작 옵션) */}
        {/* ================================================================ */}
        {activeTab === 'search' && (
          <div className="space-y-4">
            {/* STEP 1 inside Search Tab: Cross-Industry Search + Auto-Collapse Summary Card */}
            <section
              aria-label="사례 검색 및 선택"
              className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[13px] font-extrabold text-slate-900 truncate tabular-nums">
                  전체 DB 검색 ({filteredSearchResults.length.toLocaleString('ko-KR')}건)
                </h2>
                {isSearchShardsLoading ? (
                  <span className="inline-flex items-center gap-1 text-[11px] text-orange-700 font-bold shrink-0">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    <span>전 업종 로드 중</span>
                  </span>
                ) : (
                  !(isSearchCollapsed && Boolean(pinnedCaseId)) &&
                  pinnedCaseId && (
                    <button
                      type="button"
                      onClick={() => setIsSearchCollapsed(true)}
                      className="inline-flex items-center gap-0.5 text-[11px] font-bold text-orange-700 hover:text-orange-900 shrink-0 cursor-pointer"
                    >
                      <span>요약으로 접기</span>
                      <ChevronUp className="w-3 h-3" />
                    </button>
                  )
                )}
              </div>

              {isSearchCollapsed && Boolean(pinnedCaseId) ? (
                /* Collapsed Summary Card (56~64px) + Re-click Restore + ◀/▶ Quick Compare */
                <div className="space-y-1.5">
                  <div className="rounded-lg border-2 border-orange-500 bg-white shadow-xs overflow-hidden flex items-stretch min-h-[60px]">
                    <button
                      type="button"
                      onClick={() => setIsSearchCollapsed(false)}
                      aria-label="선택된 사례 요약 카드 다시 클릭해 목록 열기"
                      className="flex-1 min-w-0 px-2.5 py-2 text-left hover:bg-orange-50/50 transition-colors cursor-pointer flex flex-col justify-center gap-0.5"
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1 min-w-0">
                          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-700 text-white text-[10px] font-extrabold shrink-0">
                            <CheckCircle2 className="w-2.5 h-2.5 shrink-0" />
                            <span>적용 중</span>
                          </span>
                          <span
                            className="px-1.5 py-0.5 rounded text-[10px] font-extrabold text-white shrink-0"
                            style={{ backgroundColor: activeBadge.color }}
                          >
                            {activeBadge.label}
                          </span>
                          <span className="text-[10px] font-bold text-slate-600 truncate">
                            {activeCase.industry}
                          </span>
                        </div>
                        <span className="inline-flex items-center gap-0.5 text-[10px] font-extrabold text-orange-700 shrink-0 whitespace-nowrap">
                          <span>목록 열기</span>
                          <ChevronDown className="w-3 h-3" />
                        </span>
                      </div>
                      <p className="text-[12px] font-extrabold text-slate-900 truncate">
                        {activeCase.title}
                      </p>
                    </button>

                    {filteredSearchResults.length > 1 && (
                      <div className="shrink-0 flex items-center border-l border-slate-200 bg-slate-50 px-1 gap-0.5">
                        <button
                          type="button"
                          onClick={() => handleStepSearchResult(-1)}
                          disabled={activeSearchIndex <= 0}
                          aria-label="이전 검색 사례로 전환"
                          title="이전 검색 사례"
                          className="min-w-[32px] min-h-[40px] lg:min-w-[26px] lg:min-h-[34px] rounded hover:bg-slate-200 disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center text-slate-800 cursor-pointer"
                        >
                          <ChevronLeft className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleStepSearchResult(1)}
                          disabled={
                            activeSearchIndex >= 0 &&
                            activeSearchIndex >= filteredSearchResults.length - 1
                          }
                          aria-label="다음 검색 사례로 전환"
                          title="다음 검색 사례"
                          className="min-w-[32px] min-h-[40px] lg:min-w-[26px] lg:min-h-[34px] rounded hover:bg-slate-200 disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center text-slate-800 cursor-pointer"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2 px-0.5 text-[11px]">
                    <span className="text-slate-600 font-semibold tabular-nums truncate">
                      {activeSearchIndex >= 0
                        ? `검색 결과 ${activeSearchIndex + 1} / ${filteredSearchResults.length.toLocaleString('ko-KR')}건`
                        : `검색 결과 ${filteredSearchResults.length.toLocaleString('ko-KR')}건`}
                      {searchQuery.trim() ? ` · “${searchQuery.trim()}”` : ''}
                    </span>
                    <button
                      type="button"
                      onClick={onClearPinnedCase}
                      className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-950 font-bold underline underline-offset-2 shrink-0 cursor-pointer"
                    >
                      <RotateCcw className="w-2.5 h-2.5" />
                      <span>추천 사례로 전환</span>
                    </button>
                  </div>
                </div>
              ) : (
                /* Expanded Search Box + Industry/Source Chips + 5-item Paginated List (NO inner scroll trap) */
                <div className="space-y-2.5">
                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="case-search-input"
                      type="text"
                      value={searchQuery}
                      onChange={(e) => {
                        setSearchQuery(e.target.value);
                        setSearchPage(1);
                      }}
                      placeholder="업종·기인물·작업·지역 검색 (예: 제조업 끼임, 비계)"
                      className="w-full min-h-[44px] lg:min-h-0 rounded-lg border border-slate-300 bg-white pl-9 pr-8 py-2 text-base lg:text-[12px] text-slate-900 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-900"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery('');
                          setSearchPage(1);
                        }}
                        aria-label="검색어 지우기"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800 cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  {/* Industry Scope Segmented Bar */}
                  <div className="grid grid-cols-4 gap-0.5 p-0.5 rounded-lg bg-slate-200/75">
                    {(
                      [
                        { id: 'ALL', label: '전체 업종' },
                        { id: '건설현장', label: '건설현장' },
                        { id: '제조업', label: '제조업' },
                        { id: '서비스업', label: '서비스업' },
                      ] as const
                    ).map((chip) => (
                      <button
                        key={chip.id}
                        type="button"
                        onClick={() => {
                          setSearchIndustryFilter(chip.id);
                          setSearchPage(1);
                        }}
                        className={`py-1.5 px-1 rounded-md text-[12px] font-bold transition-[color,background-color,box-shadow] cursor-pointer truncate ${
                          searchIndustryFilter === chip.id
                            ? 'bg-slate-900 text-white shadow-xs'
                            : 'text-slate-700 hover:text-slate-950'
                        }`}
                      >
                        {chip.label}
                      </button>
                    ))}
                  </div>

                  {/* Source Filter Segmented Bar + Precision Filter Toggle */}
                  <div className="space-y-1.5">
                    <div className="grid grid-cols-4 gap-0.5 p-0.5 rounded-lg bg-slate-200/75">
                      {(
                        [
                          { id: 'ALL', label: '전체 출처' },
                          { id: 'FATALITY', label: '사망속보' },
                          { id: 'SIF', label: 'SIF 분석' },
                          { id: 'CASE', label: '국내사례' },
                        ] as const
                      ).map((chip) => (
                        <button
                          key={chip.id}
                          type="button"
                          onClick={() => {
                            setSearchSourceFilter(chip.id);
                            setSearchPage(1);
                          }}
                          className={`py-1.5 px-1 rounded-md text-[11.5px] font-bold transition-[color,background-color,box-shadow] cursor-pointer truncate ${
                            searchSourceFilter === chip.id
                              ? 'bg-slate-900 text-white shadow-xs'
                              : 'text-slate-700 hover:text-slate-950'
                          }`}
                        >
                          {chip.label}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      aria-expanded={searchTaxOpen}
                      aria-controls="search-taxonomy-panel"
                      onClick={() => setSearchTaxOpen((prev) => !prev)}
                      className={`w-full inline-flex items-center justify-between gap-1.5 px-3 py-1.5 rounded-lg text-[12px] font-bold transition-colors cursor-pointer ${
                        searchPrecisionActiveCount > 0
                          ? 'bg-orange-700 text-white'
                          : searchTaxOpen
                            ? 'bg-slate-900 text-white'
                            : 'bg-white border border-slate-300 text-slate-800 hover:bg-slate-100'
                      }`}
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <Filter className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          정밀 필터{searchPrecisionActiveCount > 0 ? ` (${searchPrecisionActiveCount})` : ''}
                        </span>
                      </span>
                      {searchTaxOpen ? (
                        <ChevronUp className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                      )}
                    </button>
                  </div>

                  {/* Active Search Precision Filter Summary Strip (when collapsed) */}
                  {!searchTaxOpen && searchPrecisionActiveCount > 0 && (
                    <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-lg border border-orange-200 bg-orange-50/70 px-2.5 py-1.5">
                      <div className="flex flex-wrap items-center gap-1 min-w-0">
                        {searchMeasureFilter !== 'ALL' && (
                          <span className="px-1.5 py-0.5 rounded bg-white border border-orange-300 text-orange-900 text-[10px] font-bold">
                            {MEASURE_SOURCE_FILTER_OPTIONS.find((o) => o.id === searchMeasureFilter)?.label}
                          </span>
                        )}
                        {effectiveSearchTaxFilter.equipGroup && (
                          <span className="px-1.5 py-0.5 rounded bg-white border border-orange-300 text-orange-900 text-[10px] font-bold truncate max-w-[140px]">
                            {getEquipGroupLabel(effectiveSearchTaxFilter.equipGroup)}
                          </span>
                        )}
                        {effectiveSearchTaxFilter.riskFactorCode && (
                          <span className="px-1.5 py-0.5 rounded bg-white border border-orange-300 text-orange-900 text-[10px] font-bold truncate max-w-[140px]">
                            {getRiskFactorLabel(effectiveSearchTaxFilter.riskFactorCode)}
                          </span>
                        )}
                        {effectiveSearchTaxFilter.subProcess && (
                          <span className="px-1.5 py-0.5 rounded bg-white border border-orange-300 text-orange-900 text-[10px] font-bold truncate max-w-[140px]">
                            {effectiveSearchTaxFilter.subProcess}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setSearchTaxFilter(EMPTY_TAXONOMY_FILTER);
                          setSearchMeasureFilter('ALL');
                          setSearchPage(1);
                        }}
                        className="text-[10px] font-extrabold text-orange-800 hover:underline shrink-0 cursor-pointer"
                      >
                        초기화
                      </button>
                    </div>
                  )}

                  {/* Collapsible 4-Axis Search Precision Filter Panel */}
                  {searchTaxOpen && (
                    <div
                      id="search-taxonomy-panel"
                      className="rounded-lg border border-slate-200 bg-white p-2.5 space-y-2"
                    >
                      <div className="space-y-1">
                        <span className="block text-[10.5px] font-bold text-slate-600">
                          대책 출처 기준
                        </span>
                        <div className="flex flex-wrap items-center gap-1">
                          {MEASURE_SOURCE_FILTER_OPTIONS.map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => {
                                setSearchMeasureFilter(opt.id);
                                setSearchPage(1);
                              }}
                              className={`px-2 py-0.5 rounded text-[10.5px] font-bold transition-colors cursor-pointer ${
                                searchMeasureFilter === opt.id
                                  ? 'bg-emerald-700 text-white'
                                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-1.5">
                        <div className="relative">
                          <select
                            id="search-tax-equip-select"
                            aria-label="검색 기인물 그룹 필터"
                            value={effectiveSearchTaxFilter.equipGroup}
                            onChange={(e) => {
                              setSearchTaxFilter(
                                pruneTaxonomyFilter(searchFacetBaseCases, {
                                  ...effectiveSearchTaxFilter,
                                  equipGroup: e.target.value,
                                })
                              );
                              setSearchPage(1);
                            }}
                            className="w-full min-h-[38px] lg:min-h-0 appearance-none rounded-md border border-slate-300 bg-white px-2.5 py-1.5 pr-8 text-base lg:text-[11px] font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900 cursor-pointer"
                          >
                            <option value="">
                              기인물 기준: 전체 ({searchFacetBaseCases.length.toLocaleString('ko-KR')}건)
                            </option>
                            {searchFacets.equipGroups.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label} ({opt.count.toLocaleString('ko-KR')}건)
                              </option>
                            ))}
                          </select>
                          <ChevronDown className="w-3.5 h-3.5 text-slate-500 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                        </div>

                        <div className="relative">
                          <select
                            id="search-tax-trade-select"
                            aria-label="검색 공종 대분류 필터"
                            value={effectiveSearchTaxFilter.tradeGroup}
                            onChange={(e) => {
                              setSearchTaxFilter(
                                pruneTaxonomyFilter(searchFacetBaseCases, {
                                  ...effectiveSearchTaxFilter,
                                  tradeGroup: e.target.value,
                                })
                              );
                              setSearchPage(1);
                            }}
                            className="w-full min-h-[38px] lg:min-h-0 appearance-none rounded-md border border-slate-300 bg-white px-2.5 py-1.5 pr-8 text-base lg:text-[11px] font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900 cursor-pointer"
                          >
                            <option value="">{searchAxisLabels.tradeLabel} (대분류): 전체</option>
                            {searchFacets.tradeGroups.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label} ({opt.count.toLocaleString('ko-KR')}건)
                              </option>
                            ))}
                          </select>
                          <ChevronDown className="w-3.5 h-3.5 text-slate-500 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                        </div>

                        <div className="relative">
                          <select
                            id="search-tax-subproc-select"
                            aria-label="검색 세부공정 필터"
                            value={effectiveSearchTaxFilter.subProcess}
                            onChange={(e) => {
                              setSearchTaxFilter(
                                pruneTaxonomyFilter(searchFacetBaseCases, {
                                  ...effectiveSearchTaxFilter,
                                  subProcess: e.target.value,
                                })
                              );
                              setSearchPage(1);
                            }}
                            className="w-full min-h-[38px] lg:min-h-0 appearance-none rounded-md border border-slate-300 bg-white px-2.5 py-1.5 pr-8 text-base lg:text-[11px] font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900 cursor-pointer"
                          >
                            <option value="">
                              {searchAxisLabels.subProcessLabel === '세부공정'
                                ? '세부공정 · 단위작업'
                                : searchAxisLabels.subProcessLabel}: 전체
                            </option>
                            {searchFacets.subProcesses.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label} ({opt.count.toLocaleString('ko-KR')}건)
                              </option>
                            ))}
                          </select>
                          <ChevronDown className="w-3.5 h-3.5 text-slate-500 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                        </div>

                        <div className="relative">
                          <select
                            id="search-tax-risk-select"
                            aria-label="검색 위험요인 필터"
                            value={effectiveSearchTaxFilter.riskFactorCode}
                            onChange={(e) => {
                              setSearchTaxFilter(
                                pruneTaxonomyFilter(searchFacetBaseCases, {
                                  ...effectiveSearchTaxFilter,
                                  riskFactorCode: e.target.value,
                                })
                              );
                              setSearchPage(1);
                            }}
                            className="w-full min-h-[38px] lg:min-h-0 appearance-none rounded-md border border-slate-300 bg-white px-2.5 py-1.5 pr-8 text-base lg:text-[11px] font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900 cursor-pointer"
                          >
                            <option value="">핵심 위험요인: 전체</option>
                            {searchFacets.riskFactors.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label} ({opt.count.toLocaleString('ko-KR')}건)
                              </option>
                            ))}
                          </select>
                          <ChevronDown className="w-3.5 h-3.5 text-slate-500 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-0.5 text-[11px]">
                        <span className="font-semibold text-slate-600 tabular-nums">
                          필터 일치 <strong className="text-slate-900">{filteredSearchResults.length.toLocaleString('ko-KR')}건</strong>
                        </span>
                        {searchPrecisionActiveCount > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setSearchTaxFilter(EMPTY_TAXONOMY_FILTER);
                              setSearchMeasureFilter('ALL');
                              setSearchPage(1);
                            }}
                            className="inline-flex items-center gap-1 text-orange-800 hover:underline font-bold cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>정밀 필터 초기화</span>
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {/* 5-per-page Fixed-Height Compact Result Cards (exact px math, immune to rem zoom, zero button shift) */}
                  <div
                    className={`flex flex-col gap-[6px] ${
                      totalSearchPages > 1 ? 'h-[394px]' : ''
                    }`}
                  >
                    {visibleSearchResults.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-slate-300 bg-white p-4 text-center space-y-2">
                        <p className="text-[12px] text-slate-600 font-medium">
                          검색 조건과 일치하는 사례가 없습니다.
                        </p>
                        {(searchQuery.trim() ||
                          searchIndustryFilter !== 'ALL' ||
                          searchSourceFilter !== 'ALL' ||
                          searchPrecisionActiveCount > 0) && (
                          <button
                            type="button"
                            onClick={() => {
                              setSearchQuery('');
                              setSearchIndustryFilter('ALL');
                              setSearchSourceFilter('ALL');
                              setSearchMeasureFilter('ALL');
                              setSearchTaxFilter(EMPTY_TAXONOMY_FILTER);
                              setSearchPage(1);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-300 bg-slate-50 hover:bg-slate-100 text-[11px] font-bold text-slate-800 cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>검색·정밀 필터 초기화</span>
                          </button>
                        )}
                      </div>
                    ) : (
                      visibleSearchResults.map((item) => {
                        const isStd = isStandardModelCase(item);
                        const st: SourceType = item.source_type || 'CASE';
                        const badge = getCaseShortBadge(item);
                        const isSelected = item.id === activeCaseId;
                        const isNew =
                          !isStd && st === 'FATALITY' && isOccurredWithinDays(item.occurred_date, 30);
                        const isSifMatchedFatal =
                          !isStd && st === 'FATALITY' && item.measure_source === 'kosha_sif_matched';

                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => handleSelectSearchCase(item)}
                            title={`${item.industry} · ${item.sub_process || item.work_type} · ${getRiskFactorLabel(item.risk_factor_code) || item.hazard_type} · ${item.equipment} · ${item.title}`}
                            className={`w-full h-[74px] shrink-0 text-left rounded-lg border px-[10px] py-[7px] flex flex-col justify-center overflow-hidden transition-[color,background-color,border-color,box-shadow] cursor-pointer keep-all ${
                              isSelected
                                ? 'border-orange-400 border-l-4 border-l-orange-700 bg-orange-50/75'
                                : 'border-slate-200 bg-white hover:border-slate-400 hover:bg-slate-50/70'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1.5 h-[18px] mb-[4px] shrink-0">
                              <div className="flex items-center gap-1 min-w-0 flex-nowrap overflow-hidden">
                                {isSelected && (
                                  <span className="px-1.5 py-0.5 rounded-sm bg-emerald-700 text-white text-[10px] font-bold shrink-0">
                                    ✓ 적용 중
                                  </span>
                                )}
                                <span
                                  className="px-1.5 py-0.5 rounded-sm text-[10px] font-bold text-white shrink-0"
                                  style={{ backgroundColor: badge.color }}
                                >
                                  {badge.label}
                                </span>
                                {isSifMatchedFatal && (
                                  <span className="px-1 py-0.5 rounded-sm bg-emerald-50 text-emerald-900 border border-emerald-300 text-[9.5px] font-bold shrink-0">
                                    SIF권고
                                  </span>
                                )}
                                <span className="text-[10px] font-medium text-slate-600 truncate">
                                  {item.industry} · {item.hazard_type} · {item.equipment}
                                </span>
                              </div>
                              {item.occurred_date && (
                                <span className="text-[10px] font-normal text-slate-500 tabular-nums shrink-0">
                                  {formatOccurredDateLabel(item.occurred_date)}
                                </span>
                              )}
                            </div>
                            <p className="text-[12px] font-bold text-slate-900 leading-[1.35] line-clamp-2">
                              {item.title}
                            </p>
                          </button>
                        );
                      })
                    )}
                  </div>

                  {/* Pagination Bar (< 1 / N >) */}
                  {totalSearchPages > 1 && (
                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <button
                        type="button"
                        disabled={safeSearchPage <= 1}
                        onClick={() =>
                          setSearchPage((p) => Math.max(1, Math.min(p, totalSearchPages) - 1))
                        }
                        className="min-h-[44px] lg:min-h-[32px] inline-flex items-center gap-0.5 px-3 lg:px-2.5 py-1 rounded-md border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed text-[12px] lg:text-[11px] font-bold text-slate-800 cursor-pointer"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                        <span>이전</span>
                      </button>
                      <span className="text-[11px] font-extrabold text-slate-700 tabular-nums">
                        {safeSearchPage} / {totalSearchPages}
                      </span>
                      <button
                        type="button"
                        disabled={safeSearchPage >= totalSearchPages}
                        onClick={() =>
                          setSearchPage((p) =>
                            Math.min(totalSearchPages, Math.min(p, totalSearchPages) + 1)
                          )
                        }
                        className="min-h-[44px] lg:min-h-[32px] inline-flex items-center gap-0.5 px-3 lg:px-2.5 py-1 rounded-md border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed text-[12px] lg:text-[11px] font-bold text-slate-800 cursor-pointer"
                      >
                        <span>다음</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  {pinnedCaseId && (
                    <div className="pt-1 border-t border-slate-200 flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-slate-500 truncate">
                        사례 클릭 시 요약으로 자동 접힙니다.
                      </span>
                      <button
                        type="button"
                        onClick={onClearPinnedCase}
                        className="inline-flex items-center gap-1 text-orange-700 hover:text-orange-900 font-bold shrink-0 cursor-pointer"
                      >
                        <RotateCcw className="w-2.5 h-2.5" />
                        <span>추천 사례로 전환</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* STEP 2 inside Search Tab: Output Format / Variation / Print & Legal / Site / Season / Language */}
            <section aria-label="선택 사례 제작 옵션" className="space-y-3.5">
              <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-200">
                <h2 className="text-[13px] font-extrabold text-slate-900 truncate">
                  선택 사례 제작 · 출력 옵션
                </h2>
                <span className="text-[11.5px] font-semibold text-slate-500 truncate">
                  {activeCase.industry} · {activeCase.hazard_type}
                </span>
              </div>

              {renderOutputFormatBlock('1. 출력 형식')}
              {renderVariationOptionBlock('2. 교육 구성 변주 옵션', 'search-variation-select')}
              {renderPrintLayoutSettings()}
              {renderSiteMetadataBlock({
                collapsible: true,
                panelId: 'search-site-info-panel',
                isOpen: searchSiteInfoOpen,
                onToggle: () => setSearchSiteInfoOpen((prev) => !prev),
              })}

              <hr className="border-slate-200" />

              {renderSeasonalRiskBlock()}
              {renderForeignLanguageBlock('search-foreign-lang-select')}
            </section>
          </div>
        )}

        {/* ================================================================ */}
        {/* TAB 3: 출력 옵션 (기존 구성 100% 보존: 인쇄·현장명/로고·대책 프리셋) */}
        {/* ================================================================ */}
        {activeTab === 'site' && (
          <div className="space-y-4">
            {renderPrintLayoutSettings()}

            {renderSiteMetadataBlock()}

            {/* Field Custom Measure Presets (localStorage, paginated 5 per page) */}
            <div className="space-y-2 pt-2 border-t border-slate-200">
              <div className="flex items-center justify-between gap-2">
                <span className="block text-[12px] font-bold text-slate-800">
                  자주 쓰는 현장 추가 대책 프리셋 ({measurePresets.length}건)
                </span>
                {totalPresetPages > 1 && (
                  <span className="text-[11px] font-bold text-slate-500 tabular-nums">
                    {safePresetPage} / {totalPresetPages} 페이지
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500">
                클릭하면 현재 교육자료의 예방대책 항목에 즉시 추가됩니다. (최대 50건 저장 · 5건씩 페이지 분할)
              </p>

              <div className="space-y-1">
                {visibleMeasurePresets.map((preset, localIdx) => {
                  const absoluteIdx = presetPageStart + localIdx;
                  return (
                    <div
                      key={`${absoluteIdx}-${preset.slice(0, 12)}`}
                      className="flex items-center justify-between gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px]"
                    >
                      <button
                        type="button"
                        onClick={() => onAppendPresetMeasure(preset)}
                        className="flex-1 text-left font-medium text-slate-800 hover:text-orange-700 leading-snug keep-all cursor-pointer"
                        title="클릭하여 현재 예방대책에 추가"
                      >
                        + {preset}
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveMeasurePreset(absoluteIdx)}
                        aria-label="프리셋 삭제"
                        className="text-slate-500 hover:text-red-700 p-0.5 shrink-0 transition-colors cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>

              {totalPresetPages > 1 && (
                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <button
                    type="button"
                    disabled={safePresetPage <= 1}
                    onClick={() =>
                      setPresetPage((p) => Math.max(1, Math.min(p, totalPresetPages) - 1))
                    }
                    className="inline-flex items-center gap-0.5 px-2 py-1 rounded border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed text-[11px] font-bold text-slate-700 cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    <span>이전</span>
                  </button>
                  <div className="flex items-center gap-1">
                    {Array.from({ length: totalPresetPages }, (_, i) => i + 1).map((pageNum) => (
                      <button
                        key={pageNum}
                        type="button"
                        onClick={() => setPresetPage(pageNum)}
                        className={`min-w-[22px] h-6 px-1.5 rounded text-[11px] font-bold tabular-nums transition-colors cursor-pointer ${
                          pageNum === safePresetPage
                            ? 'bg-slate-900 text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        {pageNum}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    disabled={safePresetPage >= totalPresetPages}
                    onClick={() =>
                      setPresetPage((p) =>
                        Math.min(totalPresetPages, Math.min(p, totalPresetPages) + 1)
                      )
                    }
                    className="inline-flex items-center gap-0.5 px-2 py-1 rounded border border-slate-200 bg-white hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed text-[11px] font-bold text-slate-700 cursor-pointer"
                  >
                    <span>다음</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              <div className="flex items-center gap-1.5 pt-0.5">
                <input
                  type="text"
                  value={newPresetInput}
                  onChange={(e) => setNewPresetInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleSubmitNewPreset();
                    }
                  }}
                  placeholder="현장 고유 안전수칙 프리셋 등록..."
                  className="flex-1 min-w-0 min-h-[44px] lg:min-h-0 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-base lg:text-[12px] text-slate-900 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
                <button
                  type="button"
                  onClick={handleSubmitNewPreset}
                  className="shrink-0 min-h-[44px] lg:min-h-0 px-3 lg:px-2.5 py-1.5 rounded-md bg-slate-800 hover:bg-slate-900 text-white text-[12px] lg:text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>저장</span>
                </button>
              </div>
            </div>

            {/* Restored Business Custom Accident Case JSON Merge Accordion */}
            <div className="pt-3 border-t border-slate-200">
              <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
                <button
                  type="button"
                  aria-expanded={customJsonOpen}
                  onClick={() => setCustomJsonOpen((prev) => !prev)}
                  className="w-full min-h-[44px] lg:min-h-0 px-3 py-2 flex items-center justify-between gap-2 text-left bg-slate-50/80 hover:bg-slate-100/80 transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <span className="block text-[12px] font-bold text-slate-800">
                      사업장 자체 사고사례 JSON 병합
                    </span>
                    <span className="block text-[10.5px] text-slate-500 tabular-nums">
                      누적 DB {totalDbCount.toLocaleString()}건 · 자체 추가 {customDbCount}건
                    </span>
                  </div>
                  {customJsonOpen ? (
                    <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                  )}
                </button>
                {customJsonOpen && (
                  <div className="px-3 py-2.5 border-t border-slate-200 space-y-2 bg-white">
                    <p className="text-[11px] text-slate-600 leading-snug keep-all">
                      사업장 고유 아차사고·재해사례 JSON을 브라우저 메모리에 즉시 병합해 교육자료로 생성할 수 있습니다. (외부 서버 전송 없음)
                    </p>
                    <input
                      ref={jsonFileInputRef}
                      type="file"
                      accept=".json,application/json"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) onUploadJsonFile(f);
                        e.target.value = '';
                      }}
                    />
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => jsonFileInputRef.current?.click()}
                        className="min-h-[40px] lg:min-h-0 py-1.5 px-2.5 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-[11.5px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5 shrink-0" />
                        <span>JSON 업로드</span>
                      </button>
                      <button
                        type="button"
                        onClick={onDownloadSampleJson}
                        className="min-h-[40px] lg:min-h-0 py-1.5 px-2.5 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-[11.5px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5 shrink-0" />
                        <span>샘플 JSON</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Admin-only Screen Diagnostic Metadata Mode (default OFF; always hidden in print/PNG/PPTX) */}
            <div className="pt-2">
              <div className="rounded-lg border border-slate-200 bg-slate-50/80 px-3 py-2.5">
                <label className="flex items-center justify-between gap-3 cursor-pointer select-none">
                  <div className="min-w-0">
                    <span className="block text-[12.5px] font-bold text-slate-800">
                      관리자 모드 (내부 코드·상세 출처 표시)
                    </span>
                    <span className="block text-[11px] text-slate-500 leading-snug mt-0.5 keep-all">
                      사례코드·API 동기화일·매칭 기준·고시 제외 내역을 화면에서만 표시합니다. (인쇄·이미지·PPTX 자동 제외)
                    </span>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-label="관리자 모드 (내부 코드·상세 출처 표시)"
                    aria-checked={Boolean(siteInfo.showAdminMeta)}
                    onClick={() =>
                      onUpdateSiteInfo({ showAdminMeta: !siteInfo.showAdminMeta })
                    }
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                      siteInfo.showAdminMeta ? 'bg-slate-900' : 'bg-slate-300'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                        siteInfo.showAdminMeta ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </label>
              </div>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
