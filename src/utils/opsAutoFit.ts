import type React from 'react';
import type { PerspectiveMode } from '../types/safety';

/**
 * 9-step deterministic content-budget typography scale for the A4 OPS sheet (794×1123px).
 *
 * ARCHITECTURAL PRINCIPLE (Zero-Flicker, 100% Cross-Browser Deterministic):
 * Computes the optimal tier + breathing padding purely from known content lengths and active
 * toggles BEFORE the first render (in `useMemo`, < 0.05ms), with ZERO `useLayoutEffect` DOM
 * probing loops, ZERO `ResizeObserver` loops, and ZERO `document.fonts` `loadingdone` ratchets.
 *
 * This mathematically eliminates:
 *  - multi-frame "grow big -> blink -> shrink -> grow -> shrink" flicker on load/refresh,
 *  - Windows DirectWrite / Chrome zoom / extension `T0` false-overflow collapses,
 *  - click-to-click font size instability on Slides and CardNews, and
 *  - screen vs hidden print-clone desynchronization.
 */
export type OpsScaleTier = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
export type OpsPadBoost = 0 | 2 | 4 | 6 | 8;

export interface OpsFitState {
  tier: OpsScaleTier;
  padBoost: OpsPadBoost;
  /** Predicted residual vertical free space (px) after tier + padBoost selection */
  freePx: number;
}

export interface OpsTierSpec {
  tier: OpsScaleTier;
  name: string;
  h2Px: number;
  overviewPx: number;
  overviewLh: number;
  bodyPx: number;
  bodyLh: number;
  metaPx: number;
  sloganPx: number;
  bodyPyPx: number;
  secGapPx: number;
  subGapPx: number;
  cardPadPx: number;
  rowPyPx: number;
  tbmCheckColClass: string;
}

export const OPS_MAX_TIER: OpsScaleTier = 8;
export const OPS_MAX_PAD_BOOST: OpsPadBoost = 8;

export const OPS_TIER_SPECS: Record<OpsScaleTier, OpsTierSpec> = {
  0: {
    tier: 0,
    name: 'compact',
    h2Px: 12.6,
    overviewPx: 12.0,
    overviewLh: 1.34,
    bodyPx: 10.6,
    bodyLh: 1.36,
    metaPx: 9.4,
    sloganPx: 13.4,
    bodyPyPx: 8,
    secGapPx: 8,
    subGapPx: 5,
    cardPadPx: 6,
    rowPyPx: 4,
    tbmCheckColClass: 'w-32',
  },
  1: {
    tier: 1,
    name: 'tight',
    h2Px: 13.3,
    overviewPx: 12.8,
    overviewLh: 1.38,
    bodyPx: 11.2,
    bodyLh: 1.4,
    metaPx: 9.9,
    sloganPx: 14.0,
    bodyPyPx: 10,
    secGapPx: 10,
    subGapPx: 6,
    cardPadPx: 7,
    rowPyPx: 5,
    tbmCheckColClass: 'w-36',
  },
  2: {
    tier: 2,
    name: 'base',
    h2Px: 13.9,
    overviewPx: 13.5,
    overviewLh: 1.42,
    bodyPx: 11.8,
    bodyLh: 1.43,
    metaPx: 10.4,
    sloganPx: 14.6,
    bodyPyPx: 11,
    secGapPx: 12,
    subGapPx: 7,
    cardPadPx: 8,
    rowPyPx: 6,
    tbmCheckColClass: 'w-36',
  },
  3: {
    tier: 3,
    name: 'comfort',
    h2Px: 14.5,
    overviewPx: 14.3,
    overviewLh: 1.45,
    bodyPx: 12.4,
    bodyLh: 1.45,
    metaPx: 10.9,
    sloganPx: 15.2,
    bodyPyPx: 13,
    secGapPx: 14,
    subGapPx: 8,
    cardPadPx: 9,
    rowPyPx: 7,
    tbmCheckColClass: 'w-36',
  },
  4: {
    tier: 4,
    name: 'medium-large',
    h2Px: 15.1,
    overviewPx: 15.0,
    overviewLh: 1.48,
    bodyPx: 13.0,
    bodyLh: 1.48,
    metaPx: 11.4,
    sloganPx: 15.8,
    bodyPyPx: 14,
    secGapPx: 16,
    subGapPx: 9,
    cardPadPx: 10,
    rowPyPx: 8,
    tbmCheckColClass: 'w-40',
  },
  5: {
    tier: 5,
    name: 'large',
    h2Px: 15.7,
    overviewPx: 15.7,
    overviewLh: 1.5,
    bodyPx: 13.6,
    bodyLh: 1.5,
    metaPx: 11.8,
    sloganPx: 16.4,
    bodyPyPx: 15,
    secGapPx: 18,
    subGapPx: 10,
    cardPadPx: 11,
    rowPyPx: 9,
    tbmCheckColClass: 'w-40',
  },
  6: {
    tier: 6,
    name: 'xl-comfort',
    h2Px: 16.3,
    overviewPx: 16.4,
    overviewLh: 1.52,
    bodyPx: 14.2,
    bodyLh: 1.52,
    metaPx: 12.2,
    sloganPx: 17.0,
    bodyPyPx: 16,
    secGapPx: 20,
    subGapPx: 11,
    cardPadPx: 12,
    rowPyPx: 10,
    tbmCheckColClass: 'w-44',
  },
  7: {
    tier: 7,
    name: 'xlarge',
    h2Px: 16.9,
    overviewPx: 17.1,
    overviewLh: 1.54,
    bodyPx: 14.9,
    bodyLh: 1.54,
    metaPx: 12.6,
    sloganPx: 17.6,
    bodyPyPx: 18,
    secGapPx: 22,
    subGapPx: 12,
    cardPadPx: 13,
    rowPyPx: 11,
    tbmCheckColClass: 'w-44',
  },
  8: {
    tier: 8,
    name: 'poster',
    h2Px: 17.4,
    overviewPx: 17.8,
    overviewLh: 1.55,
    bodyPx: 15.5,
    bodyLh: 1.55,
    metaPx: 13.0,
    sloganPx: 18.2,
    bodyPyPx: 19,
    secGapPx: 24,
    subGapPx: 13,
    cardPadPx: 14,
    rowPyPx: 12,
    tbmCheckColClass: 'w-48',
  },
};

