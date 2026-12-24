import React, { Suspense, lazy, startTransition, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  Image as ImageIcon,
  Copy,
  Printer,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  Loader2,
  X,
  RotateCcw,
  BookOpen,
  Share2,
  SlidersHorizontal,
  Eye,
  Pencil,
  Maximize2,
  Minimize2,
  Lock,
  FileText,
  Link2,
  WifiOff,
  ClipboardList,
} from 'lucide-react';
import { SEED_ACCIDENT_CASES } from './data/seedCases';
import {
  AccidentCase,
  CaseEditableOverride,
  CustomSiteInfo,
  EducationHistoryRecord,
  GeneratedMaterial,
  INDUSTRY_WORK_TYPES,
  IndustryType,
  MetaSummaryData,
  OutputFormat,
  RefsLegalData,
  RefsMediaI18nData,
  SourceFilterTab,
  TaxonomyFilter,
  TimelineStep,
  VariationOption,
  normalizeWorkTypeForIndustry,
} from './types/safety';
import {
  EMPTY_TAXONOMY_FILTER,
  getEquipGroupLabel,
  getRiskFactorLabel,
  hasActiveTaxonomyFilter,
  pruneTaxonomyFilter,
} from './data/taxonomyDict';
import {
  GenerationHistoryState,
  generateEducationMaterial,
  parseUploadedCasesJson,
} from './engine/generator';
import {
  getCachedCasesSnapshot,
  hasPendingIndustryExtension,
  isIndustryShardCached,
  loadIndustryExtension,
  loadIndustryShard,
  loadMetaSummary,
} from './services/dbLoader';
import {
  loadRefsLegalDb,
  loadRefsMediaI18n,
  resolveLegalReferenceForCase,
} from './services/legalLoader';
import {
  loadMeasurePresets,
  loadPersistedSitePrefs,
  saveMeasurePresets,
  savePersistedSitePrefs,
} from './utils/localPrefs';
import { ControlSidebar } from './components/ControlSidebar';
import { OpsSheetView } from './components/OpsSheetView';
import {
  EducationConfirmBar,
  EducationConfirmPayload,
} from './components/EducationConfirmBar';
import { ScaledDocumentFrame } from './components/ScaledDocumentFrame';
import { MobileEditSheet } from './components/MobileEditSheet';
import { ImageShareFallbackModal } from './components/ImageShareFallbackModal';
import { buildDeepLinkUrl, parseDeepLinkParams } from './utils/deepLink';
import type { WeeklyPackageDayItem } from './utils/weeklyPackage';
import { loadMultilingualDict } from './utils/multilingualLoader';

const SlideDeckView = lazy(() =>
  import('./components/SlideDeckView').then((m) => ({ default: m.SlideDeckView }))
);
const OpsReferenceSheetView = lazy(() =>
  import('./components/OpsReferenceSheetView').then((m) => ({ default: m.OpsReferenceSheetView }))
);
const TbmEvidenceSheetView = lazy(() =>
  import('./components/TbmEvidenceSheetView').then((m) => ({ default: m.TbmEvidenceSheetView }))
);
const WeeklyPackageModal = lazy(() =>
  import('./components/WeeklyPackageModal').then((m) => ({ default: m.WeeklyPackageModal }))
);
const EducationHistoryModal = lazy(() =>
  import('./components/EducationHistoryModal').then((m) => ({ default: m.EducationHistoryModal }))
);
const LegalReferenceDrawer = lazy(() =>
  import('./components/LegalReferenceDrawer').then((m) => ({ default: m.LegalReferenceDrawer }))
);
const CardNewsView = lazy(() =>
  import('./components/CardNewsView').then((m) => ({ default: m.CardNewsView }))
);
import {
  LinkedFolderInfo,
  clearEvidencePhotoDrafts,
  disconnectLinkedFolder,
  generateHistoryRecordId,
  getLinkedFolderInfo,
  isFolderSyncSupported,
  loadEvidencePhotoDrafts,
  loadLocalEducationHistory,
  mergeHistoryRecords,
  normalizeSiteKey,
  parseImportedHistoryJson,
  pickAndLinkHistoryFolder,
  saveEvidencePhotoDraft,
  saveLocalEducationHistory,
  sortHistoryRecords,
  syncAllFilesFromLinkedFolder,
  syncSiteFileToLinkedFolder,
} from './utils/educationHistory';
import {
  CapturedPngAsset,
  captureNodeAsPngResult,
  copyNodeAsPngToClipboard,
  downloadNodeAsPng,
  downloadSampleCaseTemplate,
  isInAppBrowser,
  isIosDevice,
  normalizeLogoFileToDataUrl,
  triggerBlobDownload,
} from './utils/exportImage';
import { getForeignLanguageNativeLabel } from './data/multilingualMeta';
import { SEASONAL_RISKS } from './data/seasonalRisks';
import {
  getCaseOverviewVerbatim,
  getMeasuresSourceCaption,
  getPublicSourceRef,
  getSourceBrandStyle,
  hasOfficialKoshaMeasures,
  isOfficialKoshaApiCase,
  isSifMatchedMeasures,
  isStandardModelCase,
} from './utils/textFit';

function getTodayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function areStringArraysEqual(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if ((a[i] || '').trim() !== (b[i] || '').trim()) return false;
  }
  return true;
}

interface ToastState {
  type: 'success' | 'error';
  message: string;
}

