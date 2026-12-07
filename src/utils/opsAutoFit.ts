import type React from 'react';

/**
 * 9-step fine-grained measured Auto-Fit scale for the A4 OPS sheet (794×1123px).
 * Eliminates multi-line wrap cliffs and scales short cases all the way up to bold poster-grade
 * typography (T7–T8: 14.8–15.5px body, 17.0–17.8px overview) with 0px A4 clipping, followed by
 * `padBoost` (0..10px) to absorb remaining voids into card breathing room and pen-friendly TBM rows.
 */
export type OpsScaleTier = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
export type OpsPadBoost = 0 | 2 | 4 | 6 | 8 | 10;

export interface OpsFitState {
  tier: OpsScaleTier;
  padBoost: OpsPadBoost;
  /** Residual vertical free space (unscaled px) after tier + padBoost convergence */
  freePx?: number;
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
export const OPS_MAX_PAD_BOOST: OpsPadBoost = 10;

export const OPS_TIER_SPECS: Record<OpsScaleTier, OpsTierSpec> = {
  0: {
    tier: 0,
    name: 'compact',
    h2Px: 12.5,
    overviewPx: 11.8,
    overviewLh: 1.34,
    bodyPx: 10.4,
    bodyLh: 1.36,
    metaPx: 9.3,
    sloganPx: 13.2,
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
    h2Px: 13.2,
    overviewPx: 12.6,
    overviewLh: 1.38,
    bodyPx: 11.0,
    bodyLh: 1.4,
    metaPx: 9.8,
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
    h2Px: 13.8,
    overviewPx: 13.4,
    overviewLh: 1.42,
    bodyPx: 11.6,
    bodyLh: 1.43,
    metaPx: 10.3,
    sloganPx: 14.6,
    bodyPyPx: 12,
    secGapPx: 12,
    subGapPx: 7,
    cardPadPx: 8,
    rowPyPx: 6,
    tbmCheckColClass: 'w-36',
  },
  3: {
    tier: 3,
    name: 'comfort',
    h2Px: 14.4,
    overviewPx: 14.2,
    overviewLh: 1.46,
    bodyPx: 12.3,
    bodyLh: 1.46,
    metaPx: 10.8,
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
    h2Px: 15.0,
    overviewPx: 14.9,
    overviewLh: 1.48,
    bodyPx: 12.9,
    bodyLh: 1.48,
    metaPx: 11.3,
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
    h2Px: 15.6,
    overviewPx: 15.6,
    overviewLh: 1.5,
    bodyPx: 13.5,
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
    h2Px: 16.2,
    overviewPx: 16.3,
    overviewLh: 1.52,
    bodyPx: 14.1,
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
    h2Px: 16.8,
    overviewPx: 17.0,
    overviewLh: 1.54,
    bodyPx: 14.8,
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
    overviewLh: 1.56,
    bodyPx: 15.5,
    bodyLh: 1.56,
    metaPx: 13.0,
    sloganPx: 18.2,
    bodyPyPx: 20,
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
 * Pure unscaled layout-geometry overflow & free-space measurement for fixed-height A4 flex documents.
 *
 * CRITICAL ENGINEERING INVARIANT:
 * Never relies on `scrollHeight > clientHeight` (+1/2px) because Windows DirectWrite font metrics
 * (`Noto Sans KR` / `Malgun Gothic` / `Segoe UI Symbol` WinAscent+WinDescent > line-height) and
 * `border-collapse` tables routinely inflate `scrollHeight` by 1–4px even when 350px of free vertical
 * space remains, which previously caused false-positive collapse all the way down to Tier 0.
 *
 * Because every `<section>` and inner card/table inside `bodyEl` carries `shrink-0` and `height: auto`,
 * summing `child.offsetHeight` + base gaps + base padding vs exact available height
 * (`sheetEl.clientHeight - headerEl.offsetHeight - footerEl.offsetHeight`) is 100% deterministic
 * across every OS, DPI scaling (100%–175%), browser zoom, and `ScaledDocumentFrame` CSS transform.
 */
export interface FlexBodyMeasureResult {
  overflows: boolean;
  freePx: number;
  contentH: number;
  innerH: number;
}

export function measureDocumentFlexFit(params: {
  sheetEl?: HTMLElement | null;
  headerEl?: HTMLElement | null;
  bodyEl: HTMLElement;
  footerEl?: HTMLElement | null;
  baseGapPx?: number;
  basePadYPx?: number;
  safetyMarginPx?: number;
}): FlexBodyMeasureResult {
  const { sheetEl, headerEl, bodyEl, footerEl, safetyMarginPx = 2 } = params;
  const cs = window.getComputedStyle(bodyEl);
  const padTop = params.basePadYPx ?? (parseFloat(cs.paddingTop) || 0);
  const padBot = params.basePadYPx ?? (parseFloat(cs.paddingBottom) || 0);
  const rowGap = params.baseGapPx ?? (parseFloat(cs.rowGap) || 0);

  const availBodyH =
    sheetEl && headerEl && footerEl && sheetEl.clientHeight > 0
      ? Math.max(0, sheetEl.clientHeight - headerEl.offsetHeight - footerEl.offsetHeight)
      : bodyEl.clientHeight;
  const innerH = Math.max(0, availBodyH - padTop - padBot);

  const children = Array.from(bodyEl.children) as HTMLElement[];
  let sumChildH = 0;
  for (let i = 0; i < children.length; i++) {
    sumChildH += children[i].offsetHeight;
  }
  const minGaps = Math.max(0, children.length - 1) * rowGap;
  const contentH = sumChildH + minGaps;

  const overflows = contentH > innerH - safetyMarginPx;
  const freePx = Math.max(0, Math.round(innerH - contentH));

  return { overflows, freePx, contentH, innerH };
}

export function measureFlexBodyOverflow(
  bodyEl: HTMLElement,
  opts?: { safetyMarginPx?: number; tolerancePx?: number }
): FlexBodyMeasureResult {
  const safety = opts?.safetyMarginPx ?? 2;
  return measureDocumentFlexFit({ bodyEl, safetyMarginPx: safety });
}

/**
 * Estimates a tight upper-bound starting tier so Auto-Fit converges in 1–2 synchronous passes
 * instead of stepping through 8 tiers from T8 on dense cases.
 */
export function estimateStartingOpsTier(params: {
  hasCrossProcess: boolean;
  rawExtraCount: number;
  measureCount: number;
}): OpsScaleTier {
  const { hasCrossProcess, rawExtraCount, measureCount } = params;
  if (hasCrossProcess && rawExtraCount >= 2) return 3;
  if (hasCrossProcess && rawExtraCount === 1) return 4;
  if (hasCrossProcess) return 5;
  if (rawExtraCount >= 2) return 5;
  if (rawExtraCount === 1) return 6;
  if (measureCount <= 3) return 8;
  return 7;
}

/**
 * Conservative fallback fit state for hidden print clones (e.g., unviewed weekly 5-day print pages)
 * whose DOM `clientHeight` is 0 while off-screen.
 */
export function estimateFallbackOpsFit(params: {
  hasCrossProcess: boolean;
  rawExtraCount: number;
  measureCount: number;
}): OpsFitState {
  const { hasCrossProcess, rawExtraCount, measureCount } = params;
  if (rawExtraCount >= 2) return { tier: hasCrossProcess ? 0 : 2, padBoost: 0 };
  if (rawExtraCount === 1) return { tier: hasCrossProcess ? 2 : 4, padBoost: 0 };
  if (!hasCrossProcess && measureCount <= 3) return { tier: 6, padBoost: 0 };
  return { tier: hasCrossProcess ? 3 : 5, padBoost: 0 };
}

// =========================================================================
// Lightweight measured-fit cache + subscriber sync for hidden print clones
// =========================================================================
const MAX_CACHE_SIZE = 200;
const measuredFitCache = new Map<string, OpsFitState>();
const fitListeners = new Map<string, Set<(fit: OpsFitState) => void>>();

export function getCachedOpsFit(fitKey: string): OpsFitState | undefined {
  return measuredFitCache.get(fitKey);
}

export function clearOpsFitCache(): void {
  measuredFitCache.clear();
}

export function publishMeasuredOpsFit(fitKey: string, fit: OpsFitState): void {
  const prev = measuredFitCache.get(fitKey);
  if (
    prev &&
    prev.tier === fit.tier &&
    prev.padBoost === fit.padBoost &&
    prev.freePx === fit.freePx
  ) {
    return;
  }
  if (measuredFitCache.size >= MAX_CACHE_SIZE) {
    const firstKey = measuredFitCache.keys().next().value;
    if (firstKey !== undefined) measuredFitCache.delete(firstKey);
  }
  measuredFitCache.set(fitKey, fit);
  const subs = fitListeners.get(fitKey);
  if (subs) {
    subs.forEach((fn) => fn(fit));
  }
}

export function subscribeOpsFit(
  fitKey: string,
  listener: (fit: OpsFitState) => void
): () => void {
  let set = fitListeners.get(fitKey);
  if (!set) {
    set = new Set();
    fitListeners.set(fitKey, set);
  }
  set.add(listener);
  return () => {
    const cur = fitListeners.get(fitKey);
    if (!cur) return;
    cur.delete(listener);
    if (cur.size === 0) fitListeners.delete(fitKey);
  };
}

// =========================================================================
// 5-tier measured Auto-Fit specs for SlideDeckView (860×484 · 16:9)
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
    overviewPx: 12.2,
    overviewLh: 1.38,
    headingPx: 12.0,
    bodyPx: 11.0,
    bodyLh: 1.36,
    metaPx: 9.8,
    sloganPx: 12.2,
    padPx: 8,
    gapPx: 6,
  },
  1: {
    tier: 1,
    overviewPx: 13.6,
    overviewLh: 1.44,
    headingPx: 12.8,
    bodyPx: 12.0,
    bodyLh: 1.42,
    metaPx: 10.5,
    sloganPx: 13.2,
    padPx: 10,
    gapPx: 8,
  },
  2: {
    tier: 2,
    overviewPx: 15.0,
    overviewLh: 1.48,
    headingPx: 13.5,
    bodyPx: 13.0,
    bodyLh: 1.46,
    metaPx: 11.2,
    sloganPx: 14.0,
    padPx: 12,
    gapPx: 10,
  },
  3: {
    tier: 3,
    overviewPx: 16.4,
    overviewLh: 1.52,
    headingPx: 14.2,
    bodyPx: 14.2,
    bodyLh: 1.5,
    metaPx: 11.8,
    sloganPx: 14.8,
    padPx: 14,
    gapPx: 12,
  },
  4: {
    tier: 4,
    overviewPx: 17.6,
    overviewLh: 1.56,
    headingPx: 15.0,
    bodyPx: 15.2,
    bodyLh: 1.54,
    metaPx: 12.4,
    sloganPx: 15.6,
    padPx: 16,
    gapPx: 14,
  },
};

// =========================================================================
// 5-tier measured Auto-Fit specs for CardNewsView (1:1 square · 4 cards)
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
    bodyPx: 10.8,
    bodyLh: 1.36,
    metaPx: 9.6,
    sloganPx: 12.0,
    padPx: 8,
    gapPx: 6,
  },
  1: {
    tier: 1,
    coverTitlePx: 20.0,
    bodyPx: 11.6,
    bodyLh: 1.42,
    metaPx: 10.2,
    sloganPx: 13.0,
    padPx: 10,
    gapPx: 8,
  },
  2: {
    tier: 2,
    coverTitlePx: 21.8,
    bodyPx: 12.6,
    bodyLh: 1.46,
    metaPx: 10.8,
    sloganPx: 14.0,
    padPx: 12,
    gapPx: 10,
  },
  3: {
    tier: 3,
    coverTitlePx: 23.4,
    bodyPx: 13.6,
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

// =========================================================================
// 6-tier measured Auto-Fit specs + print-clone sync for OpsReferenceSheetView (A4 Page 2)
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

const measuredAppendixCache = new Map<string, AppendixScaleTier>();
const appendixListeners = new Map<string, Set<(tier: AppendixScaleTier) => void>>();

export function getCachedAppendixTier(fitKey: string): AppendixScaleTier | undefined {
  return measuredAppendixCache.get(fitKey);
}

export function clearAppendixTierCache(): void {
  measuredAppendixCache.clear();
}

export function publishMeasuredAppendixTier(fitKey: string, tier: AppendixScaleTier): void {
  const prev = measuredAppendixCache.get(fitKey);
  if (prev === tier) return;
  if (measuredAppendixCache.size >= MAX_CACHE_SIZE) {
    const firstKey = measuredAppendixCache.keys().next().value;
    if (firstKey !== undefined) measuredAppendixCache.delete(firstKey);
  }
  measuredAppendixCache.set(fitKey, tier);
  const subs = appendixListeners.get(fitKey);
  if (subs) subs.forEach((fn) => fn(tier));
}

export function subscribeAppendixTier(
  fitKey: string,
  listener: (tier: AppendixScaleTier) => void
): () => void {
  let set = appendixListeners.get(fitKey);
  if (!set) {
    set = new Set();
    appendixListeners.set(fitKey, set);
  }
  set.add(listener);
  return () => {
    const cur = appendixListeners.get(fitKey);
    if (!cur) return;
    cur.delete(listener);
    if (cur.size === 0) appendixListeners.delete(fitKey);
  };
}