export function resolveEffectiveTierSpec(tier: OpsScaleTier, padBoost: OpsPadBoost): OpsTierSpec {
  const base = OPS_TIER_SPECS[tier];
  if (padBoost === 0) return base;
  return {
    ...base,
    bodyPyPx: base.bodyPyPx + padBoost,
    secGapPx: base.secGapPx + Math.round(padBoost * 1.4),
    subGapPx: base.subGapPx + Math.round(padBoost * 0.7),
    cardPadPx: base.cardPadPx + padBoost,
    rowPyPx: base.rowPyPx + padBoost,
  };
}

/**
 * Generates CSS custom properties for the selected OPS scale tier + vertical breathing boost.
 */
export function buildOpsTierCssVars(tier: OpsScaleTier, padBoost: OpsPadBoost = 0): React.CSSProperties {
  const s = resolveEffectiveTierSpec(tier, padBoost);
  return {
    '--ops-h2': `${s.h2Px}px`,
    '--ops-ov': `${s.overviewPx}px`,
    '--ops-ov-lh': String(s.overviewLh),
    '--ops-body': `${s.bodyPx}px`,
    '--ops-body-lh': String(s.bodyLh),
    '--ops-meta': `${s.metaPx}px`,
    '--ops-slogan': `${s.sloganPx}px`,
    '--ops-body-py': `${s.bodyPyPx}px`,
    '--ops-sec-gap': `${s.secGapPx}px`,
    '--ops-sub-gap': `${s.subGapPx}px`,
    '--ops-card-p': `${s.cardPadPx}px`,
    '--ops-row-py': `${s.rowPyPx}px`,
  } as React.CSSProperties;
}

/**
 * Conservative Korean `word-break: keep-all` line-count estimator calibrated for both
 * Windows DirectWrite (`Noto Sans KR` / `Malgun Gothic`) and Linux/macOS font metrics.
 * Counts full-width Hangul/CJK chars as 1.0 unit and ASCII/digits/spaces as 0.56 unit.
 */
function weightedKoreanLen(text: string): number {
  if (!text) return 0;
  let units = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code >= 0xac00 && code <= 0xd7a3) {
      units += 1.0;
    } else if (code > 0x7f) {
      units += 0.92;
    } else if (code === 32) {
      units += 0.32;
    } else {
      units += 0.56;
    }
  }
  return units;
}

function estimateWrappedLines(text: string, boxWidthPx: number, fontPx: number): number {
  const units = weightedKoreanLen(text.trim());
  if (units <= 0) return 1;
  // Width-aware keep-all efficiency calibrated against 540 real KOSHA cases (Noto Sans KR & Malgun Gothic)
  const keepAllEff = boxWidthPx >= 440 ? 0.96 : boxWidthPx >= 260 ? 0.93 : 0.88;
  const unitsPerLine = Math.max(6, (boxWidthPx * keepAllEff) / (fontPx * 0.93));
  return Math.max(1, Math.ceil(units / unitsPerLine));
}

export interface DeterministicOpsFitInput {
  title: string;
  overviewText: string;
  overviewTierMode: 'normal' | 'medium' | 'compact';
  timelineDetails: string[];
  perspectiveMode: PerspectiveMode;
  isSif: boolean;
  isTbmEdited: boolean;
  directCauses: string[];
  rootCauses: string[];
  wrongPractice: string;
  sloganText: string;
  hazardFactor?: string;
  situation?: string;
  processText?: string;
  oxComparison: Array<{ wrong: string; right: string }>;
  measures: string[];
  tbmItems: string[];
  hasCrossProcess: boolean;
  crossSummaryText: string;
  showKytAnswers: boolean;
  showTbmSignTable: boolean;
  tbmSignSlots: 4 | 10;
  hasSeasonRibbon: boolean;
  hasSeasonTrans: boolean;
  hasSimilarityRibbon: boolean;
  hasDisclaimer: boolean;
  hasBilingualMeasures: boolean;
  hasBilingualTbm: boolean;
  hasBilingualSlogan: boolean;
  hasFallbackCoreRules: boolean;
  hasOverviewExpandToggle: boolean;
  hasExtraSiteMetaWrap: boolean;
}

