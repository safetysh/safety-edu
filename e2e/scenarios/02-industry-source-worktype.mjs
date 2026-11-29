import { waitFontsReady } from '../lib/monitors.mjs';

async function getActiveCaseCode(page) {
  const txt = await page.locator('main').first().innerText();
  const m = txt.match(/사례코드:\s*([A-Z0-9-]+)/);
  return m ? m[1] : '';
}

export const scenario02IndustrySourceWorktype = {
  id: 'S02-industry-source-worktype',
  name: '업종(3종) · 출처 필터(3종) · 세부 작업유형 · 재생성(다른 사례)',
  featureGroup: '제작 설정 핵심 탐색',
  async fn(page, _ctx, api) {
    const aside = page.locator('aside');

    // Ensure 제작 설정 tab active
    await aside.getByRole('button', { name: '제작 설정' }).click();

    api.step('업종 전환: 제조업 및 서비스업 샤드 로드 및 사례 전환');
    for (const [ind, expectedWorkType] of [
      ['제조업', '컨베이어·회전체 점검/청소'],
      ['서비스업', '물류창고 상하차·지게차 작업'],
      ['건설현장', '이동식 비계·사다리 작업'],
    ]) {
      await aside.getByRole('button', { name: ind, exact: true }).click();
      await page.waitForFunction(
        (targetWt) => {
          const sel = document.getElementById('work-type-select');
          return sel && sel.value === targetWt;
        },
        expectedWorkType,
        { timeout: 10_000 }
      );
      await waitFontsReady(page);
      await page.waitForTimeout(250);

      const selectVal = await page.locator('#work-type-select').inputValue();
      const opsHeaderText = await page.locator('main .ops-print-page header').first().innerText();
      api.assert(
        selectVal === expectedWorkType && opsHeaderText.includes(ind),
        `업종「${ind}」 전환 시 세부 작업유형(${expectedWorkType}) 및 OPS 헤더 반영`,
        { detail: `select=${selectVal}` }
      );
    }

    api.step('출처 필터 탭 전환: 최신 사망속보 / SIF 공식 분석 / 전체 재해사례');
    await aside.getByRole('button', { name: /최신 사망속보/ }).click();
    await page.waitForTimeout(250);
    const fatalityCode = await getActiveCaseCode(page);
    const fatalityOpsText = await page.locator('main .ops-print-page').first().innerText();
    api.assert(
      fatalityCode.startsWith('FATAL-') && fatalityOpsText.includes('최신 사망속보'),
      '출처 필터「최신 사망속보」 선택 시 FATAL- 사례 및 속보 배지 표시',
      { detail: `code=${fatalityCode}` }
    );

    await aside.getByRole('button', { name: /SIF 공식 분석/ }).click();
    await page.waitForTimeout(250);
    const sifCode = await getActiveCaseCode(page);
    const sifOpsText = await page.locator('main .ops-print-page').first().innerText();
    api.assert(
      sifCode.startsWith('SIF-') && sifOpsText.includes('공단 SIF 공식 분석'),
      '출처 필터「SIF 공식 분석」 선택 시 SIF- 사례 및 SIF 배지 표시',
      { detail: `code=${sifCode}` }
    );

    await aside.getByRole('button', { name: /전체 재해사례/ }).click();
    await page.waitForTimeout(200);
    const allCode = await getActiveCaseCode(page);
    api.assert(Boolean(allCode), '출처 필터「전체 재해사례」 복귀 정상', { detail: `code=${allCode}` });

    api.step('세부 작업유형 드롭다운 변경 시 사례 및 헤더 갱신');
    const targetWt = '철골·지붕 고소 작업';
    await page.getByLabel('3. 세부 작업유형').selectOption(targetWt);
    await page.waitForTimeout(250);
    const wtHeader = await page.locator('main .ops-print-page header').first().innerText();
    api.assert(
      wtHeader.includes(targetWt),
      `세부 작업유형「${targetWt}」 선택 시 OPS 헤더 작업유형 갱신`
    );

    api.step('재생성 CTA(다른 사례로 새로운 교육자료 제작) 클릭 시 다른 사례로 변경');
    const beforeCode = await getActiveCaseCode(page);
    await aside.getByRole('button', { name: '다른 사례로 새로운 교육자료 제작' }).click();
    await page.waitForTimeout(250);
    const afterCode = await getActiveCaseCode(page);
    api.assert(
      Boolean(afterCode) && afterCode !== beforeCode,
      '재생성 버튼 클릭 시 직전과 다른 사례로 전환됨',
      { detail: `${beforeCode} -> ${afterCode}` }
    );
    await api.snap('after_regenerate');
  },
};
