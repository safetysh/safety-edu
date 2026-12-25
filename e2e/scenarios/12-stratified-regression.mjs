import fs from 'node:fs';
import path from 'node:path';
import { REPO_ROOT } from '../lib/server.mjs';
import { waitFontsReady } from '../lib/monitors.mjs';
import { measureA4PagesOverflow } from '../lib/validators.mjs';

const SHARDS = ['db_con.json', 'db_con_sif.json', 'db_mfg.json', 'db_svc.json'];
const REQUIRED_LONG_IDS = ['SIF-4A3D8919F74C', 'CASE-20141016111520N9JSQ4'];
const MOBILE_VP = { width: 390, height: 844 };
const DESKTOP_VP = { width: 1440, height: 900 };

function loadExplicitCompositeKeys() {
  const matrixPath = path.join(REPO_ROOT, 'src', 'data', 'compositeHazardMatrix.ts');
  if (!fs.existsSync(matrixPath)) return new Set();
  const txt = fs.readFileSync(matrixPath, 'utf-8');
  const keys = new Set();
  const re = /'([a-z0-9_]+::RF_[A-Z0-9_]+)'\s*:/g;
  let m;
  while ((m = re.exec(txt)) !== null) {
    keys.add(m[1]);
  }
  return keys;
}

function loadDecodedShardCases() {
  const dataDir = path.join(REPO_ROOT, 'public', 'data');
  const records = [];

  for (const sf of SHARDS) {
    const filePath = path.join(dataDir, sf);
    if (!fs.existsSync(filePath)) continue;
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    const ind = raw.industry || '건설현장';
    const sDict = raw.s_dict || [];
    const fDict = raw.f_dict || [];
    const resolveS = (v) => (typeof v === 'number' ? sDict[v] || '' : v || '');
    const resolveF = (v) => (typeof v === 'number' ? fDict[v] || '' : v || '');

    for (const c of raw.cases || []) {
      const workType = resolveS(c.w);
      const hazardFactor = resolveF(c.hf);
      const title = (resolveF(c.ti) || hazardFactor || '').trim();
      const eqGrp = resolveS(c.eg) || 'general_facility';
      const rfCat = resolveS(c.rf) || '';
      const legalGrp = resolveS(c.lg) || workType;
      const overview = String(c.ov || '').trim();
      records.push({
        id: String(c.id || ''),
        shard: sf,
        industry: ind,
        sourceType: c.st === 'F' ? 'FATALITY' : c.st === 'S' ? 'SIF' : 'CASE',
        workType,
        equipment: resolveS(c.e),
        hazardType: resolveS(c.h),
        eqGrp,
        rfCat,
        legalGrp,
        compositeKey: `${eqGrp}::${rfCat}`,
        title,
        overview,
        overviewLen: overview.length,
      });
    }
  }
  return records;
}