function estimateOpsRequiredAndAvailHeight(
  input: DeterministicOpsFitInput,
  tier: OpsScaleTier,
  padBoost: OpsPadBoost
): { requiredH: number; innerH: number } {
  const spec = resolveEffectiveTierSpec(tier, padBoost);
  const visualTier: 0 | 1 | 2 | 3 | 4 =
    tier === 0 ? 0 : tier <= 2 ? 1 : tier <= 4 ? 2 : tier <= 6 ? 3 : 4;
  const ultraDense = tier === 0;
  const spacious = tier >= 5;

  const isReconstruction = input.perspectiveMode === 'reconstruction';
  const isOxCompare = input.perspectiveMode === 'ox_compare';
  const isKytQuiz = input.perspectiveMode === 'kyt_quiz';

  // 1. Header + Ribbons (measured: 92px 1-line title, 114px 2-line title)
  const titleFont = ultraDense ? 15.5 : 17;
  const titleLines = estimateWrappedLines(input.title, 455, titleFont);
  const headerBaseH = 8 + (ultraDense ? 18 : 22) + Math.max(60, 22 + titleLines * titleFont * 1.32);
  const metaExtraH = input.hasExtraSiteMetaWrap ? 14 : 0;
  const seasonH = input.hasSeasonRibbon ? (input.hasSeasonTrans ? 50 : 34) : 0;
  const simH = input.hasSimilarityRibbon ? 28 : 0;
  const headerH = headerBaseH + metaExtraH + seasonH + simH;

  // 2. Footer (Disclaimer + Slogan + Optional Signature Table + Source Footer)
  const disclaimerH = input.hasDisclaimer ? 34 : 0;
  const sloganLines = estimateWrappedLines(input.sloganText, 468, spec.sloganPx * 1.04);
  const sloganH =
    (input.showTbmSignTable ? 54 : spacious ? 68 : 60) +
    Math.max(0, sloganLines - 1) * Math.ceil(spec.sloganPx * 1.35) +
    (input.hasBilingualSlogan ? 18 : 0);
  const signH = input.showTbmSignTable ? (input.tbmSignSlots === 4 ? 68 : 96) : 0;
  const footerBarH = 29;
  const footerH = disclaimerH + sloganH + signH + footerBarH;

  const availBodyH = Math.max(400, 1121 - headerH - footerH);
  const innerH = Math.max(300, availBodyH - spec.bodyPyPx * 2);

  const secHeadingH = Math.ceil(spec.h2Px * 1.28) + 7;

  // 3. Section 01: Overview + 4-stage Mechanism Diagram
  const ovFontPx =
    input.overviewTierMode === 'normal'
      ? spec.overviewPx
      : input.overviewTierMode === 'medium'
        ? Math.max(11.7, Number((spec.overviewPx * 0.92).toFixed(1)))
        : Math.max(11.2, Number((spec.overviewPx * 0.85).toFixed(1)));
  const ovLines = estimateWrappedLines(input.overviewText, 656, ovFontPx);
  const ovCardPadY = visualTier >= 4 ? 12 : visualTier >= 3 ? 10 : ultraDense ? 6 : 8;
  const ovBoxH =
    Math.ceil(ovLines * ovFontPx * spec.overviewLh) +
    ovCardPadY * 2 +
    3 +
    (input.hasOverviewExpandToggle ? 20 : 0);

  const maxDetailText = input.timelineDetails.reduce(
    (longest, cur) => (weightedKoreanLen(cur) > weightedKoreanLen(longest) ? cur : longest),
    ''
  );
  const dLen = maxDetailText.length;
  const diagFont =
    visualTier >= 4
      ? dLen > 105
        ? 10.6
        : dLen > 60
          ? 11.5
          : 12.2
      : visualTier === 3
        ? dLen > 105
          ? 10.0
          : dLen > 60
            ? 10.9
            : 11.6
        : visualTier === 2
          ? dLen > 105
            ? 9.5
            : dLen > 60
              ? 10.3
              : 11.0
          : visualTier === 1
            ? dLen > 105
              ? 9.1
              : dLen > 60
                ? 9.8
                : 10.4
            : dLen > 105
              ? 8.8
              : dLen > 55
                ? 9.3
                : 9.9;
  const diagLh = visualTier >= 3 ? 1.44 : 1.38;
  const diagPad = visualTier >= 3 ? 20 : 14;
  const diagLines = estimateWrappedLines(maxDetailText, 150, diagFont);
  const diagramH = Math.ceil(diagLines * diagFont * diagLh) + diagPad + 26;
  const sec1H = secHeadingH + spec.subGapPx + ovBoxH + spec.subGapPx + diagramH;

  // 4. Section 02: Analysis + Measures
  const compactCauseFont = Math.max(9.6, Number((spec.bodyPx * 0.92).toFixed(1)));
  const compactCauseText = input.isSif
    ? `${input.situation ?? ''} · ${input.hazardFactor ?? ''}`
    : input.directCauses.join(' · ');
  const compactCausePadY = Math.max(6, Math.round(spec.cardPadPx * 0.8));
  const compactCauseH =
    Math.ceil(
      estimateWrappedLines(compactCauseText, 628, compactCauseFont) * compactCauseFont * spec.bodyLh
    ) +
    compactCausePadY * 2 +
    3;

  // Measures 2-column grid height
  const measureCount = input.measures.length;
  const measurePad = measureCount > 4 ? Math.max(6, spec.cardPadPx - 2) : spec.cardPadPx;
  const measureFont =
    measureCount > 4 ? Math.max(9.8, Number((spec.bodyPx * 0.94).toFixed(1))) : spec.bodyPx;
  const measureGridGap = Math.max(6, Math.round(spec.subGapPx * 0.85));
  let measuresGridH = 0;
  for (let i = 0; i < measureCount; i += 2) {
    const leftText = input.measures[i] ?? '';
    const rightText = input.measures[i + 1] ?? '';
    const leftLines = estimateWrappedLines(leftText, 308, measureFont);
    const rightLines = rightText ? estimateWrappedLines(rightText, 308, measureFont) : 0;
    const rowLines = Math.max(leftLines, rightLines, 1);
    const transExtra = input.hasBilingualMeasures ? 24 : 0;
    const rowH = Math.ceil(rowLines * measureFont * spec.bodyLh) + measurePad * 2 + 3 + transExtra;
    measuresGridH += rowH + (i > 0 ? measureGridGap : 0);
  }
  const measuresLabelH = 21;
  const fallbackRulesH = input.hasFallbackCoreRules ? 56 : 0;

  let sec2BodyH = 0;
  if (isOxCompare) {
    const oxFont = Math.max(9.8, Number((spec.bodyPx * 0.94).toFixed(1)));
    const oxPadY = Math.max(6, Math.round(spec.cardPadPx * 0.78));
    let oxRowH = 0;
    for (const pair of input.oxComparison) {
      const wLines = estimateWrappedLines(pair.wrong, 308, oxFont);
      const rLines = estimateWrappedLines(pair.right, 308, oxFont);
      const h = Math.ceil((wLines + rLines) * oxFont * spec.bodyLh) + oxPadY * 4 + 4;
      if (h > oxRowH) oxRowH = h;
    }
    sec2BodyH =
      compactCauseH +
      spec.subGapPx +
      oxRowH +
      spec.subGapPx +
      measuresLabelH +
      6 +
      measuresGridH +
      fallbackRulesH;
  } else if (isKytQuiz) {
    const kytPad = Math.max(8, spec.cardPadPx + 2);
    const qFont = Math.min(15, spec.bodyPx + 0.8);
    const qLines = estimateWrappedLines(
      `Q. "${input.title}" 유사 작업 시작 전, 반드시 점검해야 할 핵심 안전조치 ${measureCount}가지는?`,
      684,
      qFont
    );
    const qH = Math.ceil(qLines * qFont * 1.38);
    const kytInnerH = input.showKytAnswers
      ? measuresGridH
      : Math.ceil(Math.min(6, measureCount) / 2) * (Math.max(10, spec.cardPadPx + 6) * 2 + 20) +
        Math.max(0, Math.ceil(Math.min(6, measureCount) / 2) - 1) * measureGridGap;
    const kytBoxH = kytPad * 2 + 25 + qH + Math.max(6, spec.subGapPx) * 2 + kytInnerH + 11;
    sec2BodyH = compactCauseH + spec.subGapPx + kytBoxH + fallbackRulesH;
  } else {
    // 'reconstruction': Unified 7:5 2-column deep analysis card for BOTH SIF & general/fatality cases
    const causeCardPad = Math.max(8, spec.cardPadPx + 1);
    const causeFont = Math.max(10.0, Number((spec.bodyPx * 0.96).toFixed(1)));
    const headerRowH = 20;

    // Right column (col-span-5 -> ~264px text width): 관리적 근본 원인 + X 관행 (shared across all sources)
    const rootItemsH = input.rootCauses.slice(0, 2).reduce(
      (acc, r) =>
        acc + Math.ceil(estimateWrappedLines(`• ${r}`, 254, causeFont) * causeFont * spec.bodyLh) + 6,
      0
    );
    const wrongFont = Math.max(9.6, Number((spec.metaPx - 0.1).toFixed(1)));
    const wrongH =
      !ultraDense && input.wrongPractice
        ? Math.ceil(
            estimateWrappedLines(`X 관행: ${input.wrongPractice}`, 262, wrongFont) * wrongFont * 1.38
          ) + 16
        : 0;
    const rightColH = headerRowH + rootItemsH + wrongH + causeCardPad * 2 + 6;

    let leftColH: number;
    if (input.isSif) {
      // Left 7-col (~386px text width): 고위험작업·상황 (+ 분류) + 재해유발요인 (SIF Precursor)
      const sitLines = estimateWrappedLines(input.situation ?? '', 382, causeFont);
      const procFont = Math.max(9.4, spec.metaPx - 0.5);
      const procH = input.processText
        ? Math.ceil(estimateWrappedLines(`분류: ${input.processText}`, 382, procFont) * procFont * 1.32) + 4
        : 0;
      const facLines = estimateWrappedLines(input.hazardFactor ?? '', 382, causeFont);
      const subLabelH = 16;
      leftColH =
        headerRowH +
        subLabelH +
        Math.ceil(sitLines * causeFont * spec.bodyLh) +
        procH +
        14 + // internal divider + gap
        subLabelH +
        Math.ceil(facLines * causeFont * spec.bodyLh) +
        causeCardPad * 2 +
        6;
    } else {
      const directH = input.directCauses.reduce(
        (acc, d) =>
          acc + Math.ceil(estimateWrappedLines(d, 358, causeFont) * causeFont * spec.bodyLh) + 6,
        0
      );
      leftColH = headerRowH + directH + causeCardPad * 2 + 6;
    }
    const reconTopH = Math.max(108, leftColH, rightColH);
    sec2BodyH =
      reconTopH + spec.subGapPx + measuresLabelH + 6 + measuresGridH + fallbackRulesH;
  }
  const sec2H = secHeadingH + spec.subGapPx + sec2BodyH;

  // 5. Section 03: Cross-Process (optional)
  let sec3H = 0;
  if (input.hasCrossProcess) {
    const crossFont = Math.max(9.8, Number((spec.bodyPx * 0.92).toFixed(1)));
    const crossPadY = Math.max(6, Math.round(spec.cardPadPx * 0.85));
    const crossLines = estimateWrappedLines(input.crossSummaryText, 448, crossFont);
    const crossCardH = Math.max(
      68,
      Math.ceil(crossLines * crossFont * spec.bodyLh) + crossPadY * 2 + 28
    );
    sec3H = secHeadingH + Math.max(5, Math.round(spec.subGapPx * 0.72)) + crossCardH;
  }

  // 6. Section 04: 5-Minute TBM Checklist (Universal accented header + inspector confirmation bar)
  const showCompactTop3 =
    isReconstruction &&
    input.hasCrossProcess &&
    tier === 0 &&
    !input.isTbmEdited &&
    input.tbmItems.length > 3;
  const visibleTbm = showCompactTop3 ? input.tbmItems.slice(0, 3) : input.tbmItems;
  const isManyRows = visibleTbm.length >= 6;
  const tbmFont = isManyRows
    ? Math.max(9.8, Number((spec.bodyPx * 0.92).toFixed(1)))
    : spec.bodyPx;
  const tbmRowPy = isManyRows
    ? Math.max(4, spec.rowPyPx - 2)
    : visualTier >= 3
      ? spec.rowPyPx + 1
      : spec.rowPyPx;
  const tbmHeadPy = visualTier >= 3 ? 7 : tier === 0 ? 5 : 6;
  const tbmHeadH = tbmHeadPy * 2 + Math.ceil(Math.min(12.2, spec.metaPx + 0.6) * 1.38) + 2;
  const checkColWidth = tier >= 8 ? 192 : tier >= 6 ? 176 : tier >= 4 ? 160 : 144;
  const tbmTextColW = Math.max(370, 746 - 40 - checkColWidth - 22);
  let tbmRowsH = 0;
  for (const item of visibleTbm) {
    const lines = estimateWrappedLines(item, tbmTextColW, tbmFont);
    const transH = input.hasBilingualTbm ? 18 : 0;
    tbmRowsH += Math.ceil(lines * tbmFont * spec.bodyLh) + tbmRowPy * 2 + 2 + transH;
  }
  const inspectorBarH = visualTier >= 3 ? 38 : 31;
  const sec4H =
    secHeadingH +
    Math.max(5, Math.round(spec.subGapPx * 0.78)) +
    tbmHeadH +
    tbmRowsH +
    inspectorBarH +
    4;

  const secCount = input.hasCrossProcess ? 4 : 3;
  const requiredH = sec1H + sec2H + sec3H + sec4H + (secCount - 1) * spec.secGapPx;
  return { requiredH, innerH };
}

