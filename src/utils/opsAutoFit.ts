import type React from 'react';

/**
 * 8-step fine-grained measured Auto-Fit scale (0.4px increments) for the A4 OPS sheet (794×1123px).
 * Eliminates multi-line wrap cliffs so every case lands on the exact highest readable font size
 * with 0px A4 overflow, followed by optional `padBoost` (0 / 2 / 4px) to absorb remaining voids
 * into card breathing room and pen-friendly TBM row height.
 */
export type OpsScaleTier = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
export type OpsPadBoost = 0 | 2 | 4;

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
