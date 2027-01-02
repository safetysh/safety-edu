#!/usr/bin/env node
/**
 * Property-Based & Mathematical Invariant Test Suite for the TypeScript Frontend Engine.
 * Run with: `npx tsx scripts/test_ts_properties.mjs`
 *
 * Verifies without external test frameworks (Node stdlib `node:assert/strict`):
 *  - I4b (CE-4): Zero cross-domain O·X / KYT / TBM / slogan leakage across all 8,056 cases
 *                + preservation of legitimate mechanical LOTO on 끼임 cases
 *  - I5 (CE-5): Total function safety on NaN/undefined/Infinity/empty/single/duplicate pools
 *               + 0 self-matches & 0 fatal cross-hazard contamination across all 8,056 cases
 *  - I8: Legal loader SSoT completeness (8,056/8,056 active group resolution)
 *  - I9a: Verbatim overview prefix preservation (`fitFactualOverviewForA4`, 8,056/8,056)
 *  - I9b: `opsAutoFit` tier/diag monotonicity + finite deterministic results across 3 modes
 *  - Optimization Equivalence: Lazy vs Eager `parseCasesData` deep-equality across 400+ cases
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  generateEducationMaterial,
  materializeCase,
  parseCasesData,
} from '../src/engine/generator.ts';
import {
  isContentCompatibleWithHazard,
  isKytQuizCompatibleWithHazard,
  isOxPairCompatibleWithHazard,
} from '../src/data/compositeHazardMatrix.ts';
import { resolveLegalReferenceForCase } from '../src/services/legalLoader.ts';
import { cleanFactualDisplayText, fitFactualOverviewForA4 } from '../src/utils/textFit.ts';
import {
  computeDeterministicOpsFit,
  DIAG_LEVEL_SPECS,
  OPS_TIER_SPECS,
} from '../src/utils/opsAutoFit.ts';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const DATA_DIR = path.join(ROOT, 'public', 'data');
const SHARDS = ['db_con.json', 'db_con_sif.json', 'db_mfg.json', 'db_svc.json'];

function loadRawShards() {
  return SHARDS.map((f) => JSON.parse(fs.readFileSync(path.join(DATA_DIR, f), 'utf-8')));
}

function getCrossHazardFamilyLocal(hz) {
  const s = String(hz || '').trim();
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

const rawShards = loadRawShards();
const legalDb = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'refs_legal.json'), 'utf-8'));

const allLazy = [];
const allEager = [];
for (const raw of rawShards) {
  allLazy.push(...parseCasesData(raw, 'builtin').cases);
  allEager.push(...parseCasesData(raw, 'builtin', { eager: true }).cases);
}

assert.equal(allLazy.length, allEager.length, 'Lazy and eager case counts must match');
assert.ok(allEager.length >= 8000, `Expected >= 8000 cases, got ${allEager.length}`);

// ---------------------------------------------------------------------------
// 1. Optimization Proof: Lazy vs Eager Exact Deep-Equality
// ---------------------------------------------------------------------------
{
  const eagerMetaKeys = [
    'id', 'source_type', 'industry', 'work_type', 'equipment', 'hazard_type',
    'title', 'overview_raw', 'occurred_date', 'equip_group', 'risk_factor_code',
    'legal_group_key', 'measure_source', 'has_official_measures', 'mapping_tier',
    'eq_sub_grp', 'eq_part', 'sub_process', 'trade_group',
  ];
  for (let i = 0; i < allLazy.length; i++) {
    for (const k of eagerMetaKeys) {
      assert.strictEqual(
        allLazy[i][k],
        allEager[i][k],
        `Eager metadata mismatch before materialization on ${allEager[i].id} key=${k}`
      );
    }
  }
  let deepChecked = 0;
  for (let i = 0; i < allLazy.length; i += 20) {
    const materialized = materializeCase(allLazy[i]);
    assert.deepStrictEqual(
      { ...materialized },
      allEager[i],
      `Lazy materialized vs eager mismatch on ${allEager[i].id}`
    );
    // Idempotent second materializeCase call
    assert.strictEqual(materializeCase(materialized), materialized);
    deepChecked++;
  }
  console.log(`[PASS] Lazy vs Eager Hydration Exact Equivalence (8,056 metadata + ${deepChecked} deep-equal)`);
}

// ---------------------------------------------------------------------------
// 2. I4b (CE-4): Zero Cross-Domain Leakage + Mechanical LOTO Preservation
// ---------------------------------------------------------------------------
{
  let oxLeaks = 0;
  let kytLeaks = 0;
  let tbmLeaks = 0;
  let sloganLeaks = 0;
  let emptyTbm = 0;

  for (const c of allEager) {
    if (
      !isOxPairCompatibleWithHazard(c.ox_comparison[0], c.hazard_type, c.risk_factor_code) ||
      !isOxPairCompatibleWithHazard(c.ox_comparison[1], c.hazard_type, c.risk_factor_code)
    ) {
      oxLeaks++;
    }
    if (!isKytQuizCompatibleWithHazard(c.kyt_quiz, c.hazard_type, c.risk_factor_code)) {
      kytLeaks++;
    }
    if (!Array.isArray(c.tbm_checklist) || c.tbm_checklist.length === 0) {
      emptyTbm++;
    }
    if (c.tbm_checklist.some((t) => !isContentCompatibleWithHazard(t, c.hazard_type, c.risk_factor_code))) {
      tbmLeaks++;
    }
    if (!isContentCompatibleWithHazard(c.worker_slogan, c.hazard_type, c.risk_factor_code)) {
      sloganLeaks++;
    }
  }
  assert.deepStrictEqual(
    { oxLeaks, kytLeaks, tbmLeaks, sloganLeaks, emptyTbm },
    { oxLeaks: 0, kytLeaks: 0, tbmLeaks: 0, sloganLeaks: 0, emptyTbm: 0 },
    'CE-4 cross-domain leakage detected'
  );

  // Legitimate mechanical LOTO must NEVER be rejected on 끼임 / RF_PINCH_NONSTOP_LOTO
  const mechLotoSamples = [
    '정비·청소 전 설비 주전원 차단 및 LOTO 잠금장치·표지판 부착을 확인했는가?',
    '기계를 세우고 주전원 차단·완전 정지 확인 후 LOTO를 체결하고 작업한다.',
    '이물질 제거 전 운전정지 및 전원 차단·잠금장치 체결 확인',
  ];
  for (const s of mechLotoSamples) {
    assert.strictEqual(
      isContentCompatibleWithHazard(s, '끼임', 'RF_PINCH_NONSTOP_LOTO'),
      true,
      `Mechanical LOTO falsely rejected on 끼임: ${s}`
    );
  }

  // Adversarial cross-domain strings must ALWAYS be rejected on unrelated physical hazards
  const adversarialLeaks = [
    ['검전기 무전압 확인 및 절연장갑 착용', '떨어짐', 'RF_FALL_EDGE_OPENING'],
    ['전로 차단 및 단락접지 기구 체결 후 작업', '물체에 맞음', 'RF_STRUCK_RIGGING_DROP'],
    ['산소 18~23.5% 및 황화수소 농도 측정 후 진입', '익사', 'RF_DROWNING_OTHER'],
    ['화기작업허가 승인 및 화기 감시자 배치', '물체에 맞음', 'RF_STRUCK_OBJECT_COLLAPSE'],
    ['밀폐공간 출입 전 송기마스크 착용 확인', '부딪힘', 'RF_STRUCK_VEHICLE_BLIND'],
  ];
  for (const [txt, hz, rf] of adversarialLeaks) {
    assert.strictEqual(
      isContentCompatibleWithHazard(txt, hz, rf),
      false,
      `Adversarial cross-domain leak passed: ${txt} on ${hz}/${rf}`
    );
  }
  console.log('[PASS] I4b (CE-4) Zero Cross-Domain O·X/KYT/TBM/Slogan Leaks + Mechanical LOTO Preserved');
}

// ---------------------------------------------------------------------------
// 3. I5 (CE-5): Totality on Pathological Inputs & Zero Self-Match across 8,056
// ---------------------------------------------------------------------------
{
  const badNumbers = [undefined, NaN, Infinity, -Infinity, -1, -999, 0, 1e12];
  for (const bad of badNumbers) {
    const out = generateEducationMaterial({
      allCases: allLazy,
      industry: '건설현장',
      workType: 'ALL',
      variationOption: 'auto',
      includeCrossProcess: true,
      history: { version: bad },
      isRegenerate: true,
      regenNonce: bad,
    });
    assert.ok(Number.isFinite(out.nextHistory.version), `Non-finite version for input=${String(bad)}`);
    assert.ok(out.material.primaryCase?.id, 'Missing primaryCase');
    assert.ok(out.material.relatedCase?.id !== out.material.primaryCase.id, 'Self-match on pathological version');
  }

  // Single-item pool & duplicate-ID pool totality
  const oneCase = [allEager[0]];
  const singleOut = generateEducationMaterial({
    allCases: oneCase,
    industry: oneCase[0].industry,
    workType: oneCase[0].work_type,
    variationOption: 'auto',
    includeCrossProcess: true,
    history: { version: 0 },
    isRegenerate: true,
  });
  assert.strictEqual(singleOut.material.primaryCase.id, oneCase[0].id);
  assert.strictEqual(singleOut.material.relatedCase, null);

  const dupPool = [allEager[0], { ...allEager[0] }];
  const dupOut = generateEducationMaterial({
    allCases: dupPool,
    industry: dupPool[0].industry,
    workType: dupPool[0].work_type,
    variationOption: 'reconstruction',
    includeCrossProcess: true,
    history: { version: NaN },
    isRegenerate: false,
  });
  assert.strictEqual(dupOut.material.relatedCase, null, 'Duplicate-ID pool must not self-match');

  // Full 8,056 sweep: 0 self-matches, 0 lethal cross-hazard contamination, >= 99.5% same-industry
  let selfMatches = 0;
  let sameInd = 0;
  let lethalMismatch = 0;
  for (let i = 0; i < allEager.length; i++) {
    const c = allEager[i];
    const r = generateEducationMaterial({
      allCases: allEager,
      industry: c.industry,
      workType: c.work_type,
      pinnedCaseId: c.id,
      variationOption: 'reconstruction',
      includeCrossProcess: true,
      history: { version: i },
      isRegenerate: false,
    });
    const rel = r.material.relatedCase;
    assert.ok(rel, `Missing relatedCase on ${c.id}`);
    if (rel.id === c.id) selfMatches++;
    if (rel.industry === c.industry) sameInd++;
    const f1 = getCrossHazardFamilyLocal(c.hazard_type);
    const f2 = getCrossHazardFamilyLocal(rel.hazard_type);
    if (
      (f1 === 'electric' || f1 === 'confined_gas' || f1 === 'fire_chem') &&
      f2 !== f1 &&
      f2 !== 'other'
    ) {
      lethalMismatch++;
    }
  }
  const sameIndPct = (sameInd / allEager.length) * 100;
  assert.strictEqual(selfMatches, 0, `Self-matches found: ${selfMatches}`);
  assert.strictEqual(lethalMismatch, 0, `Lethal cross-hazard contaminations: ${lethalMismatch}`);
  assert.ok(sameIndPct >= 99.5, `Same-industry rate below 99.5%: ${sameIndPct.toFixed(2)}%`);
  console.log(
    `[PASS] I5 (CE-5) Totality + Full 8,056 Cross-Match (self=0, lethal=0, sameInd=${sameIndPct.toFixed(2)}%)`
  );
}

// ---------------------------------------------------------------------------
// 4. I8: Legal Loader SSoT Completeness across all 8,056 cases
// ---------------------------------------------------------------------------
{
  const activeGroups = new Set(Object.keys(legalDb.groups || {}));
  let misses = 0;
  let emptyLaws = 0;
  let emptyGuides = 0;
  for (const c of allEager) {
    const resolved = resolveLegalReferenceForCase(legalDb, c, c.work_type);
    if (!resolved || !activeGroups.has(resolved.matchedGroupKey)) {
      misses++;
      continue;
    }
    if (!resolved.laws || resolved.laws.length === 0) emptyLaws++;
    if (!resolved.guides || resolved.guides.length === 0) emptyGuides++;
  }
  assert.deepStrictEqual(
    { misses, emptyLaws, emptyGuides },
    { misses: 0, emptyLaws: 0, emptyGuides: 0 },
    'I8 legalLoader SSoT resolution gap detected'
  );
  console.log(`[PASS] I8 Legal Loader SSoT Completeness (${allEager.length}/${allEager.length} active, 0 misses)`);
}

// ---------------------------------------------------------------------------
// 5. I9a: Verbatim Overview Prefix Preservation across all 8,056 cases
// ---------------------------------------------------------------------------
{
  let prefixViolations = 0;
  const normWs = (s) => s.replace(/\s+/g, ' ').trim();
  for (const c of allEager) {
    const raw = (c.overview_raw || '').trim();
    if (!raw) continue;
    const cleaned = cleanFactualDisplayText(raw);
    const fit = fitFactualOverviewForA4(cleaned);
    assert.strictEqual(fit.fullText, cleaned, `fullText mismatch on ${c.id}`);
    if (fit.isExcerpted) {
      if (!normWs(cleaned).startsWith(normWs(fit.displayText))) {
        prefixViolations++;
      }
    } else if (fit.displayText !== cleaned) {
      prefixViolations++;
    }
  }
  assert.strictEqual(prefixViolations, 0, `I9a verbatim prefix violations: ${prefixViolations}`);
  console.log(`[PASS] I9a Verbatim Overview Prefix Preservation (${allEager.length}/${allEager.length}, 0 violations)`);
}

// ---------------------------------------------------------------------------
// 6. I9b: opsAutoFit Tier Monotonicity & Deterministic Solver Invariants
// ---------------------------------------------------------------------------
{
  const monoNumericFields = [
    'h2Px', 'overviewPx', 'overviewLh', 'bodyPx', 'bodyLh',
    'metaPx', 'sloganPx', 'bodyPyPx', 'secGapPx', 'subGapPx', 'cardPadPx', 'rowPyPx',
  ];
  for (let t = 0; t < 8; t++) {
    const a = OPS_TIER_SPECS[t];
    const b = OPS_TIER_SPECS[t + 1];
    for (const f of monoNumericFields) {
      assert.ok(a[f] <= b[f], `OPS_TIER_SPECS monotonicity violated at tier ${t}->${t + 1} field=${f}`);
    }
  }
  for (let d = 0; d < 5; d++) {
    const a = DIAG_LEVEL_SPECS[d];
    const b = DIAG_LEVEL_SPECS[d + 1];
    for (let k = 0; k < 4; k++) {
      assert.ok(a.fonts[k] <= b.fonts[k], `DIAG_LEVEL_SPECS font monotonicity violated at ${d}->${d + 1}`);
    }
    assert.ok(a.lineHeight <= b.lineHeight && a.badgePx <= b.badgePx);
  }

  const modes = ['reconstruction', 'ox_compare', 'kyt_quiz'];
  let calls = 0;
  for (let i = 0; i < allEager.length; i += 27) {
    const c = allEager[i];
    for (const perspectiveMode of modes) {
      const inp = {
        title: c.title,
        overviewText: c.overview_raw || c.summary_3lines.join(' '),
        overviewTierMode: 'normal',
        timelineDetails: c.timeline.map((s) => s.detail),
        perspectiveMode,
        isSif: c.source_type === 'SIF',
        isTbmEdited: false,
        directCauses: c.direct_causes,
        rootCauses: c.root_causes,
        wrongPractice: c.ox_comparison[0]?.wrong || '',
        sloganText: c.worker_slogan,
        hazardFactor: c.hazard_factor,
        situation: c.high_risk_work,
        processText: c.process,
        oxComparison: c.ox_comparison,
        measures: c.preventive_measures,
        tbmItems: c.tbm_checklist,
        hasCrossProcess: true,
        crossSummaryText: c.title,
        showKytAnswers: true,
        showTbmSignTable: false,
        tbmSignSlots: 4,
        hasSeasonRibbon: false,
        hasSeasonTrans: false,
        hasSimilarityRibbon: false,
        hasDisclaimer: c.source_type === 'FATALITY',
        hasBilingualMeasures: false,
        hasBilingualTbm: false,
        hasBilingualSlogan: false,
        hasFallbackCoreRules: false,
        hasOverviewExpandToggle: false,
        hasExtraSiteMetaWrap: false,
      };
      const r1 = computeDeterministicOpsFit(inp);
      const r2 = computeDeterministicOpsFit(inp);
      assert.deepStrictEqual(r1, r2, `opsAutoFit non-deterministic on ${c.id}/${perspectiveMode}`);
      assert.ok(Number.isFinite(r1.freePx) && r1.freePx >= 0, `Invalid freePx on ${c.id}`);
      assert.ok(r1.tier >= 0 && r1.tier <= 8, `Invalid tier on ${c.id}`);
      assert.ok(r1.diagLevel >= 0 && r1.diagLevel <= 5, `Invalid diagLevel on ${c.id}`);
      assert.ok([0, 2, 4, 6].includes(r1.padBoost), `Invalid padBoost on ${c.id}`);
      calls++;
    }
  }
  console.log(`[PASS] I9b opsAutoFit Monotonicity & Determinism (${calls} stratified trials across 3 modes)`);
}

console.log('\nALL TYPESCRIPT PROPERTY-BASED INVARIANT TESTS PASSED!');