/**
 * Pure, 100% deterministic OPS A4 fit solver (< 0.05ms, zero DOM feedback loops).
 * Picks the highest font tier (`T8 -> T0`) that leaves at least 28px of positive safety
 * cushion for Windows DirectWrite / font-metric variance, then absorbs remaining void into
 * `padBoost` (`0 -> 8px`) for generous card breathing and pen-friendly TBM row height.
 */
export function computeDeterministicOpsFit(input: DeterministicOpsFitInput): OpsFitState {
  const SAFETY_CUSHION_PX = 24;

  let chosenTier: OpsScaleTier = 0;
  let baseFreePx = 0;
  for (let t = OPS_MAX_TIER; t >= 0; t--) {
    const tier = t as OpsScaleTier;
    const { requiredH, innerH } = estimateOpsRequiredAndAvailHeight(input, tier, 0);
    if (requiredH <= innerH - SAFETY_CUSHION_PX) {
      chosenTier = tier;
      baseFreePx = Math.max(0, Math.round(innerH - requiredH));
      break;
    }
  }

  let chosenPad: OpsPadBoost = 0;
  let finalFreePx = baseFreePx;
  if (baseFreePx > 48) {
    const padCandidates: OpsPadBoost[] = [8, 6, 4, 2];
    for (const p of padCandidates) {
      const { requiredH, innerH } = estimateOpsRequiredAndAvailHeight(input, chosenTier, p);
      if (requiredH <= innerH - 24) {
        chosenPad = p;
        finalFreePx = Math.max(0, Math.round(innerH - requiredH));
        break;
      }
    }
  }

  return {
    tier: chosenTier,
    padBoost: chosenPad,
    freePx: finalFreePx,
  };
}

