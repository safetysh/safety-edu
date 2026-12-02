import { waitFontsReady } from '../lib/monitors.mjs';

async function getActiveCaseCode(page) {
  const txt = await page.locator('main').first().innerText();
  const m = txt.match(/사례코드:\s*([A-Z0-9-]+)/);
  return m ? m[1] : '';
}

export const scenario02IndustrySourceWorktype = {
  id: 'S02-industry-source-worktype',
  name: '업종(3종) · 출처 필터(3종) · 기인물 기준 1차 분류 · 정밀 필터(3축) · 재생성',
  featureGroup: '제작 설정 핵심 탐색',
  async fn(page, _ctx, api) {
    const aside = page.locator('aside');

    // Ensure 제작 설정 tab active
    await aside.getByRole('button', { name: '제작 설정' }).click();

    api.step('업종 전환: 제조업 및 서비스업 샤드 로드 및 기인물 1차 목록 전환');
    for (const ind of ['제조업', '서비스업', '건설현장']) {
      await aside.getByRole('button', { name: ind, exact: true }).click();
      await page.waitForFunction(
        (targetInd) => {
          const header = document.querySelector('main .ops-print-page header');
          const sel = document.getElementById('work-type-select');
          return Boolean(
            header &&
              header.textContent &&
              header.textContent.includes(targetInd) &&
              sel &&
              sel.options.length > 5
          );
        },
        ind,
        { timeout: 10_000 }
      );
      await waitFontsReady(page);
      await page.waitForTimeout(250);

      const optCount = await page.locator('#work-type-select option').count();
      const opsHeaderText = await page.locator('main .ops-print-page header').first().innerText();
      api.assert(
        optCount > 5 && opsHeaderText.includes(ind),
        `업종「${ind}」 전환 시 기인물 1차 옵션(${optCount}개) 및 OPS 헤더 반영`,
        { detail: `options=${optCount}` }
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

    api.step('기인물 1차 분류 변경 및 3축 정밀 필터(공종·세부공정·위험요인) 연동 확인');
    const targetEquipCode = 'roof_skylight';
    const targetEquipLabel = '지붕·채광창·패널';
    await page.locator('#work-type-select').selectOption(targetEquipCode);
    await page.waitForTimeout(250);
    const wtHeader = await page.locator('main .ops-print-page header').first().innerText();
    api.assert(
      wtHeader.includes(targetEquipLabel),
      `기인물「${targetEquipLabel}」 선택 시 OPS 헤더 라벨 갱신`
    );

    const taxBtn = aside.locator('button[aria-controls="basic-taxonomy-drilldown-panel"]');
    await taxBtn.click();
    await page.waitForTimeout(200);
    const tradeOptCount = await page.locator('#tax-trade-select option').count();
    api.assert(
      tradeOptCount > 1,
      `정밀 필터 공종(대분류) 드릴다운 옵션 로드 확인 (${tradeOptCount}개)`
    );
    await taxBtn.click();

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