export function buildStratifiedSample() {
  const all = loadDecodedShardCases();
  const explicitKeys = loadExplicitCompositeKeys();

  const pairCounts = new Map();
  for (const r of all) {
    pairCounts.set(r.compositeKey, (pairCounts.get(r.compositeKey) || 0) + 1);
  }

  const byId = new Map(all.map((r) => [r.id, r]));
  const picked = [];
  const seen = new Set();

  const add = (rec, reason, compositeSource) => {
    if (!rec || seen.has(rec.id) || picked.length >= 18) return false;
    seen.add(rec.id);
    const src =
      compositeSource || (explicitKeys.has(rec.compositeKey) ? 'explicit_matrix' : 'dynamic_combiner');
    picked.push({ ...rec, reason, compositeSource: src });
    return true;
  };

  // Sort deterministically so repeated CI runs always test the exact same 12~18 cases
  const sorted = [...all].sort((a, b) => a.id.localeCompare(b.id));

  // 1. Required longest overview cases
  for (const reqId of REQUIRED_LONG_IDS) {
    const rec = byId.get(reqId);
    if (rec) {
      add(rec, `최장개요(${rec.overviewLen}자)`);
    }
  }

  // 2. Wave 1 newly split legal groups (2 groups)
  add(
    sorted.find(
      (r) =>
        r.legalGrp === '공작기계·혼합기·절삭 가공 작업' &&
        r.eqGrp === 'mixer_machine_tool' &&
        r.title.length >= 6
    ) || sorted.find((r) => r.legalGrp === '공작기계·혼합기·절삭 가공 작업'),
    '신규분리-공작기계·혼합기'
  );
  add(
    sorted.find(
      (r) =>
        r.legalGrp === '굴착기·건설기계 작업' &&
        r.eqGrp === 'excavator' &&
        r.title.length >= 6
    ) || sorted.find((r) => r.legalGrp === '굴착기·건설기계 작업'),
    '신규분리-굴착기'
  );
  add(
    sorted.find(
      (r) =>
        r.legalGrp === '굴착기·건설기계 작업' &&
        r.eqGrp === 'construction_machinery' &&
        r.title.length >= 6
    ),
    '신규분리-건설기계'
  );

  // 3. Core equipment groups balanced across all 3 industries
  const coreSpecs = [
    { eqGrp: 'ladder', preferInd: '서비스업', label: '핵심-ladder' },
    { eqGrp: 'forklift', preferInd: '제조업', label: '핵심-forklift' },
    { eqGrp: 'roof_skylight', preferInd: '건설현장', label: '핵심-roof_skylight' },
    { eqGrp: 'confined_space', preferInd: '제조업', label: '핵심-confined_space' },
    { eqGrp: 'electrical', preferInd: '건설현장', label: '핵심-electrical' },
    { eqGrp: 'hot_work_fire', preferInd: '제조업', label: '핵심-hot_work_fire' },
    { eqGrp: 'forestry_agri', preferInd: '서비스업', label: '핵심-서비스업(임업)' },
    { eqGrp: 'cargo_vehicle', preferInd: '서비스업', label: '핵심-서비스업(화물차)' },
  ];
  for (const spec of coreSpecs) {
    const match =
      sorted.find(
        (r) => !seen.has(r.id) && r.eqGrp === spec.eqGrp && r.industry === spec.preferInd && r.title.length >= 6
      ) || sorted.find((r) => !seen.has(r.id) && r.eqGrp === spec.eqGrp && r.title.length >= 6);
    add(match, spec.label);
  }

  // 4. Guarantee explicit_matrix cases (>= 2)
  const explicitCount = () => picked.filter((p) => p.compositeSource === 'explicit_matrix').length;
  if (explicitCount() < 2) {
    for (const r of sorted) {
      if (explicitCount() >= 2) break;
      if (!seen.has(r.id) && explicitKeys.has(r.compositeKey) && r.title.length >= 6) {
        add(r, '복합위험-explicit_matrix', 'explicit_matrix');
      }
    }
  }

  // 5. Guarantee rare dynamic_combiner cases (>= 2, preferring smallest bucket count)
  const dynamicCount = () => picked.filter((p) => p.compositeSource === 'dynamic_combiner').length;
  if (dynamicCount() < 2) {
    const rareDynamic = sorted
      .filter((r) => !seen.has(r.id) && !explicitKeys.has(r.compositeKey) && r.rfCat && r.title.length >= 6)
      .sort((a, b) => {
        const diff = (pairCounts.get(a.compositeKey) || 0) - (pairCounts.get(b.compositeKey) || 0);
        if (diff !== 0) return diff;
        return a.id.localeCompare(b.id);
      });
    for (const r of rareDynamic) {
      if (dynamicCount() >= 2) break;
      add(r, `복합위험-dynamic_combiner(${r.compositeKey})`, 'dynamic_combiner');
    }
  }

  // 6. Ensure every industry is present
  for (const ind of ['건설현장', '제조업', '서비스업']) {
    if (!picked.some((p) => p.industry === ind)) {
      add(
        sorted.find((r) => !seen.has(r.id) && r.industry === ind && r.title.length >= 6),
        `업종보강-${ind}`
      );
    }
  }

  return picked.slice(0, 18);
}