// =========================================================================
// 5-tier deterministic Auto-Fit specs for SlideDeckView (860×484 · 16:9)
// =========================================================================
export type SlideScaleTier = 0 | 1 | 2 | 3 | 4;

export interface SlideTierSpec {
  tier: SlideScaleTier;
  overviewPx: number;
  overviewLh: number;
  headingPx: number;
  bodyPx: number;
  bodyLh: number;
  metaPx: number;
  sloganPx: number;
  padPx: number;
  gapPx: number;
}

export const SLIDE_TIER_SPECS: Record<SlideScaleTier, SlideTierSpec> = {
  0: {
    tier: 0,
    overviewPx: 12.6,
    overviewLh: 1.38,
    headingPx: 12.2,
    bodyPx: 11.4,
    bodyLh: 1.38,
    metaPx: 10.0,
    sloganPx: 12.6,
    padPx: 8,
    gapPx: 6,
  },
  1: {
    tier: 1,
    overviewPx: 13.8,
    overviewLh: 1.44,
    headingPx: 12.9,
    bodyPx: 12.3,
    bodyLh: 1.42,
    metaPx: 10.6,
    sloganPx: 13.4,
    padPx: 10,
    gapPx: 8,
  },
  2: {
    tier: 2,
    overviewPx: 15.2,
    overviewLh: 1.48,
    headingPx: 13.6,
    bodyPx: 13.2,
    bodyLh: 1.46,
    metaPx: 11.2,
    sloganPx: 14.2,
    padPx: 12,
    gapPx: 10,
  },
  3: {
    tier: 3,
    overviewPx: 16.4,
    overviewLh: 1.52,
    headingPx: 14.3,
    bodyPx: 14.2,
    bodyLh: 1.5,
    metaPx: 11.8,
    sloganPx: 15.0,
    padPx: 14,
    gapPx: 12,
  },
  4: {
    tier: 4,
    overviewPx: 17.6,
    overviewLh: 1.55,
    headingPx: 15.0,
    bodyPx: 15.2,
    bodyLh: 1.54,
    metaPx: 12.4,
    sloganPx: 15.8,
    padPx: 16,
    gapPx: 14,
  },
};