export default function App() {
  const [initialDeepLink] = useState(() =>
    typeof window !== 'undefined' ? parseDeepLinkParams(window.location.search) : {}
  );
  const [casesDb, setCasesDb] = useState<AccidentCase[]>(() => getCachedCasesSnapshot([]));
  const [customCases, setCustomCases] = useState<AccidentCase[]>([]);
  const [metaSummary, setMetaSummary] = useState<MetaSummaryData | null>(null);
  const [legalDb, setLegalDb] = useState<RefsLegalData | null>(null);
  const [mediaI18nDb, setMediaI18nDb] = useState<RefsMediaI18nData | null>(null);
  const [legalDrawerOpen, setLegalDrawerOpen] = useState<boolean>(false);
  const [isShardLoading, setIsShardLoading] = useState<boolean>(false);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  const [industry, setIndustry] = useState<IndustryType>(
    () => initialDeepLink.industry ?? '건설현장'
  );
  const [workType, setWorkType] = useState<string>('ALL');
  const [sourceFilter, setSourceFilter] = useState<SourceFilterTab>(
    () => initialDeepLink.sourceFilter ?? 'ALL'
  );
  const [taxonomyFilter, setTaxonomyFilter] = useState<TaxonomyFilter>(() => ({
    ...EMPTY_TAXONOMY_FILTER,
    equipGroup: initialDeepLink.equipGroup ?? '',
    tradeGroup: initialDeepLink.tradeGroup ?? '',
    subProcess: initialDeepLink.subProcess ?? '',
    riskFactorCode: initialDeepLink.riskFactorCode ?? '',
  }));
  const [pinnedCaseId, setPinnedCaseId] = useState<string | null>(null);
  const [outputFormat, setOutputFormat] = useState<OutputFormat>(
    () => initialDeepLink.outputFormat ?? 'ops'
  );
  const [variationOption, setVariationOption] = useState<VariationOption>(
    () => initialDeepLink.variationOption ?? 'auto'
  );
  const [activeSlide, setActiveSlide] = useState<number>(0);
  const [showKytAnswers, setShowKytAnswers] = useState<boolean>(true);

  // Weekly 5-day TBM package modal & batch print state
  const [weeklyModalOpen, setWeeklyModalOpen] = useState<boolean>(false);
  const [weeklySeed, setWeeklySeed] = useState<number>(0);
  const [weeklyPrintDays, setWeeklyPrintDays] = useState<WeeklyPackageDayItem[] | null>(null);

  // Dedicated-PC Education Completion History & Linked Folder state (zero external DB writes)
  const [educationRecords, setEducationRecords] = useState<EducationHistoryRecord[]>([]);
  const [historyDeletedIds, setHistoryDeletedIds] = useState<string[]>([]);
  const [folderSiteNames, setFolderSiteNames] = useState<string[]>([]);
  const [linkedFolder, setLinkedFolder] = useState<LinkedFolderInfo>(() => ({
    supported: isFolderSyncSupported(),
    connected: false,
    dirName: '',
    permission: 'none',
  }));
  const [confirmBarOpen, setConfirmBarOpen] = useState<boolean>(false);
  const [historyModalOpen, setHistoryModalOpen] = useState<boolean>(false);
  const [isSavingEducation, setIsSavingEducation] = useState<boolean>(false);
  const [isSyncingFolder, setIsSyncingFolder] = useState<boolean>(false);

  // Memory-only TBM field evidence photos (2 slots, never persisted or uploaded)
  const [evidencePhotos, setEvidencePhotos] = useState<[string | null, string | null]>([
    null,
    null,
  ]);

  // Mobile/Tablet (<1024px) responsive UX state (strictly isolated from >=1024px desktop)
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 1024 : false
  );
  const [mobileTab, setMobileTab] = useState<'settings' | 'preview'>('preview');
  const [mobileOpsPage, setMobileOpsPage] = useState<'page1' | 'page2' | 'evidence'>('page1');
  const [mobileZoomMode, setMobileZoomMode] = useState<'fit' | 'actual'>('fit');
  const [mobileEditSheet, setMobileEditSheet] = useState<{
    open: boolean;
    tab: 'measures' | 'tbm';
  }>({ open: false, tab: 'measures' });
  const [siteFocusRequest, setSiteFocusRequest] = useState<{
    field: 'site' | 'instructor';
    nonce: number;
  } | null>(null);
  const handleRequestSiteInfoFocus = useCallback((field: 'site' | 'instructor') => {
    if (isMobileViewport) {
      setMobileTab('settings');
    }
    setSiteFocusRequest({ field, nonce: Date.now() });
  }, [isMobileViewport]);
  const [fullOverviewModalOpen, setFullOverviewModalOpen] = useState<boolean>(false);
  const [fallbackImageState, setFallbackImageState] = useState<{
    asset: CapturedPngAsset;
    label: string;
    autoDownloaded?: boolean;
  } | null>(null);
  const [isSharingImage, setIsSharingImage] = useState<boolean>(false);

  const [siteInfo, setSiteInfo] = useState<CustomSiteInfo>(() => {
    const base = loadPersistedSitePrefs(getTodayDateString());
    return {
      ...base,
      ...(initialDeepLink.foreignLanguage !== undefined
        ? { foreignLanguage: initialDeepLink.foreignLanguage }
        : {}),
      ...(initialDeepLink.seasonRisk !== undefined
        ? { seasonRisk: initialDeepLink.seasonRisk }
        : {}),
      ...(initialDeepLink.showPage2Appendix !== undefined
        ? { showPage2Appendix: initialDeepLink.showPage2Appendix }
        : {}),
      ...(initialDeepLink.showEvidenceSheet !== undefined
        ? { showEvidenceSheet: initialDeepLink.showEvidenceSheet }
        : {}),
    };
  });
  const [measurePresets, setMeasurePresets] = useState<string[]>(() => loadMeasurePresets());
  const [caseEditsMap, setCaseEditsMap] = useState<Record<string, CaseEditableOverride>>({});

  const [isExportingPptx, setIsExportingPptx] = useState(false);
  const [isExportingPng, setIsExportingPng] = useState(false);
  const [isCopyingClipboard, setIsCopyingClipboard] = useState(false);
  const [isSearchShardsLoading, setIsSearchShardsLoading] = useState(false);
  const [pendingCaseSwitch, setPendingCaseSwitch] = useState<{
    label: string;
    onConfirm: () => void;
  } | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);

  const opsSheetRef = useRef<HTMLDivElement | null>(null);
  const appendixSheetRef = useRef<HTMLDivElement | null>(null);
  const evidenceSheetRef = useRef<HTMLDivElement | null>(null);
  const activeSlideRef = useRef<HTMLDivElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const pendingDeepLinkCaseIdRef = useRef<string | null>(initialDeepLink.caseId ?? null);
  const deepLinkAllShardsRequestedRef = useRef<boolean>(false);

  // Hydrate local IndexedDB education history & linked PC folder status once on mount
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [localData, folderInfo, photoDrafts] = await Promise.all([
        loadLocalEducationHistory(),
        getLinkedFolderInfo(),
        loadEvidencePhotoDrafts(),
      ]);
      if (cancelled) return;
      setEducationRecords(localData.records);
      setHistoryDeletedIds(localData.deletedIds);
      setLinkedFolder(folderInfo);
      if (photoDrafts[0] || photoDrafts[1]) {
        setEvidencePhotos((prev) => [prev[0] ?? photoDrafts[0], prev[1] ?? photoDrafts[1]]);
      }

      if (folderInfo.connected && folderInfo.permission === 'granted') {
        const synced = await syncAllFilesFromLinkedFolder(
          localData.records,
          localData.deletedIds,
          false
        );
        if (cancelled || !synced.synced) return;
        setEducationRecords(synced.records);
        setHistoryDeletedIds(synced.deletedIds);
        setFolderSiteNames(synced.folderSiteNames);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(max-width: 1023px)');
    const sync = () => setIsMobileViewport(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    if (!siteInfo.showPage2Appendix && mobileOpsPage === 'page2') {
      setMobileOpsPage('page1');
    } else if (!siteInfo.showEvidenceSheet && mobileOpsPage === 'evidence') {
      setMobileOpsPage('page1');
    }
  }, [siteInfo.showPage2Appendix, siteInfo.showEvidenceSheet, mobileOpsPage]);

  // Reset vertical scroll position on mobile/tablet (<1024px) when switching between
  // settings/preview tabs or Page 1/Page 2 so top controls are never tucked under the sticky bar.
  useEffect(() => {
    if (!isMobileViewport || typeof window === 'undefined') return;
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [isMobileViewport, mobileTab, mobileOpsPage]);

  // Clear pending toast timer on unmount
  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  // Global Escape dismissal for App-level dialogs (full overview modal & case-switch confirmation)
  useEffect(() => {
    if (!fullOverviewModalOpen && !pendingCaseSwitch) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (pendingCaseSwitch) {
        setPendingCaseSwitch(null);
      } else if (fullOverviewModalOpen) {
        setFullOverviewModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [fullOverviewModalOpen, pendingCaseSwitch]);

  const initialGen = useMemo(
    () =>
      generateEducationMaterial({
        allCases: SEED_ACCIDENT_CASES,
        industry: initialDeepLink.industry ?? '건설현장',
        workType: 'ALL',
        sourceFilter: 'ALL',
        variationOption: initialDeepLink.variationOption ?? 'auto',
        includeCrossProcess: true,
        history: { version: 0 },
        isRegenerate: false,
      }),
    [initialDeepLink.industry, initialDeepLink.variationOption]
  );

  const [material, setMaterial] = useState<GeneratedMaterial>(initialGen.material);
  const [history, setHistory] = useState<GenerationHistoryState>(initialGen.nextHistory);

  // Auto-persist site preferences & presets to localStorage (with QuotaExceeded fallback)
  useEffect(() => {
    savePersistedSitePrefs(siteInfo);
  }, [siteInfo]);

  // Keep @media print multi-page mode synchronized on root <html> element
  const isMultiPagePrintActive =
    siteInfo.showPage2Appendix || siteInfo.showEvidenceSheet || Boolean(weeklyPrintDays);
  useEffect(() => {
    document.documentElement.classList.toggle('print-two-page-mode', isMultiPagePrintActive);
    return () => {
      document.documentElement.classList.remove('print-two-page-mode');
    };
  }, [isMultiPagePrintActive]);

  useEffect(() => {
    saveMeasurePresets(measurePresets);
  }, [measurePresets]);

  const regenSeqRef = useRef(0);

  const liveStateRef = useRef({
    casesDb,
    customCases,
    industry,
    workType,
    sourceFilter,
    taxonomyFilter,
    pinnedCaseId,
    variationOption,
    includeCrossProcess: siteInfo.includeCrossProcess,
    history,
    isExactMatch: material.isExactMatch,
    primaryIndustry: material.primaryCase.industry,
    isPrimaryStandardModel: isStandardModelCase(material.primaryCase),
  });
  liveStateRef.current = {
    casesDb,
    customCases,
    industry,
    workType,
    sourceFilter,
    taxonomyFilter,
    pinnedCaseId,
    variationOption,
    includeCrossProcess: siteInfo.includeCrossProcess,
    history,
    isExactMatch: material.isExactMatch,
    primaryIndustry: material.primaryCase.industry,
    isPrimaryStandardModel: isStandardModelCase(material.primaryCase),
  };

  // Preload meta_summary.json & refs_legal.json once on mount (static JSON, zero external API)
  useEffect(() => {
    const controller = new AbortController();
    loadMetaSummary(controller.signal).then((meta) => {
      if (meta) setMetaSummary(meta);
    });
    loadRefsLegalDb(controller.signal).then((refs) => {
      if (refs) setLegalDb(refs);
    });
    return () => controller.abort();
  }, []);

  // Lazy-load refs_media_i18n.json & JS translation dictionary ONLY when foreign language bilingual mode is active
  // so Korean-only mode incurs zero additional network requests or initial bundle overhead.
  useEffect(() => {
    if (siteInfo.foreignLanguage === 'none') return;
    void loadMultilingualDict(siteInfo.foreignLanguage);
    if (mediaI18nDb) return;
    const controller = new AbortController();
    loadRefsMediaI18n(controller.signal).then((i18n) => {
      if (i18n) setMediaI18nDb(i18n);
    });
    return () => controller.abort();
  }, [siteInfo.foreignLanguage, mediaI18nDb]);

  // Lazy-load the selected industry's fast core shard first, then silently hydrate any background extension
  // and quietly prefetch remaining industries during browser idle time for 0ms switching.
  useEffect(() => {
    let cancelled = false;
    let idleTimer: number | null = null;
    let prefetchTimer: number | null = null;

    async function ensureIndustryLoaded() {
      const wasAlreadyCached = isIndustryShardCached(industry);
      if (!wasAlreadyCached) {
        setIsShardLoading(true);
      }

      await loadIndustryShard(industry);
      if (cancelled) return;

      const snap = liveStateRef.current;
      const nextCases = getCachedCasesSnapshot(snap.customCases);
      const dbChanged = nextCases !== snap.casesDb;

      if (dbChanged) {
        liveStateRef.current.casesDb = nextCases;
        setCasesDb(nextCases);
      }
      if (!wasAlreadyCached) {
        setIsShardLoading(false);
      }

      const isSameIndustryAsCurrent = snap.primaryIndustry === snap.industry;

      // On warm industry switches where handleSelectIndustry already ran synchronously with up-to-date casesDb,
      // skip redundant generation & second render!
      const needsGeneration =
        !wasAlreadyCached ||
        !isSameIndustryAsCurrent ||
        dbChanged ||
        snap.isPrimaryStandardModel;

      if (needsGeneration) {
        const scopedForPrune = nextCases.filter((item) => {
          if (item.industry !== snap.industry) return false;
          if (snap.sourceFilter === 'ALL') return true;
          return item.source_type === snap.sourceFilter;
        });
        const effectiveTaxFilter = hasActiveTaxonomyFilter(snap.taxonomyFilter)
          ? pruneTaxonomyFilter(scopedForPrune, snap.taxonomyFilter)
          : snap.taxonomyFilter;
        const taxChanged =
          effectiveTaxFilter.equipGroup !== snap.taxonomyFilter.equipGroup ||
          effectiveTaxFilter.tradeGroup !== snap.taxonomyFilter.tradeGroup ||
          effectiveTaxFilter.subProcess !== snap.taxonomyFilter.subProcess ||
          effectiveTaxFilter.riskFactorCode !== snap.taxonomyFilter.riskFactorCode;

        const shouldKeepCurrent =
          Boolean(snap.pinnedCaseId) ||
          (isSameIndustryAsCurrent &&
            !snap.isPrimaryStandardModel &&
            !taxChanged &&
            (regenSeqRef.current > 0 || (snap.isExactMatch && snap.sourceFilter === 'ALL')));

        const fresh = generateEducationMaterial({
          allCases: nextCases,
          industry: snap.industry,
          workType: snap.workType,
          sourceFilter: snap.sourceFilter,
          taxonomyFilter: effectiveTaxFilter,
          pinnedCaseId: snap.pinnedCaseId,
          variationOption: snap.variationOption,
          includeCrossProcess: snap.includeCrossProcess,
          history: snap.history,
          isRegenerate: false,
          preservePrimaryCase: shouldKeepCurrent,
        });

        if (!cancelled) {
          if (taxChanged) {
            liveStateRef.current.taxonomyFilter = effectiveTaxFilter;
            setTaxonomyFilter(effectiveTaxFilter);
          }
          liveStateRef.current.history = fresh.nextHistory;
          liveStateRef.current.isExactMatch = fresh.material.isExactMatch;
          liveStateRef.current.primaryIndustry = fresh.material.primaryCase.industry;
          liveStateRef.current.isPrimaryStandardModel = isStandardModelCase(fresh.material.primaryCase);
          setMaterial(fresh.material);
          setHistory(fresh.nextHistory);
        }
      }

      // Silently merge large background archive (e.g. db_con_sif.json) in a low-priority transition
      if (!cancelled && hasPendingIndustryExtension(industry)) {
        idleTimer = window.setTimeout(async () => {
          const mergedNew = await loadIndustryExtension(industry);
          if (cancelled || !mergedNew) return;
          const fullCases = getCachedCasesSnapshot(liveStateRef.current.customCases);
          liveStateRef.current.casesDb = fullCases;
          startTransition(() => {
            setCasesDb(fullCases);
          });
        }, 250);
      }

      // Quietly prefetch remaining industry shards during browser idle time so switching industries is instant
      // and Section 03 cross-process cards get real KOSHA API cases without affecting initial load.
      const otherIndustries = (['건설현장', '제조업', '서비스업'] as IndustryType[]).filter(
        (ind) => ind !== industry && !isIndustryShardCached(ind)
      );
      if (!cancelled && otherIndustries.length > 0) {
        const runPrefetch = async () => {
          for (const otherInd of otherIndustries) {
            if (cancelled) return;
            if (!isIndustryShardCached(otherInd)) {
              await loadIndustryShard(otherInd);
              // Brief yield between shards so main thread stays responsive to user clicks
              await new Promise((r) => window.setTimeout(r, 60));
            }
          }
          if (cancelled) return;
          const prefetchedCases = getCachedCasesSnapshot(liveStateRef.current.customCases);
          if (prefetchedCases !== liveStateRef.current.casesDb) {
            liveStateRef.current.casesDb = prefetchedCases;
            startTransition(() => {
              setCasesDb(prefetchedCases);
            });
          }
        };

        prefetchTimer = window.setTimeout(() => {
          if (cancelled) return;
          const win = window as Window & {
            requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
          };
          if (typeof win.requestIdleCallback === 'function') {
            win.requestIdleCallback(() => {
              if (!cancelled) void runPrefetch();
            }, { timeout: 1500 });
          } else {
            void runPrefetch();
          }
        }, 700);
      }
    }

    ensureIndustryLoaded();

    return () => {
      cancelled = true;
      if (idleTimer !== null) window.clearTimeout(idleTimer);
      if (prefetchTimer !== null) window.clearTimeout(prefetchTimer);
    };
  }, [industry]);

  // Compute effective material merging any inline field edits onto primaryCase (without mutating KOSHA facts)
  const effectiveMaterial = useMemo<GeneratedMaterial>(() => {
    const baseCase = material.primaryCase;
    const edit = caseEditsMap[baseCase.id];
    if (!edit) {
      return {
        ...material,
        isCustomEdited: false,
        isMeasuresEdited: false,
        isTbmEdited: false,
      };
    }

    const nextMeasures = edit.preventive_measures ?? baseCase.preventive_measures;
    const nextTbm = edit.tbm_checklist ?? baseCase.tbm_checklist;

    const isMeasuresEdited = !areStringArraysEqual(nextMeasures, baseCase.preventive_measures);
    const isTbmEdited = !areStringArraysEqual(nextTbm, baseCase.tbm_checklist);
    const isCustomEdited = isMeasuresEdited || isTbmEdited;

    const updatedTimeline: [TimelineStep, TimelineStep, TimelineStep, TimelineStep] = [
      baseCase.timeline[0],
      baseCase.timeline[1],
      baseCase.timeline[2],
      {
        ...baseCase.timeline[3],
        detail: isMeasuresEdited && nextMeasures[0] ? nextMeasures[0] : baseCase.timeline[3].detail,
      },
    ];

    return {
      ...material,
      primaryCase: {
        ...baseCase,
        preventive_measures: nextMeasures,
        tbm_checklist: nextTbm,
        timeline: updatedTimeline,
      },
      isMeasuresEdited,
      isTbmEdited,
      isCustomEdited,
    };
  }, [material, caseEditsMap]);

  const deferredPrintMaterial = useDeferredValue(effectiveMaterial);

  const resolvedLegalRef = useMemo(
    () =>
      resolveLegalReferenceForCase(
        legalDb,
        effectiveMaterial.primaryCase,
        pinnedCaseId ? effectiveMaterial.primaryCase.work_type : workType
      ),
    [legalDb, effectiveMaterial.primaryCase, pinnedCaseId, workType]
  );
  const deferredPrintLegalRef = useDeferredValue(resolvedLegalRef);

  const showToast = useCallback((type: 'success' | 'error', message: string) => {
    setToast({ type, message });
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 4200);
  }, []);

  const ensureAllShardsLoaded = useCallback(async () => {
    const allIndustries: IndustryType[] = ['건설현장', '제조업', '서비스업'];
    const missing = allIndustries.filter((ind) => !isIndustryShardCached(ind));
    const pendingExts = allIndustries.filter((ind) => hasPendingIndustryExtension(ind));
    if (missing.length === 0 && pendingExts.length === 0) return;

    setIsSearchShardsLoading(true);
    try {
      if (missing.length > 0) {
        await Promise.all(missing.map((ind) => loadIndustryShard(ind)));
      }
      if (pendingExts.length > 0) {
        await Promise.all(pendingExts.map((ind) => loadIndustryExtension(ind)));
      }
      const mergedCases = getCachedCasesSnapshot(liveStateRef.current.customCases);
      if (mergedCases !== liveStateRef.current.casesDb) {
        liveStateRef.current.casesDb = mergedCases;
        startTransition(() => {
          setCasesDb(mergedCases);
        });
      }
    } finally {
      setIsSearchShardsLoading(false);
    }
  }, []);

  const guardCaseSwitch = useCallback(
    (targetLabel: string, action: () => void) => {
      if (!effectiveMaterial.isCustomEdited) {
        action();
        return;
      }
      setPendingCaseSwitch({
        label: targetLabel,
        onConfirm: action,
      });
    },
    [effectiveMaterial.isCustomEdited]
  );

  const handleToggleKytAnswers = useCallback(() => {
    setShowKytAnswers((prev) => !prev);
  }, []);

  const runGeneration = useCallback(
    (overrides: {
      db?: AccidentCase[];
      industry?: IndustryType;
      workType?: string;
      sourceFilter?: SourceFilterTab;
      taxonomyFilter?: TaxonomyFilter;
      pinnedCaseId?: string | null;
      variationOption?: VariationOption;
      includeCrossProcess?: boolean;
      isRegenerate: boolean;
      preservePrimaryCase?: boolean;
      regenNonce?: number;
    }) => {
      const snap = liveStateRef.current;
      const targetDb = overrides.db ?? snap.casesDb;
      const targetIndustry = overrides.industry ?? snap.industry;
      const targetWorkType = normalizeWorkTypeForIndustry(
        targetIndustry,
        overrides.workType ?? snap.workType
      );
      const targetSourceFilter = overrides.sourceFilter ?? snap.sourceFilter;
      const targetTaxonomyFilter = overrides.taxonomyFilter ?? snap.taxonomyFilter;
      const targetPinned =
        overrides.pinnedCaseId !== undefined ? overrides.pinnedCaseId : snap.pinnedCaseId;
      const targetVariation = overrides.variationOption ?? snap.variationOption;
      const targetCross = overrides.includeCrossProcess ?? snap.includeCrossProcess;

      const result = generateEducationMaterial({
        allCases: targetDb,
        industry: targetIndustry,
        workType: targetWorkType,
        sourceFilter: targetSourceFilter,
        taxonomyFilter: targetTaxonomyFilter,
        pinnedCaseId: targetPinned,
        variationOption: targetVariation,
        includeCrossProcess: targetCross,
        history: snap.history,
        isRegenerate: overrides.isRegenerate,
        preservePrimaryCase: overrides.preservePrimaryCase,
        regenNonce: overrides.regenNonce,
      });

      liveStateRef.current = {
        ...snap,
        casesDb: targetDb,
        industry: targetIndustry,
        workType: targetWorkType,
        sourceFilter: targetSourceFilter,
        taxonomyFilter: targetTaxonomyFilter,
        pinnedCaseId: targetPinned,
        variationOption: targetVariation,
        includeCrossProcess: targetCross,
        history: result.nextHistory,
        isExactMatch: result.material.isExactMatch,
        primaryIndustry: result.material.primaryCase.industry,
        isPrimaryStandardModel: isStandardModelCase(result.material.primaryCase),
      };
      setMaterial(result.material);
      setHistory(result.nextHistory);
      return result.material;
    },
    []
  );

  // Deep-link case hydration (?case=FATAL-...): pin exact shared case once its shard loads
  useEffect(() => {
    const targetCaseId = pendingDeepLinkCaseIdRef.current;
    if (!targetCaseId) return;

    const matched = casesDb.find((c) => c.id === targetCaseId);
    if (matched) {
      pendingDeepLinkCaseIdRef.current = null;
      setIndustry(matched.industry);
      setPinnedCaseId(matched.id);
      runGeneration({
        db: casesDb,
        industry: matched.industry,
        workType: 'ALL',
        taxonomyFilter: EMPTY_TAXONOMY_FILTER,
        pinnedCaseId: matched.id,
        isRegenerate: false,
      });
      showToast('success', `공유 링크의 사례(${matched.industry} · ${matched.hazard_type})를 불러왔습니다.`);
      return;
    }

    if (!deepLinkAllShardsRequestedRef.current) {
      deepLinkAllShardsRequestedRef.current = true;
      void ensureAllShardsLoaded().then(() => {
        const stillTarget = pendingDeepLinkCaseIdRef.current;
        if (!stillTarget) return;
        const latestAll = getCachedCasesSnapshot(liveStateRef.current.customCases);
        const found = latestAll.find((c) => c.id === stillTarget);
        pendingDeepLinkCaseIdRef.current = null;
        if (!found) {
          showToast('error', '공유 링크의 사례를 찾을 수 없어 기본 추천 사례를 표시합니다.');
          return;
        }
        liveStateRef.current.casesDb = latestAll;
        setCasesDb(latestAll);
        setIndustry(found.industry);
        setPinnedCaseId(found.id);
        runGeneration({
          db: latestAll,
          industry: found.industry,
          workType: 'ALL',
          taxonomyFilter: EMPTY_TAXONOMY_FILTER,
          pinnedCaseId: found.id,
          isRegenerate: false,
        });
        showToast('success', `공유 링크의 사례(${found.industry} · ${found.hazard_type})를 불러왔습니다.`);
      });
    }
  }, [casesDb, ensureAllShardsLoaded, runGeneration, showToast]);

  const handleSelectIndustry = (nextIndustry: IndustryType) => {
    guardCaseSwitch(`「${nextIndustry}」 추천 사례`, () => {
      setIndustry(nextIndustry);
      setWorkType('ALL');
      setTaxonomyFilter(EMPTY_TAXONOMY_FILTER);
      setPinnedCaseId(null);
      setActiveSlide(0);

      if (isIndustryShardCached(nextIndustry)) {
        const latestDb = getCachedCasesSnapshot(liveStateRef.current.customCases);
        if (latestDb !== liveStateRef.current.casesDb) {
          liveStateRef.current.casesDb = latestDb;
          setCasesDb(latestDb);
        }
        runGeneration({
          db: latestDb,
          industry: nextIndustry,
          workType: 'ALL',
          taxonomyFilter: EMPTY_TAXONOMY_FILTER,
          pinnedCaseId: null,
          isRegenerate: false,
        });
      } else {
        setIsShardLoading(true);
      }
    });
  };

  const handleChangeSourceFilter = (nextTab: SourceFilterTab) => {
    const label =
      nextTab === 'FATALITY' ? '최신 사망속보' : nextTab === 'SIF' ? 'SIF 공식 분석' : '전체 재해사례';
    guardCaseSwitch(`「${label}」 추천 사례`, () => {
      setSourceFilter(nextTab);
      setTaxonomyFilter(EMPTY_TAXONOMY_FILTER);
      setPinnedCaseId(null);
      setActiveSlide(0);
      runGeneration({
        sourceFilter: nextTab,
        taxonomyFilter: EMPTY_TAXONOMY_FILTER,
        pinnedCaseId: null,
        isRegenerate: false,
      });
    });
  };

  const handleChangeTaxonomyFilter = (nextFilter: TaxonomyFilter) => {
    const scopeLabel = nextFilter.equipGroup
      ? getEquipGroupLabel(nextFilter.equipGroup)
      : '정밀 필터 맞춤 사례';
    guardCaseSwitch(scopeLabel, () => {
      setWorkType('ALL');
      setTaxonomyFilter(nextFilter);
      setPinnedCaseId(null);
      setActiveSlide(0);
      runGeneration({
        workType: 'ALL',
        taxonomyFilter: nextFilter,
        pinnedCaseId: null,
        isRegenerate: false,
      });
    });
  };

  const handlePinCase = (chosenCase: AccidentCase, onApplied?: () => void) => {
    if (chosenCase.id === effectiveMaterial.primaryCase.id && pinnedCaseId === chosenCase.id) {
      onApplied?.();
      return;
    }

    const applyPin = () => {
      setPinnedCaseId(chosenCase.id);
      setActiveSlide(0);
      runGeneration({
        pinnedCaseId: chosenCase.id,
        isRegenerate: false,
      });
      onApplied?.();
      showToast(
        'success',
        `선택한 사례(${chosenCase.industry} · ${chosenCase.hazard_type})로 교육자료를 구성했습니다.`
      );
    };

    if (chosenCase.id === effectiveMaterial.primaryCase.id) {
      applyPin();
      return;
    }

    guardCaseSwitch(`검색 사례(${chosenCase.title.slice(0, 26)})`, applyPin);
  };

  const handleClearPinnedCase = () => {
    const scopeLabel = taxonomyFilter.equipGroup
      ? getEquipGroupLabel(taxonomyFilter.equipGroup)
      : workType === 'ALL'
        ? '전체 기인물'
        : workType;
    guardCaseSwitch(`「${industry} · ${scopeLabel}」 추천 사례`, () => {
      setPinnedCaseId(null);
      setActiveSlide(0);
      runGeneration({
        pinnedCaseId: null,
        isRegenerate: false,
      });
      showToast('success', `기본 추천 사례(${industry} · ${scopeLabel})로 전환했습니다.`);
    });
  };

  const handleApplyRecommendedCase = (
    targetIndustry: IndustryType,
    targetWorkType: string,
    seasonId?: CustomSiteInfo['seasonRisk']
  ) => {
    const seasonCfg = seasonId ? SEASONAL_RISKS[seasonId] : undefined;
    const safeWorkType =
      targetWorkType === 'ALL'
        ? 'ALL'
        : normalizeWorkTypeForIndustry(targetIndustry, targetWorkType);
    const seasonalEquipMap: Record<string, string> = {
      '밀폐공간·양생 작업': 'confined_space',
      '굴착·가시설 토목 작업': 'excavation_shoring',
    };
    const mappedEquip =
      seasonCfg?.recommendedEquipGroup || seasonalEquipMap[safeWorkType] || '';
    const isKeywordSeason = Boolean(
      seasonId === 'heatwave' && seasonCfg?.recommendedKeywords?.length
    );
    const nextTaxFilter: TaxonomyFilter =
      !isKeywordSeason && mappedEquip
        ? { ...EMPTY_TAXONOMY_FILTER, equipGroup: mappedEquip }
        : EMPTY_TAXONOMY_FILTER;
    const nextWorkType = mappedEquip || isKeywordSeason ? 'ALL' : safeWorkType;
    const displayLabel =
      seasonId === 'heatwave'
        ? '온열질환·폭염'
        : seasonId === 'monsoon'
          ? '전기·감전'
          : mappedEquip
            ? getEquipGroupLabel(mappedEquip)
            : safeWorkType;

    guardCaseSwitch(`계절 대표 재해(${displayLabel})`, () => {
      setIndustry(targetIndustry);
      setWorkType(nextWorkType);
      setTaxonomyFilter(nextTaxFilter);
      setActiveSlide(0);

      if (isIndustryShardCached(targetIndustry)) {
        const latestDb = getCachedCasesSnapshot(liveStateRef.current.customCases);
        if (latestDb !== liveStateRef.current.casesDb) {
          liveStateRef.current.casesDb = latestDb;
          setCasesDb(latestDb);
        }

        // For heatwave (온열질환), directly pick a real heat-illness/heatstroke case from DB
        if (isKeywordSeason && seasonCfg?.recommendedKeywords?.length) {
          const kws = seasonCfg.recommendedKeywords;
          const heatCandidates = latestDb.filter((item) => {
            const hay = `${item.title} ${item.overview_raw || ''} ${item.hazard_type}`;
            return kws.some((k) => hay.includes(k));
          });
          if (heatCandidates.length > 0) {
            const chosenHeat =
              heatCandidates.find((c) => c.id !== effectiveMaterial.primaryCase.id) ||
              heatCandidates[0];
            setPinnedCaseId(chosenHeat.id);
            runGeneration({
              db: latestDb,
              industry: chosenHeat.industry,
              workType: 'ALL',
              taxonomyFilter: EMPTY_TAXONOMY_FILTER,
              pinnedCaseId: chosenHeat.id,
              isRegenerate: false,
            });
            showToast('success', `계절 대표 재해(${displayLabel})를 적용했습니다.`);
            return;
          }
        }

        setPinnedCaseId(null);
        runGeneration({
          db: latestDb,
          industry: targetIndustry,
          workType: nextWorkType,
          taxonomyFilter: nextTaxFilter,
          pinnedCaseId: null,
          isRegenerate: false,
        });
      } else {
        setPinnedCaseId(null);
        setIsShardLoading(true);
      }
      showToast('success', `계절 대표 재해(${displayLabel})를 적용했습니다.`);
    });
  };

  const handleChangeVariation = (nextVariation: VariationOption) => {
    setVariationOption(nextVariation);
    runGeneration({
      variationOption: nextVariation,
      isRegenerate: false,
      preservePrimaryCase: true,
    });
    if (effectiveMaterial.isCustomEdited) {
      showToast('success', '교육 구성 변주를 적용했습니다. (현장 맞춤 편집한 대책·TBM은 그대로 유지됩니다)');
    }
  };

  const handleUpdateSiteInfo = (patch: Partial<CustomSiteInfo>) => {
    setSiteInfo((prev) => ({ ...prev, ...patch }));
    if (typeof patch.includeCrossProcess === 'boolean') {
      runGeneration({
        includeCrossProcess: patch.includeCrossProcess,
        isRegenerate: false,
        preservePrimaryCase: true,
      });
    }
  };

  const handleRegenerate = async () => {
    const executeRegen = async () => {
      regenSeqRef.current += 1;
      const nonce =
        Math.floor(Math.random() * 900_000) + 100_000 + regenSeqRef.current * 7919;

      setPinnedCaseId(null);

      const snap = liveStateRef.current;
      let activeDb = snap.casesDb;

      // Ensure full industry shard is hydrated before picking a new case if clicked during initial load
      if (!isIndustryShardCached(snap.industry)) {
        setIsShardLoading(true);
        await loadIndustryShard(snap.industry);
        activeDb = getCachedCasesSnapshot(liveStateRef.current.customCases);
        liveStateRef.current.casesDb = activeDb;
        setCasesDb(activeDb);
        setIsShardLoading(false);
      }

      runGeneration({
        db: activeDb,
        pinnedCaseId: null,
        isRegenerate: true,
        regenNonce: nonce,
      });
    };

    guardCaseSwitch('다른 추천 사례', () => {
      void executeRegen();
    });
  };

  // Inline editable Measures & TBM handlers (Facts remain Read-Only)
  const handleUpdateMeasures = useCallback(
    (nextMeasures: string[]) => {
      const caseId = material.primaryCase.id;
      setCaseEditsMap((prev) => ({
        ...prev,
        [caseId]: {
          ...prev[caseId],
          preventive_measures: nextMeasures,
        },
      }));
    },
    [material.primaryCase.id]
  );

  const handleResetMeasures = useCallback(() => {
    const caseId = material.primaryCase.id;
    const hasOfficialMeasures = hasOfficialKoshaMeasures(material.primaryCase);
    const isSifMatched = isSifMatchedMeasures(material.primaryCase);
    setCaseEditsMap((prev) => {
      const current = prev[caseId];
      if (!current) return prev;
      const next = { ...prev };
      if (current.tbm_checklist) {
        next[caseId] = { tbm_checklist: current.tbm_checklist };
      } else {
        delete next[caseId];
      }
      return next;
    });
    showToast(
      'success',
      hasOfficialMeasures
        ? '예방대책을 공단 공식 원문으로 복원했습니다.'
        : isSifMatched
          ? '예방대책을 공단 SIF 유사공정 권고안으로 복원했습니다.'
          : '예방대책을 기인물 표준 가이드로 복원했습니다.'
    );
  }, [material.primaryCase, showToast]);

  const handleUpdateTbm = useCallback(
    (nextTbm: string[]) => {
      const caseId = material.primaryCase.id;
      setCaseEditsMap((prev) => ({
        ...prev,
        [caseId]: {
          ...prev[caseId],
          tbm_checklist: nextTbm,
        },
      }));
    },
    [material.primaryCase.id]
  );

  const handleResetTbm = useCallback(() => {
    const caseId = material.primaryCase.id;
    setCaseEditsMap((prev) => {
      const current = prev[caseId];
      if (!current) return prev;
      const next = { ...prev };
      if (current.preventive_measures) {
        next[caseId] = { preventive_measures: current.preventive_measures };
      } else {
        delete next[caseId];
      }
      return next;
    });
    showToast('success', 'TBM 점검표를 기인물 표준 점검표로 복원했습니다.');
  }, [material.primaryCase, showToast]);

  const handleResetAllEditsForCurrentCase = () => {
    const caseId = material.primaryCase.id;
    const hasOfficialMeasures = hasOfficialKoshaMeasures(material.primaryCase);
    const isSifMatched = isSifMatchedMeasures(material.primaryCase);
    setCaseEditsMap((prev) => {
      const next = { ...prev };
      delete next[caseId];
      return next;
    });
    showToast(
      'success',
      hasOfficialMeasures
        ? '대책 및 점검표를 모두 공단 원문·표준 기준으로 복원했습니다.'
        : isSifMatched
          ? '대책 및 점검표를 모두 공단 SIF 권고·표준 기준으로 복원했습니다.'
          : '대책 및 점검표를 모두 기인물 표준 가이드로 복원했습니다.'
    );
  };

  const handleAppendPresetMeasure = (presetText: string) => {
    const cur = effectiveMaterial.primaryCase.preventive_measures;
    if (cur.includes(presetText)) {
      showToast('error', '이미 현재 예방대책에 포함된 항목입니다.');
      return;
    }
    if (cur.length >= 6) {
      showToast('error', 'A4 1장 가독성을 위해 예방대책은 최대 6개까지 추가할 수 있습니다.');
      return;
    }
    handleUpdateMeasures([...cur, presetText]);
    showToast('success', '선택한 현장 프리셋이 예방대책에 추가되었습니다.');
  };

  const handleAddMeasurePreset = (presetText: string) => {
    setMeasurePresets((prev) => {
      if (prev.includes(presetText)) return prev;
      return [presetText, ...prev].slice(0, 50);
    });
    showToast('success', '자주 쓰는 현장 대책 프리셋에 저장되었습니다.');
  };

  const handleRemoveMeasurePreset = (index: number) => {
    setMeasurePresets((prev) => prev.filter((_, i) => i !== index));
  };

  const handleUploadLogoFile = async (file: File) => {
    const isSupportedImage =
      file.type.startsWith('image/') || /\.(png|jpe?g|svg|webp)$/i.test(file.name);
    if (!isSupportedImage) {
      showToast('error', 'PNG, JPG, SVG, WebP 형식의 이미지 파일만 로고로 업로드할 수 있습니다.');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      showToast('error', '로고 이미지는 15MB 이하 파일로 업로드해 주세요.');
      return;
    }

    try {
      const { dataUrl, convertedToPng, compressed } = await normalizeLogoFileToDataUrl(file, 400);
      setSiteInfo((prev) => ({
        ...prev,
        logoDataUrl: dataUrl,
        logoFileName: file.name,
      }));
      showToast(
        'success',
        convertedToPng
          ? `현장 로고(${file.name})를 투명 PNG로 최적화·자동저장했습니다.`
          : compressed
            ? `현장 로고(${file.name})를 모바일·인쇄 규격(400px 이하)으로 자동 압축해 저장했습니다.`
            : `현장 로고(${file.name})가 적용 및 자동저장되었습니다.`
      );
    } catch {
      showToast('error', '로고 이미지를 읽거나 변환하는 중 오류가 발생했습니다.');
    }
  };

  const handleRemoveLogo = () => {
    setSiteInfo((prev) => ({
      ...prev,
      logoDataUrl: null,
      logoFileName: '',
    }));
    showToast('success', '업로드된 현장 로고를 제거했습니다.');
  };

  const handleUploadJsonFile = async (file: File) => {
    if (file.size > 10 * 1024 * 1024) {
      showToast('error', '사고사례 JSON 파일은 10MB 이하만 업로드할 수 있습니다.');
      return;
    }
    try {
      const text = await file.text();
      const { cases: parsedCases, error } = parseUploadedCasesJson(text, 'custom');
      if (error || parsedCases.length === 0) {
        showToast('error', error || '사고사례 JSON을 불러오지 못했습니다.');
        return;
      }

      const nextCustomMap = new Map<string, AccidentCase>();
      for (const c of customCases) nextCustomMap.set(c.id, c);
      for (const c of parsedCases) nextCustomMap.set(c.id, c);
      const nextCustom = Array.from(nextCustomMap.values());
      setCustomCases(nextCustom);

      const nextDb = getCachedCasesSnapshot(nextCustom);
      setCasesDb(nextDb);

      const firstUploaded = parsedCases[0];
      const nextIndustry = firstUploaded.industry;
      const matchedWorkType = normalizeWorkTypeForIndustry(nextIndustry, firstUploaded.work_type);

      setIndustry(nextIndustry);
      setWorkType(matchedWorkType);

      setPinnedCaseId(firstUploaded.id);
      runGeneration({
        db: nextDb,
        industry: nextIndustry,
        workType: matchedWorkType,
        pinnedCaseId: firstUploaded.id,
        isRegenerate: false,
      });

      showToast(
        'success',
        `${parsedCases.length.toLocaleString('ko-KR')}건의 자체 사고사례가 병합되었습니다.`
      );
    } catch {
      showToast('error', '파일을 읽는 중 오류가 발생했습니다.');
    }
  };

  const handleExportPptx = async () => {
    if (isExportingPptx) return;
    setIsExportingPptx(true);
    try {
      const { downloadSafetyPptx } = await import('./utils/exportPptx');
      const fileName = await downloadSafetyPptx(effectiveMaterial, siteInfo, resolvedLegalRef);
      const slideCount = siteInfo.showPage2Appendix && resolvedLegalRef ? 6 : 5;
      showToast('success', `${slideCount}장 슬라이드 PPTX 파일이 저장되었습니다: ${fileName}`);
    } catch {
      showToast('error', 'PPTX 파일 생성 중 오류가 발생했습니다. 다시 시도해 주세요.');
    } finally {
      setIsExportingPptx(false);
    }
  };

  const getActiveCaptureTarget = (preferMobilePage: boolean): {
    node: HTMLElement | null;
    prefix: string;
    targetPixelWidth: number;
    label: string;
  } => {
    if (outputFormat === 'ops') {
      const useEvidence =
        preferMobilePage &&
        mobileOpsPage === 'evidence' &&
        siteInfo.showEvidenceSheet &&
        Boolean(evidenceSheetRef.current);

      if (useEvidence) {
        return {
          node: evidenceSheetRef.current,
          prefix: `TBM실시증빙별지_${effectiveMaterial.selectedWorkType}`,
          targetPixelWidth: 1600,
          label: 'TBM 실시 증빙 별지 (고해상도 PNG)',
        };
      }

      const usePage2 =
        preferMobilePage &&
        mobileOpsPage === 'page2' &&
        siteInfo.showPage2Appendix &&
        Boolean(resolvedLegalRef) &&
        Boolean(appendixSheetRef.current);

      if (usePage2) {
        return {
          node: appendixSheetRef.current,
          prefix: `안전교육OPS_2면참고별지_${effectiveMaterial.selectedWorkType}`,
          targetPixelWidth: 1600,
          label: 'A4 2면 참고 별지 (고해상도 PNG)',
        };
      }
      return {
        node: opsSheetRef.current,
        prefix: `OPS_${effectiveMaterial.selectedWorkType}`,
        targetPixelWidth: 1588,
        label: 'A4 1면 안전교육 OPS (고해상도 PNG)',
      };
    }

    return {
      node: activeSlideRef.current,
      prefix: `슬라이드${activeSlide + 1}_${effectiveMaterial.selectedWorkType}`,
      targetPixelWidth: 1920,
      label: `교육용 슬라이드 ${activeSlide + 1}장 (고해상도 PNG)`,
    };
  };

  const handleOpenImageFallback = useCallback(
    (asset: CapturedPngAsset, label: string, autoDownloaded = false) => {
      setFallbackImageState({ asset, label, autoDownloaded });
    },
    []
  );

  const handleExportPng = async (fromMobileBar = false) => {
    if (isExportingPng) return;
    if (outputFormat === 'cardnews') {
      setMobileTab('preview');
      showToast('success', '카드뉴스 화면에서 개별 카드 저장 또는 4장 ZIP 다운로드를 이용해 주세요.');
      return;
    }

    const { node, prefix, targetPixelWidth, label } = getActiveCaptureTarget(
      fromMobileBar || isMobileViewport
    );
    if (!node) {
      showToast('error', '이미지 저장 대상을 찾을 수 없습니다.');
      return;
    }

    setIsExportingPng(true);
    try {
      const dateStr = siteInfo.educationDate || getTodayDateString();
      if (fromMobileBar || isMobileViewport) {
        const asset = await captureNodeAsPngResult(node, prefix, dateStr, targetPixelWidth);
        // On non-iOS standard browsers (e.g. Android Chrome), trigger direct Blob download AND open
        // the high-res image modal so iOS Safari, KakaoTalk, and all WebViews can always save to Photos.
        const didDownload = !isIosDevice() && !isInAppBrowser();
        if (didDownload) {
          triggerBlobDownload(asset.blob, asset.fileName);
        }
        setFallbackImageState({ asset, label, autoDownloaded: didDownload });
        return;
      }

      const fileName = await downloadNodeAsPng(node, prefix, dateStr, targetPixelWidth);
      const p2Hint =
        outputFormat === 'ops' && siteInfo.showPage2Appendix && resolvedLegalRef
          ? ' (2면 별지는 하단 별지 PNG 저장 이용)'
          : '';
      showToast('success', `고해상도 PNG 이미지가 저장되었습니다: ${fileName}${p2Hint}`);
    } catch {
      showToast('error', 'PNG 이미지 변환 중 오류가 발생했습니다.');
    } finally {
      setIsExportingPng(false);
    }
  };

  const handleShareMobileImage = async () => {
    if (isSharingImage || isExportingPng) return;
    if (outputFormat === 'cardnews') {
      setMobileTab('preview');
      showToast('success', '카드뉴스 미리보기에서 개별 카드 이미지를 복사·저장해 공유해 주세요.');
      return;
    }

    const { node, prefix, targetPixelWidth, label } = getActiveCaptureTarget(true);
    if (!node) {
      showToast('error', '공유할 교육자료 이미지를 찾을 수 없습니다.');
      return;
    }

    setIsSharingImage(true);
    try {
      const dateStr = siteInfo.educationDate || getTodayDateString();
      const asset = await captureNodeAsPngResult(node, prefix, dateStr, targetPixelWidth);

      // In KakaoTalk/Naver in-app browsers, show long-press save + fresh-gesture share modal directly
      if (isInAppBrowser()) {
        setFallbackImageState({ asset, label, autoDownloaded: false });
        return;
      }

      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        // Pure `{ files }` payload (NO title/text) ensures iOS Share Sheet exposes "이미지 저장 (Save Image)"
        const shareData: ShareData = {
          files: [asset.file],
        };
        const canShareFiles =
          typeof navigator.canShare !== 'function' || navigator.canShare(shareData);
        if (canShareFiles) {
          try {
            await navigator.share(shareData);
            showToast('success', '교육자료 이미지 공유를 완료했습니다.');
            return;
          } catch (err) {
            if (err instanceof DOMException && err.name === 'AbortError') {
              return;
            }
            // Fall through to high-res preview modal (handles iOS Safari NotAllowedError gesture expiry)
          }
        }
      }

      setFallbackImageState({ asset, label, autoDownloaded: false });
    } catch {
      showToast('error', '공유용 이미지 생성 중 오류가 발생했습니다.');
    } finally {
      setIsSharingImage(false);
    }
  };

  const handleCopyClipboardImage = async () => {
    if (isCopyingClipboard) return;
    const targetNode = outputFormat === 'ops' ? opsSheetRef.current : activeSlideRef.current;
    if (!targetNode) {
      showToast('error', '클립보드에 복사할 대상을 찾을 수 없습니다.');
      return;
    }

    setIsCopyingClipboard(true);
    try {
      const targetPixelWidth = outputFormat === 'ops' ? 1588 : 1920;
      const res = await copyNodeAsPngToClipboard(targetNode, targetPixelWidth);
      if (res === 'copied') {
        showToast(
          'success',
          '클립보드에 고해상도 이미지가 복사되었습니다! 카카오톡·밴드 대화창에 바로 붙여넣기(Ctrl+V) 하세요.'
        );
      } else {
        showToast(
          'error',
          '현재 브라우저 환경에서 클립보드 이미지 복사가 제한됩니다. 옆의 ‘PNG 저장’ 버튼을 이용해 주세요.'
        );
      }
    } catch {
      showToast(
        'error',
        '클립보드 이미지 복사 중 오류가 발생했습니다. ‘PNG 저장’ 버튼을 이용해 주세요.'
      );
    } finally {
      setIsCopyingClipboard(false);
    }
  };

  const handleCopyShareLink = async () => {
    const shareUrl = buildDeepLinkUrl({
      caseId: effectiveMaterial.primaryCase.id,
      industry: effectiveMaterial.primaryCase.industry,
      sourceFilter,
      taxonomyFilter,
      outputFormat,
      variationOption,
      foreignLanguage: siteInfo.foreignLanguage,
      seasonRisk: siteInfo.seasonRisk,
      showPage2Appendix: siteInfo.showPage2Appendix,
      showEvidenceSheet: siteInfo.showEvidenceSheet,
    });
    if (!shareUrl) return;
    try {
      window.history.replaceState(null, '', shareUrl);
    } catch {
      // ignore restricted history environments
    }
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
      } else {
        const ta = document.createElement('textarea');
        ta.value = shareUrl;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      showToast('success', '현재 사례·설정 공유 링크를 복사했습니다! 카톡·밴드에 붙여넣어 공유하세요.');
    } catch {
      showToast('error', '링크 복사가 제한된 환경입니다. 브라우저 주소창의 URL을 직접 복사해 주세요.');
    }
  };

  const handleUpdateEvidencePhoto = useCallback((slotIdx: 0 | 1, dataUrl: string | null) => {
    setEvidencePhotos((prev) => (slotIdx === 0 ? [dataUrl, prev[1]] : [prev[0], dataUrl]));
    void saveEvidencePhotoDraft(slotIdx, dataUrl);
  }, []);

  const weeklyScopeLabel = useMemo(() => {
    const sub = taxonomyFilter.equipGroup
      ? getEquipGroupLabel(taxonomyFilter.equipGroup)
      : workType === 'ALL'
        ? '전체 기인물'
        : workType;
    return `${industry} · ${sub}`;
  }, [industry, workType, taxonomyFilter.equipGroup]);

  const [weeklyDays, setWeeklyDays] = useState<WeeklyPackageDayItem[]>([]);

  useEffect(() => {
    if (!weeklyModalOpen && !weeklyPrintDays) {
      setWeeklyDays((prev) => (prev.length === 0 ? prev : []));
      return;
    }
    let active = true;
    void import('./utils/weeklyPackage').then(({ buildWeeklyTbmPackage }) => {
      if (!active) return;
      setWeeklyDays(
        buildWeeklyTbmPackage({
          allCases: casesDb,
          industry,
          workType,
          sourceFilter,
          taxonomyFilter,
          includeCrossProcess: siteInfo.includeCrossProcess,
          anchorDate: siteInfo.educationDate || getTodayDateString(),
          seedOffset: weeklySeed,
        })
      );
    });
    return () => {
      active = false;
    };
  }, [
    weeklyModalOpen,
    weeklyPrintDays,
    casesDb,
    industry,
    workType,
    sourceFilter,
    taxonomyFilter,
    siteInfo.includeCrossProcess,
    siteInfo.educationDate,
    weeklySeed,
  ]);

  const handleOpenWeeklyPackage = async () => {
    if (!isIndustryShardCached(industry)) {
      setIsShardLoading(true);
      await loadIndustryShard(industry);
      const nextCases = getCachedCasesSnapshot(liveStateRef.current.customCases);
      liveStateRef.current.casesDb = nextCases;
      setCasesDb(nextCases);
      setIsShardLoading(false);
    }
    setWeeklyModalOpen(true);
  };

  const handleShuffleWeekly = useCallback(() => {
    setWeeklySeed((prev) => prev + 1);
  }, []);

  const handleOpenWeeklyDay = useCallback(
    (day: WeeklyPackageDayItem) => {
      const target = day.material.primaryCase;
      setWeeklyModalOpen(false);
      setPinnedCaseId(target.id);
      setActiveSlide(0);
      setSiteInfo((prev) => ({ ...prev, educationDate: day.dateStr }));
      runGeneration({
        pinnedCaseId: target.id,
        isRegenerate: false,
      });
      if (isMobileViewport) {
        setMobileTab('preview');
      }
      showToast(
        'success',
        `${day.weekdayLabel}요일(${day.dateStr}) TBM 사례를 편집 화면에 불러왔습니다.`
      );
    },
    [isMobileViewport, runGeneration, showToast]
  );

  const handlePrintWeekly = useCallback(() => {
    if (weeklyDays.length === 0) return;
    setWeeklyModalOpen(false);
    setWeeklyPrintDays(weeklyDays);

    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      window.removeEventListener('afterprint', cleanup);
      setWeeklyPrintDays(null);
    };
    window.addEventListener('afterprint', cleanup);

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        window.print();
        // Safety fallback if browser suppresses afterprint event
        window.setTimeout(cleanup, 1500);
      });
    });
  }, [weeklyDays]);

  const knownSiteNames = useMemo(() => {
    const set = new Set<string>();
    const cur = normalizeSiteKey(siteInfo.siteName);
    if (cur) set.add(cur);
    for (const s of folderSiteNames) {
      const n = normalizeSiteKey(s);
      if (n) set.add(n);
    }
    for (const r of educationRecords) {
      const n = normalizeSiteKey(r.site_name);
      if (n) set.add(n);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'ko'));
  }, [siteInfo.siteName, folderSiteNames, educationRecords]);

  const handleLinkHistoryFolder = useCallback(async () => {
    setIsSyncingFolder(true);
    try {
      const res = await pickAndLinkHistoryFolder(educationRecords, historyDeletedIds);
      if (res.cancelled) return;
      if (res.error) {
        showToast('error', res.error);
        return;
      }
      if (res.records && res.deletedIds) {
        setEducationRecords(res.records);
        setHistoryDeletedIds(res.deletedIds);
      }
      if (res.folderSiteNames) {
        setFolderSiteNames(res.folderSiteNames);
      }
      const nextInfo = await getLinkedFolderInfo();
      setLinkedFolder(nextInfo);
      showToast(
        'success',
        `저장 폴더(${res.dirName})를 연결했습니다. 확정 저장 시 {현장명}_안전교육이력.json이 자동 병합 저장됩니다.`
      );
    } finally {
      setIsSyncingFolder(false);
    }
  }, [educationRecords, historyDeletedIds, showToast]);

  const handleSyncHistoryFolder = useCallback(async () => {
    setIsSyncingFolder(true);
    try {
      const synced = await syncAllFilesFromLinkedFolder(educationRecords, historyDeletedIds, true);
      const nextInfo = await getLinkedFolderInfo();
      setLinkedFolder(nextInfo);
      if (!synced.synced) {
        showToast(
          'error',
          synced.permissionNeeded
            ? '폴더 읽기·쓰기 권한이 필요합니다. 다시 눌러 권한을 허용해 주세요.'
            : '연결된 폴더와 동기화하지 못했습니다.'
        );
        return;
      }
      setEducationRecords(synced.records);
      setHistoryDeletedIds(synced.deletedIds);
      setFolderSiteNames(synced.folderSiteNames);
      showToast(
        'success',
        `폴더(${synced.dirName})와 이력을 동기화했습니다. (총 ${synced.records.length.toLocaleString('ko-KR')}건)`
      );
    } finally {
      setIsSyncingFolder(false);
    }
  }, [educationRecords, historyDeletedIds, showToast]);

  const handleDisconnectHistoryFolder = useCallback(async () => {
    await disconnectLinkedFolder();
    const nextInfo = await getLinkedFolderInfo();
    setLinkedFolder(nextInfo);
    setFolderSiteNames([]);
    showToast('success', '저장 폴더 연결을 해제했습니다. (기존 폴더 파일과 브라우저 이력은 그대로 유지됩니다)');
  }, [showToast]);

  const handleConfirmEducationSave = useCallback(
    async (payload: EducationConfirmPayload) => {
      if (isSavingEducation) return;
      setIsSavingEducation(true);
      try {
        const c = effectiveMaterial.primaryCase;
        const newRecord: EducationHistoryRecord = {
          schema_version: 1,
          record_id: generateHistoryRecordId(),
          recorded_at: new Date().toISOString(),
          site_name: payload.siteName,
          education_date: payload.educationDate,
          instructor_name: payload.instructorName,
          attendee_count: payload.attendeeCount,
          notes: payload.notes,
          case_id: c.id,
          case_title: c.title,
          industry: c.industry,
          work_type: effectiveMaterial.selectedWorkType,
          equipment: c.equipment,
          hazard_type: c.hazard_type,
          output_format: outputFormat,
          foreign_language: siteInfo.foreignLanguage,
          is_custom_edited: Boolean(effectiveMaterial.isCustomEdited),
          custom_measures: effectiveMaterial.isMeasuresEdited
            ? [...c.preventive_measures]
            : undefined,
          custom_tbm: effectiveMaterial.isTbmEdited ? [...c.tbm_checklist] : undefined,
          education_type: payload.educationType,
          education_time: payload.educationTime || undefined,
          evidence_flags:
            payload.hasSignSheet || payload.hasPhotos
              ? {
                  has_sign_sheet: payload.hasSignSheet,
                  has_photos: payload.hasPhotos,
                }
              : undefined,
        };

        // Sync confirmed site/date/instructor metadata back to siteInfo for seamless repeat use
        setSiteInfo((prev) => ({
          ...prev,
          siteName: payload.siteName,
          educationDate: payload.educationDate,
          instructorName: payload.instructorName || prev.instructorName,
        }));

        const nextRecords = sortHistoryRecords([newRecord, ...educationRecords]);
        await saveLocalEducationHistory(nextRecords, historyDeletedIds);
        setEducationRecords(nextRecords);
        // Active session single-draft lifecycle: clear temp evidence photos after completion confirm
        setEvidencePhotos([null, null]);
        void clearEvidencePhotoDrafts();

        // If a PC/company drive folder is linked, perform Read-Merge-Write on {siteName}_안전교육이력.json
        if (linkedFolder.connected) {
          const syncRes = await syncSiteFileToLinkedFolder(
            payload.siteName,
            nextRecords,
            historyDeletedIds,
            true
          );
          const nextInfo = await getLinkedFolderInfo();
          setLinkedFolder(nextInfo);
          if (syncRes.synced) {
            setEducationRecords(syncRes.records);
            setHistoryDeletedIds(syncRes.deletedIds);
            setConfirmBarOpen(false);
            showToast(
              'success',
              `교육 실시 완료를 확정하고 폴더에 자동 병합 저장했습니다: ${syncRes.fileName}`
            );
            return;
          }
          setConfirmBarOpen(false);
          showToast(
            'success',
            syncRes.reason === 'permission_needed'
              ? '교육 실시 기록을 PC 브라우저에 저장했습니다. (이력 대장에서 폴더 동기화를 눌러 폴더에 반영하세요)'
              : '교육 실시 기록을 PC 브라우저에 저장했습니다. (연결 폴더 쓰기 실패 — JSON 백업 이용 가능)'
          );
          return;
        }

        setConfirmBarOpen(false);
        showToast(
          'success',
          `${payload.siteName} (${payload.educationDate}) 교육 실시 완료가 기록되었습니다.`
        );
      } finally {
        setIsSavingEducation(false);
      }
    },
    [
      isSavingEducation,
      effectiveMaterial,
      outputFormat,
      siteInfo.foreignLanguage,
      educationRecords,
      historyDeletedIds,
      linkedFolder.connected,
      showToast,
    ]
  );

  const handleDeleteHistoryRecord = useCallback(
    async (record: EducationHistoryRecord) => {
      const nextRecords = educationRecords.filter((r) => r.record_id !== record.record_id);
      const nextDeleted = Array.from(new Set([...historyDeletedIds, record.record_id]));
      await saveLocalEducationHistory(nextRecords, nextDeleted);
      setEducationRecords(nextRecords);
      setHistoryDeletedIds(nextDeleted);

      if (linkedFolder.connected) {
        const syncRes = await syncSiteFileToLinkedFolder(
          record.site_name,
          nextRecords,
          nextDeleted,
          true
        );
        if (syncRes.synced) {
          setEducationRecords(syncRes.records);
          setHistoryDeletedIds(syncRes.deletedIds);
        }
      }
      showToast('success', `${record.education_date} (${record.site_name}) 교육 기록을 삭제했습니다.`);
    },
    [educationRecords, historyDeletedIds, linkedFolder.connected, showToast]
  );

  const handleImportHistoryJsonFile = useCallback(
    async (file: File) => {
      if (file.size > 10 * 1024 * 1024) {
        showToast('error', '교육 이력 JSON 파일은 10MB 이하만 불러올 수 있습니다.');
        return;
      }
      try {
        const text = await file.text();
        const parsed = parseImportedHistoryJson(text);
        if (parsed.error) {
          showToast('error', parsed.error);
          return;
        }
        const merged = mergeHistoryRecords(
          educationRecords,
          historyDeletedIds,
          parsed.records,
          parsed.deletedIds
        );
        await saveLocalEducationHistory(merged.records, merged.deletedIds);
        setEducationRecords(merged.records);
        setHistoryDeletedIds(merged.deletedIds);
        showToast(
          'success',
          `JSON 이력(${parsed.records.length}건)을 중복 없이 병합했습니다. (누적 ${merged.records.length}건)`
        );
      } catch {
        showToast('error', 'JSON 파일을 불러오는 중 오류가 발생했습니다.');
      }
    },
    [educationRecords, historyDeletedIds, showToast]
  );

  const handleRestoreHistoryRecord = useCallback(
    async (record: EducationHistoryRecord) => {
      let pool = liveStateRef.current.casesDb;
      let target = pool.find((item) => item.id === record.case_id);
      if (!target) {
        await ensureAllShardsLoaded();
        pool = getCachedCasesSnapshot(liveStateRef.current.customCases);
        liveStateRef.current.casesDb = pool;
        setCasesDb(pool);
        target = pool.find((item) => item.id === record.case_id);
      }

      setHistoryModalOpen(false);
      setSiteInfo((prev) => ({
        ...prev,
        siteName: record.site_name,
        educationDate: record.education_date,
        instructorName: record.instructor_name || prev.instructorName,
        foreignLanguage: record.foreign_language,
      }));
      setOutputFormat(record.output_format);
      setActiveSlide(0);

      if (record.is_custom_edited && (record.custom_measures || record.custom_tbm)) {
        setCaseEditsMap((prev) => ({
          ...prev,
          [record.case_id]: {
            ...(record.custom_measures ? { preventive_measures: record.custom_measures } : {}),
            ...(record.custom_tbm ? { tbm_checklist: record.custom_tbm } : {}),
          },
        }));
      }

      if (target) {
        setIndustry(target.industry);
        setPinnedCaseId(target.id);
        runGeneration({
          db: pool,
          industry: target.industry,
          workType: 'ALL',
          taxonomyFilter: EMPTY_TAXONOMY_FILTER,
          pinnedCaseId: target.id,
          isRegenerate: false,
        });
        if (isMobileViewport) {
          setMobileTab('preview');
        }
        showToast(
          'success',
          `${record.education_date} (${record.site_name}) 교육 자료를 화면에 복원했습니다.`
        );
      } else {
        showToast(
          'error',
          '해당 과거 사례 코드를 현재 DB에서 찾지 못했습니다. (메타정보만 복원됨)'
        );
      }
    },
    [ensureAllShardsLoaded, isMobileViewport, runGeneration, showToast]
  );

  const handlePrintPdf = () => {
    window.print();
  };

  const totalDbCount = metaSummary
    ? metaSummary.totals.all + SEED_ACCIDENT_CASES.length + customCases.length
    : casesDb.length;

  const activeSeason = SEASONAL_RISKS[siteInfo.seasonRisk];
  const activeForeignLabel =
    siteInfo.foreignLanguage !== 'none'
      ? getForeignLanguageNativeLabel(siteInfo.foreignLanguage)
      : null;

  const sourceBrand = getSourceBrandStyle(effectiveMaterial.primaryCase);

  const formatBreadcrumbLabel =
    outputFormat === 'ops'
      ? '한페이지 OPS'
      : outputFormat === 'slides'
        ? `슬라이드 ${activeSlide + 1}/5`
        : '4컷 카드뉴스 (1:1)';

  const anyMobileOverlayOpen =
    mobileEditSheet.open ||
    legalDrawerOpen ||
    weeklyModalOpen ||
    historyModalOpen ||
    (isMobileViewport && confirmBarOpen) ||
    Boolean(fallbackImageState) ||
    fullOverviewModalOpen ||
    Boolean(pendingCaseSwitch);

  const showPage2 = siteInfo.showPage2Appendix && Boolean(resolvedLegalRef);
  const showEvidence = siteInfo.showEvidenceSheet;
  const mobileActiveNonPage1 =
    isMobileViewport &&
    outputFormat === 'ops' &&
    ((showPage2 && mobileOpsPage === 'page2') || (showEvidence && mobileOpsPage === 'evidence'));
  const isOfficialPrimary = isOfficialKoshaApiCase(effectiveMaterial.primaryCase);

  const isCurrentCaseRecordedToday = useMemo(() => {
    const activeId = effectiveMaterial.primaryCase.id;
    const targetDate = siteInfo.educationDate;
    const normSite = normalizeSiteKey(siteInfo.siteName);
    return educationRecords.some((r) => {
      if (r.case_id !== activeId || r.education_date !== targetDate) return false;
      return normSite ? normalizeSiteKey(r.site_name) === normSite : true;
    });
  }, [educationRecords, effectiveMaterial.primaryCase.id, siteInfo.educationDate, siteInfo.siteName]);

  return (
    <div className="min-h-screen flex flex-col bg-slate-100 text-slate-900">
      {/* Desktop Top Bar (>=1024px): 100% preserved */}
      <header className="no-print hidden lg:flex sticky top-0 z-30 bg-slate-900 text-white border-b border-slate-800 px-6 h-14 items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
          <ShieldCheck className="w-5 h-5 text-orange-400 shrink-0" />
          <span className="text-[15px] font-bold tracking-tight">
            산업안전 교육자료 제작기
          </span>
        </div>

        <div className="hidden xl:flex items-center gap-2 text-[12px] text-slate-300 min-w-0 truncate">
          <span
            className="px-2 py-0.5 rounded text-[10.5px] font-extrabold text-white shrink-0"
            style={{ backgroundColor: sourceBrand.primaryHex }}
          >
            {sourceBrand.shortLabel}
          </span>
          <span className="font-medium text-slate-400 whitespace-nowrap">
            {effectiveMaterial.selectedIndustry}
          </span>
          <span className="text-slate-600" aria-hidden="true">/</span>
          <span className="font-semibold text-white truncate">
            {effectiveMaterial.selectedWorkType}
          </span>
          <span className="text-slate-600" aria-hidden="true">/</span>
          <span className="text-slate-300 whitespace-nowrap">{formatBreadcrumbLabel}</span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleExportPptx}
            disabled={isExportingPptx}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-orange-700 hover:bg-orange-800 disabled:opacity-60 text-white text-[12px] font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isExportingPptx ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            ) : (
              <Download className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>PPTX 다운로드</span>
          </button>

          {outputFormat !== 'cardnews' && (
            <>
              <button
                type="button"
                onClick={handleCopyClipboardImage}
                disabled={isCopyingClipboard}
                title="카카오톡·밴드 단톡방에 바로 붙여넣기(Ctrl+V)용 이미지 복사"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 disabled:opacity-60 text-slate-100 text-[12px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {isCopyingClipboard ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                ) : (
                  <Copy className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>이미지 복사</span>
              </button>

              <button
                type="button"
                onClick={() => handleExportPng(false)}
                disabled={isExportingPng}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 disabled:opacity-60 text-slate-100 text-[12px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {isExportingPng ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                ) : (
                  <ImageIcon className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>PNG 저장</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={handlePrintPdf}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-[12px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5 shrink-0" />
            <span>A4 인쇄</span>
          </button>
        </div>
      </header>

      {/* Mobile/Tablet Slim Single-Row Header (<1024px, <= 48px) */}
      <header className="no-print flex lg:hidden sticky top-0 z-30 bg-slate-900 text-white border-b border-slate-800 px-3 h-12 items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <ShieldCheck className="w-4.5 h-4.5 text-orange-400 shrink-0" />
          <span className="text-[14px] font-extrabold tracking-tight truncate">
            산업안전 교육자료 제작기
          </span>
        </div>
        <button
          type="button"
          onClick={handlePrintPdf}
          aria-label="A4 인쇄"
          className="min-h-[36px] px-2.5 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-[12px] font-bold inline-flex items-center gap-1 shrink-0 whitespace-nowrap cursor-pointer"
        >
          <Printer className="w-3.5 h-3.5 shrink-0" />
          <span>인쇄</span>
        </button>
      </header>

      {/* Mobile/Tablet Fixed 2-Tab Switcher (<1024px) */}
      <nav
        aria-label="모바일 작업 탭"
        className="no-print lg:hidden sticky top-12 z-20 bg-white border-b border-slate-200 px-3 py-1.5 shadow-2xs"
      >
        <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl">
          <button
            type="button"
            onClick={() => setMobileTab('settings')}
            className={`min-h-[44px] rounded-lg text-[13px] font-extrabold inline-flex items-center justify-center gap-1.5 transition-[color,background-color,box-shadow] cursor-pointer ${
              mobileTab === 'settings'
                ? 'bg-slate-900 text-white shadow-xs'
                : 'text-slate-600'
            }`}
          >
            <SlidersHorizontal className="w-4 h-4 shrink-0" />
            <span>설정 · 사례 선택</span>
          </button>
          <button
            type="button"
            onClick={() => setMobileTab('preview')}
            className={`min-h-[44px] rounded-lg text-[13px] font-extrabold inline-flex items-center justify-center gap-1.5 transition-[color,background-color,box-shadow] cursor-pointer ${
              mobileTab === 'preview'
                ? 'bg-slate-900 text-white shadow-xs'
                : 'text-slate-600'
            }`}
          >
            <Eye className="w-4 h-4 shrink-0" />
            <span>A4 미리보기 · 편집</span>
            {effectiveMaterial.isCustomEdited && (
              <span className="w-2 h-2 rounded-full bg-orange-500 shrink-0" aria-hidden="true" />
            )}
          </button>
        </div>
      </nav>

      {/* Mobile Toast Notification (visible on both Settings & Preview tabs) */}
      {toast && (
        <div
          role="status"
          className={`no-print lg:hidden mx-3 mt-2.5 px-3.5 py-2.5 rounded-lg border text-[12px] font-semibold flex items-center justify-between gap-2.5 ${
            toast.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {toast.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
            )}
            <span className="keep-all">{toast.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="알림 닫기"
            className="min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-500 shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Main Split Workspace */}
      <div className="no-print flex-1 flex flex-col lg:flex-row min-h-0">
        <ControlSidebar
          className={
            mobileTab === 'settings'
              ? 'flex lg:flex pb-24 lg:pb-0'
              : 'hidden lg:flex'
          }
          industry={industry}
          sourceFilter={sourceFilter}
          taxonomyFilter={taxonomyFilter}
          pinnedCaseId={pinnedCaseId}
          activeCase={effectiveMaterial.primaryCase}
          activeCaseId={effectiveMaterial.primaryCase.id}
          outputFormat={outputFormat}
          variationOption={variationOption}
          siteInfo={siteInfo}
          casesPool={casesDb}
          metaSummary={metaSummary}
          isShardLoading={isShardLoading}
          isSearchShardsLoading={isSearchShardsLoading}
          totalDbCount={totalDbCount}
          customDbCount={customCases.length}
          measurePresets={measurePresets}
          onSelectIndustry={handleSelectIndustry}
          onChangeSourceFilter={handleChangeSourceFilter}
          onChangeTaxonomyFilter={handleChangeTaxonomyFilter}
          onPinCase={handlePinCase}
          onClearPinnedCase={handleClearPinnedCase}
          onApplyRecommendedCase={handleApplyRecommendedCase}
          onEnsureAllShardsLoaded={ensureAllShardsLoaded}
          onChangeOutputFormat={setOutputFormat}
          onChangeVariation={handleChangeVariation}
          onUpdateSiteInfo={handleUpdateSiteInfo}
          onRegenerate={handleRegenerate}
          onOpenWeeklyPackage={() => {
            void handleOpenWeeklyPackage();
          }}
          onAppendPresetMeasure={handleAppendPresetMeasure}
          onAddMeasurePreset={handleAddMeasurePreset}
          onRemoveMeasurePreset={handleRemoveMeasurePreset}
          onUploadJsonFile={handleUploadJsonFile}
          onUploadLogoFile={handleUploadLogoFile}
          onRemoveLogo={handleRemoveLogo}
          onDownloadSampleJson={downloadSampleCaseTemplate}
          siteFocusRequest={siteFocusRequest}
        />

        {/*
          Keep <main> mounted & laid out (never display:none) while on Mobile Settings tab
          so A4 opsSheetRef / appendixSheetRef preserve exact 794x1123 layout metrics for
          zero-flicker instant PNG capture & sharing from any mobile tab.
        */}
        <main
          data-active-case-id={effectiveMaterial.primaryCase.id}
          aria-hidden={isMobileViewport && mobileTab === 'settings' ? true : undefined}
          inert={isMobileViewport && mobileTab === 'settings' ? true : undefined}
          className={
            isMobileViewport && mobileTab === 'settings'
              ? 'fixed left-0 top-0 w-[794px] pointer-events-none -z-10'
              : 'flex-1 min-w-0 flex flex-col pb-24 lg:pb-0'
          }
          style={
            isMobileViewport && mobileTab === 'settings'
              ? { clipPath: 'inset(100%)' }
              : undefined
          }
        >
          {/* Desktop Status & Attribution Metadata Bar (>=1024px) */}
          <div className="hidden lg:flex bg-white border-b border-slate-200 px-6 xl:px-8 py-2 flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-slate-700 tabular-nums min-w-0">
              <span className="font-bold text-slate-900">{effectiveMaterial.perspectiveLabel}</span>
              {!isOnline && (
                <>
                  <span className="text-slate-300" aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-100 border border-amber-300 text-amber-950 text-[11px] font-extrabold">
                    <WifiOff className="w-3 h-3 shrink-0" />
                    <span>오프라인 모드 · 내장 DB 작동 중</span>
                  </span>
                </>
              )}
              {effectiveMaterial.primaryCase.trade_group && (
                <>
                  <span className="hidden xl:inline text-slate-300" aria-hidden="true">·</span>
                  <span
                    title={`세부공정: ${effectiveMaterial.primaryCase.sub_process || effectiveMaterial.primaryCase.work_type} | 위험요인: ${getRiskFactorLabel(effectiveMaterial.primaryCase.risk_factor_code)}`}
                    className="hidden xl:inline text-[12.5px] font-semibold text-slate-600 max-w-[240px] truncate"
                  >
                    {effectiveMaterial.primaryCase.trade_group}
                  </span>
                </>
              )}
              {siteInfo.inkSaverMode && (
                <>
                  <span className="text-slate-300" aria-hidden="true">·</span>
                  <span className="px-1.5 py-0.5 rounded bg-slate-900 text-white text-[10px] font-bold">
                    흑백 토너 절약 ON
                  </span>
                </>
              )}
              {effectiveMaterial.isCustomEdited ? (
                <>
                  <span className="text-slate-300" aria-hidden="true">·</span>
                  <span className="px-2 py-0.5 rounded bg-amber-100 border border-amber-300 text-amber-950 text-[11px] font-extrabold">
                    {getMeasuresSourceCaption(effectiveMaterial.primaryCase, true)}
                  </span>
                  <button
                    type="button"
                    onClick={handleResetAllEditsForCurrentCase}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-orange-800 hover:underline cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>
                      {hasOfficialKoshaMeasures(effectiveMaterial.primaryCase)
                        ? '공단 원문 전체 복원'
                        : isSifMatchedMeasures(effectiveMaterial.primaryCase)
                          ? '공단 권고안 전체 복원'
                          : '표준 가이드 전체 복원'}
                    </span>
                  </button>
                </>
              ) : (
                <>
                  <span className="hidden 2xl:inline text-slate-300" aria-hidden="true">·</span>
                  <span className="hidden 2xl:inline text-slate-500">대책·점검표 클릭 시 현장 맞춤 편집 가능</span>
                </>
              )}
              {activeSeason.id !== 'always' && (
                <>
                  <span className="text-slate-300" aria-hidden="true">·</span>
                  <span className="font-bold" style={{ color: activeSeason.textHex }}>
                    {activeSeason.shortLabel} 경고
                  </span>
                </>
              )}
              {activeForeignLabel && (
                <>
                  <span className="text-slate-300" aria-hidden="true">·</span>
                  <span className="font-semibold text-slate-800">{activeForeignLabel} 병기</span>
                </>
              )}
            </div>

            <div className="flex items-center gap-1.5 text-[12px] shrink-0">
              {siteInfo.showAdminMeta && (
                <span className="text-slate-500 tabular-nums mr-1">
                  사례코드: <strong className="text-slate-800">{effectiveMaterial.primaryCase.id}</strong> ({effectiveMaterial.primaryCase.hazard_type})
                </span>
              )}
              <button
                type="button"
                data-export-hide="true"
                aria-expanded={confirmBarOpen}
                onClick={() => setConfirmBarOpen((prev) => !prev)}
                className={`no-print inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-extrabold transition-colors cursor-pointer whitespace-nowrap ${
                  confirmBarOpen
                    ? 'bg-emerald-900 text-white'
                    : isCurrentCaseRecordedToday
                      ? 'bg-emerald-50 hover:bg-emerald-100 border border-emerald-400 text-emerald-900'
                      : 'bg-emerald-700 hover:bg-emerald-800 text-white'
                }`}
              >
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>{isCurrentCaseRecordedToday ? '오늘 기록됨' : '교육 실시 완료'}</span>
              </button>
              <button
                type="button"
                data-export-hide="true"
                onClick={() => setHistoryModalOpen(true)}
                className="no-print inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap tabular-nums"
              >
                <ClipboardList className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                <span>
                  이력 대장{educationRecords.length > 0 ? ` (${educationRecords.length})` : ''}
                </span>
              </button>
              <button
                type="button"
                data-export-hide="true"
                onClick={() => {
                  void handleCopyShareLink();
                }}
                title="현재 사례와 출력 설정을 그대로 재현하는 공유 링크 복사 (현장명·로고 제외)"
                className="no-print inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap"
              >
                <Link2 className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                <span>링크 복사</span>
              </button>
              <button
                type="button"
                data-export-hide="true"
                onClick={() => setLegalDrawerOpen(true)}
                className="no-print inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap"
              >
                <BookOpen className="w-3.5 h-3.5 text-orange-400 shrink-0" />
                <span>법령·지침·영상 참고</span>
              </button>
            </div>
          </div>

          {/* Non-blocking Desktop Inline Education Completion Bar (and Mobile Bottom Sheet) */}
          <EducationConfirmBar
            open={confirmBarOpen}
            isMobileViewport={isMobileViewport}
            material={effectiveMaterial}
            siteInfo={siteInfo}
            hasEvidencePhotos={Boolean(evidencePhotos[0] || evidencePhotos[1])}
            knownSiteNames={knownSiteNames}
            existingRecords={educationRecords}
            linkedFolder={linkedFolder}
            isSaving={isSavingEducation}
            onClose={() => setConfirmBarOpen(false)}
            onLinkFolder={() => {
              void handleLinkHistoryFolder();
            }}
            onConfirmSave={(payload) => {
              void handleConfirmEducationSave(payload);
            }}
          />

          {/* Desktop Inline Notification Toast (>=1024px) */}
          {toast && (
            <div
              role="status"
              className={`hidden lg:flex mx-8 mt-3 px-4 py-2.5 rounded-lg border text-[12.5px] font-semibold items-center justify-between gap-3 ${
                toast.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-red-50 border-red-200 text-red-900'
              }`}
            >
              <div className="flex items-center gap-2">
                {toast.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
                )}
                <span>{toast.message}</span>
              </div>
              <button
                type="button"
                onClick={() => setToast(null)}
                aria-label="알림 닫기"
                className="text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Mobile/Tablet Compact 2-Row Preview Controls (<1024px) */}
          <div className="lg:hidden px-3 pt-2 pb-1 space-y-1.5">
            <div className="flex items-center justify-between gap-1.5 min-w-0">
              <div className="flex items-center gap-1.5 min-w-0 flex-1">
                <span
                  className="px-1.5 py-0.5 rounded-sm text-[10px] font-extrabold text-white shrink-0"
                  style={{ backgroundColor: sourceBrand.primaryHex }}
                >
                  {sourceBrand.shortLabel}
                </span>
                <span className="text-[12px] font-bold text-slate-800 truncate">
                  {effectiveMaterial.selectedIndustry} · {effectiveMaterial.selectedWorkType}
                </span>
                {!isOnline && (
                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-100 border border-amber-300 text-amber-950 text-[10px] font-extrabold shrink-0">
                    <WifiOff className="w-2.5 h-2.5" />
                    <span>오프라인</span>
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setConfirmBarOpen(true)}
                  className={`min-h-[34px] px-2 rounded-md text-[11px] font-extrabold inline-flex items-center gap-1 shrink-0 cursor-pointer whitespace-nowrap ${
                    isCurrentCaseRecordedToday
                      ? 'bg-emerald-50 border border-emerald-400 text-emerald-900 active:bg-emerald-100'
                      : 'bg-emerald-700 active:bg-emerald-800 text-white'
                  }`}
                >
                  <CheckCircle2 className="w-3 h-3 shrink-0" />
                  <span>{isCurrentCaseRecordedToday ? '기록됨' : '실시 완료'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setHistoryModalOpen(true)}
                  className="min-h-[34px] px-2 rounded-md border border-slate-300 bg-white active:bg-slate-100 text-slate-800 text-[11px] font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer tabular-nums whitespace-nowrap"
                >
                  <ClipboardList className="w-3 h-3 shrink-0" />
                  <span>이력{educationRecords.length > 0 ? `(${educationRecords.length})` : ''}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void handleCopyShareLink();
                  }}
                  title="현재 사례 공유 링크 복사"
                  aria-label="현재 사례 공유 링크 복사"
                  className="min-w-[34px] min-h-[34px] rounded-md border border-slate-300 bg-white active:bg-slate-100 text-slate-700 inline-flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <Link2 className="w-3.5 h-3.5 shrink-0" />
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-1.5 flex-wrap">
              {outputFormat === 'ops' ? (
                showPage2 || showEvidence ? (
                  <div className="inline-flex items-center p-0.5 rounded-full bg-slate-200/90 border border-slate-300">
                    <button
                      type="button"
                      onClick={() => setMobileOpsPage('page1')}
                      className={`min-h-[36px] ${
                        showPage2 && showEvidence ? 'px-2.5' : 'px-3'
                      } rounded-full text-[12px] font-extrabold transition-[color,background-color,box-shadow] cursor-pointer whitespace-nowrap ${
                        mobileOpsPage === 'page1'
                          ? 'bg-slate-900 text-white shadow-xs'
                          : 'text-slate-700'
                      }`}
                    >
                      {showPage2 && showEvidence ? '1면' : '1면 OPS'}
                    </button>
                    {showPage2 && (
                      <button
                        type="button"
                        onClick={() => setMobileOpsPage('page2')}
                        className={`min-h-[36px] ${
                          showEvidence ? 'px-2.5' : 'px-3'
                        } rounded-full text-[12px] font-extrabold transition-[color,background-color,box-shadow] cursor-pointer whitespace-nowrap ${
                          mobileOpsPage === 'page2'
                            ? 'bg-slate-900 text-white shadow-xs'
                            : 'text-slate-700'
                        }`}
                      >
                        {showEvidence ? '2면 별지' : '2면 참고 별지'}
                      </button>
                    )}
                    {showEvidence && (
                      <button
                        type="button"
                        onClick={() => setMobileOpsPage('evidence')}
                        className={`min-h-[36px] ${
                          showPage2 ? 'px-2.5' : 'px-3'
                        } rounded-full text-[12px] font-extrabold transition-[color,background-color,box-shadow] cursor-pointer whitespace-nowrap ${
                          mobileOpsPage === 'evidence'
                            ? 'bg-slate-900 text-white shadow-xs'
                            : 'text-slate-700'
                        }`}
                      >
                        증빙 서명부
                      </button>
                    )}
                  </div>
                ) : (
                  <span className="text-[11.5px] font-bold text-slate-600">
                    A4 한페이지 OPS (1면)
                  </span>
                )
              ) : (
                <span className="text-[11.5px] font-bold text-slate-600">
                  {outputFormat === 'slides' ? '교육 슬라이드 (5장)' : '4컷 카드뉴스 (SNS)'}
                </span>
              )}

              <div className="flex items-center gap-1.5 ml-auto flex-wrap">
                {effectiveMaterial.isCustomEdited && (
                  <button
                    type="button"
                    onClick={handleResetAllEditsForCurrentCase}
                    className="min-h-[38px] px-2 rounded-lg bg-amber-100 border border-amber-300 text-amber-950 text-[11px] font-extrabold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>
                      {hasOfficialKoshaMeasures(effectiveMaterial.primaryCase)
                        ? '공단 원문 복원'
                        : isSifMatchedMeasures(effectiveMaterial.primaryCase)
                          ? '공단 권고안 복원'
                          : '표준 복원'}
                    </span>
                  </button>
                )}

                {outputFormat === 'ops' && (
                  <button
                    type="button"
                    onClick={() =>
                      setMobileZoomMode((prev) => (prev === 'fit' ? 'actual' : 'fit'))
                    }
                    className="min-h-[38px] px-2.5 rounded-lg border border-slate-300 bg-white text-slate-800 text-[12px] font-bold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    {mobileZoomMode === 'fit' ? (
                      <>
                        <Maximize2 className="w-3.5 h-3.5 shrink-0" />
                        <span>100% 확대</span>
                      </>
                    ) : (
                      <>
                        <Minimize2 className="w-3.5 h-3.5 shrink-0" />
                        <span>화면 맞춤</span>
                      </>
                    )}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setMobileEditSheet({ open: true, tab: 'measures' })}
                  className="min-h-[38px] px-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[12px] font-extrabold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5 text-orange-400 shrink-0" />
                  <span>대책·TBM 편집</span>
                </button>
              </div>
            </div>
          </div>

          {/* Document Viewport */}
          <div className="flex-1 overflow-y-auto px-3 py-2 lg:p-7 flex flex-col items-center">
            {outputFormat === 'ops' ? (
              <div className="w-full flex flex-col items-center gap-4 lg:gap-6 pb-4 lg:pb-6">
                <div className={mobileActiveNonPage1 ? 'hidden lg:block w-full' : 'w-full'}>
                  <ScaledDocumentFrame
                    naturalWidth={794}
                    naturalHeight={1123}
                    zoomMode={isMobileViewport ? mobileZoomMode : 'fit'}
                    recalcTrigger={`${mobileTab}-${mobileOpsPage}-${mobileZoomMode}-${effectiveMaterial.primaryCase.id}`}
                  >
                    <OpsSheetView
                      material={effectiveMaterial}
                      siteInfo={siteInfo}
                      legalRef={resolvedLegalRef}
                      showKytAnswers={showKytAnswers}
                      onToggleKytAnswers={handleToggleKytAnswers}
                      onUpdateMeasures={handleUpdateMeasures}
                      onResetMeasures={handleResetMeasures}
                      onUpdateTbm={handleUpdateTbm}
                      onResetTbm={handleResetTbm}
                      sheetRef={opsSheetRef}
                      isMobileViewport={isMobileViewport}
                      onRequestMobileEdit={(tab) => setMobileEditSheet({ open: true, tab })}
                      onRequestFullOverviewModal={() => setFullOverviewModalOpen(true)}
                      onRequestSiteInfoFocus={handleRequestSiteInfoFocus}
                    />
                  </ScaledDocumentFrame>
                </div>

                {showPage2 && resolvedLegalRef && (
                  <div
                    className={
                      isMobileViewport && mobileOpsPage !== 'page2'
                        ? 'hidden lg:block w-full'
                        : 'w-full'
                    }
                  >
                    <ScaledDocumentFrame
                      naturalWidth={794}
                      naturalHeight={1123}
                      zoomMode={isMobileViewport ? mobileZoomMode : 'fit'}
                      recalcTrigger={`${mobileTab}-${mobileOpsPage}-${mobileZoomMode}-${effectiveMaterial.primaryCase.id}-${siteInfo.showPage2Appendix}`}
                    >
                      <Suspense fallback={null}>
                        <OpsReferenceSheetView
                          material={effectiveMaterial}
                          siteInfo={siteInfo}
                          legalRef={resolvedLegalRef}
                          mediaI18nDb={mediaI18nDb}
                          sheetRef={appendixSheetRef}
                          onNotify={showToast}
                          onOpenImageFallback={handleOpenImageFallback}
                        />
                      </Suspense>
                    </ScaledDocumentFrame>
                  </div>
                )}

                {showEvidence && (
                  <div
                    className={
                      isMobileViewport && mobileOpsPage !== 'evidence'
                        ? 'hidden lg:block w-full'
                        : 'w-full'
                    }
                  >
                    <ScaledDocumentFrame
                      naturalWidth={794}
                      naturalHeight={1123}
                      zoomMode={isMobileViewport ? mobileZoomMode : 'fit'}
                      recalcTrigger={`${mobileTab}-${mobileOpsPage}-${mobileZoomMode}-${effectiveMaterial.primaryCase.id}-${siteInfo.showEvidenceSheet}`}
                    >
                      <Suspense fallback={null}>
                        <TbmEvidenceSheetView
                          material={effectiveMaterial}
                          siteInfo={siteInfo}
                          photos={evidencePhotos}
                          onUpdatePhoto={handleUpdateEvidencePhoto}
                          sheetRef={evidenceSheetRef}
                          isMobileViewport={isMobileViewport}
                          pageLabel={
                            showPage2
                              ? '3면 · TBM 실시 증빙 별지 (A4)'
                              : '2면 · TBM 실시 증빙 별지 (A4)'
                          }
                          onNotify={showToast}
                          onOpenImageFallback={handleOpenImageFallback}
                        />
                      </Suspense>
                    </ScaledDocumentFrame>
                  </div>
                )}
              </div>
            ) : outputFormat === 'slides' ? (
              <Suspense
                fallback={
                  <div className="py-16 flex items-center gap-2 text-[13px] font-semibold text-slate-500">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>교육용 슬라이드 불러오는 중...</span>
                  </div>
                }
              >
                <SlideDeckView
                  material={effectiveMaterial}
                  siteInfo={siteInfo}
                  activeSlide={activeSlide}
                  onChangeSlide={setActiveSlide}
                  showKytAnswers={showKytAnswers}
                  onToggleKytAnswers={handleToggleKytAnswers}
                  onUpdateMeasures={handleUpdateMeasures}
                  onResetMeasures={handleResetMeasures}
                  onUpdateTbm={handleUpdateTbm}
                  onResetTbm={handleResetTbm}
                  slideRef={activeSlideRef}
                />
              </Suspense>
            ) : (
              <Suspense
                fallback={
                  <div className="py-16 flex items-center gap-2 text-[13px] font-semibold text-slate-500">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>4컷 카드뉴스 불러오는 중...</span>
                  </div>
                }
              >
                <CardNewsView
                  material={effectiveMaterial}
                  siteInfo={siteInfo}
                  legalRef={resolvedLegalRef}
                  isMobileViewport={isMobileViewport}
                  onNotify={showToast}
                  onOpenImageFallback={handleOpenImageFallback}
                />
              </Suspense>
            )}
          </div>
        </main>
      </div>

      {/* Mobile/Tablet Fixed Bottom Action Bar (<1024px, hidden when bottom sheet/drawer/modal is open) */}
      {!anyMobileOverlayOpen && (
        <div
          data-export-hide="true"
          className="no-print lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-xs border-t border-slate-200 shadow-[0_-4px_16px_rgba(15,23,42,0.08)]"
          style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
        >
          <div className="grid grid-cols-4 gap-1 px-2 py-1.5">
            <button
              type="button"
              onClick={() => handleExportPng(true)}
              disabled={isExportingPng || isSharingImage}
              className="min-h-[50px] rounded-xl bg-slate-100 active:bg-slate-200 disabled:opacity-60 text-slate-900 flex flex-col items-center justify-center gap-0.5 text-[11px] font-extrabold cursor-pointer"
            >
              {isExportingPng ? (
                <Loader2 className="w-4 h-4 animate-spin text-slate-800" />
              ) : (
                <ImageIcon className="w-4 h-4 text-slate-800" />
              )}
              <span>PNG 저장</span>
            </button>

            <button
              type="button"
              onClick={handleShareMobileImage}
              disabled={isSharingImage || isExportingPng}
              className="min-h-[50px] rounded-xl bg-emerald-700 active:bg-emerald-800 disabled:opacity-60 text-white flex flex-col items-center justify-center gap-0.5 text-[11px] font-extrabold cursor-pointer"
            >
              {isSharingImage ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Share2 className="w-4 h-4" />
              )}
              <span>이미지 공유</span>
            </button>

            <button
              type="button"
              onClick={handleExportPptx}
              disabled={isExportingPptx}
              className="min-h-[50px] rounded-xl bg-orange-700 active:bg-orange-800 disabled:opacity-60 text-white flex flex-col items-center justify-center gap-0.5 text-[11px] font-extrabold transition-colors cursor-pointer"
            >
              {isExportingPptx ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              <span>PPTX</span>
            </button>

            <button
              type="button"
              onClick={() => setLegalDrawerOpen(true)}
              className="min-h-[50px] rounded-xl bg-slate-900 active:bg-slate-800 text-white flex flex-col items-center justify-center gap-0.5 text-[11px] font-extrabold cursor-pointer"
            >
              <BookOpen className="w-4 h-4 text-orange-400" />
              <span>법령·영상</span>
            </button>
          </div>
        </div>
      )}

      {/* Dedicated A4 Print Container (1-page, multi-page with Appendix/Evidence, or 5-day Weekly batch) */}
      <div
        className={`hidden print-only-root ${
          isMultiPagePrintActive ? 'print-two-page' : ''
        }`}
      >
        {weeklyPrintDays ? (
          weeklyPrintDays.map((day) => {
            const dayLegal = resolveLegalReferenceForCase(
              legalDb,
              day.material.primaryCase,
              day.material.primaryCase.work_type
            );
            return (
              <OpsSheetView
                key={`${day.dateStr}-${day.material.primaryCase.id}`}
                material={day.material}
                siteInfo={{ ...siteInfo, educationDate: day.dateStr }}
                legalRef={dayLegal}
                showKytAnswers={showKytAnswers}
                isPrintClone
              />
            );
          })
        ) : (
          <>
            <OpsSheetView
              material={deferredPrintMaterial}
              siteInfo={siteInfo}
              legalRef={deferredPrintLegalRef}
              showKytAnswers={showKytAnswers}
              isPrintClone
            />
            {siteInfo.showPage2Appendix && deferredPrintLegalRef && (
              <Suspense fallback={null}>
                <OpsReferenceSheetView
                  material={deferredPrintMaterial}
                  siteInfo={siteInfo}
                  legalRef={deferredPrintLegalRef}
                  mediaI18nDb={mediaI18nDb}
                  isPrintClone
                />
              </Suspense>
            )}
            {siteInfo.showEvidenceSheet && (
              <Suspense fallback={null}>
                <TbmEvidenceSheetView
                  material={deferredPrintMaterial}
                  siteInfo={siteInfo}
                  photos={evidencePhotos}
                  isPrintClone
                />
              </Suspense>
            )}
          </>
        )}
      </div>

      {/* Weekly 5-Day TBM Package Modal (Lazy-loaded on open) */}
      {weeklyModalOpen && (
        <Suspense fallback={null}>
          <WeeklyPackageModal
            open={weeklyModalOpen}
            days={weeklyDays}
            scopeLabel={weeklyScopeLabel}
            siteInfo={siteInfo}
            onClose={() => setWeeklyModalOpen(false)}
            onShuffle={handleShuffleWeekly}
            onOpenDayCase={handleOpenWeeklyDay}
            onPrintWeekly={handlePrintWeekly}
            onNotify={showToast}
          />
        </Suspense>
      )}

      {/* Dedicated-PC Site-based Education History Ledger Modal (Lazy-loaded on open) */}
      {historyModalOpen && (
        <Suspense fallback={null}>
          <EducationHistoryModal
            open={historyModalOpen}
            records={educationRecords}
            deletedIds={historyDeletedIds}
            linkedFolder={linkedFolder}
            isSyncingFolder={isSyncingFolder}
            onClose={() => setHistoryModalOpen(false)}
            onLinkFolder={() => {
              void handleLinkHistoryFolder();
            }}
            onSyncFolder={() => {
              void handleSyncHistoryFolder();
            }}
            onDisconnectFolder={() => {
              void handleDisconnectHistoryFolder();
            }}
            onRestoreRecord={(rec) => {
              void handleRestoreHistoryRecord(rec);
            }}
            onDeleteRecord={(rec) => {
              void handleDeleteHistoryRecord(rec);
            }}
            onImportHistoryJsonFile={(file) => {
              void handleImportHistoryJsonFile(file);
            }}
            onNotify={showToast}
          />
        </Suspense>
      )}

      {/* Web-only Legal / KOSHA GUIDE / Media Reference Drawer (Lazy-loaded on open) */}
      {legalDrawerOpen && (
        <Suspense fallback={null}>
          <LegalReferenceDrawer
            open={legalDrawerOpen}
            onClose={() => setLegalDrawerOpen(false)}
            legalRef={resolvedLegalRef}
            primaryCase={effectiveMaterial.primaryCase}
            foreignLanguage={siteInfo.foreignLanguage}
            mediaI18nDb={mediaI18nDb}
          />
        </Suspense>
      )}

      {/* Mobile-only Safe Editing Bottom Sheet (Measures & TBM) */}
      <MobileEditSheet
        open={mobileEditSheet.open}
        initialTab={mobileEditSheet.tab}
        material={effectiveMaterial}
        measurePresets={measurePresets}
        onClose={() => setMobileEditSheet((prev) => ({ ...prev, open: false }))}
        onUpdateMeasures={handleUpdateMeasures}
        onResetMeasures={handleResetMeasures}
        onUpdateTbm={handleUpdateTbm}
        onResetTbm={handleResetTbm}
        onResetAll={handleResetAllEditsForCurrentCase}
        onAppendPresetMeasure={handleAppendPresetMeasure}
      />

      {/* Mobile & In-App Browser High-Res PNG Preview / Long-Press Save & Share Fallback Modal */}
      <ImageShareFallbackModal
        asset={fallbackImageState?.asset ?? null}
        titleLabel={fallbackImageState?.label}
        autoDownloaded={fallbackImageState?.autoDownloaded}
        onClose={() => setFallbackImageState(null)}
        onNotify={showToast}
      />

      {/* Mobile Readable Full Factual Overview Modal (Read-Only) */}
      {fullOverviewModalOpen && (
        <div
          data-export-hide="true"
          className="no-print fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/55 backdrop-blur-[1px] p-0 sm:p-4"
          onClick={() => setFullOverviewModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="재해개요 전체 원문 보기"
            className="w-full sm:max-w-[560px] max-h-[85dvh] bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden overscroll-contain"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="shrink-0 bg-slate-900 text-white px-4 py-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                {isOfficialPrimary ? (
                  <Lock className="w-4 h-4 text-orange-400 shrink-0" />
                ) : (
                  <FileText className="w-4 h-4 text-slate-300 shrink-0" />
                )}
                <h2 className="text-[14.5px] font-extrabold truncate">
                  재해개요 전체 원문 ({isOfficialPrimary ? '공단 공식 원문 · 수정 불가' : '표준 교육모델'})
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setFullOverviewModalOpen(false)}
                aria-label="원문 모달 닫기"
                className="min-w-[44px] min-h-[44px] rounded-lg text-slate-300 hover:text-white flex items-center justify-center shrink-0 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div
              className="flex-1 overflow-y-auto overscroll-contain p-4 space-y-3 keep-all"
              style={{ paddingBottom: 'calc(1.25rem + env(safe-area-inset-bottom))' }}
            >
              <p className="text-[15.5px] font-medium text-slate-900 leading-relaxed whitespace-pre-line">
                {getCaseOverviewVerbatim(effectiveMaterial.primaryCase)}
              </p>
              <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 text-[12px] text-slate-600 space-y-1">
                <p>
                  <strong className="text-slate-800">기인물:</strong> {effectiveMaterial.primaryCase.equipment}
                </p>
                {effectiveMaterial.primaryCase.occurred_date && (
                  <p>
                    <strong className="text-slate-800">발생일자:</strong> {effectiveMaterial.primaryCase.occurred_date}
                  </p>
                )}
                <p>
                  <strong className="text-slate-800">출처:</strong> {getPublicSourceRef(effectiveMaterial.primaryCase)}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* In-app Confirmation Guard when switching away from a custom-edited case */}
      {pendingCaseSwitch && (
        <div
          data-export-hide="true"
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 backdrop-blur-[1px] p-4"
          onClick={() => setPendingCaseSwitch(null)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setPendingCaseSwitch(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="현장 맞춤 편집 내용 확인"
            className="w-full max-w-[420px] bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-slate-900 text-white px-4 py-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <AlertCircle className="w-4 h-4 text-orange-400 shrink-0" />
                <h2 className="text-[14px] font-extrabold truncate">현장 맞춤 편집 사례 전환 확인</h2>
              </div>
              <button
                type="button"
                onClick={() => setPendingCaseSwitch(null)}
                aria-label="전환 확인 닫기"
                className="min-w-[36px] min-h-[36px] rounded-lg text-slate-300 hover:text-white flex items-center justify-center shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-2.5 text-[13px] text-slate-700 leading-relaxed keep-all">
              <p className="font-semibold text-slate-900">
                현재 사례
                {siteInfo.showAdminMeta && (
                  <span className="tabular-nums text-[12px]"> ({effectiveMaterial.primaryCase.id})</span>
                )}
                의 예방대책 또는 TBM 점검표가 현장 맞춤 편집되어 있습니다.
              </p>
              <p>
                <strong className="text-slate-950">{pendingCaseSwitch.label}</strong>(으)로 전환하시겠습니까?
              </p>
              <p className="text-[11.5px] text-slate-500 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                현재 세션 동안 이 사례의 편집 내용은 임시 보관되며, 새로고침 전 같은 사례를 다시 선택하면 그대로 복원됩니다.
              </p>
            </div>
            <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                autoFocus
                onClick={() => setPendingCaseSwitch(null)}
                className="min-h-[42px] px-4 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-[12.5px] font-bold cursor-pointer"
              >
                취소
              </button>
              <button
                type="button"
                onClick={() => {
                  const confirmFn = pendingCaseSwitch.onConfirm;
                  setPendingCaseSwitch(null);
                  confirmFn();
                }}
                className="min-h-[42px] px-4 rounded-lg bg-orange-700 hover:bg-orange-800 text-white text-[12.5px] font-extrabold transition-colors cursor-pointer"
              >
                계속 전환
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
