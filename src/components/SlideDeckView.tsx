import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  AlertTriangle,
  Eye,
  EyeOff,
  Scale,
  Repeat,
  CloudAlert,
  Globe,
  Lock,
  FileText,
  RotateCcw,
  Plus,
  X,
} from 'lucide-react';
import { CustomSiteInfo, GeneratedMaterial } from '../types/safety';
import { AccidentMechanismDiagram, HazardPictogram } from './SafetyVisuals';
import { ScaledDocumentFrame } from './ScaledDocumentFrame';
import { getForeignLanguageNativeLabel } from '../data/multilingualMeta';
import { useMultilingualDict } from '../utils/multilingualLoader';
import { SEASONAL_RISKS } from '../data/seasonalRisks';
import {
  fitFactualOverviewForA4,
  formatCrossProcessSummaryVerbatim,
  formatDisplayEquipment,
  formatDynamicKytQuestion,
  formatSourceHeaderBadge,
  getCaseOverviewVerbatim,
  getCrossProcessSourceBadge,
  getMeasuresSourceCaption,
  getPublicSourceRef,
  getResetMeasuresLabel,
  getSourceBrandStyle,
  getTbmSourceCaption,
  isOfficialKoshaApiCase,
  splitSifBracketHighlights,
} from '../utils/textFit';
import { computeDeterministicSlideTier, SLIDE_TIER_SPECS } from '../utils/opsAutoFit';

interface SlideDeckViewProps {
  material: GeneratedMaterial;
  siteInfo: CustomSiteInfo;
  activeSlide: number;
  onChangeSlide: (index: number) => void;
  showKytAnswers: boolean;
  onToggleKytAnswers: () => void;
  onUpdateMeasures: (nextMeasures: string[]) => void;
  onResetMeasures: () => void;
  onUpdateTbm: (nextTbm: string[]) => void;
  onResetTbm: () => void;
  slideRef: React.RefObject<HTMLDivElement | null>;
}

const SLIDE_META = [
  { num: 1, title: '표지 · 핵심 구호' },
  { num: 2, title: '재해개요 · 메커니즘' },
  { num: 3, title: '원인·SIF · O/X 비교' },
  { num: 4, title: '예방대책 · 유사공정' },
  { num: 5, title: 'TBM 체크 · KYT 퀴즈' },
];