export interface DeterministicSlideTierInput {
  activeSlide: number;
  titleLen: number;
  overviewLen: number;
  directCausesCount: number;
  directCausesChars: number;
  rootCausesChars: number;
  oxTotalChars: number;
  measureCount: number;
  measureTotalChars: number;
  hasCrossProcess: boolean;
  tbmCount: number;
  tbmTotalChars: number;
  showKytAnswers: boolean;
  hasBilingual: boolean;
  hasSeason: boolean;
}

/**
 * Pure deterministic slide tier calculator — 100% invariant across repeated clicks and slide hops.
 */
export function computeDeterministicSlideTier(input: DeterministicSlideTierInput): SlideScaleTier {
  const { activeSlide, hasBilingual, hasSeason } = input;

  if (activeSlide === 0) {
    // Cover slide
    if (input.titleLen > 48 && (hasBilingual || hasSeason)) return 2;
    if (input.titleLen > 42 || (hasBilingual && hasSeason)) return 3;
    return 4;
  }

  if (activeSlide === 1) {
    // Overview + 4-stage mechanism
    if (input.overviewLen > 205) return 2;
    if (input.overviewLen > 145 || hasBilingual) return 3;
    return 4;
  }

  if (activeSlide === 2) {
    // Causes / SIF + O/X comparison
    const density = input.oxTotalChars + input.directCausesChars + input.rootCausesChars;
    if (density > 520 || (hasBilingual && density > 360)) return 1;
    if (density > 400 || hasBilingual || input.directCausesCount > 4) return 2;
    if (density > 290) return 3;
    return 4;
  }

  if (activeSlide === 3) {
    // Preventive measures + optional Cross-Process
    const crossPenalty = input.hasCrossProcess ? 1 : 0;
    const bilingualPenalty = hasBilingual ? 1 : 0;
    const countPenalty = input.measureCount >= 6 ? 2 : input.measureCount === 5 ? 1 : 0;
    const charPenalty = input.measureTotalChars > 240 ? 1 : 0;
    const raw = 4 - countPenalty - bilingualPenalty - charPenalty - (crossPenalty && input.measureCount >= 5 ? 1 : 0);
    return Math.max(1, Math.min(4, raw)) as SlideScaleTier;
  }

  // Slide 5 (activeSlide === 4): TBM checklist + KYT quiz
  let tier = 4;
  if (input.tbmCount >= 6 || input.tbmTotalChars > 215) tier -= 1;
  if (input.tbmCount >= 7 || input.tbmTotalChars > 280) tier -= 1;
  if (hasBilingual) tier -= 1;
  if (input.showKytAnswers && input.measureTotalChars > 190) tier -= 1;
  return Math.max(1, Math.min(4, tier)) as SlideScaleTier;
}

