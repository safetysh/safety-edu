import { waitFontsReady } from '../lib/monitors.mjs';
import { measureA4PagesOverflow } from '../lib/validators.mjs';

export const scenario05SeasonalAndI18n = {
  id: 'S05-seasonal-and-i18n',
  name: '계절·기상 리스크 경고 필터(5종) · 대표 계절재해 바로 적용 · 외국어 병기(7종 · A4 넘침)',
  featureGroup: '계절 경고 & 다국어',
  async fn(page, _ctx, api) {
    const aside = page.locator('aside');
    const opsSheet = page.locator('main .ops-print-page').first();

    api.step('계절 리스크 4개 경보(동절기/해빙기/장마철/혹서기) 순회 및 OPS 리본 반영 확인');
    for (const [label, expectedBadge] of [
      ['동절기', '동절기 주의'],
      ['해빙기', '해빙기 주의'],
      ['장마철', '장마철 주의'],
      ['혹서기', '혹서기 주의'],
    ]) {
      await aside.getByRole('button', { name: label, exact: true }).click();
      await page.waitForTimeout(150);
      const opsText = await opsSheet.innerText();
      api.assert(
        opsText.includes(expectedBadge),
        `계절 필터「${label}」 클릭 시 OPS 상단 경고 리본(${expectedBadge}) 표시`
      );
    }

    api.step('대표 계절재해 바로 적용 CTA 동작 검증 (동절기 -> 밀폐공간·저장탱크·맨홀)');
    await aside.getByRole('button', { name: '동절기', exact: true }).click();
    await page.waitForTimeout(150);
    const applySeasonBtn = aside.getByRole('button', { name: /대표 계절재해.*바로 적용/ });
    if (await applySeasonBtn.isVisible()) {
      await applySeasonBtn.click();
      await page.waitForTimeout(300);
      const wtVal = await page.locator('#work-type-select').inputValue();
      api.assert(
        wtVal === 'confined_space',
        '동절기 대표 계절재해 CTA 클릭 시 기인물「밀폐공간·저장탱크·맨홀」(confined_space) 적용',
        { detail: `eq=${wtVal}` }
      );
    } else {
      api.assert(
        (await page.locator('#work-type-select').inputValue()) === 'confined_space',
        '이미 동절기 대표 계절재해 기인물 적용 상태'
      );
    }

    api.step('외국어 병기 선택 시 refs_media_i18n.json 지연 로드 및 6개 언어 병기 렌더링 확인');
    let i18nLoaded = false;
    const onResp = (res) => {
      if (res.url().includes('/data/refs_media_i18n.json') && res.status() === 200) {
        i18nLoaded = true;
      }
    };
    page.on('response', onResp);

    const langSelect = page.getByLabel(/외국어 병기/);
    try {
      for (const [code, nativeLabel] of [
        ['vi', 'Tiếng Việt'],
        ['en', 'English'],
        ['zh', '中文'],
        ['th', 'ภาษาไทย'],
        ['km', 'ភាសាខ្មែរ'],
        ['uz', 'Oʻzbekcha'],
      ]) {
        await langSelect.selectOption(code);
        await waitFontsReady(page);
        await page.waitForTimeout(300);
        const opsText = await opsSheet.innerText();
        api.assert(
          opsText.includes(nativeLabel),
          `외국어 병기「${code}」(${nativeLabel}) 선택 시 OPS에 병기 표기 반영`
        );
        const ov = await measureA4PagesOverflow(page, 'main');
        const p1 = ov.pages[0];
        api.assert(
          Boolean(p1) && !p1.hasOverflow,
          `외국어 병기「${code}」A4 1면 넘침 0건`,
          p1
            ? {
                detail: `page ${p1.scrollHeight}/${p1.clientHeight}px, inner +${p1.maxInnerOverflowPx}px, footer +${p1.footerClippedPx}px`,
              }
            : undefined
        );
      }
    } finally {
      page.off('response', onResp);
    }

    api.assert(i18nLoaded, '외국어 병기 활성화 시 refs_media_i18n.json 정적 파일 지연 로드 성공');

    api.step('화재·폭발 사례 외국어 병기 시 추락(비계) 오번역 방지 회귀 검증');
    await aside.getByRole('button', { name: /사례 검색/ }).click();
    await page.waitForTimeout(200);
    const reopenBtn = aside.getByRole('button', {
      name: '선택된 사례 요약 카드 다시 클릭해 목록 열기',
    });
    if (await reopenBtn.isVisible().catch(() => false)) {
      await reopenBtn.click();
    }
    await page.locator('#case-search-input').fill('화재 폭발');
    await page.waitForTimeout(250);
    const fireCard = aside.locator('section[aria-label="사례 검색 및 선택"] button[title]').first();
    if (await fireCard.isVisible().catch(() => false)) {
      await fireCard.click();
      await page.waitForTimeout(200);
      await page.getByLabel(/외국어 병기/).selectOption('en');
      await page.waitForTimeout(150);
      const fireOpsText = await opsSheet.innerText();
      api.assert(
        !fireOpsText.includes('Lock wheels! Check guardrails!') &&
          /flammables|fire|extinguisher|gas/i.test(fireOpsText),
        '화재·폭발 사례 영어 병기 시 비계 추락 오번역 대신 화재·폭발 전용 안전수칙 출력',
        { detail: fireOpsText.slice(-220) }
      );
      await aside.getByRole('button', { name: '추천 사례로 전환' }).click().catch(() => {});
    }
    await aside.getByRole('button', { name: '제작 설정' }).click();
    await page.waitForTimeout(150);
    await api.snap('seasonal_and_bilingual');

    // Reset back to 상시 / 병기 안 함
    await aside.getByRole('button', { name: '상시', exact: true }).click();
    await page.getByLabel(/외국어 병기/).selectOption('none');
    await page.waitForTimeout(150);
  },
};