export const SlideDeckView: React.FC<SlideDeckViewProps> = ({
  material,
  siteInfo,
  activeSlide,
  onChangeSlide,
  showKytAnswers,
  onToggleKytAnswers,
  onUpdateMeasures,
  onResetMeasures,
  onUpdateTbm,
  onResetTbm,
  slideRef,
}) => {
  const { primaryCase: c, relatedCase, theme, isExactMatch, perspectiveMode } = material;
  const [editingMeasureIdx, setEditingMeasureIdx] = useState<number | null>(null);
  const [editingTbmIdx, setEditingTbmIdx] = useState<number | null>(null);

  useEffect(() => {
    setEditingMeasureIdx(null);
    setEditingTbmIdx(null);
  }, [c.id, activeSlide]);

  const inkSaver = Boolean(siteInfo.inkSaverMode);
  const sourceBrand = getSourceBrandStyle(c);
  const sourceBadgeLabel = formatSourceHeaderBadge(c);
  const isSif = c.source_type === 'SIF';
  const isFatality = c.source_type === 'FATALITY';
  const accentHex = inkSaver
    ? '#0F172A'
    : isFatality || isSif
      ? sourceBrand.primaryHex
      : theme.primaryHex;

  const isOfficialKosha = isOfficialKoshaApiCase(c);
  const isMeasuresEdited = Boolean(material.isMeasuresEdited);
  const isTbmEdited = Boolean(material.isTbmEdited);
  const measuresSourceLabel = getMeasuresSourceCaption(c, isMeasuresEdited);
  const tbmSourceLabel = getTbmSourceCaption(c, isTbmEdited);
  const resetMeasuresLabel = getResetMeasuresLabel(c);

  const siteLabel = siteInfo.siteName.trim() || '________________';
  const dateLabel = siteInfo.educationDate || new Date().toISOString().slice(0, 10);
  const instructorLabel = siteInfo.instructorName.trim() || '________________';

  const multilingualDict = useMultilingualDict(siteInfo.foreignLanguage);
  const translations = multilingualDict
    ? multilingualDict.getCaseTranslations(c, siteInfo.foreignLanguage)
    : null;
  const langLabel = getForeignLanguageNativeLabel(siteInfo.foreignLanguage);
  const season = SEASONAL_RISKS[siteInfo.seasonRisk];
  const seasonTrans = multilingualDict
    ? multilingualDict.getSeasonalTranslation(siteInfo.seasonRisk, siteInfo.foreignLanguage)
    : null;

  const slideTier = useMemo(() => {
    const overviewLen = Math.min(250, getCaseOverviewVerbatim(c).length);
    const directCausesChars = c.direct_causes.reduce((acc, s) => acc + s.length, 0);
    const rootCausesChars = c.root_causes.reduce((acc, s) => acc + s.length, 0);
    const oxTotalChars = c.ox_comparison.reduce(
      (acc, p) => acc + p.wrong.length + p.right.length,
      0
    );
    const measureTotalChars = c.preventive_measures.reduce((acc, m) => acc + m.length, 0);
    const tbmTotalChars = c.tbm_checklist.reduce((acc, t) => acc + t.length, 0);
    return computeDeterministicSlideTier({
      activeSlide,
      titleLen: c.title.length,
      overviewLen,
      directCausesCount: c.direct_causes.length,
      directCausesChars,
      rootCausesChars,
      oxTotalChars,
      measureCount: c.preventive_measures.length,
      measureTotalChars,
      hasCrossProcess: Boolean(relatedCase),
      tbmCount: c.tbm_checklist.length,
      tbmTotalChars,
      showKytAnswers,
      hasBilingual: Boolean(translations),
      hasSeason: season.id !== 'always',
    });
  }, [c, activeSlide, relatedCase, showKytAnswers, translations, season.id]);

  const s = SLIDE_TIER_SPECS[slideTier];

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName)) return;
      if (e.key === 'ArrowLeft') {
        onChangeSlide(Math.max(0, activeSlide - 1));
      } else if (e.key === 'ArrowRight') {
        onChangeSlide(Math.min(4, activeSlide + 1));
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [activeSlide, onChangeSlide]);

  const renderSlideHeader = (sectionTitle: string) => (
    <div className="shrink-0">
      <div
        className={`px-6 py-3 flex items-center justify-between gap-4 ${
          inkSaver
            ? 'bg-white text-slate-950 border-b-2 border-slate-900'
            : 'bg-slate-900 text-white'
        }`}
      >
        <h2 className="text-[16.5px] font-bold tracking-tight keep-all">{sectionTitle}</h2>
        <span
          className="shrink-0 px-2.5 py-1 rounded-sm text-[11px] font-bold text-white"
          style={{ backgroundColor: accentHex }}
        >
          {sourceBrand.shortLabel} · {c.hazard_type}
        </span>
      </div>
      {!inkSaver && <div className="h-1 w-full" style={{ backgroundColor: accentHex }} />}
    </div>
  );

  const renderSlideFooter = (pageNum: number) => (
    <div className="shrink-0 border-t border-slate-200 px-6 py-2 bg-slate-50 flex items-center justify-between gap-3 text-[10.8px] text-slate-600 tabular-nums">
      <div className="flex items-center gap-2.5 min-w-0">
        {siteInfo.logoDataUrl && (
          <img
            src={siteInfo.logoDataUrl}
            alt="회사/현장 로고"
            className="h-5 max-w-[92px] object-contain shrink-0 bg-white px-1 py-0.5 rounded-sm border border-slate-200"
          />
        )}
        <span className="keep-all">
          현장: {siteLabel} · 출처: {getPublicSourceRef(c)}
          {siteInfo.showAdminMeta && (
            <span data-export-hide="true" className="no-print text-slate-500">
              {' '}
              · 코드 {c.id}
            </span>
          )}{' '}
          · {dateLabel}
        </span>
      </div>
      <span className="font-bold text-slate-800 shrink-0">{pageNum} / 5</span>
    </div>
  );

  const renderCurrentSlide = () => {
    // SLIDE 1: Cover
    if (activeSlide === 0) {
      const coverTitlePx = season.id !== 'always' ? 23 + slideTier * 0.8 : 25 + slideTier * 1.1;
      return (
        <div
          className={`w-full h-full flex flex-col justify-between overflow-hidden ${
            inkSaver ? 'bg-white text-slate-950' : 'bg-slate-900 text-white'
          }`}
        >
          <div className="h-3 w-full shrink-0" style={{ backgroundColor: accentHex }} />
          <div data-slide-body="true" className="flex-1 grid grid-cols-12 overflow-hidden">
            <div data-slide-check="true" className="col-span-9 p-7 flex flex-col justify-between gap-3 overflow-hidden">
              <div className="space-y-2">
                {season.id !== 'always' && (
                  <div
                    className="rounded-sm px-3 py-1.5 flex items-center gap-2 text-[11.5px] text-white"
                    style={{ backgroundColor: inkSaver ? '#0F172A' : season.badgeBgHex }}
                  >
                    <CloudAlert className="w-3.5 h-3.5 shrink-0" />
                    <span className="font-extrabold shrink-0">{season.badgeText}</span>
                    <span className="opacity-95 keep-all">{season.extraRule}</span>
                  </div>
                )}

                <div className="flex items-center flex-wrap gap-2">
                  <span
                    className="px-3 py-1 rounded-sm text-[11.5px] font-extrabold text-white"
                    style={{ backgroundColor: accentHex }}
                  >
                    [{sourceBadgeLabel}] {material.selectedIndustry} · {material.selectedWorkType}
                  </span>
                  {!isExactMatch && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-sm bg-amber-100 text-amber-950 text-[10.8px] font-bold">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-700" />
                      유사 공정 기반 위험요인 분석 자료
                    </span>
                  )}
                </div>
              </div>

              <div className="my-auto py-1 space-y-3">
                <h1
                  className="font-extrabold leading-tight tracking-tight [text-wrap:balance] keep-all"
                  style={{ fontSize: `${coverTitlePx}px` }}
                >
                  {c.title}
                </h1>

                <div className="h-0.5 w-14" style={{ backgroundColor: accentHex }} />

                <p
                  className={`font-medium ${inkSaver ? 'text-slate-700' : 'text-slate-300'}`}
                  style={{ fontSize: `${Math.min(13.5, s.metaPx + 1)}px` }}
                >
                  중점 기인물: <strong className={inkSaver ? 'text-slate-950' : 'text-white'} title={formatDisplayEquipment(c, Boolean(siteInfo.showAdminMeta)).titleHint}>{formatDisplayEquipment(c, Boolean(siteInfo.showAdminMeta)).label}</strong>
                  {(isMeasuresEdited || siteInfo.showAdminMeta) && (
                    <span
                      data-export-hide={!isMeasuresEdited ? 'true' : undefined}
                      className={!isMeasuresEdited ? 'no-print' : undefined}
                    >
                      &nbsp;·&nbsp; {measuresSourceLabel}
                    </span>
                  )}
                </p>
              </div>

              <div
                className={`rounded-md px-5 py-3.5 ${
                  inkSaver
                    ? 'bg-slate-50 border border-slate-900 border-l-4'
                    : 'bg-slate-800/80 border border-slate-700/80 border-l-4'
                }`}
                style={inkSaver ? undefined : { borderLeftColor: accentHex }}
              >
                <span
                  className={`block text-[11px] font-bold mb-0.5 ${
                    inkSaver ? 'text-slate-700' : 'text-amber-300'
                  }`}
                >
                  근로자 핵심 안전 구호{translations?.slogan ? ` · ${langLabel} 병기` : ''}
                </span>
                <p
                  className="font-extrabold leading-snug keep-all"
                  style={{ fontSize: `${s.sloganPx + 2.5}px` }}
                >
                  “{c.worker_slogan}”
                </p>
                {translations?.slogan && (
                  <p
                    className={`font-semibold leading-snug mt-1 ${
                      inkSaver ? 'text-slate-700' : 'text-amber-200'
                    }`}
                    style={{ fontSize: `${s.metaPx + 0.6}px` }}
                  >
                    {translations.slogan}
                  </p>
                )}
              </div>
            </div>

            <div
              className={`col-span-3 border-l p-5 flex flex-col justify-between ${
                inkSaver ? 'bg-slate-50 border-slate-300' : 'bg-slate-800/80 border-slate-700/80'
              }`}
            >
              <div className="flex flex-col items-start gap-2.5">
                <div className="bg-white rounded-md p-2 border border-slate-200">
                  <HazardPictogram hazardType={c.hazard_type} size={52} inkSaver={inkSaver} />
                </div>
                <div>
                  <p className="text-[15px] font-extrabold leading-snug">
                    중대재해 예방
                    <br />
                    현장 안전교육
                  </p>
                  <div className="h-0.5 w-12 mt-1.5" style={{ backgroundColor: accentHex }} />
                </div>
              </div>

              <dl
                className={`divide-y text-[11.5px] ${
                  inkSaver ? 'divide-slate-200' : 'divide-slate-700/80'
                }`}
              >
                <div className="pb-2">
                  <dt className={`text-[10.5px] font-semibold ${inkSaver ? 'text-slate-600' : 'text-slate-300'}`}>
                    재해유형
                  </dt>
                  <dd className="font-bold mt-0.5">{c.hazard_type}</dd>
                </div>
                <div className="py-2">
                  <dt className={`text-[10.5px] font-semibold ${inkSaver ? 'text-slate-600' : 'text-slate-300'}`}>
                    현장명
                  </dt>
                  <dd className="font-bold break-words mt-0.5">{siteLabel}</dd>
                </div>
                <div className="py-2">
                  <dt className={`text-[10.5px] font-semibold ${inkSaver ? 'text-slate-600' : 'text-slate-300'}`}>
                    교육일자
                  </dt>
                  <dd className="font-bold tabular-nums mt-0.5">{dateLabel}</dd>
                </div>
                <div className="pt-2">
                  <dt className={`text-[10.5px] font-semibold ${inkSaver ? 'text-slate-600' : 'text-slate-300'}`}>
                    교육강사
                  </dt>
                  <dd className="font-bold break-words mt-0.5">{instructorLabel}</dd>
                </div>
              </dl>

              {siteInfo.logoDataUrl && (
                <div className="bg-white rounded p-1.5 border border-slate-200 flex items-center justify-center">
                  <img
                    src={siteInfo.logoDataUrl}
                    alt="회사/현장 로고"
                    className="max-h-9 max-w-full object-contain"
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      );
    }

    // SLIDE 2: Verbatim Factual Overview + 4-Stage Mechanism
    if (activeSlide === 1) {
      const overviewFit = fitFactualOverviewForA4(getCaseOverviewVerbatim(c), 0, false, 310);
      return (
        <div className="w-full h-full bg-white flex flex-col justify-between overflow-hidden">
          {renderSlideHeader(
            isOfficialKosha
              ? '01. 중대재해 사고 개요 [공단 공식 원문] 및 발생 메커니즘'
              : '01. 중대재해 사고 개요 [표준 교육모델] 및 발생 메커니즘'
          )}
          <div
            data-slide-body="true"
            className="flex-1 px-6 flex flex-col justify-between overflow-hidden"
            style={{ paddingTop: `${s.padPx}px`, paddingBottom: `${s.padPx}px`, gap: `${s.gapPx}px` }}
          >
            <div
              className="rounded-md border space-y-2"
              style={{
                backgroundColor: inkSaver ? '#F8FAFC' : sourceBrand.softBgHex,
                borderColor: inkSaver ? '#334155' : sourceBrand.borderHex,
                padding: `${s.padPx + 2}px`,
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className="inline-flex items-center gap-1 font-extrabold"
                  style={{ color: isOfficialKosha ? accentHex : '#334155', fontSize: `${s.metaPx + 0.8}px` }}
                >
                  {isOfficialKosha ? (
                    <Lock className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <FileText className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>
                    {isOfficialKosha ? '사고 개요 공단 공식 원문' : '사고 개요 표준 교육모델'} ·
                    기인물: {formatDisplayEquipment(c, Boolean(siteInfo.showAdminMeta)).label}
                  </span>
                </span>
                {overviewFit.isExcerpted && (
                  <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-bold">
                    [원문 일부 발췌]
                  </span>
                )}
              </div>
              <p
                className="text-slate-900 font-medium keep-all"
                style={{ fontSize: `${s.overviewPx}px`, lineHeight: s.overviewLh }}
              >
                {overviewFit.displayText}
              </p>
              {c.disclaimer && (
                <p className="text-[10.5px] font-semibold text-red-800 pt-1 border-t border-red-200/70">
                  {c.disclaimer}
                </p>
              )}
            </div>

            <div className="space-y-2">
              <p className="font-bold text-slate-900" style={{ fontSize: `${s.headingPx}px` }}>
                사고 발생 4단계 메커니즘 도식
              </p>
              <AccidentMechanismDiagram
                timeline={c.timeline}
                theme={theme}
                inkSaver={inkSaver}
                accentHex={accentHex}
                scaleTier={slideTier}
                variant={slideTier >= 3 ? 'expanded' : 'default'}
              />
            </div>
          </div>
          {renderSlideFooter(2)}
        </div>
      );
    }

    // SLIDE 3: SIF Official Analysis / Cause Analysis / O-X Comparison
    if (activeSlide === 2) {
      const showOxFocus = perspectiveMode === 'ox_compare';
      return (
        <div className="w-full h-full bg-white flex flex-col justify-between overflow-hidden">
          {renderSlideHeader(
            showOxFocus
              ? '02. 잘못된 현장 관행(X) vs 안전 원칙(O) 대조'
              : isSif
                ? '02. SIF 고위험작업·재해유발요인 [공단 공식 원문]'
                : '02. 핵심 위험요인 및 관리적 근본원인 분석'
          )}
          <div
            data-slide-body="true"
            className="flex-1 px-6 flex flex-col justify-center overflow-hidden"
            style={{ paddingTop: `${s.padPx}px`, paddingBottom: `${s.padPx}px` }}
          >
            {showOxFocus ? (
              <div className="flex flex-col" style={{ gap: `${s.gapPx}px` }}>
                <div
                  className="rounded-md border px-3 py-2 flex items-center gap-2 leading-snug keep-all"
                  style={{
                    backgroundColor: inkSaver ? '#F8FAFC' : sourceBrand.softBgHex,
                    borderColor: inkSaver ? '#475569' : sourceBrand.borderHex,
                    fontSize: `${s.metaPx + 0.8}px`,
                  }}
                >
                  <span
                    className="inline-flex items-center gap-1 shrink-0 px-1.5 py-0.5 rounded-sm text-[10px] font-extrabold text-white"
                    style={{ backgroundColor: accentHex }}
                  >
                    <Lock className="w-2.5 h-2.5 shrink-0" />
                    <span>{isSif ? 'SIF 유발요인 (원문)' : '발생원인 (원문 고정)'}</span>
                  </span>
                  <span className="text-slate-900 font-semibold truncate">
                    {isSif
                      ? `${c.high_risk_work || c.work_type} · ${c.hazard_factor || c.direct_causes[0]}`
                      : c.direct_causes.filter(Boolean).slice(0, 2).join(' · ')}
                  </span>
                </div>
                {c.ox_comparison.map((pair, idx) => (
                  <div
                    key={idx}
                    data-slide-check="true"
                    className="shrink-0 border border-slate-300 rounded-md overflow-hidden"
                  >
                    <div className="grid grid-cols-2 divide-x divide-slate-200">
                      <div
                        className={inkSaver ? 'bg-white' : 'bg-red-50/80'}
                        style={{ padding: `${s.padPx}px` }}
                      >
                        <div className="flex items-center gap-1.5 mb-1">
                          <span className="w-5 h-5 rounded-sm bg-red-700 text-white text-[11px] font-bold flex items-center justify-center">
                            X
                          </span>
                          <span className="font-bold text-red-800" style={{ fontSize: `${s.metaPx + 0.5}px` }}>
                            잘못된 현장 관행 {idx + 1}
                          </span>
                        </div>
                        <p
                          className="font-bold text-slate-900 keep-all"
                          style={{ fontSize: `${s.bodyPx}px`, lineHeight: s.bodyLh }}
                        >
                          {pair.wrong}
                        </p>
                      </div>
                      <div
                        className={inkSaver ? 'bg-slate-50' : 'bg-emerald-50/80'}
                        style={{ padding: `${s.padPx}px` }}
                      >
                        <div className="flex items-center gap-1.5 mb-1">
                          <span className="w-5 h-5 rounded-sm bg-emerald-700 text-white text-[11px] font-bold flex items-center justify-center">
                            O
                          </span>
                          <span className="font-bold text-emerald-800" style={{ fontSize: `${s.metaPx + 0.5}px` }}>
                            반드시 지켜야 할 원칙 {idx + 1}
                          </span>
                        </div>
                        <p
                          className="font-bold text-slate-900 keep-all"
                          style={{ fontSize: `${s.bodyPx}px`, lineHeight: s.bodyLh }}
                        >
                          {pair.right}
                        </p>
                      </div>
                    </div>
                    <div
                      className="bg-slate-50 border-t border-slate-200 px-3.5 py-1.5 text-slate-700"
                      style={{ fontSize: `${s.metaPx + 0.2}px` }}
                    >
                      <span className="font-bold text-slate-900">위험 해설:</span> {pair.note}
                    </div>
                  </div>
                ))}
              </div>
            ) : isSif ? (
              <div className="grid grid-cols-12 gap-4 h-full">
                <div
                  className="col-span-7 rounded-md border overflow-hidden flex flex-col"
                  style={{ borderColor: accentHex }}
                >
                  <div
                    className="px-4 py-2.5 text-white font-bold flex items-center gap-1.5 shrink-0"
                    style={{ backgroundColor: accentHex, fontSize: `${s.headingPx}px` }}
                  >
                    <Lock className="w-3.5 h-3.5 shrink-0" />
                    <span>SIF 고위험작업 및 재해유발요인 (공단 원문 고정)</span>
                  </div>
                  <div
                    data-slide-check="true"
                    className={`flex-1 flex flex-col justify-center overflow-hidden keep-all ${
                      inkSaver ? 'bg-white' : 'bg-amber-50/40'
                    }`}
                    style={{ padding: `${s.padPx + 2}px`, gap: `${s.gapPx}px` }}
                  >
                    <div>
                      <span
                        className={`block font-extrabold mb-1 ${
                          inkSaver ? 'text-slate-900' : 'text-amber-900'
                        }`}
                        style={{ fontSize: `${s.metaPx}px` }}
                      >
                        고위험작업·상황 (Potential)
                      </span>
                      <p
                        className="font-bold text-slate-950 leading-snug"
                        style={{ fontSize: `${s.bodyPx + 0.8}px` }}
                      >
                        {c.high_risk_work || c.work_type}
                      </p>
                    </div>
                    <div
                      className={`pt-2.5 border-t ${
                        inkSaver ? 'border-slate-300' : 'border-amber-200'
                      }`}
                    >
                      <span
                        className={`block font-extrabold mb-1 ${
                          inkSaver ? 'text-slate-900' : 'text-amber-900'
                        }`}
                        style={{ fontSize: `${s.metaPx}px` }}
                      >
                        재해유발요인 (Precursor)
                      </span>
                      <p
                        className="text-slate-900"
                        style={{ fontSize: `${s.bodyPx}px`, lineHeight: s.bodyLh }}
                      >
                        {splitSifBracketHighlights(c.hazard_factor || c.direct_causes[0]).map(
                          (seg, i) =>
                            seg.emphasized ? (
                              <strong
                                key={i}
                                className={`font-extrabold px-0.5 rounded-xs ${
                                  inkSaver
                                    ? 'underline decoration-slate-900 text-slate-950'
                                    : 'bg-amber-200/80 text-amber-950'
                                }`}
                              >
                                {seg.text}
                              </strong>
                            ) : (
                              <React.Fragment key={i}>{seg.text}</React.Fragment>
                            )
                        )}
                      </p>
                    </div>
                  </div>
                </div>

                <div
                  data-slide-check="true"
                  className="col-span-5 flex flex-col justify-between overflow-hidden keep-all"
                  style={{ gap: `${s.gapPx}px` }}
                >
                  <div
                    className="rounded-md border border-slate-300 space-y-2 bg-white flex-1 flex flex-col justify-center"
                    style={{ padding: `${s.padPx + 2}px` }}
                  >
                    <p className="font-extrabold text-slate-900" style={{ fontSize: `${s.headingPx}px` }}>
                      분류 및 기인물 정보
                    </p>
                    <p className="text-slate-700" style={{ fontSize: `${s.bodyPx - 0.8}px`, lineHeight: s.bodyLh }}>
                      <strong>업종·공종:</strong> {c.process || c.industry}
                    </p>
                    <p className="text-slate-700" style={{ fontSize: `${s.bodyPx - 0.8}px`, lineHeight: s.bodyLh }}>
                      <strong>핵심 기인물:</strong> {formatDisplayEquipment(c, Boolean(siteInfo.showAdminMeta)).label}
                    </p>
                    <p className="text-slate-500" style={{ fontSize: `${s.metaPx}px` }}>
                      {getPublicSourceRef(c)}
                    </p>
                  </div>

                  <div
                    className="rounded-md border border-slate-200 bg-slate-50 space-y-1.5"
                    style={{ padding: `${s.padPx}px` }}
                  >
                    <p className="font-bold text-slate-900" style={{ fontSize: `${s.metaPx + 1}px` }}>
                      관행 vs 원칙 핵심 대비
                    </p>
                    <p className="text-red-700 leading-snug" style={{ fontSize: `${s.bodyPx - 1}px` }}>
                      <span className="font-bold">X</span> {c.ox_comparison[0].wrong}
                    </p>
                    <p className="text-emerald-800 font-semibold leading-snug" style={{ fontSize: `${s.bodyPx - 1}px` }}>
                      <span className="font-bold">O</span> {c.ox_comparison[0].right}
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-12 gap-4 h-full">
                <div
                  className="col-span-6 rounded-md border overflow-hidden flex flex-col"
                  style={{ borderColor: accentHex }}
                >
                  <div
                    className="px-4 py-2.5 text-white font-bold flex items-center gap-1.5 shrink-0"
                    style={{ backgroundColor: accentHex, fontSize: `${s.headingPx}px` }}
                  >
                    {isOfficialKosha ? (
                      <>
                        <Lock className="w-3.5 h-3.5 shrink-0" />
                        <span>핵심 위험요인 (원문 고정)</span>
                      </>
                    ) : (
                      <>
                        <FileText className="w-3.5 h-3.5 shrink-0" />
                        <span>핵심 위험요인 (표준 교육모델)</span>
                      </>
                    )}
                  </div>
                  <div
                    data-slide-check="true"
                    className="flex-1 flex flex-col justify-between bg-white overflow-hidden"
                    style={{ padding: `${s.padPx}px`, gap: `${s.gapPx}px` }}
                  >
                    {c.direct_causes.map((cause, idx) => (
                      <div
                        key={idx}
                        className="rounded border border-slate-200 keep-all flex-1 flex flex-col justify-center"
                        style={{
                          backgroundColor: inkSaver ? '#F8FAFC' : theme.softBgHex,
                          padding: `${Math.max(8, s.padPx - 2)}px`,
                        }}
                      >
                        <span
                          className="block font-bold mb-0.5 tabular-nums"
                          style={{ color: accentHex, fontSize: `${s.metaPx}px` }}
                        >
                          위험요인 0{idx + 1}
                        </span>
                        <p
                          className="font-semibold text-slate-900"
                          style={{ fontSize: `${s.bodyPx}px`, lineHeight: s.bodyLh }}
                        >
                          {cause}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="col-span-6 flex flex-col gap-3 keep-all overflow-hidden">
                  <div className="flex-1 rounded-md border border-slate-300 overflow-hidden flex flex-col">
                    <div
                      className="px-4 py-2.5 bg-slate-800 text-white font-bold shrink-0"
                      style={{ fontSize: `${s.headingPx}px` }}
                    >
                      근본 원인 (관리·시스템 미흡)
                    </div>
                    <ul
                      data-slide-check="true"
                      className="flex-1 flex flex-col justify-center text-slate-800 overflow-hidden"
                      style={{ padding: `${s.padPx + 2}px`, gap: `${s.gapPx}px`, fontSize: `${s.bodyPx}px` }}
                    >
                      {c.root_causes.map((root, idx) => (
                        <li key={idx} className="flex items-start gap-2" style={{ lineHeight: s.bodyLh }}>
                          <span className="font-bold text-slate-900">•</span>
                          <span className="font-medium">{root}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div
                    className="rounded-md border border-slate-200 bg-slate-50 space-y-1.5 shrink-0"
                    style={{ padding: `${s.padPx}px` }}
                  >
                    <p className="font-bold text-slate-900" style={{ fontSize: `${s.metaPx + 1}px` }}>
                      관행 vs 원칙 핵심 대비
                    </p>
                    <p className="text-red-700 leading-snug" style={{ fontSize: `${s.bodyPx - 1}px` }}>
                      <span className="font-bold">X</span> {c.ox_comparison[0].wrong}
                    </p>
                    <p className="text-emerald-800 font-semibold leading-snug" style={{ fontSize: `${s.bodyPx - 1}px` }}>
                      <span className="font-bold">O</span> {c.ox_comparison[0].right}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>
          {renderSlideFooter(3)}
        </div>
      );
    }

    // SLIDE 4: Editable Preventive Measures + Cross-Process Warning
    if (activeSlide === 3) {
      const relatedSummary = relatedCase
        ? formatCrossProcessSummaryVerbatim(relatedCase)
        : null;

      return (
        <div className="w-full h-full bg-white flex flex-col justify-between overflow-hidden">
          {renderSlideHeader(
            `03. ${isSif ? 'SIF 위험성감소대책' : '핵심 예방대책'} [${measuresSourceLabel}]`
          )}
          <div
            data-slide-body="true"
            className="flex-1 px-6 grid grid-cols-12 gap-4 overflow-hidden"
            style={{ paddingTop: `${s.padPx}px`, paddingBottom: `${s.padPx}px` }}
          >
            <div
              className={`${
                relatedCase ? 'col-span-8' : 'col-span-12'
              } flex flex-col justify-between gap-2 overflow-hidden`}
            >
              <div
                data-slide-check="true"
                className="flex-1 flex flex-col justify-start overflow-y-auto pr-0.5"
                style={{ gap: `${Math.max(6, s.gapPx - 2)}px` }}
              >
                <div
                  data-export-hide="true"
                  className="no-print flex items-center justify-between text-[10.5px] pb-0.5 shrink-0"
                >
                  <span className="text-slate-500">항목을 클릭하면 현장 맞춤으로 바로 편집됩니다.</span>
                  <div className="flex items-center gap-1.5">
                    {c.preventive_measures.length < 6 && (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateMeasures([
                            ...c.preventive_measures,
                            '현장 추가 안전대책을 입력하세요.',
                          ])
                        }
                        className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded border border-slate-300 bg-white hover:bg-slate-50 font-bold text-slate-700 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        <span>추가</span>
                      </button>
                    )}
                    {isMeasuresEdited && (
                      <button
                        type="button"
                        onClick={onResetMeasures}
                        className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded border border-orange-300 bg-orange-50 hover:bg-orange-100 font-bold text-orange-800 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>{resetMeasuresLabel}</span>
                      </button>
                    )}
                  </div>
                </div>

                {c.preventive_measures.map((measure, idx) => (
                  <div
                    key={idx}
                    className="group flex items-stretch rounded-md border border-slate-200 overflow-hidden bg-white shrink-0"
                  >
                    <div
                      className="w-9 shrink-0 text-white font-bold flex items-center justify-center tabular-nums"
                      style={{ backgroundColor: accentHex, fontSize: `${Math.min(14, s.bodyPx)}px` }}
                    >
                      0{idx + 1}
                    </div>
                    <div
                      className="flex-1 px-3.5 flex items-center justify-between gap-2 keep-all"
                      style={{
                        paddingTop: `${Math.max(6, Math.round(s.padPx * 0.65))}px`,
                        paddingBottom: `${Math.max(6, Math.round(s.padPx * 0.65))}px`,
                      }}
                    >
                      {editingMeasureIdx === idx ? (
                        <input
                          type="text"
                          autoFocus
                          value={measure}
                          onChange={(e) => {
                            const next = [...c.preventive_measures];
                            next[idx] = e.target.value;
                            onUpdateMeasures(next);
                          }}
                          onBlur={() => setEditingMeasureIdx(null)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === 'Escape') {
                              e.preventDefault();
                              setEditingMeasureIdx(null);
                            }
                          }}
                          className="w-full rounded border border-orange-400 px-2 py-0.5 font-semibold text-slate-950 focus:outline-none"
                          style={{ fontSize: `${s.bodyPx}px` }}
                        />
                      ) : (
                        <div
                          onClick={() => setEditingMeasureIdx(idx)}
                          className="flex-1 cursor-text"
                        >
                          <p
                            className="font-semibold text-slate-900"
                            style={{ fontSize: `${s.bodyPx}px`, lineHeight: s.bodyLh }}
                          >
                            {measure}
                          </p>
                          {(() => {
                            const measureTrans = translations?.measures[idx] ?? null;
                            return measureTrans ? (
                              <p
                                className="font-medium leading-tight mt-0.5 flex items-center gap-1"
                                style={{ color: accentHex, fontSize: `${s.metaPx}px` }}
                              >
                                <Globe className="w-3 h-3 shrink-0" />
                                <span>{measureTrans}</span>
                              </p>
                            ) : null;
                          })()}
                        </div>
                      )}

                      {c.preventive_measures.length > 1 && editingMeasureIdx !== idx && (
                        <button
                          type="button"
                          data-export-hide="true"
                          onClick={() =>
                            onUpdateMeasures(c.preventive_measures.filter((_, i) => i !== idx))
                          }
                          aria-label="대책 삭제"
                          className="no-print opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 p-0.5 text-slate-500 hover:text-red-600 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {translations && translations.fallbackCoreRules.length > 0 && (
                <div className="rounded-md border border-slate-300 bg-slate-50 px-3 py-1.5 space-y-0.5 keep-all shrink-0">
                  <p className="text-[9.8px] font-extrabold text-slate-800 flex items-center gap-1">
                    <Globe className="w-3 h-3 shrink-0 text-slate-600" />
                    <span>기인물 공통 필수 수칙 ({langLabel} 병기)</span>
                  </p>
                  {translations.fallbackCoreRules.map((rule, rIdx) => (
                    <p key={rIdx} className="text-[9.6px] leading-snug text-slate-700">
                      <strong className="text-slate-900">• {rule.ko}</strong>{' '}
                      <span className="font-semibold" style={{ color: accentHex }}>
                        {rule.translated}
                      </span>
                    </p>
                  ))}
                </div>
              )}

              {translations?.hasPartialOrSkippedMeasures && translations.fallbackCoreRules.length === 0 && (
                <p
                  data-export-hide="true"
                  className="no-print text-[9px] text-slate-500 font-medium leading-tight flex items-center gap-1 px-0.5 shrink-0"
                >
                  <Globe className="w-3 h-3 shrink-0 text-slate-400" />
                  <span>표준 안전조치만 자동 번역 · 수정/원문 고유 문구는 오역 방지 위해 한국어 유지</span>
                </p>
              )}

              <div
                className="rounded-md border border-slate-200 bg-slate-100 px-3 py-2 flex items-center justify-between gap-2 text-slate-700 font-semibold keep-all shrink-0"
                style={{ fontSize: `${Math.min(12, s.metaPx + 0.5)}px` }}
              >
                <span className="inline-flex items-center gap-1.5">
                  <Scale className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                  <span>{c.legal_ref}</span>
                </span>
                {(isMeasuresEdited || siteInfo.showAdminMeta) && (
                  <span
                    data-export-hide={!isMeasuresEdited ? 'true' : undefined}
                    className={`shrink-0 font-bold text-slate-800 ${
                      !isMeasuresEdited ? 'no-print' : ''
                    }`}
                  >
                    {measuresSourceLabel}
                  </span>
                )}
              </div>
            </div>

            {relatedCase && relatedSummary && (() => {
              const crossBadge = getCrossProcessSourceBadge(relatedCase);
              return (
                <div
                  data-slide-check="true"
                  className="col-span-4 rounded-md border border-amber-400 bg-amber-50/70 overflow-hidden flex flex-col justify-between keep-all"
                >
                  <div>
                    <div
                      className="bg-amber-700 text-white px-3.5 py-2 flex items-center justify-between gap-1.5 font-bold"
                      style={{ fontSize: `${Math.min(13, s.metaPx + 1)}px` }}
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <Repeat className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {relatedCase.industry === c.industry
                            ? '동종 업종 유사 공정 주의 사례'
                            : '타 업종 유사 공정 주의 사례'}
                        </span>
                      </span>
                      {siteInfo.showAdminMeta && (
                        <span
                          data-export-hide="true"
                          className="no-print px-1.5 py-0.5 rounded-sm bg-white/20 text-[9px] font-bold shrink-0"
                        >
                          {crossBadge.label}
                        </span>
                      )}
                    </div>
                    <div className="space-y-1.5" style={{ padding: `${Math.max(10, s.padPx - 1)}px` }}>
                      <div className="font-bold text-amber-900" style={{ fontSize: `${s.metaPx}px` }}>
                        {relatedCase.industry} · {relatedCase.hazard_type}
                        {siteInfo.showAdminMeta && (
                          <span data-export-hide="true" className="no-print">
                            {' '}
                            · {relatedCase.work_type}
                          </span>
                        )}
                      </div>
                      <h3
                        className="font-bold text-slate-900 leading-snug"
                        style={{ fontSize: `${Math.min(14.5, s.bodyPx + 0.4)}px` }}
                      >
                        {relatedCase.title}
                      </h3>
                      <p
                        className="text-slate-800"
                        style={{ fontSize: `${Math.min(12.6, s.bodyPx - 1.2)}px`, lineHeight: s.bodyLh }}
                      >
                        {relatedSummary.text}
                      </p>
                    </div>
                  </div>
                  <div
                    className="m-3 mt-0 rounded border border-amber-300 bg-white p-2.5 font-bold text-amber-950 leading-snug"
                    style={{ fontSize: `${Math.min(12.4, s.bodyPx - 1.4)}px` }}
                  >
                    핵심 교훈: {relatedCase.preventive_measures[0]}
                  </div>
                </div>
              );
            })()}
          </div>
          {renderSlideFooter(4)}
        </div>
      );
    }

    // SLIDE 5: Editable TBM Checklist + KYT Quiz + Bilingual Slogan
    const slide5KytAnswers =
      c.preventive_measures.length > 0
        ? c.preventive_measures.slice(0, 3)
        : c.kyt_quiz.answers.slice(0, 3);
    const slide5KytQuestion = formatDynamicKytQuestion(
      c.kyt_quiz.question,
      Math.max(1, slide5KytAnswers.length)
    );
    const slide5SloganTrans = translations?.slogan ?? null;
    const tbmSlideFontPx = Math.min(14.2, s.bodyPx - 0.6);

    return (
      <div className="w-full h-full bg-white flex flex-col justify-between overflow-hidden">
        {renderSlideHeader('04. 작업 전 5분 TBM 체크리스트 및 위험예지(KYT) 퀴즈')}
        <div
          data-slide-body="true"
          className="flex-1 px-6 grid grid-cols-12 gap-4 overflow-hidden"
          style={{ paddingTop: `${s.padPx}px`, paddingBottom: `${s.padPx}px` }}
        >
          <div className="col-span-7 rounded-md border border-slate-200 overflow-hidden flex flex-col">
            <div
              className="bg-slate-900 text-white px-4 py-2 flex items-center justify-between font-bold shrink-0"
              style={{ fontSize: `${Math.min(13.5, s.headingPx)}px` }}
            >
              <span>
                작업 전 5분 TBM 점검표
                {(isTbmEdited || siteInfo.showAdminMeta) && (
                  <span
                    data-export-hide={!isTbmEdited ? 'true' : undefined}
                    className={!isTbmEdited ? 'no-print' : undefined}
                  >
                    {' '}
                    ({tbmSourceLabel})
                  </span>
                )}
              </span>
              <div data-export-hide="true" className="no-print flex items-center gap-1.5">
                {c.tbm_checklist.length < 7 && (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateTbm([
                        ...c.tbm_checklist,
                        '작업 전 현장 추가 점검항목을 확인했는가?',
                      ])
                    }
                    className="px-1.5 py-0.5 rounded bg-white/15 hover:bg-white/25 text-[10px] cursor-pointer"
                  >
                    + 추가
                  </button>
                )}
                {isTbmEdited && (
                  <button
                    type="button"
                    onClick={onResetTbm}
                    className="px-1.5 py-0.5 rounded bg-orange-700 hover:bg-orange-800 text-[10px] transition-colors cursor-pointer"
                  >
                    ↺ 복원
                  </button>
                )}
              </div>
            </div>
            <ul
              data-slide-check="true"
              className="flex-1 px-3.5 py-3 divide-y divide-slate-100 flex flex-col justify-start gap-1 overflow-y-auto keep-all"
            >
              {c.tbm_checklist.map((item, idx) => (
                <li
                  key={idx}
                  className="group flex items-start justify-between gap-2 py-2.5 text-slate-900"
                  style={{ fontSize: `${tbmSlideFontPx}px`, lineHeight: s.bodyLh }}
                >
                  <div className="flex items-start gap-2.5 flex-1">
                    <span
                      className="w-4 h-4 mt-1 shrink-0 border-2 rounded-[2px] bg-white"
                      style={{ borderColor: accentHex }}
                    />
                    {editingTbmIdx === idx ? (
                      <input
                        type="text"
                        autoFocus
                        value={item}
                        onChange={(e) => {
                          const next = [...c.tbm_checklist];
                          next[idx] = e.target.value;
                          onUpdateTbm(next);
                        }}
                        onBlur={() => setEditingTbmIdx(null)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === 'Escape') {
                            e.preventDefault();
                            setEditingTbmIdx(null);
                          }
                        }}
                        className="w-full rounded border border-orange-400 px-1.5 py-0.5 font-semibold focus:outline-none"
                        style={{ fontSize: `${tbmSlideFontPx}px` }}
                      />
                    ) : (
                      <div className="min-w-0 flex-1">
                        <span
                          onClick={() => setEditingTbmIdx(idx)}
                          className="font-medium cursor-text block"
                        >
                          <strong className="tabular-nums mr-1">{idx + 1}.</strong>
                          {item}
                        </span>
                        {translations?.tbm[idx] && (
                          <span
                            className="block font-medium leading-tight mt-0.5"
                            style={{ color: accentHex, fontSize: `${Math.max(9.4, s.metaPx - 0.6)}px` }}
                          >
                            {translations.tbm[idx]}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                  {c.tbm_checklist.length > 1 && editingTbmIdx !== idx && (
                    <button
                      type="button"
                      data-export-hide="true"
                      onClick={() =>
                        onUpdateTbm(c.tbm_checklist.filter((_, i) => i !== idx))
                      }
                      aria-label="점검항목 삭제"
                      className="no-print opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 text-slate-500 hover:text-red-600 p-0.5 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>

          <div className="col-span-5 flex flex-col justify-between gap-2.5 keep-all overflow-hidden">
            <div
              className="flex-1 rounded-md border overflow-hidden flex flex-col"
              style={{
                backgroundColor: inkSaver ? '#F8FAFC' : theme.softBgHex,
                borderColor: accentHex,
              }}
            >
              <div
                className="px-3.5 py-2 text-white flex items-center justify-between font-bold shrink-0"
                style={{ backgroundColor: accentHex, fontSize: `${Math.min(13.5, s.headingPx)}px` }}
              >
                <span>현장 위험예지(KYT) 퀴즈</span>
                <button
                  type="button"
                  data-export-hide="true"
                  onClick={onToggleKytAnswers}
                  className="no-print inline-flex items-center gap-1 text-[10px] bg-black/20 hover:bg-black/30 px-2 py-0.5 rounded cursor-pointer"
                >
                  {showKytAnswers ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                  <span>{showKytAnswers ? '숨김' : '정답'}</span>
                </button>
              </div>
              <div
                data-slide-check="true"
                className="flex-1 flex flex-col justify-between overflow-hidden"
                style={{ padding: `${Math.max(10, s.padPx - 1)}px`, gap: `${Math.max(6, s.gapPx - 2)}px` }}
              >
                <p
                  className="font-bold text-slate-900 leading-snug"
                  style={{ fontSize: `${Math.min(13.8, s.bodyPx - 0.5)}px` }}
                >
                  Q. {slide5KytQuestion}
                </p>
                {showKytAnswers ? (
                  <ul className="space-y-1.5 border-t pt-2" style={{ borderColor: theme.borderHex }}>
                    {slide5KytAnswers.map((ans, idx) => (
                      <li
                        key={idx}
                        className="text-slate-800 leading-snug font-medium"
                        style={{ fontSize: `${Math.min(12.6, s.bodyPx - 1.4)}px` }}
                      >
                        <span className="font-bold mr-1" style={{ color: accentHex }}>
                          ✔ {idx + 1})
                        </span>
                        {ans}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <div className="space-y-1.5 border-t pt-2" style={{ borderColor: theme.borderHex }}>
                    {Array.from({ length: Math.max(1, slide5KytAnswers.length) }, (_, i) => i + 1).map((num) => (
                      <div
                        key={num}
                        className="rounded border border-dashed border-slate-400 bg-white px-2.5 py-1.5 text-slate-500"
                        style={{ fontSize: `${Math.min(11.5, s.metaPx)}px` }}
                      >
                        {num}) 토의 기록: ___________________________
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div
              className={`rounded-md px-4 py-2.5 shrink-0 ${
                inkSaver
                  ? 'bg-white text-slate-950 border-2 border-slate-900'
                  : 'bg-slate-900 text-white'
              }`}
            >
              <span
                className={`block text-[9.8px] font-bold mb-0.5 ${
                  inkSaver ? 'text-slate-600' : 'text-amber-300'
                }`}
              >
                작업 전 다 함께 외치는 안전구호{slide5SloganTrans ? ` · ${langLabel}` : ''}
              </span>
              <p
                className="font-extrabold leading-snug"
                style={{ fontSize: `${Math.min(14.8, s.sloganPx)}px` }}
              >
                “{c.worker_slogan}”
              </p>
              {slide5SloganTrans && (
                <p
                  className={`text-[10.5px] font-semibold leading-tight mt-1 ${
                    inkSaver ? 'text-slate-700' : 'text-amber-200'
                  }`}
                >
                  {slide5SloganTrans}
                </p>
              )}
              {!slide5SloganTrans && seasonTrans && (
                <p className={`text-[9.8px] mt-0.5 ${inkSaver ? 'text-slate-700' : 'text-slate-300'}`}>
                  {seasonTrans}
                </p>
              )}
            </div>
          </div>
        </div>
        {renderSlideFooter(5)}
      </div>
    );
  };

  return (
    <div className="w-full max-w-[960px] mx-auto space-y-3 sm:space-y-4">
      <div className="relative flex items-center gap-1.5 sm:gap-3">
        <button
          type="button"
          onClick={() => onChangeSlide(Math.max(0, activeSlide - 1))}
          disabled={activeSlide === 0}
          aria-label="이전 슬라이드"
          className="hidden sm:flex shrink-0 w-10 h-10 rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-950 disabled:opacity-35 disabled:cursor-not-allowed items-center justify-center transition-colors cursor-pointer"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>

        <div className="flex-1 min-w-0">
          <ScaledDocumentFrame
            naturalWidth={860}
            naturalHeight={484}
            zoomMode="fit"
            recalcTrigger={activeSlide}
          >
            <div
              ref={slideRef}
              data-slide-tier={slideTier}
              className="w-[860px] h-[484px] ops-sheet-shadow rounded-sm border border-slate-300 overflow-hidden bg-white"
            >
              {renderCurrentSlide()}
            </div>
          </ScaledDocumentFrame>
        </div>

        <button
          type="button"
          onClick={() => onChangeSlide(Math.min(4, activeSlide + 1))}
          disabled={activeSlide === 4}
          aria-label="다음 슬라이드"
          className="hidden sm:flex shrink-0 w-10 h-10 rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-950 disabled:opacity-35 disabled:cursor-not-allowed items-center justify-center transition-colors cursor-pointer"
        >
          <ChevronRight className="w-5 h-5" />
        </button>
      </div>

      {/* Mobile Prev/Next Strip */}
      <div className="flex sm:hidden items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => onChangeSlide(Math.max(0, activeSlide - 1))}
          disabled={activeSlide === 0}
          className="min-h-[44px] px-3 rounded-lg border border-slate-300 bg-white text-slate-800 text-[12.5px] font-bold disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" />
          <span>이전</span>
        </button>
        <span className="text-[12.5px] font-extrabold text-slate-700 tabular-nums">
          슬라이드 {activeSlide + 1} / 5
        </span>
        <button
          type="button"
          onClick={() => onChangeSlide(Math.min(4, activeSlide + 1))}
          disabled={activeSlide === 4}
          className="min-h-[44px] px-3 rounded-lg border border-slate-300 bg-white text-slate-800 text-[12.5px] font-bold disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer"
        >
          <span>다음</span>
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      {/* Bottom 5-Slide Thumbnail Strip */}
      <div className="grid grid-cols-5 gap-1.5 sm:gap-2.5 px-0 sm:px-13">
        {SLIDE_META.map((meta, idx) => {
          const isActive = idx === activeSlide;
          return (
            <button
              key={meta.num}
              type="button"
              onClick={() => onChangeSlide(idx)}
              className={`group text-left rounded-md border p-1.5 sm:p-2 transition-[border-color,background-color,box-shadow] cursor-pointer ${
                isActive
                  ? 'bg-white border-slate-900 ring-2 ring-slate-900/15'
                  : 'bg-white/80 border-slate-200 hover:border-slate-400'
              }`}
            >
              <div
                className="w-full aspect-video rounded-[3px] mb-1 sm:mb-1.5 overflow-hidden border border-slate-200 flex flex-col"
                style={{
                  backgroundColor: idx === 0 && !inkSaver ? '#0F172A' : '#FFFFFF',
                }}
              >
                {/* Top bar */}
                <div
                  className="h-1.5 w-full shrink-0"
                  style={{ backgroundColor: idx === 0 ? accentHex : '#0F172A' }}
                />
                {idx > 0 && (
                  <div className="h-[2px] w-full shrink-0" style={{ backgroundColor: accentHex }} />
                )}

                {/* Per-slide distinct mini schematic */}
                {idx === 0 && (
                  <div className="flex-1 grid grid-cols-12 overflow-hidden">
                    <div className="col-span-8 p-1.5 flex flex-col justify-between">
                      <div className="space-y-1">
                        <div className="h-1 w-1/2 rounded-[1px]" style={{ backgroundColor: accentHex }} />
                        <div className={`h-1.5 w-5/6 rounded-[1px] ${inkSaver ? 'bg-slate-800' : 'bg-white/85'}`} />
                      </div>
                      <div
                        className={`h-2.5 w-full rounded-[1px] border-l-2 ${inkSaver ? 'bg-slate-100' : 'bg-slate-800'}`}
                        style={{ borderLeftColor: accentHex }}
                      />
                    </div>
                    <div className={`col-span-4 p-1 flex flex-col justify-between border-l ${inkSaver ? 'bg-slate-50 border-slate-200' : 'bg-slate-800/80 border-slate-700'}`}>
                      <div className="w-2.5 h-2.5 rounded-[1px] bg-amber-300/90" />
                      <div className="space-y-0.5">
                        <div className={`h-0.5 w-full ${inkSaver ? 'bg-slate-400' : 'bg-slate-500'}`} />
                        <div className={`h-0.5 w-3/4 ${inkSaver ? 'bg-slate-300' : 'bg-slate-600'}`} />
                      </div>
                    </div>
                  </div>
                )}

                {idx === 1 && (
                  <div className="flex-1 p-1.5 flex flex-col justify-between gap-1">
                    <div
                      className="h-4 w-full rounded-[1px] border p-0.5 space-y-0.5"
                      style={{
                        backgroundColor: inkSaver ? '#F8FAFC' : sourceBrand.softBgHex,
                        borderColor: inkSaver ? '#94A3B8' : sourceBrand.borderHex,
                      }}
                    >
                      <div className="h-1 w-4/5 rounded-[1px] bg-slate-500/70" />
                      <div className="h-1 w-3/5 rounded-[1px] bg-slate-400/70" />
                    </div>
                    <div className="grid grid-cols-4 gap-0.5 flex-1">
                      <div className="rounded-[1px] bg-slate-100 border border-slate-200" />
                      <div className="rounded-[1px] bg-slate-100 border border-slate-200" />
                      <div className="rounded-[1px] bg-slate-100 border border-slate-200" />
                      <div className="rounded-[1px] bg-emerald-50 border border-emerald-500/70" />
                    </div>
                  </div>
                )}

                {idx === 2 && (
                  <div className="flex-1 p-1.5 flex flex-col justify-between gap-1">
                    <div className="h-2 w-full rounded-[1px] bg-slate-100 border border-slate-200" />
                    <div className="grid grid-cols-2 gap-1 flex-1">
                      <div className="rounded-[1px] border border-slate-200 overflow-hidden flex flex-col">
                        <div className="h-1/2 bg-red-50 border-b border-red-100" />
                        <div className="h-1/2 bg-emerald-50/80" />
                      </div>
                      <div className="rounded-[1px] border border-slate-200 overflow-hidden flex flex-col">
                        <div className="h-1/2 bg-red-50 border-b border-red-100" />
                        <div className="h-1/2 bg-emerald-50/80" />
                      </div>
                    </div>
                  </div>
                )}

                {idx === 3 && (
                  <div className="flex-1 p-1.5 flex flex-col justify-between gap-1">
                    <div className="grid grid-cols-2 gap-0.5 flex-1">
                      <div className="rounded-[1px] bg-white border border-slate-300" />
                      <div className="rounded-[1px] bg-white border border-slate-300" />
                      <div className="rounded-[1px] bg-white border border-slate-300" />
                      <div className="rounded-[1px] bg-white border border-slate-300" />
                    </div>
                    <div
                      className="h-2.5 w-full rounded-[1px] border"
                      style={{
                        backgroundColor: inkSaver ? '#F8FAFC' : '#FFFBEB',
                        borderColor: inkSaver ? '#94A3B8' : '#FCD34D',
                      }}
                    />
                  </div>
                )}

                {idx === 4 && (
                  <div className="flex-1 p-1.5 grid grid-cols-12 gap-1">
                    <div className="col-span-7 rounded-[1px] border border-slate-300 p-0.5 flex flex-col justify-start gap-0.5">
                      <div className="h-1 w-full bg-slate-800 rounded-[1px]" />
                      <div className="h-1 w-5/6 bg-slate-300 rounded-[1px]" />
                      <div className="h-1 w-4/5 bg-slate-300 rounded-[1px]" />
                      <div className="h-1 w-3/4 bg-slate-300 rounded-[1px]" />
                    </div>
                    <div className="col-span-5 flex flex-col gap-0.5">
                      <div
                        className="flex-1 rounded-[1px] border"
                        style={{
                          backgroundColor: inkSaver ? '#F8FAFC' : theme.softBgHex,
                          borderColor: accentHex,
                        }}
                      />
                      <div className="h-2.5 rounded-[1px] bg-slate-900" />
                    </div>
                  </div>
                )}
              </div>
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10.5px] sm:text-[11px] font-bold text-slate-900 tabular-nums">
                  {meta.num}장
                </span>
                <span className="hidden sm:inline text-[10.5px] text-slate-600 truncate">
                  {meta.title}
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