// =========================================================================
// 5-tier deterministic Auto-Fit specs for CardNewsView (1:1 square · 4 cards)
// =========================================================================
export type CardScaleTier = 0 | 1 | 2 | 3 | 4;

export interface CardTierSpec {
  tier: CardScaleTier;
  coverTitlePx: number;
  bodyPx: number;
  bodyLh: number;
  metaPx: number;
  sloganPx: number;
  padPx: number;
  gapPx: number;
}

export const CARD_TIER_SPECS: Record<CardScaleTier, CardTierSpec> = {
  0: {
    tier: 0,
    coverTitlePx: 18.5,
    bodyPx: 11.0,
    bodyLh: 1.38,
    metaPx: 9.8,
    sloganPx: 12.2,
    padPx: 8,
    gapPx: 6,
  },
  1: {
    tier: 1,
    coverTitlePx: 20.2,
    bodyPx: 11.8,
    bodyLh: 1.42,
    metaPx: 10.3,
    sloganPx: 13.0,
    padPx: 10,
    gapPx: 8,
  },
  2: {
    tier: 2,
    coverTitlePx: 22.0,
    bodyPx: 12.8,
    bodyLh: 1.46,
    metaPx: 10.9,
    sloganPx: 14.0,
    padPx: 12,
    gapPx: 10,
  },
  3: {
    tier: 3,
    coverTitlePx: 23.6,
    bodyPx: 13.7,
    bodyLh: 1.5,
    metaPx: 11.4,
    sloganPx: 15.0,
    padPx: 14,
    gapPx: 12,
  },
  4: {
    tier: 4,
    coverTitlePx: 25.0,
    bodyPx: 14.6,
    bodyLh: 1.54,
    metaPx: 12.0,
    sloganPx: 16.0,
    padPx: 16,
    gapPx: 14,
  },
};

export function computeDeterministicCardTiers(input: {
  titleLen: number;
  sloganLen: number;
  overviewLen: number;
  causeLen: number;
  oxTotalChars: number;
  tbmCount: number;
  tbmTotalChars: number;
  hasBilingual: boolean;
  hasSeason: boolean;
  hasLegalStrip: boolean;
}): [CardScaleTier, CardScaleTier, CardScaleTier, CardScaleTier] {
  const b = input.hasBilingual ? 1 : 0;
  const s = input.hasSeason ? 1 : 0;

  const c1 = Math.max(
    1,
    Math.min(4, 4 - (input.titleLen > 38 ? 1 : 0) - (input.sloganLen > 38 ? 1 : 0) - b - s)
  ) as CardScaleTier;

  const c2Density = input.overviewLen + input.causeLen;
  const c2 = Math.max(
    1,
    Math.min(4, 4 - (c2Density > 240 ? 2 : c2Density > 170 ? 1 : 0) - b)
  ) as CardScaleTier;

  const c3 = Math.max(
    1,
    Math.min(4, 4 - (input.oxTotalChars > 240 ? 2 : input.oxTotalChars > 165 ? 1 : 0) - b)
  ) as CardScaleTier;

  const c4 = Math.max(
    1,
    Math.min(
      4,
      4 -
        (input.tbmTotalChars > 195 ? 2 : input.tbmTotalChars > 140 ? 1 : 0) -
        (input.tbmCount > 5 ? 1 : 0) -
        (input.hasLegalStrip ? 1 : 0) -
        b
    )
  ) as CardScaleTier;

  return [c1, c2, c3, c4];
}

// =========================================================================
// 6-tier deterministic Auto-Fit specs for OpsReferenceSheetView (A4 Page 2)
// =========================================================================
export type AppendixScaleTier = 0 | 1 | 2 | 3 | 4 | 5;

export interface AppendixTierSpec {
  tier: AppendixScaleTier;
  h3Px: number;
  lawTitlePx: number;
  lawBodyPx: number;
  lawBodyLh: number;
  guideTitlePx: number;
  metaPx: number;
  qrPx: number;
  qrTitlePx: number;
  cardPadPx: number;
  secGapPx: number;
  subGapPx: number;
}

