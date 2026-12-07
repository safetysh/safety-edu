import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Archive, Copy, Download, Loader2, AlertTriangle, CloudAlert, Lock, FileText } from 'lucide-react';
import {
  CustomSiteInfo,
  GeneratedMaterial,
  ResolvedLegalReference,
} from '../types/safety';
import { HazardPictogram } from './SafetyVisuals';
import {
  getCaseTranslations,
  getForeignLanguageNativeLabel,
  getSeasonalTranslation,
} from '../data/multilingualDict';
import { SEASONAL_RISKS } from '../data/seasonalRisks';
import {
  CapturedPngAsset,
  captureNodeAsPngResult,
  copyNodeAsPngToClipboard,
  downloadCardNewsZip,
  downloadNodeAsPng,
  isInAppBrowser,
  isIosDevice,
  triggerBlobDownload,
} from '../utils/exportImage';
import {
  fitFactualOverviewForA4,
  formatSourceHeaderBadge,
  getCaseOverviewVerbatim,
  getMeasuresSourceCaption,
  getPublicFooterCaption,
  getPublicSourceRef,
  getSourceBrandStyle,
  getTbmSourceCaption,
  isOfficialKoshaApiCase,
} from '../utils/textFit';
import { CARD_TIER_SPECS, CardScaleTier } from '../utils/opsAutoFit';

interface CardNewsViewProps {
  material: GeneratedMaterial;
  siteInfo: CustomSiteInfo;
  legalRef?: ResolvedLegalReference | null;
  isMobileViewport?: boolean;
  onNotify: (type: 'success' | 'error', message: string) => void;
  onOpenImageFallback?: (asset: CapturedPngAsset, label: string, autoDownloaded?: boolean) => void;
}

const CARD_SLUGS = [
  { index: 0, label: '카드 1 · 표지·구호', slug: '표지_구호' },
  { index: 1, label: '카드 2 · 재해개요·원인', slug: '사고요약_원인' },
  { index: 2, label: '카드 3 · 관행X vs 원칙O', slug: 'XO비교' },
  { index: 3, label: '카드 4 · 5분 TBM 체크', slug: '5분TBM체크' },
];

type CardTiersTuple = [CardScaleTier, CardScaleTier, CardScaleTier, CardScaleTier];
const MAX_CARD_TIERS: CardTiersTuple = [4, 4, 4, 4];

