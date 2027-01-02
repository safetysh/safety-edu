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
export type OpsDiagLevel = 0 | 1 | 2 | 3 | 4 | 5;

export interface OpsFitState {
  tier: OpsScaleTier;
  padBoost: OpsPadBoost;
  /** Independent 4-stage mechanism card typography level (0..5, strict max 14.0px) */
  diagLevel: OpsDiagLevel;
  /** Predicted residual vertical free space (px) after tier + diagLevel + padBoost selection */
  freePx: number;
}

export interface DiagLevelSpec {
  level: OpsDiagLevel;
  /** Per-card font sizes [short <= 32u, mid <= 55u, long <= 85u, veryLong > 85u] — STRICT MAX 14.0px */
  fonts: [number, number, number, number];
  lineHeight: number;
  badgePx: number;
  padY: number;
  padX: number;
}

export const DIAG_LEVEL_SPECS: Record<OpsDiagLevel, DiagLevelSpec> = {
  0: { level: 0, fonts: [10.8, 10.0, 9.3, 8.8], lineHeight: 1.32, badgePx: 9.4, padY: 6, padX: 7 },
  1: { level: 1, fonts: [11.6, 10.8, 10.0, 9.4], lineHeight: 1.35, badgePx: 9.8, padY: 6, padX: 8 },
  2: { level: 2, fonts: [12.2, 11.4, 10.6, 9.9], lineHeight: 1.37, badgePx: 10.2, padY: 7, padX: 8 },
  3: { level: 3, fonts: [12.8, 12.0, 11.2, 10.4], lineHeight: 1.38, badgePx: 10.5, padY: 7, padX: 8 },
  4: { level: 4, fonts: [13.4, 12.5, 11.6, 10.8], lineHeight: 1.4, badgePx: 10.8, padY: 7, padX: 8 },
  5: { level: 5, fonts: [14.0, 13.0, 12.1, 11.2], lineHeight: 1.4, badgePx: 11.0, padY: 7, padX: 8 },
};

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
export const OPS_MAX_OVERVIEW_PX = 15.0;
export const OPS_MAX_STAGE_FONT_PX = 14.0;

export const OPS_TIER_SPECS: Record<OpsScaleTier, OpsTierSpec> = {
  0: {
    tier: 0,
    name: 'compact',
    h2Px: 12.4,
    overviewPx: 11.8,
    overviewLh: 1.32,
    bodyPx: 10.5,
    bodyLh: 1.34,
    metaPx: 9.3,
    sloganPx: 13.0,
    bodyPyPx: 6,
    secGapPx: 6,
    subGapPx: 4,
    cardPadPx: 5,
    rowPyPx: 3,
    tbmCheckColClass: 'w-32',
  },
  1: {
    tier: 1,
    name: 'tight',
    h2Px: 13.2,
    overviewPx: 12.6,
    overviewLh: 1.38,
    bodyPx: 11.2,
    bodyLh: 1.4,
    metaPx: 9.8,
    sloganPx: 14.0,
    bodyPyPx: 9,
    secGapPx: 10,
    subGapPx: 6,
    cardPadPx: 7,
    rowPyPx: 5,
    tbmCheckColClass: 'w-36',
  },
  2: {
    tier: 2,
    name: 'base',
    h2Px: 13.8,
    overviewPx: 13.2,
    overviewLh: 1.42,
    bodyPx: 11.7,
    bodyLh: 1.42,
    metaPx: 10.2,
    sloganPx: 14.6,
    bodyPyPx: 9,
    secGapPx: 12,
    subGapPx: 7,
    cardPadPx: 8,
    rowPyPx: 6,
    tbmCheckColClass: 'w-36',
  },
  3: {
    tier: 3,
    name: 'comfort',
    h2Px: 14.3,
    overviewPx: 13.8,
    overviewLh: 1.44,
    bodyPx: 12.2,
    bodyLh: 1.44,
    metaPx: 10.6,
    sloganPx: 15.2,
    bodyPyPx: 10,
    secGapPx: 15,
    subGapPx: 7,
    cardPadPx: 8,
    rowPyPx: 7,
    tbmCheckColClass: 'w-36',
  },
  4: {
    tier: 4,
    name: 'medium-large',
    h2Px: 14.8,
    overviewPx: 14.2,
    overviewLh: 1.46,
    bodyPx: 12.6,
    bodyLh: 1.46,
    metaPx: 11.0,
    sloganPx: 15.8,
    bodyPyPx: 10,
    secGapPx: 15,
    subGapPx: 8,
    cardPadPx: 9,
    rowPyPx: 8,
    tbmCheckColClass: 'w-40',
  },
  5: {
    tier: 5,
    name: 'large',
    h2Px: 15.2,
    overviewPx: 14.6,
    overviewLh: 1.48,
    bodyPx: 13.0,
    bodyLh: 1.48,
    metaPx: 11.3,
    sloganPx: 16.2,
    bodyPyPx: 11,
    secGapPx: 15,
    subGapPx: 8,
    cardPadPx: 9,
    rowPyPx: 8,
    tbmCheckColClass: 'w-40',
  },
  6: {
    tier: 6,
    name: 'xl-comfort',
    h2Px: 15.6,
    overviewPx: 15.0,
    overviewLh: 1.5,
    bodyPx: 13.3,
    bodyLh: 1.5,
    metaPx: 11.6,
    sloganPx: 16.6,
    bodyPyPx: 11,
    secGapPx: 16,
    subGapPx: 9,
    cardPadPx: 10,
    rowPyPx: 9,
    tbmCheckColClass: 'w-44',
  },
  7: {
    tier: 7,
    name: 'xlarge',
    h2Px: 16.0,
    overviewPx: 15.0,
    overviewLh: 1.52,
    bodyPx: 13.6,
    bodyLh: 1.52,
    metaPx: 11.8,
    sloganPx: 17.0,
    bodyPyPx: 12,
    secGapPx: 16,
    subGapPx: 9,
    cardPadPx: 10,
    rowPyPx: 10,
    tbmCheckColClass: 'w-44',
  },
  8: {
    tier: 8,
    name: 'poster',
    h2Px: 16.4,
    overviewPx: 15.0,
    overviewLh: 1.52,
    bodyPx: 13.8,
    bodyLh: 1.52,
    metaPx: 12.0,
    sloganPx: 17.4,
    bodyPyPx: 12,
    secGapPx: 18,
    subGapPx: 10,
    cardPadPx: 11,
    rowPyPx: 10,
    tbmCheckColClass: 'w-44',
  },
};