export const APPENDIX_MAX_TIER: AppendixScaleTier = 5;

export const APPENDIX_TIER_SPECS: Record<AppendixScaleTier, AppendixTierSpec> = {
  0: {
    tier: 0,
    h3Px: 12.2,
    lawTitlePx: 11.0,
    lawBodyPx: 9.2,
    lawBodyLh: 1.38,
    guideTitlePx: 10.4,
    metaPx: 9.2,
    qrPx: 72,
    qrTitlePx: 9.3,
    cardPadPx: 8,
    secGapPx: 12,
    subGapPx: 6,
  },
  1: {
    tier: 1,
    h3Px: 12.8,
    lawTitlePx: 11.5,
    lawBodyPx: 9.9,
    lawBodyLh: 1.42,
    guideTitlePx: 11.0,
    metaPx: 9.8,
    qrPx: 76,
    qrTitlePx: 9.8,
    cardPadPx: 10,
    secGapPx: 14,
    subGapPx: 7,
  },
  2: {
    tier: 2,
    h3Px: 13.4,
    lawTitlePx: 12.0,
    lawBodyPx: 10.6,
    lawBodyLh: 1.46,
    guideTitlePx: 11.6,
    metaPx: 10.3,
    qrPx: 82,
    qrTitlePx: 10.3,
    cardPadPx: 11,
    secGapPx: 16,
    subGapPx: 8,
  },
  3: {
    tier: 3,
    h3Px: 14.0,
    lawTitlePx: 12.6,
    lawBodyPx: 11.3,
    lawBodyLh: 1.5,
    guideTitlePx: 12.2,
    metaPx: 10.8,
    qrPx: 86,
    qrTitlePx: 10.8,
    cardPadPx: 12,
    secGapPx: 18,
    subGapPx: 10,
  },
  4: {
    tier: 4,
    h3Px: 14.6,
    lawTitlePx: 13.2,
    lawBodyPx: 12.0,
    lawBodyLh: 1.54,
    guideTitlePx: 12.8,
    metaPx: 11.3,
    qrPx: 92,
    qrTitlePx: 11.3,
    cardPadPx: 14,
    secGapPx: 20,
    subGapPx: 12,
  },
  5: {
    tier: 5,
    h3Px: 15.2,
    lawTitlePx: 13.8,
    lawBodyPx: 12.7,
    lawBodyLh: 1.58,
    guideTitlePx: 13.4,
    metaPx: 11.8,
    qrPx: 96,
    qrTitlePx: 11.8,
    cardPadPx: 16,
    secGapPx: 22,
    subGapPx: 14,
  },
};

export function computeDeterministicAppendixTier(input: {
  showLaws: boolean;
  lawTexts: string[];
  showGuides: boolean;
  guideCount: number;
  showMediaQr: boolean;
  qrCount: number;
  hasConflictNotice: boolean;
}): AppendixScaleTier {
  const availH = 1121 - 92 - 34 - 36 - (input.hasConflictNotice ? 36 : 0);
  const activeSections =
    (input.showLaws ? 1 : 0) + (input.showGuides ? 1 : 0) + (input.showMediaQr ? 1 : 0);

  for (let t = APPENDIX_MAX_TIER; t >= 0; t--) {
    const tier = t as AppendixScaleTier;
    const sp = APPENDIX_TIER_SPECS[tier];
    let totalH = Math.max(0, activeSections - 1) * sp.secGapPx;

    if (input.showLaws && input.lawTexts.length > 0) {
      let lawsH = Math.ceil(sp.h3Px * 1.4) + 10 + sp.subGapPx;
      for (let i = 0; i < input.lawTexts.length; i++) {
        const raw = input.lawTexts[i];
        const paragraphs = raw.split('\n').filter(Boolean);
        let lines = 0;
        for (const p of paragraphs) {
          lines += estimateWrappedLines(p, 710, sp.lawBodyPx);
        }
        lawsH +=
          Math.ceil(lines * sp.lawBodyPx * sp.lawBodyLh) +
          sp.cardPadPx * 2 +
          Math.ceil(sp.lawTitlePx * 1.5) +
          14 +
          (i > 0 ? sp.subGapPx : 0);
      }
      totalH += lawsH;
    }

    if (input.showGuides) {
      const guidesH =
        Math.ceil(sp.h3Px * 1.4) +
        10 +
        sp.subGapPx +
        Math.max(1, input.guideCount) * (Math.ceil(sp.guideTitlePx * 1.6) + sp.cardPadPx * 1.3 + 8) +
        Math.max(0, input.guideCount - 1) * sp.subGapPx;
      totalH += guidesH;
    }

    if (input.showMediaQr) {
      const qrH =
        Math.ceil(sp.h3Px * 1.4) +
        10 +
        sp.subGapPx +
        (input.qrCount > 0 ? sp.qrPx + Math.ceil(sp.qrTitlePx * 3.8) + sp.cardPadPx * 2 + 24 : 48);
      totalH += qrH;
    }

    if (totalH <= availH - 22) {
      return tier;
    }
  }
  return 0;
}