export const CardNewsView: React.FC<CardNewsViewProps> = ({
  material,
  siteInfo,
  legalRef = null,
  isMobileViewport = false,
  onNotify,
  onOpenImageFallback,
}) => {
  const cardRefs = useRef<Array<HTMLDivElement | null>>([null, null, null, null]);
  const cardBodyRefs = useRef<Array<HTMLDivElement | null>>([null, null, null, null]);
  const [exportingZip, setExportingZip] = useState(false);
  const [exportingIndex, setExportingIndex] = useState<number | null>(null);
  const [copyingIndex, setCopyingIndex] = useState<number | null>(null);
  const [cardTiers, setCardTiers] = useState<CardTiersTuple>(MAX_CARD_TIERS);
  const [fontTick, setFontTick] = useState(0);
  const [widthBucket, setWidthBucket] = useState(0);
  const lastCardFitKeyRef = useRef<string>('');

  const { primaryCase: c, theme, isExactMatch } = material;
  const inkSaver = Boolean(siteInfo.inkSaverMode);
  const sourceBrand = getSourceBrandStyle(c);
  const sourceBadgeLabel = formatSourceHeaderBadge(c);
  const accentHex = inkSaver
    ? '#0F172A'
    : c.source_type === 'FATALITY' || c.source_type === 'SIF'
      ? sourceBrand.primaryHex
      : theme.primaryHex;

  const translations = getCaseTranslations(c, siteInfo.foreignLanguage);
  const langLabel = getForeignLanguageNativeLabel(siteInfo.foreignLanguage);
  const season = SEASONAL_RISKS[siteInfo.seasonRisk];
  const seasonTrans = getSeasonalTranslation(siteInfo.seasonRisk, siteInfo.foreignLanguage);

  const siteLabel = siteInfo.siteName.trim()
    ? `현장: ${siteInfo.siteName.trim()}`
    : '현장: ________________';
  const dateLabel = siteInfo.educationDate || new Date().toISOString().slice(0, 10);

  const isOfficialKosha = isOfficialKoshaApiCase(c);
  const overviewFit = fitFactualOverviewForA4(getCaseOverviewVerbatim(c), 1, false, 200);
  const measuresSourceTag = getMeasuresSourceCaption(
    c,
    Boolean(material.isMeasuresEdited)
  );
  const tbmSourceTag = getTbmSourceCaption(c, Boolean(material.isTbmEdited));

  useEffect(() => {
    if (typeof document === 'undefined' || !('fonts' in document)) return;
    let active = true;
    let timer: number | undefined;
    const scheduleVerify = () => {
      if (!active) return;
      if (timer !== undefined) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (active) setFontTick((n) => n + 1);
      }, 80);
    };
    document.fonts.ready.then(scheduleVerify);
    document.fonts.addEventListener?.('loadingdone', scheduleVerify);
    return () => {
      active = false;
      if (timer !== undefined) window.clearTimeout(timer);
      document.fonts.removeEventListener?.('loadingdone', scheduleVerify);
    };
  }, []);

  useEffect(() => {
    const firstCard = cardRefs.current[0];
    if (!firstCard || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width ?? 0;
      if (w > 0) {
        const bucket = Math.round(w / 12);
        setWidthBucket((prev) => (prev === bucket ? prev : bucket));
      }
    });
    ro.observe(firstCard);
    return () => ro.disconnect();
  }, []);

  const cardFitKey = [
    c.id,
    c.title.length,
    overviewFit.displayText.length,
    c.direct_causes.join('\u001f').length,
    c.hazard_factor?.length ?? 0,
    c.ox_comparison.map((p) => `${p.wrong}\u001f${p.right}`).join('\u001f').length,
    c.preventive_measures[0]?.length ?? 0,
    c.tbm_checklist.slice(0, 5).join('\u001f').length,
    c.worker_slogan.length,
    siteInfo.foreignLanguage,
    siteInfo.seasonRisk,
    siteInfo.showPage1LegalSummary ? 'L1' : 'L0',
    inkSaver ? 'I1' : 'I0',
    material.isCustomEdited ? 'E1' : 'E0',
    material.isMeasuresEdited ? 'M1' : 'M0',
    material.isTbmEdited ? 'T1' : 'T0',
    isExactMatch ? 'X1' : 'X0',
    `W${widthBucket}`,
  ].join('|');

  useLayoutEffect(() => {
    if (lastCardFitKeyRef.current !== cardFitKey) {
      lastCardFitKeyRef.current = cardFitKey;
      if (cardTiers.some((t) => t !== 4)) {
        setCardTiers(MAX_CARD_TIERS);
        return;
      }
    }

    let changed = false;
    const next: CardTiersTuple = [...cardTiers];
    for (let i = 0; i < 4; i++) {
      if (next[i] === 0) continue;
      const bodyEl = cardBodyRefs.current[i];
      if (!bodyEl || bodyEl.clientHeight === 0) continue;
      const checkEls = Array.from(bodyEl.querySelectorAll<HTMLElement>('[data-card-check="true"]'));
      const overflows =
        bodyEl.scrollHeight > bodyEl.clientHeight + 5 ||
        checkEls.some((el) => el.clientHeight > 0 && el.scrollHeight > el.clientHeight + 5);
      if (overflows) {
        next[i] = (next[i] - 1) as CardScaleTier;
        changed = true;
      }
    }
    if (changed) {
      setCardTiers(next);
    }
  }, [cardFitKey, cardTiers, fontTick]);

  const c1 = CARD_TIER_SPECS[cardTiers[0]];
  const c2 = CARD_TIER_SPECS[cardTiers[1]];
  const c3 = CARD_TIER_SPECS[cardTiers[2]];
  const c4 = CARD_TIER_SPECS[cardTiers[3]];

  const handleDownloadSingle = async (idx: number) => {
    const node = cardRefs.current[idx];
    if (!node || exportingIndex !== null) return;
    setExportingIndex(idx);
    try {
      const prefix = `카드뉴스0${idx + 1}_${CARD_SLUGS[idx].slug}_${material.selectedWorkType}`;
      if (isMobileViewport && onOpenImageFallback) {
        const asset = await captureNodeAsPngResult(node, prefix, dateLabel, 1080);
        const didDownload = !isIosDevice() && !isInAppBrowser();
        if (didDownload) {
          triggerBlobDownload(asset.blob, asset.fileName);
        }
        onOpenImageFallback(asset, `${CARD_SLUGS[idx].label} (1080×1080 PNG)`, didDownload);
        return;
      }
      const fileName = await downloadNodeAsPng(node, prefix, dateLabel, 1080);
      onNotify('success', `1080×1080 PNG 저장 완료: ${fileName}`);
    } catch {
      onNotify('error', '카드뉴스 PNG 저장 중 오류가 발생했습니다.');
    } finally {
      setExportingIndex(null);
    }
  };

  const handleCopySingle = async (idx: number) => {
    const node = cardRefs.current[idx];
    if (!node || copyingIndex !== null) return;
    setCopyingIndex(idx);
    try {
      const res = await copyNodeAsPngToClipboard(node, 1080);
      if (res === 'copied') {
        onNotify(
          'success',
          `카드 ${idx + 1}번 이미지가 클립보드에 복사되었습니다. 단톡방에 바로 붙여넣기(Ctrl+V) 하세요.`
        );
      } else {
        onNotify('error', '이 브라우저는 클립보드 이미지 복사를 지원하지 않습니다. PNG 저장을 이용해 주세요.');
      }
    } catch {
      onNotify('error', '클립보드 복사 중 오류가 발생했습니다. PNG 저장을 이용해 주세요.');
    } finally {
      setCopyingIndex(null);
    }
  };

  const handleDownloadZip = async () => {
    if (exportingZip) return;
    const validNodes = CARD_SLUGS.map((meta) => ({
      node: cardRefs.current[meta.index],
      slug: meta.slug,
    })).filter((entry): entry is { node: HTMLDivElement; slug: string } => entry.node !== null);

    if (validNodes.length !== 4) {
      onNotify('error', '4장의 카드를 모두 불러온 뒤 다시 시도해 주세요.');
      return;
    }

    setExportingZip(true);
    try {
      const fileName = await downloadCardNewsZip(
        validNodes,
        material.selectedWorkType,
        dateLabel
      );
      onNotify('success', `4컷 카드뉴스 ZIP 파일이 저장되었습니다: ${fileName}`);
    } catch {
      onNotify('error', '카드뉴스 ZIP 생성 중 오류가 발생했습니다.');
    } finally {
      setExportingZip(false);
    }
  };

  const renderCardFooter = (cardNo: number, dark = false) => {
    const editedCaption = material.isCustomEdited
      ? getPublicFooterCaption(c, true)
      : '';
    return (
      <div
        className={`shrink-0 px-5 py-2 flex items-center justify-between gap-2 text-[9.6px] border-t ${
          dark && !inkSaver
            ? 'bg-slate-950/60 border-slate-700/80 text-slate-300'
            : inkSaver
              ? 'bg-white border-slate-900 text-slate-900'
              : 'bg-slate-50 border-slate-200 text-slate-600'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          {siteInfo.logoDataUrl && (
            <img
              src={siteInfo.logoDataUrl}
              alt="현장 로고"
              className="h-4 max-w-[70px] object-contain shrink-0 bg-white/95 rounded-sm px-1 py-0.5 border border-slate-200"
            />
          )}
          <div className="min-w-0 leading-tight">
            <span className="block font-semibold truncate keep-all">
              {siteLabel} · 출처: {getPublicSourceRef(c)}
            </span>
            {editedCaption && (
              <span className="block text-[8.6px] font-bold opacity-85 truncate">
                {editedCaption}
              </span>
            )}
          </div>
        </div>
        <span className="font-bold tabular-nums shrink-0">{cardNo} / 4</span>
      </div>
    );
  };

  const renderCardActionButtons = (idx: number) => (
    <div className="flex items-center gap-2.5">
      <button
        type="button"
        onClick={() => handleCopySingle(idx)}
        disabled={copyingIndex !== null}
        className="inline-flex items-center gap-1 text-[11.5px] font-bold text-orange-700 hover:text-orange-900 disabled:opacity-50 cursor-pointer"
      >
        {copyingIndex === idx ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
        ) : (
          <Copy className="w-3.5 h-3.5" />
        )}
        <span>복사</span>
      </button>
      <button
        type="button"
        onClick={() => handleDownloadSingle(idx)}
        disabled={exportingIndex !== null}
        className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-slate-700 hover:text-slate-950 disabled:opacity-50 cursor-pointer"
      >
        {exportingIndex === idx ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
        ) : (
          <Download className="w-3.5 h-3.5" />
        )}
        <span>PNG 저장</span>
      </button>
    </div>
  );

  return (
    <div className="w-full max-w-[980px] mx-auto space-y-5 pb-6">
      <div className="bg-white rounded-lg border border-slate-200 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[14px] font-bold text-slate-900">
            단톡방·모바일 전파용 4컷 카드뉴스 (1:1 · 1080×1080px)
          </h2>
          <p className="text-[12px] text-slate-500 mt-0.5">
            카드별 ‘복사’를 누르면 카카오톡·밴드 대화창에 바로 붙여넣기(Ctrl+V)할 수 있습니다.
          </p>
        </div>

        <button
          type="button"
          onClick={handleDownloadZip}
          disabled={exportingZip}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-[12.5px] font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {exportingZip ? (
            <Loader2 className="w-4 h-4 animate-spin shrink-0" />
          ) : (
            <Archive className="w-4 h-4 shrink-0" />
          )}
          <span>{exportingZip ? 'ZIP 압축 중...' : '4장 한번에 ZIP 다운로드'}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 justify-items-center">
        {/* CARD 1 */}
        <div className="w-full max-w-[460px] space-y-2">
          <div className="flex items-center justify-between px-0.5">
            <span className="text-[12px] font-bold text-slate-700">{CARD_SLUGS[0].label}</span>
            {renderCardActionButtons(0)}
          </div>

          <div
            ref={(el) => {
              cardRefs.current[0] = el;
            }}
            data-card-tier={cardTiers[0]}
            className={`w-full aspect-square ops-sheet-shadow flex flex-col justify-between overflow-hidden border border-slate-300 keep-all ${
              inkSaver ? 'bg-white text-slate-950' : 'bg-slate-900 text-white'
            }`}
          >
            <div className="shrink-0">
              <div className="h-2.5 w-full" style={{ backgroundColor: accentHex }} />
              {season.id !== 'always' && (
                <div
                  className="px-4 py-1.5 flex items-center gap-1.5 text-[10.8px] font-bold text-white"
                  style={{ backgroundColor: inkSaver ? '#0F172A' : season.badgeBgHex }}
                >
                  <CloudAlert className="w-3.5 h-3.5 shrink-0" />
                  <span>{season.badgeText}</span>
                </div>
              )}
            </div>

            <div
              ref={(el) => {
                cardBodyRefs.current[0] = el;
              }}
              className="flex-1 flex flex-col justify-between overflow-hidden"
              style={{ padding: `${Math.max(12, c1.padPx + 2)}px 22px`, gap: `${c1.gapPx}px` }}
            >
              <div className="flex items-start justify-between gap-3 shrink-0">
                <div className="space-y-1.5 min-w-0">
                  <div
                    className="flex flex-wrap items-center gap-1.5 font-bold"
                    style={{ fontSize: `${Math.max(10.5, c1.metaPx)}px` }}
                  >
                    <span
                      className="px-2 py-0.5 rounded-sm text-white"
                      style={{ backgroundColor: accentHex }}
                    >
                      {sourceBadgeLabel}
                    </span>
                    <span className={inkSaver ? 'text-slate-700' : 'text-slate-300'}>
                      {material.selectedIndustry}
                    </span>
                  </div>
                  <p
                    className={`font-semibold ${inkSaver ? 'text-slate-700' : 'text-slate-300'}`}
                    style={{ fontSize: `${Math.max(11.8, c1.bodyPx - 0.8)}px` }}
                  >
                    {material.selectedWorkType}
                  </p>
                </div>
                <div className="shrink-0 bg-white rounded-md p-1.5 border border-slate-200">
                  <HazardPictogram
                    hazardType={c.hazard_type}
                    size={c1.tier >= 3 ? 52 : 46}
                    inkSaver={inkSaver}
                  />
                </div>
              </div>

              <div className="space-y-2 my-auto py-1 shrink-0">
                {!isExactMatch && (
                  <div
                    className="inline-flex items-center gap-1 font-bold text-amber-500"
                    style={{ fontSize: `${Math.max(10.5, c1.metaPx)}px` }}
                  >
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>유사 공정 기반 위험요인 분석</span>
                  </div>
                )}
                <h3
                  className="font-extrabold leading-snug tracking-tight [text-wrap:balance]"
                  style={{ fontSize: `${c1.coverTitlePx}px` }}
                >
                  {c.title}
                </h3>
                {season.id !== 'always' ? (
                  <p
                    className={`leading-snug ${inkSaver ? 'text-slate-700' : 'text-amber-200/95'}`}
                    style={{ fontSize: `${Math.max(11, c1.metaPx + 0.4)}px` }}
                  >
                    {season.extraRule}
                  </p>
                ) : (
                  <p
                    className={`font-semibold ${inkSaver ? 'text-slate-600' : 'text-slate-300'}`}
                    style={{ fontSize: `${Math.max(11.5, c1.metaPx + 0.6)}px` }}
                  >
                    중점 기인물: {c.equipment} · {c.hazard_type}
                  </p>
                )}
              </div>

              <div
                className={`shrink-0 rounded-md border ${
                  inkSaver ? 'bg-slate-50 border-slate-900' : 'bg-slate-800'
                }`}
                style={{
                  padding: `${Math.max(10, c1.padPx - 2)}px 16px`,
                  ...(inkSaver ? {} : { borderColor: accentHex }),
                }}
              >
                <span
                  className={`block font-bold mb-0.5 ${
                    inkSaver ? 'text-slate-600' : 'text-amber-300'
                  }`}
                  style={{ fontSize: `${Math.max(10, c1.metaPx - 0.6)}px` }}
                >
                  오늘의 현장 안전구호 {translations?.slogan ? `· ${langLabel}` : ''}
                </span>
                <p
                  className="font-extrabold leading-snug"
                  style={{ fontSize: `${c1.sloganPx}px` }}
                >
                  “{c.worker_slogan}”
                </p>
                {translations?.slogan && (
                  <p
                    className={`font-semibold leading-snug mt-1 ${
                      inkSaver ? 'text-slate-700' : 'text-amber-200'
                    }`}
                    style={{ fontSize: `${Math.max(10.5, c1.metaPx + 0.2)}px` }}
                  >
                    {translations.slogan}
                  </p>
                )}
              </div>
            </div>

            {renderCardFooter(1, true)}
          </div>
        </div>

        {/* CARD 2 */}
        <div className="w-full max-w-[460px] space-y-2">
          <div className="flex items-center justify-between px-0.5">
            <span className="text-[12px] font-bold text-slate-700">{CARD_SLUGS[1].label}</span>
            {renderCardActionButtons(1)}
          </div>

          <div
            ref={(el) => {
              cardRefs.current[1] = el;
            }}
            data-card-tier={cardTiers[1]}
            className="w-full aspect-square ops-sheet-shadow bg-white text-slate-900 flex flex-col justify-between overflow-hidden border border-slate-300 keep-all"
          >
            <div className="shrink-0">
              <div
                className={`px-5 py-3 flex items-center justify-between ${
                  inkSaver
                    ? 'bg-white text-slate-950 border-b-2 border-slate-950'
                    : 'bg-slate-900 text-white'
                }`}
              >
                <span className="text-[14px] font-extrabold">01. 재해개요 및 발생원인</span>
                <span
                  className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-sm ${
                    inkSaver
                      ? 'border border-slate-900 bg-white text-slate-950'
                      : isOfficialKosha
                        ? 'bg-white/15 text-white'
                        : 'bg-slate-700 text-slate-100'
                  }`}
                >
                  {isOfficialKosha ? (
                    <>
                      <Lock className="w-3 h-3" />
                      <span>공단 공식 원문</span>
                    </>
                  ) : (
                    <>
                      <FileText className="w-3 h-3" />
                      <span>표준 교육모델</span>
                    </>
                  )}
                </span>
              </div>
              {!inkSaver && <div className="h-1 w-full" style={{ backgroundColor: accentHex }} />}
            </div>

            <div
              ref={(el) => {
                cardBodyRefs.current[1] = el;
              }}
              className="flex-1 flex flex-col justify-start overflow-hidden"
              style={{ padding: `${Math.max(10, c2.padPx)}px 20px`, gap: `${c2.gapPx}px` }}
            >
              <div
                data-card-check="true"
                className="flex-1 rounded-md border border-slate-200 bg-slate-50 flex flex-col justify-center space-y-1.5 overflow-hidden"
                style={{ padding: `${Math.max(10, c2.padPx)}px 14px` }}
              >
                <p
                  className="font-bold text-slate-600 shrink-0"
                  style={{ fontSize: `${c2.metaPx}px` }}
                >
                  기인물: {c.equipment}
                </p>
                <p
                  className="text-slate-900 font-medium"
                  style={{ fontSize: `${c2.bodyPx}px`, lineHeight: c2.bodyLh }}
                >
                  {overviewFit.displayText}
                </p>
              </div>

              <div
                className="rounded-md border space-y-1.5 shrink-0"
                style={{
                  padding: `${Math.max(10, c2.padPx)}px 14px`,
                  backgroundColor: inkSaver ? '#F8FAFC' : sourceBrand.softBgHex,
                  borderColor: inkSaver ? '#334155' : sourceBrand.borderHex,
                }}
              >
                <p
                  className="font-extrabold"
                  style={{ color: accentHex, fontSize: `${Math.max(11.5, c2.bodyPx - 0.3)}px` }}
                >
                  {c.source_type === 'SIF' ? 'SIF 재해유발요인 (원문)' : '핵심 사고 원인 (절대 주의)'}
                </p>
                {c.source_type === 'SIF' && c.hazard_factor ? (
                  <p
                    className="font-semibold text-slate-900"
                    style={{
                      fontSize: `${Math.max(10.8, c2.bodyPx - 0.5)}px`,
                      lineHeight: c2.bodyLh,
                    }}
                  >
                    {c.hazard_factor}
                  </p>
                ) : (
                  c.direct_causes.map((cause, idx) => (
                    <div
                      key={idx}
                      className="flex items-start gap-2 text-slate-900"
                      style={{
                        fontSize: `${Math.max(10.6, c2.bodyPx - 0.6)}px`,
                        lineHeight: c2.bodyLh,
                      }}
                    >
                      <span
                        className="shrink-0 w-4 h-4 rounded-sm text-white text-[9.8px] font-bold flex items-center justify-center mt-0.5 tabular-nums"
                        style={{ backgroundColor: accentHex }}
                      >
                        {idx + 1}
                      </span>
                      <span className="font-semibold">{cause}</span>
                    </div>
                  ))
                )}
              </div>
            </div>

            {renderCardFooter(2)}
          </div>
        </div>

        {/* CARD 3 */}
        <div className="w-full max-w-[460px] space-y-2">
          <div className="flex items-center justify-between px-0.5">
            <span className="text-[12px] font-bold text-slate-700">{CARD_SLUGS[2].label}</span>
            {renderCardActionButtons(2)}
          </div>

          <div
            ref={(el) => {
              cardRefs.current[2] = el;
            }}
            data-card-tier={cardTiers[2]}
            className="w-full aspect-square ops-sheet-shadow bg-white text-slate-900 flex flex-col justify-between overflow-hidden border border-slate-300 keep-all"
          >
            <div className="shrink-0">
              <div
                className={`px-5 py-3 flex items-center justify-between ${
                  inkSaver
                    ? 'bg-white text-slate-950 border-b-2 border-slate-950'
                    : 'bg-slate-900 text-white'
                }`}
              >
                <span className="text-[14px] font-extrabold">02. 위험 관행(X) vs 안전 원칙(O)</span>
                {(material.isMeasuresEdited || siteInfo.showAdminMeta) && (
                  <span
                    data-export-hide={!material.isMeasuresEdited ? 'true' : undefined}
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-sm ${
                      inkSaver
                        ? 'border border-slate-900 bg-white text-slate-950'
                        : 'text-white'
                    } ${!material.isMeasuresEdited ? 'no-print' : ''}`}
                    style={inkSaver ? undefined : { backgroundColor: accentHex }}
                  >
                    {measuresSourceTag}
                  </span>
                )}
              </div>
              {!inkSaver && <div className="h-1 w-full" style={{ backgroundColor: accentHex }} />}
            </div>

            <div
              ref={(el) => {
                cardBodyRefs.current[2] = el;
              }}
              className="flex-1 flex flex-col justify-between overflow-hidden"
              style={{
                padding: `${Math.max(10, c3.padPx)}px 20px`,
                gap: `${Math.max(6, c3.gapPx - 2)}px`,
              }}
            >
              {c.ox_comparison.map((pair, idx) => (
                <div
                  key={idx}
                  data-card-check="true"
                  className={`shrink-0 rounded-md border overflow-hidden ${
                    inkSaver ? 'border-slate-900' : 'border-slate-200'
                  }`}
                >
                  <div
                    className={`flex items-start gap-2 ${inkSaver ? 'bg-white' : 'bg-red-50'}`}
                    style={{ padding: `${Math.max(6, c3.padPx - 4)}px 12px` }}
                  >
                    <span
                      className={`shrink-0 w-4 h-4 rounded-sm text-white text-[10px] font-bold flex items-center justify-center mt-0.5 ${
                        inkSaver ? 'bg-slate-900' : 'bg-red-700'
                      }`}
                    >
                      X
                    </span>
                    <p
                      className={`font-bold ${inkSaver ? 'text-slate-950' : 'text-red-950'}`}
                      style={{ fontSize: `${c3.bodyPx}px`, lineHeight: c3.bodyLh }}
                    >
                      {pair.wrong}
                    </p>
                  </div>
                  <div
                    className={`border-t flex items-start gap-2 ${
                      inkSaver ? 'bg-slate-50 border-slate-400' : 'bg-emerald-50 border-slate-200'
                    }`}
                    style={{ padding: `${Math.max(6, c3.padPx - 4)}px 12px` }}
                  >
                    <span
                      className={`shrink-0 w-4 h-4 rounded-sm text-white text-[10px] font-bold flex items-center justify-center mt-0.5 ${
                        inkSaver ? 'bg-slate-700' : 'bg-emerald-700'
                      }`}
                    >
                      O
                    </span>
                    <p
                      className={`font-bold ${inkSaver ? 'text-slate-950' : 'text-emerald-950'}`}
                      style={{ fontSize: `${c3.bodyPx}px`, lineHeight: c3.bodyLh }}
                    >
                      {pair.right}
                    </p>
                  </div>
                </div>
              ))}

              <div
                className={`rounded-md shrink-0 ${
                  inkSaver
                    ? 'bg-white text-slate-950 border-2 border-slate-950'
                    : 'bg-slate-900 text-white'
                }`}
                style={{ padding: `${Math.max(8, c3.padPx - 2)}px 14px` }}
              >
                <span
                  className={`block font-bold mb-0.5 ${
                    inkSaver ? 'text-slate-700' : 'text-amber-300'
                  }`}
                  style={{ fontSize: `${Math.max(9.6, c3.metaPx - 0.6)}px` }}
                >
                  {material.isMeasuresEdited
                    ? `최우선 예방수칙 (${measuresSourceTag})`
                    : '최우선 예방수칙'}
                </span>
                <p
                  className="font-bold"
                  style={{ fontSize: `${c3.bodyPx}px`, lineHeight: c3.bodyLh }}
                >
                  {c.preventive_measures[0]}
                </p>
                {translations?.measures[0] ? (
                  <p
                    className={`leading-snug mt-1 ${
                      inkSaver ? 'text-slate-700' : 'text-slate-300'
                    }`}
                    style={{ fontSize: `${c3.metaPx}px` }}
                  >
                    {translations.measures[0]}
                  </p>
                ) : translations?.fallbackCoreRules[0] ? (
                  <p
                    className={`leading-snug mt-1 ${
                      inkSaver ? 'text-slate-700' : 'text-amber-200'
                    }`}
                    style={{ fontSize: `${Math.max(9.6, c3.metaPx - 0.4)}px` }}
                  >
                    [{langLabel} 공통 수칙] {translations.fallbackCoreRules[0].translated}
                  </p>
                ) : null}
              </div>
            </div>

            {renderCardFooter(3)}
          </div>
        </div>

        {/* CARD 4 */}
        <div className="w-full max-w-[460px] space-y-2">
          <div className="flex items-center justify-between px-0.5">
            <span className="text-[12px] font-bold text-slate-700">{CARD_SLUGS[3].label}</span>
            {renderCardActionButtons(3)}
          </div>

          <div
            ref={(el) => {
              cardRefs.current[3] = el;
            }}
            data-card-tier={cardTiers[3]}
            className="w-full aspect-square ops-sheet-shadow bg-white text-slate-900 flex flex-col justify-between overflow-hidden border border-slate-300 keep-all"
          >
            <div className="shrink-0">
              <div
                className={`px-5 py-3 flex items-center justify-between ${
                  inkSaver
                    ? 'bg-white text-slate-950 border-b-2 border-slate-950'
                    : 'bg-slate-900 text-white'
                }`}
              >
                <span className="text-[14px] font-extrabold">03. 작업 전 5분 TBM 체크</span>
                {(material.isTbmEdited || siteInfo.showAdminMeta) && (
                  <span
                    data-export-hide={!material.isTbmEdited ? 'true' : undefined}
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-sm ${
                      inkSaver
                        ? 'border border-slate-900 bg-white text-slate-950'
                        : 'text-white'
                    } ${!material.isTbmEdited ? 'no-print' : ''}`}
                    style={inkSaver ? undefined : { backgroundColor: accentHex }}
                  >
                    {tbmSourceTag}
                  </span>
                )}
              </div>
              {!inkSaver && <div className="h-1 w-full" style={{ backgroundColor: accentHex }} />}
            </div>

            <div
              ref={(el) => {
                cardBodyRefs.current[3] = el;
              }}
              className="flex-1 flex flex-col justify-between overflow-hidden"
              style={{
                padding: `${Math.max(10, c4.padPx - 1)}px 20px`,
                gap: `${Math.max(6, c4.gapPx - 3)}px`,
              }}
            >
              <ul
                className="flex flex-col shrink-0"
                style={{ gap: `${Math.max(5, Math.round(c4.gapPx * 0.55))}px` }}
              >
                {c.tbm_checklist.slice(0, 5).map((item, idx) => (
                  <li
                    key={idx}
                    className={`flex items-start gap-2 rounded border text-slate-900 ${
                      inkSaver ? 'border-slate-700 bg-white' : 'border-slate-200 bg-slate-50/80'
                    }`}
                    style={{
                      padding: `${Math.max(5, c4.padPx - 5)}px 10px`,
                      fontSize: `${Math.max(10.6, c4.bodyPx - 0.5)}px`,
                      lineHeight: c4.bodyLh,
                    }}
                  >
                    <span
                      className="w-3.5 h-3.5 mt-0.5 shrink-0 border-2 rounded-[2px] bg-white"
                      style={{ borderColor: accentHex }}
                    />
                    <div className="min-w-0">
                      <span className="font-semibold block">{item}</span>
                      {translations?.tbm[idx] && (
                        <span
                          className="block font-medium text-slate-600 leading-tight mt-0.5"
                          style={{ fontSize: `${Math.max(9.2, c4.metaPx - 0.6)}px` }}
                        >
                          {translations.tbm[idx]}
                        </span>
                      )}
                    </div>
                  </li>
                ))}
              </ul>

              {seasonTrans && (
                <div
                  className={`rounded px-2.5 py-1.5 font-semibold border shrink-0 ${
                    inkSaver ? 'bg-white border-slate-900 text-slate-950' : ''
                  }`}
                  style={{
                    fontSize: `${Math.max(9.6, c4.metaPx - 0.3)}px`,
                    ...(inkSaver
                      ? {}
                      : {
                          backgroundColor: season.bgHex,
                          borderColor: season.borderHex,
                          color: season.textHex,
                        }),
                  }}
                >
                  {seasonTrans}
                </div>
              )}

              {siteInfo.showPage1LegalSummary && (
                <div
                  className={`rounded border px-2.5 py-1 font-bold text-slate-900 truncate shrink-0 ${
                    inkSaver ? 'border-slate-900 bg-white' : 'border-slate-300 bg-slate-100'
                  }`}
                  style={{ fontSize: `${Math.max(9.5, c4.metaPx - 0.4)}px` }}
                >
                  [관계법령] {legalRef?.primaryLawShort || c.legal_ref}
                </div>
              )}

              <div
                className={`rounded-md shrink-0 ${
                  inkSaver
                    ? 'bg-white text-slate-950 border-2 border-slate-950'
                    : 'text-white'
                }`}
                style={{
                  padding: `${Math.max(8, c4.padPx - 2)}px 14px`,
                  ...(inkSaver ? {} : { backgroundColor: accentHex }),
                }}
              >
                <p
                  className="font-extrabold leading-snug"
                  style={{ fontSize: `${Math.max(12, c4.sloganPx - 1.2)}px` }}
                >
                  “{c.worker_slogan}”
                </p>
                {translations?.slogan && (
                  <p
                    className={`font-semibold leading-snug mt-0.5 ${
                      inkSaver ? 'text-slate-700' : 'text-white/90'
                    }`}
                    style={{ fontSize: `${c4.metaPx}px` }}
                  >
                    {translations.slogan}
                  </p>
                )}
              </div>
            </div>

            {renderCardFooter(4)}
          </div>
        </div>
      </div>
    </div>
  );
};
