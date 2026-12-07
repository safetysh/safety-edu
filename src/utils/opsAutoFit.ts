import type React from 'react';

/**
 * 8-step fine-grained measured Auto-Fit scale (0.4px increments) for the A4 OPS sheet (794×1123px).
 * Eliminates multi-line wrap cliffs so every case lands on the exact highest readable font size
 * with 0px A4 overflow, followed by optional `padBoost` (0 / 2 / 4px) to absorb remaining voids
 * into card breathing room and pen-friendly TBM row height.
 */
export type OpsScaleTier = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
export type OpsPadBoost = 0 | 2 | 4 | 6;

export interface OpsFitState {
  tier: OpsScaleTier;
  padBoost: OpsPadBoost;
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

export const OPS_MAX_TIER: OpsScaleTier = 7;
export const OPS_MAX_PAD_BOOST: OpsPadBoost = 6;

export const OPS_TIER_SPECS: Record<OpsScaleTier, OpsTierSpec> = {
  0: {
    tier: 0,
    name: 'compact',
    h2Px: 12.5,
    overviewPx: 11.7,
    overviewLh: 1.32,
    bodyPx: 10.2,
    bodyLh: 1.34,
    metaPx: 9.2,
    sloganPx: 13.0,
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
    h2Px: 13.1,
    overviewPx: 12.4,
    overviewLh: 1.37,
    bodyPx: 10.8,
    bodyLh: 1.38,
    metaPx: 9.7,
    sloganPx: 13.8,
    bodyPyPx: 10,
    secGapPx: 10,
    subGapPx: 6,
    cardPadPx: 7,
    rowPyPx: 5,
    tbmCheckColClass: 'w-34',
  },
  2: {
    tier: 2,
    name: 'base',
    h2Px: 13.7,
    overviewPx: 13.2,
    overviewLh: 1.42,
    bodyPx: 11.5,
    bodyLh: 1.42,
    metaPx: 10.2,
    sloganPx: 14.4,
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
    h2Px: 14.2,
    overviewPx: 14.0,
    overviewLh: 1.45,
    bodyPx: 12.1,
    bodyLh: 1.44,
    metaPx: 10.7,
    sloganPx: 15.0,
    bodyPyPx: 14,
    secGapPx: 14,
    subGapPx: 8,
    cardPadPx: 9,
    rowPyPx: 7,
    tbmCheckColClass: 'w-36',
  },
  4: {
    tier: 4,
    name: 'medium-large',
    h2Px: 14.6,
    overviewPx: 14.5,
    overviewLh: 1.48,
    bodyPx: 12.6,
    bodyLh: 1.46,
    metaPx: 11.1,
    sloganPx: 15.4,
    bodyPyPx: 15,
    secGapPx: 16,
    subGapPx: 9,
    cardPadPx: 10,
    rowPyPx: 8,
    tbmCheckColClass: 'w-38',
  },
  5: {
    tier: 5,
    name: 'large',
    h2Px: 15.0,
    overviewPx: 15.0,
    overviewLh: 1.5,
    bodyPx: 13.0,
    bodyLh: 1.48,
    metaPx: 11.4,
    sloganPx: 15.8,
    bodyPyPx: 16,
    secGapPx: 18,
    subGapPx: 10,
    cardPadPx: 11,
    rowPyPx: 9,
    tbmCheckColClass: 'w-40',
  },
  6: {
    tier: 6,
    name: 'xl-comfort',
    h2Px: 15.4,
    overviewPx: 15.4,
    overviewLh: 1.52,
    bodyPx: 13.4,
    bodyLh: 1.5,
    metaPx: 11.7,
    sloganPx: 16.2,
    bodyPyPx: 17,
    secGapPx: 19,
    subGapPx: 11,
    cardPadPx: 12,
    rowPyPx: 10,
    tbmCheckColClass: 'w-40',
  },
  7: {
    tier: 7,
    name: 'xlarge',
    h2Px: 15.8,
    overviewPx: 15.8,
    overviewLh: 1.54,
    bodyPx: 13.8,
    bodyLh: 1.52,
    metaPx: 12.0,
    sloganPx: 16.6,
    bodyPyPx: 18,
    secGapPx: 20,
    subGapPx: 12,
    cardPadPx: 13,
    rowPyPx: 11,
    tbmCheckColClass: 'w-40',
  },
};

export function resolveEffectiveTierSpec(tier: OpsScaleTier, padBoost: OpsPadBoost): OpsTierSpec {
  const base = OPS_TIER_SPECS[tier];
  if (padBoost === 0) return base;
  return {
    ...base,
    bodyPyPx: base.bodyPyPx + padBoost,
    secGapPx: base.secGapPx + Math.round(padBoost * 1.5),
    subGapPx: base.subGapPx + Math.round(padBoost * 0.75),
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
 * Unscaled layout-pixel overflow and free-space measurement for flex-column document bodies.
 * Uses offsetHeight / clientHeight (never getBoundingClientRect) so measurements stay exact
 * inside ScaledDocumentFrame CSS transform: scale(...) and immune to Windows DirectWrite 1px
 * subpixel border rounding.
 */
export interface FlexBodyMeasureResult {
  overflows: boolean;
  freePx: number;
  contentH: number;
  innerH: number;
}

export function measureFlexBodyOverflow(
  bodyEl: HTMLElement,
  opts?: { checkSelector?: string; tolerancePx?: number }
): FlexBodyMeasureResult {
  const tolerance = opts?.tolerancePx ?? 1;
  const cs = window.getComputedStyle(bodyEl);
  const padTop = parseFloat(cs.paddingTop) || 0;
  const padBot = parseFloat(cs.paddingBottom) || 0;
  const rowGap = parseFloat(cs.rowGap) || 0;
  const innerH = Math.max(0, bodyEl.clientHeight - padTop - padBot);

  const children = Array.from(bodyEl.children) as HTMLElement[];
  let sumChildH = 0;
  for (let i = 0; i < children.length; i++) {
    sumChildH += children[i].offsetHeight;
  }
  const minGaps = Math.max(0, children.length - 1) * rowGap;
  const contentH = sumChildH + minGaps;

  let nestedOverflows = false;
  if (opts?.checkSelector) {
    const checkEls = bodyEl.querySelectorAll<HTMLElement>(opts.checkSelector);
    for (let i = 0; i < checkEls.length; i++) {
      const el = checkEls[i];
      if (el.clientHeight > 0 && el.scrollHeight > el.clientHeight + tolerance) {
        nestedOverflows = true;
        break;
      }
    }
  }

  const bodyScrollOverflows = bodyEl.scrollHeight > bodyEl.clientHeight + tolerance;
  const overflows = contentH > innerH + tolerance || bodyScrollOverflows || nestedOverflows;
  const freePx = Math.max(0, Math.round(innerH - contentH));

  return { overflows, freePx, contentH, innerH };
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
  if (rawExtraCount === 1) return { tier: hasCrossProcess ? 2 : 3, padBoost: 0 };
  if (!hasCrossProcess && measureCount <= 3) return { tier: 5, padBoost: 0 };
  return { tier: 3, padBoost: 0 };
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
  if (prev && prev.tier === fit.tier && prev.padBoost === fit.padBoost) return;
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

