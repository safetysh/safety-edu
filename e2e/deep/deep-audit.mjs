import fs from 'node:fs';
import path from 'node:path';
import { REPO_ROOT } from '../lib/server.mjs';
import { runScenario, waitFontsReady } from '../lib/monitors.mjs';
import { measureA4PagesOverflow } from '../lib/validators.mjs';
import { saveDeepCheckpoint } from '../lib/report.mjs';

const DEEP_BUDGET_MS = 25 * 60 * 1000;

function loadAllShardCasesMeta() {
  const dataDir = path.join(REPO_ROOT, 'public', 'data');
  const shards = ['db_con.json', 'db_con_sif.json', 'db_mfg.json', 'db_svc.json'];
  const records = [];

  for (const sf of shards) {
    const raw = JSON.parse(fs.readFileSync(path.join(dataDir, sf), 'utf-8'));
    const ind = raw.industry;
    const sDict = raw.s_dict || [];
    const resolveS = (v) => (typeof v === 'number' ? sDict[v] || '' : v || '');
    for (const c of raw.cases || []) {
      records.push({
        id: c.id,
        industry: ind,
        sourceType: c.st === 'F' ? 'FATALITY' : c.st === 'S' ? 'SIF' : 'CASE',
        workType: resolveS(c.w),
        equipment: resolveS(c.e),
        hazardType: resolveS(c.h),
        title: String(c.ti || '').trim(),
        overviewLen: String(c.ov || '').trim().length,
        hasSpecialChars: /[<>『』"'\[\]()]/.test(String(c.ti || '') + String(c.ov || '')),
      });
    }
  }
  return records;
}

export function buildSmartSample(maxCases = 130) {
  const all = loadAllShardCasesMeta();
  const pickedMap = new Map();
  const add = (rec, reason) => {
    if (!rec || pickedMap.has(rec.id) || pickedMap.size >= maxCases) return;
    pickedMap.set(rec.id, { ...rec, sampleReason: reason });
  };

  // 1. Representative across every (industry, workType, sourceType)
  const bucketSeen = new Set();
  for (const r of all) {
    const key = `${r.industry}|${r.workType}|${r.sourceType}`;
    if (!bucketSeen.has(key)) {
      bucketSeen.add(key);
      add(r, `대표(${r.industry}/${r.sourceType})`);
    }
  }

  // 2. Representative for every distinct hazardType per industry
  const hazSeen = new Set();
  for (const r of all) {
    const key = `${r.industry}|${r.hazardType}`;
    if (!hazSeen.has(key)) {
      hazSeen.add(key);
      add(r, `재해유형(${r.hazardType})`);
    }
  }

  // 3. Longest titles (top 20)
  const byTitleLen = [...all].sort((a, b) => b.title.length - a.title.length);
  for (const r of byTitleLen.slice(0, 20)) {
    add(r, `극단-장문제목(${r.title.length}자)`);
  }

  // 4. Shortest titles (top 8)
  for (const r of byTitleLen.slice(-8)) {
    add(r, `극단-단문제목(${r.title.length}자)`);
  }

  // 5. Longest overviews (top 25)
  const byOvLen = [...all].sort((a, b) => b.overviewLen - a.overviewLen);
  for (const r of byOvLen.slice(0, 25)) {
    add(r, `극단-장문개요(${r.overviewLen}자)`);
  }

  // 6. Special-character / angle-bracket / double-corner-bracket cases (top 20)
  const special = all.filter((r) => /[<>『』]/.test(r.title));
  for (const r of special.slice(0, 20)) {
    add(r, '특수문자-포함');
  }

  return Array.from(pickedMap.values()).slice(0, maxCases);
}

export async function runDeepAudit(page, ctx, globalStartMs) {
  const maxCases = Math.min(150, Math.max(10, Number(process.env.E2E_DEEP_MAX_CASES || 130)));
  const samples = buildSmartSample(maxCases);

  const deepSummary = {
    sampledCount: samples.length,
    checkedCount: 0,
    skippedDueToBudget: 0,
    overflowCases: [],
    unmatchedSearchCases: [],
    matrixChecks: 0,
    matrixFailures: 0,
    stressIterations: 0,
    checkpointsSaved: [],
  };

  await runScenario(ctx, page, {
    id: 'D01-smart-db-overflow-scan',
    name: `DB 스마트 샘플링 ${samples.length}건 A4/화면 넘침 전수 스캔 (10건 체크포인트)`,
    featureGroup: 'Deep 전수 스캔',
    async fn(p, c, api) {
      await p.setViewportSize({ width: 1440, height: 900 });
      const aside = p.locator('aside');

      api.step('사례 검색 탭 진입 및 전 업종 DB 로드 완료 대기');
      await aside.getByRole('button', { name: /사례 검색/ }).click();
      await p.waitForFunction(
        () => {
          const el = document.querySelector('aside');
          return el && !el.innerText.includes('전 업종 로드 중') && /전체 DB 검색 \([\d,]+건\)/.test(el.innerText);
        },
        null,
        { timeout: 20_000 }
      );
      await waitFontsReady(p);

      // Ensure expanded search box
      const reopenBtn = aside.getByRole('button', {
        name: '선택된 사례 요약 카드 다시 클릭해 목록 열기',
      });
      if (await reopenBtn.isVisible().catch(() => false)) {
        await reopenBtn.click();
      }
      await aside.getByRole('button', { name: '전체 업종', exact: true }).click();
      await aside.getByRole('button', { name: '전체 출처', exact: true }).click();

      const searchInput = p.locator('#case-search-input');

      for (let i = 0; i < samples.length; i++) {
        if (Date.now() - globalStartMs > DEEP_BUDGET_MS - 120_000) {
          deepSummary.skippedDueToBudget = samples.length - i;
          api.warn('25분 상한 근접으로 잔여 샘플 스캔 조기 종료', `skipped=${deepSummary.skippedDueToBudget}`);
          break;
        }

        const item = samples[i];
        api.step(`[${i + 1}/${samples.length}] ${item.id} (${item.sampleReason})`);

        if (await reopenBtn.isVisible().catch(() => false)) {
          await reopenBtn.click();
        }
        const queryTokens = item.title
          .replace(/[·/()[\]<>,"']/g, ' ')
          .split(/\s+/)
          .filter((t) => t.length >= 2)
          .slice(0, 4)
          .join(' ');
        await searchInput.fill(queryTokens || item.title.slice(0, 24));
        await p.waitForTimeout(160);

        const matchCard = aside
          .locator('section[aria-label="사례 검색 및 선택"] button[title]')
          .first();
        if (!(await matchCard.isVisible().catch(() => false))) {
          deepSummary.unmatchedSearchCases.push(item.id);
          continue;
        }

        await matchCard.click();
        await p.waitForTimeout(140);
        await waitFontsReady(p);

        const screenOv = await measureA4PagesOverflow(p, 'main');
        const p1 = screenOv.pages[0];
        const p2 = screenOv.pages[1];
        deepSummary.checkedCount += 1;

        const failedPage = p1?.hasOverflow ? p1 : p2?.hasOverflow ? p2 : null;
        if (failedPage) {
          const snap =
            deepSummary.overflowCases.length < 15
              ? await c.captureScreenshot(p, `deep_overflow_${item.id}`)
              : null;
          deepSummary.overflowCases.push({
            id: item.id,
            pageNo: failedPage === p2 ? 2 : 1,
            industry: item.industry,
            sourceType: item.sourceType,
            sampleReason: item.sampleReason,
            title: item.title.slice(0, 60),
            pageOverflowPx: failedPage.pageOverflowPx,
            maxInnerOverflowPx: failedPage.maxInnerOverflowPx,
            footerClippedPx: failedPage.footerClippedPx,
            screenshot: snap,
          });
        }

        // Save checkpoint every 10 cases
        if ((i + 1) % 10 === 0 || i === samples.length - 1) {
          const cpPath = saveDeepCheckpoint(c.checkpointsDir, i + 1, {
            savedAt: new Date().toISOString(),
            processed: i + 1,
            totalSampled: samples.length,
            checkedCount: deepSummary.checkedCount,
            overflowCount: deepSummary.overflowCases.length,
            recentOverflows: deepSummary.overflowCases.slice(-5),
          });
          deepSummary.checkpointsSaved.push(path.basename(cpPath));
        }
      }

      api.setDetail('checkedCount', deepSummary.checkedCount);
      api.setDetail('overflowCount', deepSummary.overflowCases.length);
      if (deepSummary.overflowCases.length > 0) {
        const sampleList = deepSummary.overflowCases
          .slice(0, 5)
          .map((o) => `${o.id}[p${o.pageNo || 1}](inner+${o.maxInnerOverflowPx}px)`)
          .join(', ');
        await api.failWithSnap(
          `스마트 샘플 ${deepSummary.checkedCount}건 중 ${deepSummary.overflowCases.length}건 A4 넘침 감지: ${sampleList}`,
          '보통',
          'deep-a4-overflow'
        );
      } else {
        api.assert(
          deepSummary.checkedCount > 0,
          `스마트 샘플 ${deepSummary.checkedCount}건 A4 넘침 0건 통과`
        );
      }
    },
  });

  await runScenario(ctx, page, {
    id: 'D02-option-matrix-and-stress',
    name: '주요 옵션 조합 매트릭스(고밀도 A4 · 6개국어) 및 반복 전환 스트레스 테스트',
    featureGroup: 'Deep 옵션 매트릭스 & 스트레스',
    async fn(p, _c, api) {
      const aside = p.locator('aside');
      await aside.getByRole('button', { name: '제작 설정' }).click();
      await p.waitForTimeout(150);

      api.step('고밀도 옵션 조합 매트릭스 검증 (변주×계절×6개국어×서명란×흑백)');
      const variations = ['reconstruction', 'kyt_quiz', 'ox_compare'];
      const toggles = [
        { season: 'winter', lang: 'vi', sign: true, ink: false },
        { season: 'heatwave', lang: 'en', sign: true, ink: true },
        { season: 'winter', lang: 'zh', sign: true, ink: false },
        { season: 'monsoon', lang: 'th', sign: true, ink: false },
        { season: 'thaw', lang: 'km', sign: true, ink: false },
        { season: 'heatwave', lang: 'uz', sign: true, ink: false },
        { season: 'always', lang: 'none', sign: false, ink: false },
      ];

      const signSwitch = aside
        .locator('label', { hasText: 'TBM 교육 참석자 서명란' })
        .first()
        .getByRole('switch');
      const inkSwitch = aside
        .locator('label', { hasText: '흑백 인쇄 (토너 절약) 모드' })
        .first()
        .getByRole('switch');

      for (const combo of toggles) {
        await aside
          .getByRole('button', {
            name:
              combo.season === 'winter'
                ? '동절기'
                : combo.season === 'heatwave'
                  ? '혹서기'
                  : combo.season === 'monsoon'
                    ? '장마철'
                    : combo.season === 'thaw'
                      ? '해빙기'
                      : '상시',
            exact: true,
          })
          .click();
        await p.getByLabel(/외국어 병기/).selectOption(combo.lang);
        if ((await signSwitch.getAttribute('aria-checked')) !== String(combo.sign)) {
          await signSwitch.click();
        }
        if ((await inkSwitch.getAttribute('aria-checked')) !== String(combo.ink)) {
          await inkSwitch.click();
        }

        for (const v of variations) {
          await p.getByLabel('5. 교육 구성 변주 옵션').selectOption(v);
          await p.waitForTimeout(160);
          deepSummary.matrixChecks += 1;
          const ov = await measureA4PagesOverflow(p, 'main');
          const p1 = ov.pages[0];
          const p2 = ov.pages[1];
          if (!p1 || p1.hasOverflow || p2?.hasOverflow) {
            deepSummary.matrixFailures += 1;
            const bad = p1?.hasOverflow ? p1 : p2 || p1;
            api.warn(
              `고밀도 조합 A4 넘침(${v}/${combo.season}/${combo.lang}/sign=${combo.sign})`,
              bad ? `page ${bad.scrollHeight}/${bad.clientHeight}px, inner +${bad.maxInnerOverflowPx}px` : 'page missing'
            );
          }
        }
      }

      if (deepSummary.matrixFailures > 0) {
        await api.failWithSnap(
          `옵션 조합 매트릭스 ${deepSummary.matrixChecks}건 중 ${deepSummary.matrixFailures}건 A4 넘침 감지`,
          '보통',
          'matrix-a4-overflow'
        );
      } else {
        api.assert(true, `옵션 조합 매트릭스 ${deepSummary.matrixChecks}건 모두 A4 넘침 0건`);
      }

      api.step('2면 참고 별지 · 3면 TBM 증빙 별지 활성화 다업종×6개국어 A4 넘침 검증');
      const appendixSwitch = aside
        .locator('label', { hasText: '2면 참고 별지 출력' })
        .first()
        .getByRole('switch');
      const evidenceSwitch = aside
        .locator('label', { hasText: /TBM 증빙 별지 출력/ })
        .first()
        .getByRole('switch');
      if ((await appendixSwitch.getAttribute('aria-checked')) !== 'true') {
        await appendixSwitch.click();
      }
      if ((await evidenceSwitch.getAttribute('aria-checked')) !== 'true') {
        await evidenceSwitch.click();
      }
      await p.waitForTimeout(350);

      const multiPageCases = [
        { ind: '건설현장', lang: 'none' },
        { ind: '제조업', lang: 'none' },
        { ind: '서비스업', lang: 'none' },
        { ind: '건설현장', lang: 'en' },
        { ind: '건설현장', lang: 'vi' },
        { ind: '건설현장', lang: 'zh' },
        { ind: '건설현장', lang: 'th' },
        { ind: '건설현장', lang: 'km' },
        { ind: '건설현장', lang: 'uz' },
        { ind: '제조업', lang: 'vi' },
      ];
      let multiPageChecks = 0;
      let multiPageFailures = 0;
      for (const mc of multiPageCases) {
        await aside.getByRole('button', { name: mc.ind, exact: true }).click();
        await p.getByLabel(/외국어 병기/).selectOption(mc.lang);
        await waitFontsReady(p);
        await p.waitForTimeout(260);
        const ov3 = await measureA4PagesOverflow(p, 'main');
        multiPageChecks += 1;
        const badIdx = ov3.pages.findIndex((pg, idx) => idx < 3 && pg.hasOverflow);
        if (ov3.pages.length < 3 || badIdx !== -1) {
          multiPageFailures += 1;
          const bad = badIdx !== -1 ? ov3.pages[badIdx] : null;
          api.warn(
            `2·3면 별지 A4 넘침(${mc.ind}/${mc.lang})`,
            `pages=${ov3.pages.length}${bad ? `, P${badIdx + 1} ${bad.scrollHeight}/${bad.clientHeight}px inner+${bad.maxInnerOverflowPx}px` : ''}`
          );
        }
      }
      // Restore switches & language cleanly
      await p.getByLabel(/외국어 병기/).selectOption('none');
      if ((await evidenceSwitch.getAttribute('aria-checked')) === 'true') {
        await evidenceSwitch.click();
      }
      if ((await appendixSwitch.getAttribute('aria-checked')) === 'true') {
        await appendixSwitch.click();
      }
      await p.waitForTimeout(200);
      if (multiPageFailures > 0) {
        await api.failWithSnap(
          `2·3면 별지 검증 ${multiPageChecks}건 중 ${multiPageFailures}건 넘침/미렌더링 감지`,
          '보통',
          'multipage-a4-overflow'
        );
      } else {
        api.assert(true, `2·3면 별지(참고·증빙) 다업종×6개국어 ${multiPageChecks}건 A4 넘침 0건`);
      }

      api.step('반복 전환 스트레스 테스트 (업종·형식·재생성 20회 연속 전환)');
      const inds = ['건설현장', '제조업', '서비스업'];
      const formats = ['OPS (A4)', '슬라이드', '카드뉴스'];
      for (let i = 0; i < 20; i++) {
        await aside.getByRole('button', { name: inds[i % inds.length], exact: true }).click();
        await aside.getByRole('button', { name: formats[i % formats.length], exact: true }).click();
        if (i % 2 === 0) {
          await aside.getByRole('button', { name: '다른 사례로 새로운 교육자료 제작' }).click();
        }
        await p.waitForTimeout(80);
        deepSummary.stressIterations += 1;
      }
      await aside.getByRole('button', { name: 'OPS (A4)', exact: true }).click();
      await waitFontsReady(p);
      await p.waitForTimeout(250);
      api.assert(
        await p.locator('main .ops-print-page').first().isVisible(),
        `연속 전환 스트레스 테스트 ${deepSummary.stressIterations}회 완료 후 OPS 정상 렌더링`
      );
    },
  });

  ctx.deepMetrics = deepSummary;
  return deepSummary;
}