function tokenizeQuery(text, limit = 4) {
  const stop = new Set(['경', '소재', '현장', '작업', '중', '및', '등', '○○현장에서', '재해자가']);
  return String(text || '')
    .replace(/[·/()[\]<>,"'『』「」.]/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !stop.has(t) && !/^\d+$/.test(t))
    .slice(0, limit);
}

async function ensureAppendixToggle(page, aside, targetState) {
  await aside.getByRole('button', { name: '제작 설정' }).click();
  await page.waitForTimeout(150);
  const sw = aside
    .locator('label', { hasText: '2면 참고 별지 출력' })
    .first()
    .getByRole('switch');
  const current = await sw.getAttribute('aria-checked');
  if (current !== String(targetState)) {
    await sw.click();
    await page.waitForTimeout(250);
  }
}

async function openSearchAndEnsureAllFilters(page, aside) {
  await aside.getByRole('button', { name: /사례 검색/ }).click();
  await page.waitForFunction(
    () => {
      const el = document.querySelector('aside');
      return el && !el.innerText.includes('전 업종 로드 중') && /전체 DB 검색 \([\d,]+건\)/.test(el.innerText);
    },
    null,
    { timeout: 25_000 }
  );
  await waitFontsReady(page);

  const reopenBtn = aside.getByRole('button', {
    name: '선택된 사례 요약 카드 다시 클릭해 목록 열기',
  });
  if (await reopenBtn.isVisible().catch(() => false)) {
    await reopenBtn.click();
    await page.waitForTimeout(120);
  }
  await aside.getByRole('button', { name: '전체 업종', exact: true }).click();
  await aside.getByRole('button', { name: '전체 출처', exact: true }).click();
  await page.waitForTimeout(120);
}

async function selectExactCase(page, aside, rec) {
  const reopenBtn = aside.getByRole('button', {
    name: '선택된 사례 요약 카드 다시 클릭해 목록 열기',
  });
  const searchInput = page.locator('#case-search-input');

  const queryAttempts = [
    tokenizeQuery(rec.title, 4).join(' '),
    [...tokenizeQuery(rec.title, 2), ...tokenizeQuery(rec.overview, 2)].join(' '),
    tokenizeQuery(rec.overview, 4).join(' '),
  ].filter(Boolean);

  for (const query of queryAttempts) {
    if (await reopenBtn.isVisible().catch(() => false)) {
      await reopenBtn.click();
      await page.waitForTimeout(100);
    }
    await searchInput.fill(query);
    await page.waitForTimeout(240);

    const cards = aside.locator('section[aria-label="사례 검색 및 선택"] button[title]');
    const count = Math.min(await cards.count(), 6);
    if (count === 0) continue;

    // Prefer exact title match first
    const indices = [];
    for (let i = 0; i < count; i++) {
      const ttl = (await cards.nth(i).getAttribute('title').catch(() => '')) || '';
      if (rec.title && ttl.includes(rec.title.slice(0, 18))) {
        indices.unshift(i);
      } else {
        indices.push(i);
      }
    }

    for (const idx of indices) {
      if (await reopenBtn.isVisible().catch(() => false)) {
        await reopenBtn.click();
        await page.waitForTimeout(100);
      }
      await cards.nth(idx).click();
      await page.waitForTimeout(180);
      const activeId = (await page.locator('main').first().getAttribute('data-active-case-id')) || '';
      if (activeId === rec.id) {
        await waitFontsReady(page);
        return { matched: true, activeId };
      }
    }
  }

  return {
    matched: false,
    activeId: (await page.locator('main').first().getAttribute('data-active-case-id')) || '',
  };
}

export const scenario12StratifiedRegression = {
  id: 'S12-stratified-regression',
  name: '층화 대표 12~18건 회귀 검증 (OPS 1·2면 A4 넘침 · 법령/지침 별지 · 슬라이드/카드뉴스/모바일)',
  featureGroup: '층화 회귀 검증',
  async fn(page, ctx, api) {
    const aside = page.locator('aside');
    const samples = buildStratifiedSample();
    const beforeConsoleErrs = ctx.consoleErrors.length;
    const beforePageErrs = ctx.pageErrors.length;

    api.setDetail('sampleCount', samples.length);
    api.setDetail(
      'sampleIds',
      samples.map((s) => `${s.id}(${s.industry}/${s.eqGrp}/${s.compositeSource})`)
    );
    api.assert(
      samples.length >= 12 && samples.length <= 18,
      `층화 대표 샘플 ${samples.length}건 결정적 추출 (기준 12~18건)`,
      { detail: `industries=${Array.from(new Set(samples.map((s) => s.industry))).join(',')}` }
    );

    const hasExplicit = samples.some((s) => s.compositeSource === 'explicit_matrix');
    const hasDynamic = samples.some((s) => s.compositeSource === 'dynamic_combiner');
    api.assert(
      hasExplicit && hasDynamic,
      '복합위험 explicit_matrix 및 희소 dynamic_combiner 케이스 모두 포함'
    );

    api.step('데스크톱 1440×900 · 2면 참고 별지 출력 ON · 전 업종 사례 검색 준비');
    await page.setViewportSize(DESKTOP_VP);
    await ensureAppendixToggle(page, aside, true);
    await openSearchAndEnsureAllFilters(page, aside);

    const overflowFailures = [];
    const appendixFailures = [];
    const unmatchedIds = [];
    const repByIndustry = new Map();

    for (let i = 0; i < samples.length; i++) {
      const rec = samples[i];
      api.step(`[${i + 1}/${samples.length}] ${rec.id} (${rec.industry} · ${rec.reason})`);
      const sel = await selectExactCase(page, aside, rec);
      if (!sel.matched) {
        unmatchedIds.push(`${rec.id}(got=${sel.activeId || 'none'})`);
        continue;
      }

      if (!repByIndustry.has(rec.industry)) {
        repByIndustry.set(rec.industry, rec);
      }

      // Allow QR & layout effects to settle briefly
      await page.waitForTimeout(200);
      const ov = await measureA4PagesOverflow(page, 'main');
      const p1 = ov.pages[0];
      const p2 = ov.pages[1];

      if (!p1 || p1.hasOverflow || p1.footerClippedPx > 0) {
        overflowFailures.push(
          `${rec.id}#P1(${p1 ? `inner+${p1.maxInnerOverflowPx}px,page+${p1.pageOverflowPx}px,footer+${p1.footerClippedPx}px` : 'missing'})`
        );
      }
      if (!p2 || p2.hasOverflow || p2.footerClippedPx > 0) {
        overflowFailures.push(
          `${rec.id}#P2(${p2 ? `inner+${p2.maxInnerOverflowPx}px,page+${p2.pageOverflowPx}px,footer+${p2.footerClippedPx}px` : 'missing'})`
        );
      }

      const appendixEl = page.locator('main .ops-appendix-page').first();
      const p2Visible = await appendixEl.isVisible().catch(() => false);
      const p2Text = p2Visible ? await appendixEl.innerText() : '';
      if (
        !p2Visible ||
        !p2Text.includes('A. 최신 강제 법령 핵심 조문') ||
        !p2Text.includes('B. 관련 기술지원규정')
      ) {
        appendixFailures.push(rec.id);
      }
    }

    api.assert(
      unmatchedIds.length === 0,
      `층화 샘플 ${samples.length}건 검색·정확 매칭 완료 (미매칭 ${unmatchedIds.length}건)`,
      { detail: unmatchedIds.join(', ') }
    );
    api.assert(
      overflowFailures.length === 0,
      `층화 샘플 OPS A4 1면·2면 넘침/하단잘림 0건 (${samples.length - unmatchedIds.length}건 검증)`,
      { detail: overflowFailures.join(', ') }
    );
    api.assert(
      appendixFailures.length === 0,
      '층화 샘플 2면 참고 별지 법령·지침(A/B) 섹션 정상 렌더링',
      { detail: appendixFailures.join(', ') }
    );

    await api.snap('stratified_desktop_ops_p1_p2');

    // Cross-format & mobile viewport verification for 3 industry representatives
    for (const ind of ['건설현장', '제조업', '서비스업']) {
      const rep = repByIndustry.get(ind);
      if (!rep) continue;

      api.step(`업종 대표(${ind}: ${rep.id}) 슬라이드 · 카드뉴스 · 모바일(390×844) 점검`);
      await page.setViewportSize(DESKTOP_VP);
      await openSearchAndEnsureAllFilters(page, aside);
      await selectExactCase(page, aside, rep);

      await aside.getByRole('button', { name: '제작 설정' }).click();
      await page.waitForTimeout(120);

      // SlideDeck (wait for container and confirm slide navigation renders; Slide 1 cover omits numeric footer on desktop)
      await aside.getByRole('button', { name: '슬라이드', exact: true }).click();
      await page.locator('main [data-slide-tier]').first().waitFor({ state: 'visible', timeout: 8000 });
      await waitFontsReady(page);
      const slideNextBtn = page.getByRole('button', { name: '다음 슬라이드' });
      const slideRendered = await slideNextBtn.isVisible().catch(() => false);
      api.assert(
        slideRendered,
        `[${ind}] 슬라이드(SlideDeck) 정상 렌더링 (${rep.id})`
      );

      // CardNews (lazy-loaded chunk: wait explicitly for card headers)
      await aside.getByRole('button', { name: '카드뉴스', exact: true }).click();
      await page
        .waitForFunction(
          () => {
            const m = document.querySelector('main');
            const t = m ? m.innerText : '';
            return t.includes('카드 1 · 표지·구호') && t.includes('카드 4 · 5분 TBM 체크');
          },
          null,
          { timeout: 10_000 }
        )
        .catch(() => {});
      await waitFontsReady(page);
      const cardText = await page.locator('main').first().innerText();
      api.assert(
        cardText.includes('카드 1 · 표지·구호') && cardText.includes('카드 4 · 5분 TBM 체크'),
        `[${ind}] 카드뉴스(CardNews) 4컷 정상 렌더링 (${rep.id})`
      );

      // OPS + Mobile viewport horizontal overflow check
      await aside.getByRole('button', { name: 'OPS (A4)', exact: true }).click();
      await page.setViewportSize(MOBILE_VP);
      await waitFontsReady(page);
      await page.waitForTimeout(250);

      const mobileCheck = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      api.assert(
        mobileCheck.scrollWidth <= mobileCheck.innerWidth + 2,
        `[${ind}] 모바일(390×844) 수평 오버플로 0건 (${mobileCheck.scrollWidth}/${mobileCheck.innerWidth}px)`
      );
    }

    // Restore desktop viewport and default appendix toggle state
    await page.setViewportSize(DESKTOP_VP);
    await ensureAppendixToggle(page, aside, false);
    await page.waitForTimeout(150);

    const newConsoleErrs = ctx.consoleErrors.slice(beforeConsoleErrs);
    const newPageErrs = ctx.pageErrors.slice(beforePageErrs);
    api.assert(
      newConsoleErrs.length === 0 && newPageErrs.length === 0,
      `층화 회귀 검증 중 콘솔/페이지 에러 0건 (console=${newConsoleErrs.length}, page=${newPageErrs.length})`
    );
  },
};