export function resolveEffectiveTierSpec(tier: OpsScaleTier, padBoost: OpsPadBoost): OpsTierSpec {
  const base = OPS_TIER_SPECS[tier];
  if (padBoost === 0) return base;
  return {
    ...base,
    bodyPyPx: base.bodyPyPx + Math.round(padBoost * 0.5),
    secGapPx: base.secGapPx + padBoost,
    subGapPx: base.subGapPx + Math.round(padBoost * 0.5),
    cardPadPx: base.cardPadPx + Math.round(padBoost * 0.65),
    rowPyPx: base.rowPyPx + Math.round(padBoost * 0.75),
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
export function weightedKoreanLen(text: string): number {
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

function estimateWrappedLinesFromUnits(
  units: number,
  boxWidthPx: number,
  fontPx: number,
  trackingEm = -0.02
): number {
  if (units <= 0) return 1;
  // Width-aware keep-all efficiency calibrated against 540 real KOSHA cases (Noto Sans KR & Malgun Gothic)
  const keepAllEff = boxWidthPx >= 440 ? 0.97 : boxWidthPx >= 260 ? 0.945 : 0.91;
  const charPitchFactor = Math.max(0.83, 0.915 + trackingEm * 0.85);
  const unitsPerLine = Math.max(5.5, (boxWidthPx * keepAllEff) / (fontPx * charPitchFactor));
  return Math.max(1, Math.ceil(units / unitsPerLine));
}

function estimateWrappedLines(
  text: string,
  boxWidthPx: number,
  fontPx: number,
  trackingEm = -0.02
): number {
  return estimateWrappedLinesFromUnits(
    weightedKoreanLen(text.trim()),
    boxWidthPx,
    fontPx,
    trackingEm
  );
}

function computeSmartTrackingNumFromUnits(
  units: number,
  boxWidthPx: number,
  fontPx: number,
  maxTightEm = -0.048
): number {
  if (units <= 0 || boxWidthPx <= 0 || fontPx <= 0) return -0.02;

  const keepAllEff = boxWidthPx >= 440 ? 0.96 : boxWidthPx >= 260 ? 0.935 : 0.89;
  const baseCap = Math.max(5.5, (boxWidthPx * keepAllEff) / (fontPx * 0.905));
  const baseLines = Math.ceil(units / baseCap);
  if (baseLines <= 1) return -0.02;

  const remRatio = (units - (baseLines - 1) * baseCap) / baseCap;
  if (remRatio <= 0.24) {
    const tightPitch = Math.max(0.83, 0.915 + maxTightEm * 0.9);
    const tightCap = Math.max(5.5, (boxWidthPx * (keepAllEff + 0.02)) / (fontPx * tightPitch));
    if (Math.ceil(units / tightCap) < baseLines) {
      return maxTightEm;
    }
    return Math.max(maxTightEm, -0.04);
  }
  return -0.02;
}

/**
 * Pure deterministic smart Korean letter-spacing calculator.
 * Gently tightens tracking (up to `maxTightEm`) when a tiny 2~4 char orphan tail spills onto
 * a new line, keeping `word-break: keep-all` crisp without breaking mid-word.
 */
export function computeSmartTrackingEm(
  text: string,
  boxWidthPx: number,
  fontPx: number,
  maxTightEm = -0.048
): string {
  const units = weightedKoreanLen((text || '').trim());
  const val = computeSmartTrackingNumFromUnits(units, boxWidthPx, fontPx, maxTightEm);
  return `${val}em`;
}

export interface StageCardTypo {
  fontPx: number;
  lineHeight: number;
  letterSpacing: string;
  badgePx: number;
  padY: number;
  padX: number;
}

/**
 * Pure per-card typography resolver for the 4-stage mechanism cards.
 * Adapts font size to each stage's text length while strictly enforcing `<= 15.0px`.
 */
export function resolveStageCardTypo(
  diagLevel: OpsDiagLevel,
  detail: string,
  cardInnerTextWidthPx = 164
): StageCardTypo {
  const spec = DIAG_LEVEL_SPECS[diagLevel];
  const units = weightedKoreanLen((detail || '').trim());
  const rawFont =
    units <= 32
      ? spec.fonts[0]
      : units <= 55
        ? spec.fonts[1]
        : units <= 85
          ? spec.fonts[2]
          : spec.fonts[3];
  const fontPx = Math.min(OPS_MAX_STAGE_FONT_PX, rawFont);
  const trackingVal = computeSmartTrackingNumFromUnits(units, cardInnerTextWidthPx, fontPx, -0.045);
  return {
    fontPx,
    lineHeight: spec.lineHeight,
    letterSpacing: `${trackingVal}em`,
    badgePx: spec.badgePx,
    padY: spec.padY,
    padX: spec.padX,
  };
}

export interface FittedTextTypo {
  fontPx: number;
  letterSpacing: string;
  estimatedLines: number;
}

function computeMeasureCardMetricsFromUnits(
  units: number,
  baseFontPx: number,
  isSingleCol = false
): { fontPx: number; trackingVal: number; estimatedLines: number } {
  const boxWidthPx = isSingleCol ? 694 : 319;
  if (units <= 0) {
    return { fontPx: baseFontPx, trackingVal: -0.02, estimatedLines: 1 };
  }

  const baseCap = (boxWidthPx * 0.945) / (baseFontPx * 0.905);
  if (units <= baseCap) {
    return { fontPx: baseFontPx, trackingVal: -0.02, estimatedLines: 1 };
  }

  // Near-1-line orphan pull zone (up to ~26% over base single-line capacity)
  if (units <= baseCap * 1.26) {
    const tightCap = (boxWidthPx * 0.955) / (baseFontPx * 0.87);
    if (units <= tightCap) {
      return { fontPx: baseFontPx, trackingVal: -0.052, estimatedLines: 1 };
    }
    const minNudgedFont = Math.max(10.8, Number((baseFontPx - 1.1).toFixed(1)));
    const nudgedCap = (boxWidthPx * 0.955) / (minNudgedFont * 0.865);
    if (units <= nudgedCap) {
      const exactFont = Math.max(
        minNudgedFont,
        Math.min(baseFontPx, Number(((boxWidthPx * 0.94) / (units * 0.875)).toFixed(1)))
      );
      return { fontPx: exactFont, trackingVal: -0.055, estimatedLines: 1 };
    }
  }

  // Tiny 2->3 line orphan pull zone (e.g. a lone 2~4 char tail like `조치` on line 3)
  const baseLines = Math.ceil(units / baseCap);
  if (baseLines === 3) {
    const remRatio = (units - 2 * baseCap) / baseCap;
    if (remRatio <= 0.22) {
      const minNudged = Math.max(10.8, Number((baseFontPx - 0.8).toFixed(1)));
      const nudgedCap2 = ((boxWidthPx * 0.94) / (minNudged * 0.87)) * 2;
      if (units <= nudgedCap2) {
        const exactFont = Math.max(
          minNudged,
          Math.min(baseFontPx, Number(((boxWidthPx * 0.935 * 2) / (units * 0.88)).toFixed(1)))
        );
        return { fontPx: exactFont, trackingVal: -0.054, estimatedLines: 2 };
      }
    }
  }

  const trackingVal = computeSmartTrackingNumFromUnits(units, boxWidthPx, baseFontPx, -0.05);
  return {
    fontPx: baseFontPx,
    trackingVal,
    estimatedLines: estimateWrappedLinesFromUnits(units, boxWidthPx, baseFontPx, trackingVal),
  };
}

/**
 * Pure deterministic typography fitter for 2-col (or 1-col) preventive measure cards.
 * Uses the full reclaimed card width (hover actions floated `absolute`) and pulls near-1-line
 * or tiny 2->3 line orphan wraps (e.g. `착용`, `관리감독`, `조치`) cleanly onto the previous line.
 */
export function computeMeasureCardTypo(
  text: string,
  baseFontPx: number,
  isSingleCol = false
): FittedTextTypo {
  const units = weightedKoreanLen((text || '').trim());
  const m = computeMeasureCardMetricsFromUnits(units, baseFontPx, isSingleCol);
  return {
    fontPx: m.fontPx,
    letterSpacing: `${m.trackingVal}em`,
    estimatedLines: m.estimatedLines,
  };
}

function computeWrongPracticeMetricsFromUnits(
  units: number,
  baseFontPx: number
): { fontPx: number; trackingVal: number; estimatedLines: number } {
  const boxWidthPx = 294;
  if (units <= 0) {
    return { fontPx: baseFontPx, trackingVal: -0.02, estimatedLines: 1 };
  }

  const baseCap = (boxWidthPx * 0.95) / (baseFontPx * 0.915);
  if (units <= baseCap) {
    return { fontPx: baseFontPx, trackingVal: -0.025, estimatedLines: 1 };
  }

  if (units <= baseCap * 1.34) {
    const tightCap = (boxWidthPx * 0.955) / (baseFontPx * 0.87);
    if (units <= tightCap) {
      return { fontPx: baseFontPx, trackingVal: -0.052, estimatedLines: 1 };
    }
    const minNudgedFont = Math.max(9.0, Number((baseFontPx - 1.4).toFixed(1)));
    const nudgedCap = (boxWidthPx * 0.955) / (minNudgedFont * 0.865);
    if (units <= nudgedCap) {
      const exactFont = Math.max(
        minNudgedFont,
        Math.min(baseFontPx, Number(((boxWidthPx * 0.935) / (units * 0.885)).toFixed(1)))
      );
      return { fontPx: exactFont, trackingVal: -0.056, estimatedLines: 1 };
    }
  }

  const trackingVal = computeSmartTrackingNumFromUnits(units, boxWidthPx, baseFontPx, -0.052);
  return {
    fontPx: baseFontPx,
    trackingVal,
    estimatedLines: estimateWrappedLinesFromUnits(units, boxWidthPx, baseFontPx, trackingVal),
  };
}

/**
 * Pure deterministic typography fitter for the right-column `X 관행:` row (50:50 layout).
 * Tightens tracking and gently nudges font size when it pulls the practice onto 1 crisp line.
 */
export function computeWrongPracticeTypo(text: string, baseFontPx: number): FittedTextTypo {
  const units = weightedKoreanLen((text || '').trim());
  const m = computeWrongPracticeMetricsFromUnits(units, baseFontPx);
  return {
    fontPx: m.fontPx,
    letterSpacing: `${m.trackingVal}em`,
    estimatedLines: m.estimatedLines,
  };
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

interface PrecomputedFitUnits {
  titleUnits: number;
  sloganUnits: number;
  ovUnits: number;
  timelineUnits: number[];
  compactCauseUnits: number;
  measureUnits: number[];
  measureHasText: boolean[];
  oxWrongUnits: number[];
  oxRightUnits: number[];
  kytQuestionUnits: number;
  rootTop2Units: number[];
  hasWrongPractice: boolean;
  wrongUnits: number;
  sitUnits: number;
  facUnits: number;
  directUnits: number[];
  crossUnits: number;
  tbmUnits: number[];
}

function precomputeFitUnits(input: DeterministicOpsFitInput): PrecomputedFitUnits {
  const isOxCompare = input.perspectiveMode === 'ox_compare';
  const isKytQuiz = input.perspectiveMode === 'kyt_quiz';

  const timelineUnits = new Array<number>(input.timelineDetails.length);
  for (let i = 0; i < input.timelineDetails.length; i++) {
    timelineUnits[i] = weightedKoreanLen((input.timelineDetails[i] || '').trim());
  }

  const measureCount = input.measures.length;
  const measureUnits = new Array<number>(measureCount);
  const measureHasText = new Array<boolean>(measureCount);
  for (let i = 0; i < measureCount; i++) {
    const raw = input.measures[i] ?? '';
    measureHasText[i] = Boolean(raw);
    measureUnits[i] = raw ? weightedKoreanLen(raw.trim()) : 0;
  }

  let compactCauseUnits = 0;
  const oxWrongUnits: number[] = [];
  const oxRightUnits: number[] = [];
  let kytQuestionUnits = 0;
  const rootTop2Units: number[] = [];
  const directUnits: number[] = [];
  let sitUnits = 0;
  let facUnits = 0;
  let wrongUnits = 0;
  const hasWrongPractice = Boolean(input.wrongPractice);

  if (isOxCompare || isKytQuiz) {
    const compactCauseText = input.isSif
      ? `${input.situation ?? ''} · ${input.hazardFactor ?? ''}`
      : input.directCauses.join(' · ');
    compactCauseUnits = weightedKoreanLen(compactCauseText.trim());
    if (isOxCompare) {
      for (let i = 0; i < input.oxComparison.length; i++) {
        oxWrongUnits.push(weightedKoreanLen((input.oxComparison[i].wrong || '').trim()));
        oxRightUnits.push(weightedKoreanLen((input.oxComparison[i].right || '').trim()));
      }
    } else {
      kytQuestionUnits = weightedKoreanLen(
        `Q. "${input.title}" 유사 작업 시작 전, 반드시 점검해야 할 핵심 안전조치 ${measureCount}가지는?`.trim()
      );
    }
  } else {
    const rcLen = Math.min(2, input.rootCauses.length);
    for (let i = 0; i < rcLen; i++) {
      rootTop2Units.push(weightedKoreanLen((input.rootCauses[i] || '').trim()));
    }
    if (hasWrongPractice) {
      wrongUnits = weightedKoreanLen(input.wrongPractice.trim());
    }
    if (input.isSif) {
      sitUnits = weightedKoreanLen((input.situation ?? '').trim());
      facUnits = weightedKoreanLen((input.hazardFactor ?? '').trim());
    } else {
      for (let i = 0; i < input.directCauses.length; i++) {
        directUnits.push(weightedKoreanLen((input.directCauses[i] || '').trim()));
      }
    }
  }

  const tbmUnits = new Array<number>(input.tbmItems.length);
  for (let i = 0; i < input.tbmItems.length; i++) {
    tbmUnits[i] = weightedKoreanLen((input.tbmItems[i] || '').trim());
  }

  return {
    titleUnits: weightedKoreanLen((input.title || '').trim()),
    sloganUnits: weightedKoreanLen((input.sloganText || '').trim()),
    ovUnits: weightedKoreanLen((input.overviewText || '').trim()),
    timelineUnits,
    compactCauseUnits,
    measureUnits,
    measureHasText,
    oxWrongUnits,
    oxRightUnits,
    kytQuestionUnits,
    rootTop2Units,
    hasWrongPractice,
    wrongUnits,
    sitUnits,
    facUnits,
    directUnits,
    crossUnits: input.hasCrossProcess ? weightedKoreanLen((input.crossSummaryText || '').trim()) : 0,
    tbmUnits,
  };
}

function estimateOpsRequiredAndAvailHeight(
  input: DeterministicOpsFitInput,
  units: PrecomputedFitUnits,
  tier: OpsScaleTier,
  padBoost: OpsPadBoost,
  diagLevel: OpsDiagLevel
): { requiredH: number; innerH: number } {
  const spec = resolveEffectiveTierSpec(tier, padBoost);
  const visualTier: 0 | 1 | 2 | 3 | 4 =
    tier === 0 ? 0 : tier <= 2 ? 1 : tier <= 4 ? 2 : tier <= 6 ? 3 : 4;
  const ultraDense = tier === 0;
  const spacious = tier >= 5;

  const isOxCompare = input.perspectiveMode === 'ox_compare';
  const isKytQuiz = input.perspectiveMode === 'kyt_quiz';

  // 1. Header + Ribbons (measured: 92px 1-line title, 114px 2-line title)
  const titleFont = ultraDense ? 15.5 : 17;
  const titleLines = estimateWrappedLinesFromUnits(units.titleUnits, 455, titleFont);
  const headerBaseH = 8 + (ultraDense ? 18 : 22) + Math.max(60, 22 + titleLines * titleFont * 1.32);
  const metaExtraH = input.hasExtraSiteMetaWrap ? 14 : 0;
  const seasonH = input.hasSeasonRibbon ? (input.hasSeasonTrans ? 50 : 34) : 0;
  const simH = input.hasSimilarityRibbon ? 28 : 0;
  const headerH = headerBaseH + metaExtraH + seasonH + simH;

  // 2. Footer (Disclaimer + Slogan + Optional Signature Table + Source Footer)
  const disclaimerH = input.hasDisclaimer ? 34 : 0;
  const sloganLines = estimateWrappedLinesFromUnits(units.sloganUnits, 468, spec.sloganPx * 1.04);
  const sloganH =
    (input.showTbmSignTable ? 54 : spacious ? 66 : 60) +
    Math.max(0, sloganLines - 1) * Math.ceil(spec.sloganPx * 1.35) +
    (input.hasBilingualSlogan ? 18 : 0);
  const signH = input.showTbmSignTable ? (input.tbmSignSlots === 4 ? 68 : 96) : 0;
  const footerBarH = 29;
  const footerH = disclaimerH + sloganH + signH + footerBarH;

  const availBodyH = Math.max(400, 1121 - headerH - footerH);
  const innerH = Math.max(300, availBodyH - spec.bodyPyPx * 2);

  const secHeadingH = Math.ceil(spec.h2Px * 1.28) + 7;

  // 3. Section 01: Overview (strict max 15.0px) + 4-stage Mechanism Diagram (strict max 14.0px)
  const rawOvFontPx =
    input.overviewTierMode === 'normal'
      ? spec.overviewPx
      : input.overviewTierMode === 'medium'
        ? Math.max(11.4, Number((spec.overviewPx * 0.92).toFixed(1)))
        : Math.max(11.0, Number((spec.overviewPx * 0.85).toFixed(1)));
  const ovFontPx = Math.min(OPS_MAX_OVERVIEW_PX, rawOvFontPx);
  const ovTracking = computeSmartTrackingNumFromUnits(units.ovUnits, 658, ovFontPx, -0.04);
  const ovLines = estimateWrappedLinesFromUnits(units.ovUnits, 658, ovFontPx, ovTracking);
  const ovCardPadY = ultraDense ? 6 : visualTier >= 3 ? 9 : 8;
  const ovBoxH =
    Math.ceil(ovLines * ovFontPx * spec.overviewLh) +
    ovCardPadY * 2 +
    3 +
    (input.hasOverviewExpandToggle ? 20 : 0);

  // Per-card tallest height across all 4 mechanism stages (symmetrical compact padding 7px 8px)
  const diagSpec = DIAG_LEVEL_SPECS[diagLevel];
  const diagBadgeRowH = Math.ceil(diagSpec.badgePx * 1.35) + 9;
  let diagramH = 62;
  for (let i = 0; i < units.timelineUnits.length; i++) {
    const du = units.timelineUnits[i];
    const rawFont =
      du <= 32
        ? diagSpec.fonts[0]
        : du <= 55
          ? diagSpec.fonts[1]
          : du <= 85
            ? diagSpec.fonts[2]
            : diagSpec.fonts[3];
    const fontPx = Math.min(OPS_MAX_STAGE_FONT_PX, rawFont);
    const trackingVal = computeSmartTrackingNumFromUnits(du, 162, fontPx, -0.045);
    const lines = estimateWrappedLinesFromUnits(du, 162, fontPx, trackingVal);
    const cardH = Math.ceil(lines * fontPx * diagSpec.lineHeight) + diagBadgeRowH + diagSpec.padY * 2 + 4;
    if (cardH > diagramH) diagramH = cardH;
  }
  const sec1H = secHeadingH + spec.subGapPx + ovBoxH + spec.subGapPx + diagramH;

  // 4. Section 02: Analysis + Measures
  const measureCount = units.measureUnits.length;
  const isSingleMeasureCol = measureCount === 1;
  const measurePad = measureCount > 4 ? Math.max(6, spec.cardPadPx - 2) : spec.cardPadPx;
  const measureFont =
    measureCount > 4 ? Math.max(9.8, Number((spec.bodyPx * 0.94).toFixed(1))) : spec.bodyPx;
  const measureGridGap = Math.max(6, Math.round(spec.subGapPx * 0.85));
  const minMeasureLineH = Math.ceil(measureFont * spec.bodyLh);
  const transExtra = input.hasBilingualMeasures ? 24 : 0;
  let measuresGridH = 0;
  for (let i = 0; i < measureCount; i += 2) {
    const leftTypo = computeMeasureCardMetricsFromUnits(
      units.measureUnits[i],
      measureFont,
      isSingleMeasureCol
    );
    const hasRight = i + 1 < measureCount && units.measureHasText[i + 1];
    const rightTypo = hasRight
      ? computeMeasureCardMetricsFromUnits(units.measureUnits[i + 1], measureFont, false)
      : null;
    const rowTextH = Math.max(
      Math.ceil(leftTypo.estimatedLines * leftTypo.fontPx * spec.bodyLh),
      rightTypo ? Math.ceil(rightTypo.estimatedLines * rightTypo.fontPx * spec.bodyLh) : 0,
      minMeasureLineH
    );
    const rowH = rowTextH + measurePad * 2 + 3 + transExtra;
    measuresGridH += rowH + (i > 0 ? measureGridGap : 0);
  }
  const measuresLabelH = 21;
  const fallbackRulesH = input.hasFallbackCoreRules ? 56 : 0;

  let sec2BodyH = 0;
  if (isOxCompare || isKytQuiz) {
    const compactCauseFont = Math.max(9.6, Number((spec.bodyPx * 0.92).toFixed(1)));
    const compactCausePadY = Math.max(6, Math.round(spec.cardPadPx * 0.8));
    const compactCauseH =
      Math.ceil(
        estimateWrappedLinesFromUnits(units.compactCauseUnits, 628, compactCauseFont) *
          compactCauseFont *
          spec.bodyLh
      ) +
      compactCausePadY * 2 +
      3;

    if (isOxCompare) {
      const oxFont = Math.max(9.8, Number((spec.bodyPx * 0.94).toFixed(1)));
      const oxPadY = Math.max(6, Math.round(spec.cardPadPx * 0.78));
      let oxRowH = 0;
      for (let i = 0; i < units.oxWrongUnits.length; i++) {
        const wLines = estimateWrappedLinesFromUnits(units.oxWrongUnits[i], 316, oxFont);
        const rLines = estimateWrappedLinesFromUnits(units.oxRightUnits[i], 316, oxFont);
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
    } else {
      const kytPad = Math.max(8, spec.cardPadPx + 2);
      const qFont = Math.min(14.5, spec.bodyPx + 0.6);
      const qLines = estimateWrappedLinesFromUnits(units.kytQuestionUnits, 676, qFont);
      const qH = Math.ceil(qLines * qFont * 1.38);
      const kytNarrowWrapPad = input.showKytAnswers ? (measureCount >= 5 ? 44 : 24) : 0;
      const kytInnerH = input.showKytAnswers
        ? measuresGridH + kytNarrowWrapPad
        : Math.ceil(Math.min(6, measureCount) / 2) * (Math.max(10, spec.cardPadPx + 6) * 2 + 20) +
          Math.max(0, Math.ceil(Math.min(6, measureCount) / 2) - 1) * measureGridGap;
      const kytBoxH = kytPad * 2 + 28 + qH + Math.max(6, spec.subGapPx) * 2 + kytInnerH + 14;
      sec2BodyH = compactCauseH + spec.subGapPx + kytBoxH + fallbackRulesH;
    }
  } else {
    // 'reconstruction': Symmetrical 50:50 2-column analysis aligned with 2-col measures below
    const causeCardPad = Math.max(8, spec.cardPadPx);
    const causeFont = Math.max(10.0, Number((spec.bodyPx * 0.96).toFixed(1)));
    const headerRowH = 20;

    // Right 50% col (~345px inner, ~331px after bullet)
    let rootItemsH = 0;
    for (let i = 0; i < units.rootTop2Units.length; i++) {
      rootItemsH +=
        Math.ceil(estimateWrappedLinesFromUnits(units.rootTop2Units[i], 326, causeFont) * causeFont * spec.bodyLh) +
        6;
    }
    const wrongBaseFont = Math.max(9.6, Number((spec.metaPx - 0.1).toFixed(1)));
    const wrongTypo =
      !ultraDense && units.hasWrongPractice
        ? computeWrongPracticeMetricsFromUnits(units.wrongUnits, wrongBaseFont)
        : null;
    const wrongH = wrongTypo
      ? Math.ceil(wrongTypo.estimatedLines * wrongTypo.fontPx * 1.36) + 16
      : 0;
    const rightColH = headerRowH + rootItemsH + wrongH + causeCardPad * 2 + 6;

    // Left 50% col (~345px inner; SIF omits process metadata line)
    let leftColH: number;
    if (input.isSif) {
      const sitLines = estimateWrappedLinesFromUnits(units.sitUnits, 342, causeFont);
      const facLines = estimateWrappedLinesFromUnits(units.facUnits, 342, causeFont);
      const subLabelH = 16;
      leftColH =
        headerRowH +
        subLabelH +
        Math.ceil(sitLines * causeFont * spec.bodyLh) +
        14 +
        subLabelH +
        Math.ceil(facLines * causeFont * spec.bodyLh) +
        causeCardPad * 2 +
        6;
    } else {
      let directH = 0;
      for (let i = 0; i < units.directUnits.length; i++) {
        directH +=
          Math.ceil(estimateWrappedLinesFromUnits(units.directUnits[i], 316, causeFont) * causeFont * spec.bodyLh) +
          6;
      }
      leftColH = headerRowH + directH + causeCardPad * 2 + 6;
    }
    const reconTopH = Math.max(104, leftColH, rightColH);
    sec2BodyH =
      reconTopH + spec.subGapPx + measuresLabelH + 6 + measuresGridH + fallbackRulesH;
  }
  const sec2H = secHeadingH + spec.subGapPx + sec2BodyH;

  // 5. Section 03: Cross-Process (optional)
  let sec3H = 0;
  if (input.hasCrossProcess) {
    const crossFont = Math.max(9.8, Number((spec.bodyPx * 0.92).toFixed(1)));
    const crossPadY = Math.max(6, Math.round(spec.cardPadPx * 0.85));
    const crossLines = estimateWrappedLinesFromUnits(units.crossUnits, 448, crossFont);
    const crossCardH = Math.max(
      68,
      Math.ceil(crossLines * crossFont * spec.bodyLh) + crossPadY * 2 + 28
    );
    sec3H = secHeadingH + Math.max(5, Math.round(spec.subGapPx * 0.72)) + crossCardH;
  }

  // 6. Section 04: 5-Minute TBM Checklist (Universal accented header + inspector confirmation bar)
  const showCompactTop3 =
    tier === 0 &&
    (input.hasCrossProcess || input.showTbmSignTable) &&
    !input.isTbmEdited &&
    units.tbmUnits.length > 3;
  const visibleTbmLen = showCompactTop3 ? 3 : units.tbmUnits.length;
  const isManyRows = visibleTbmLen >= 6;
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
  const checkColWidth = tier >= 6 ? 176 : tier >= 4 ? 160 : 144;
  // Reclaimed full TBM text width (hover edit/delete floated absolute)
  const tbmTextColW = Math.max(410, 746 - 44 - checkColWidth - 16);
  const tbmTransH = input.hasBilingualTbm ? 18 : 0;
  let tbmRowsH = 0;
  for (let i = 0; i < visibleTbmLen; i++) {
    const tu = units.tbmUnits[i];
    const tracking = computeSmartTrackingNumFromUnits(tu, tbmTextColW, tbmFont, -0.048);
    const lines = estimateWrappedLinesFromUnits(tu, tbmTextColW, tbmFont, tracking);
    tbmRowsH += Math.ceil(lines * tbmFont * spec.bodyLh) + tbmRowPy * 2 + 2 + tbmTransH;
  }
  const inspectorBarH = visualTier >= 3 ? 37 : 31;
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
 * Pure, 100% deterministic OPS A4 fit solver (< 0.01ms, zero DOM feedback loops).
 * Precomputes all text widths ONCE and uses monotone binary search over `tier ∈ [0..8]`
 * and `diagLevel ∈ [base..5]`:
 * 1. Picks the highest font tier (`T8 -> T0`) that preserves >= 46px safety cushion.
 * 2. Independently upgrades the 4-stage mechanism card typography (`diagLevel 0..5`, strict max 14.0px)
 *    while keeping >= 42px safety cushion.
 * 3. Absorbs excess vertical void gently into `padBoost` (`0..6px`).
 */
export function computeDeterministicOpsFit(input: DeterministicOpsFitInput): OpsFitState {
  const SAFETY_CUSHION_PX = 46;
  const units = precomputeFitUnits(input);

  const baselineDiagForTier = (tier: OpsScaleTier): OpsDiagLevel =>
    tier === 0 ? 0 : tier <= 2 ? 1 : tier <= 4 ? 2 : 3;

  // Monotone binary search over tier ∈ [0..OPS_MAX_TIER] (<= 4 probes instead of 9)
  let chosenTier: OpsScaleTier = 0;
  let chosenDiag: OpsDiagLevel = 0;
  let baseFreePx = 0;

  let lo = 0;
  let hi: number = OPS_MAX_TIER;
  while (lo <= hi) {
    const mid = ((lo + hi) >> 1) as OpsScaleTier;
    const bDiag = baselineDiagForTier(mid);
    const { requiredH, innerH } = estimateOpsRequiredAndAvailHeight(input, units, mid, 0, bDiag);
    if (requiredH <= innerH - SAFETY_CUSHION_PX) {
      chosenTier = mid;
      chosenDiag = bDiag;
      baseFreePx = Math.max(0, Math.round(innerH - requiredH));
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }

  // Monotone binary search over diagLevel ∈ [chosenDiag..5] (<= 3 probes instead of 6)
  let dLo: number = chosenDiag;
  let dHi = 5;
  while (dLo <= dHi) {
    const dMid = ((dLo + dHi) >> 1) as OpsDiagLevel;
    const { requiredH, innerH } = estimateOpsRequiredAndAvailHeight(
      input,
      units,
      chosenTier,
      0,
      dMid
    );
    if (requiredH <= innerH - 42) {
      chosenDiag = dMid;
      baseFreePx = Math.max(0, Math.round(innerH - requiredH));
      dLo = dMid + 1;
    } else {
      dHi = dMid - 1;
    }
  }

  let chosenPad: OpsPadBoost = 0;
  let finalFreePx = baseFreePx;
  if (baseFreePx > 84) {
    const padCandidates: OpsPadBoost[] = [6, 4, 2];
    for (let i = 0; i < padCandidates.length; i++) {
      const p = padCandidates[i];
      const { requiredH, innerH } = estimateOpsRequiredAndAvailHeight(
        input,
        units,
        chosenTier,
        p,
        chosenDiag
      );
      if (requiredH <= innerH - 44) {
        chosenPad = p;
        finalFreePx = Math.max(0, Math.round(innerH - requiredH));
        break;
      }
    }
  }

  return {
    tier: chosenTier,
    padBoost: chosenPad,
    diagLevel: chosenDiag,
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
  const availH = 1121 - 92 - 34 - 36 - (input.hasConflictNotice ? 38 : 0);
  const activeSections =
    (input.showLaws ? 1 : 0) + (input.showGuides ? 1 : 0) + (input.showMediaQr ? 1 : 0);

  for (let t = APPENDIX_MAX_TIER; t >= 0; t--) {
    const tier = t as AppendixScaleTier;
    const sp = APPENDIX_TIER_SPECS[tier];
    let totalH = Math.max(0, activeSections - 1) * sp.secGapPx;

    if (input.showLaws && input.lawTexts.length > 0) {
      let lawsH = Math.ceil(sp.h3Px * 1.4) + 12 + sp.subGapPx;
      for (let i = 0; i < input.lawTexts.length; i++) {
        const raw = input.lawTexts[i];
        const paragraphs = raw.split('\n').filter(Boolean);
        let lines = 0;
        for (const p of paragraphs) {
          lines += estimateWrappedLines(p, 650, sp.lawBodyPx);
        }
        lawsH +=
          Math.ceil(lines * sp.lawBodyPx * sp.lawBodyLh) +
          sp.cardPadPx * 2 +
          Math.ceil(sp.lawTitlePx * 1.6) +
          16 +
          (i > 0 ? sp.subGapPx : 0);
      }
      totalH += lawsH;
    }

    if (input.showGuides) {
      const guidesH =
        Math.ceil(sp.h3Px * 1.4) +
        12 +
        sp.subGapPx +
        Math.max(1, input.guideCount) * (Math.ceil(sp.guideTitlePx * 2.35) + sp.cardPadPx * 1.4 + 12) +
        Math.max(0, input.guideCount - 1) * sp.subGapPx;
      totalH += guidesH;
    }

    if (input.showMediaQr) {
      const qrH =
        Math.ceil(sp.h3Px * 1.4) +
        12 +
        sp.subGapPx +
        (input.qrCount > 0 ? sp.qrPx + Math.ceil(sp.qrTitlePx * 4.0) + sp.cardPadPx * 2 + 26 : 48);
      totalH += qrH;
    }

    if (totalH <= availH - 48) {
      return tier;
    }
  }
  return 0;
}
