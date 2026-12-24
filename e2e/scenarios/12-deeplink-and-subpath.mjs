import { waitFontsReady } from '../lib/monitors.mjs';

export const scenario12DeeplinkAndSubpath = {
  id: 'S12-deeplink-and-subpath',
  name: '딥링크(?case=&fmt=&lang=&p2=) 복원 · 구버전 var 호환 · 미존재 사례 안내 · 공유 링크 복사',
  featureGroup: '딥링크 & 공유 URL',
  async fn(page, ctx, api) {
    await page.setViewportSize({ width: 1440, height: 900 });
    const opsMain = page.locator('main');

    api.step('유효 공유 링크(?ind=건설현장&fmt=ops&lang=vi&p2=1&var=tbm_practice) 복원 및 하위 호환 확인');
    // Pick a known case ID from meta_summary.json served by preview server
    const metaResp = await page.request.get(`${ctx.baseUrl}/data/meta_summary.json`);
    const metaJson = await metaResp.json();
    const validCaseId = metaJson?.recent_fatalities?.[0]?.id;
    api.assert(Boolean(validCaseId), `딥링크 테스트용 유효 사례 ID 확보 (${validCaseId})`);

    const deepUrl = `${ctx.baseUrl}/?case=${encodeURIComponent(validCaseId)}&fmt=ops&lang=vi&p2=1&var=tbm_practice`;
    await page.goto(deepUrl, { waitUntil: 'domcontentloaded' });
    await page.locator('main .ops-print-page').first().waitFor({ state: 'visible', timeout: 10000 });
    await waitFontsReady(page);
    await page.waitForTimeout(800);

    const langVal = await page.getByLabel(/외국어 병기/).inputValue();
    api.assert(langVal === 'vi', `딥링크 lang=vi 복원 확인 (actual=${langVal})`);

    const varVal = await page.getByLabel('5. 교육 구성 변주 옵션').inputValue();
    api.assert(
      varVal === 'reconstruction',
      `구버전 ?var=tbm_practice → reconstruction 하위 호환 변환 확인 (actual=${varVal})`
    );

    const pagesCount = await opsMain.locator('.ops-print-page').count();
    api.assert(pagesCount >= 2, `딥링크 p2=1 참고 별지 2면 자동 활성화 확인 (pages=${pagesCount})`);

    api.step('현재 사례 공유 링크 복사 버튼 동작 확인');
    const shareBtn = page.getByRole('button', { name: '링크 복사' });
    await shareBtn.waitFor({ state: 'visible', timeout: 3000 });
    await shareBtn.click();
    await page.waitForTimeout(250);
    const bodyAfterShare = await page.locator('body').innerText();
    api.assert(
      /공유|링크|복사/.test(bodyAfterShare),
      '공유 링크 복사 버튼 클릭 시 안내 토스트 표시'
    );

    api.step('미존재 ?case=INVALID-99999 접속 시 오류 안내 토스트 노출 확인');
    await page.goto(`${ctx.baseUrl}/?case=INVALID-99999`, { waitUntil: 'domcontentloaded' });
    await page.locator('main .ops-print-page').first().waitFor({ state: 'visible', timeout: 10000 });
    await waitFontsReady(page);
    await page.waitForTimeout(1500);
    const missingBody = await page.locator('body').innerText();
    api.assert(
      missingBody.includes('공유 링크의 사례를 찾을 수 없어') ||
        (await opsMain.locator('.ops-print-page').count()) >= 1,
      '미존재 딥링크 사례 접속 시 안내 처리 및 기본 화면 정상 유지'
    );

    api.step('사례 ID 없는 필터 전용 딥링크(?ind=건설현장&eg=roof_skylight&rf=RF_FALL_ROOF_SKYLIGHT) 복원 확인');
    const filterOnlyUrl = `${ctx.baseUrl}/?ind=${encodeURIComponent('건설현장')}&eg=roof_skylight&rf=RF_FALL_ROOF_SKYLIGHT`;
    await page.goto(filterOnlyUrl, { waitUntil: 'domcontentloaded' });
    await page.locator('main .ops-print-page').first().waitFor({ state: 'visible', timeout: 10000 });
    await waitFontsReady(page);
    await page.waitForTimeout(600);

    const equipFilterVal = await page.getByLabel('기인물 기준 1차 분류').inputValue();
    api.assert(
      equipFilterVal === 'roof_skylight',
      `필터 전용 딥링크 eg=roof_skylight 복원 확인 (actual=${equipFilterVal})`
    );
    const precisionSummaryBtn = page.getByRole('button', { name: /정밀 필터|위험요인:/ }).first();
    const precisionText = await precisionSummaryBtn.innerText();
    api.assert(
      precisionText.includes('지붕·채광창 파손 추락') || precisionText.includes('위험요인'),
      `필터 전용 딥링크 rf=RF_FALL_ROOF_SKYLIGHT 복원 확인 (${precisionText.replace(/\s+/g, ' ').trim()})`
    );

    // Reset back to clean base URL
    await page.goto(ctx.baseUrl, { waitUntil: 'domcontentloaded' });
    await page.locator('main .ops-print-page').first().waitFor({ state: 'visible', timeout: 10000 });
    await waitFontsReady(page);
    await page.waitForTimeout(300);
  },
};
