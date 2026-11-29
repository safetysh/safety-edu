import { waitFontsReady } from '../lib/monitors.mjs';

export const scenario04SearchAndPagination = {
  id: 'S04-search-and-pagination',
  name: '사례 검색 탭 · 다중 키워드 · 업종/출처 칩 · 페이지네이션 · 요약 접힘/전환',
  featureGroup: '사례 검색 & 고정',
  async fn(page, _ctx, api) {
    const aside = page.locator('aside');

    api.step('사례 검색 탭 진입 및 전 업종 DB 로드 대기');
    await aside.getByRole('button', { name: /사례 검색/ }).click();
    await page.waitForFunction(
      () => {
        const el = document.querySelector('aside');
        return el && !el.innerText.includes('전 업종 로드 중') && /전체 DB 검색 \([\d,]+건\)/.test(el.innerText);
      },
      null,
      { timeout: 15_000 }
    );
    await waitFontsReady(page);

    const searchHeadingText = await aside.locator('h2').first().innerText();
    const countMatch = searchHeadingText.match(/\(([\d,]+)건\)/);
    const totalSearchCount = countMatch ? Number(countMatch[1].replace(/,/g, '')) : 0;
    api.setDetail('totalSearchCount', totalSearchCount);
    api.assert(
      totalSearchCount >= 7000,
      '전 업종 DB 로드 후 전체 검색 결과 7,000건 이상 노출',
      { detail: `count=${totalSearchCount}` }
    );

    api.step('업종 칩(제조업) 및 출처 칩(SIF 분석) 필터 검증');
    await aside.getByRole('button', { name: '제조업', exact: true }).click();
    await page.waitForTimeout(200);
    const mfgText = await aside.locator('h2').first().innerText();
    const mfgCount = Number((mfgText.match(/\(([\d,]+)건\)/)?.[1] || '0').replace(/,/g, ''));
    api.assert(
      mfgCount > 0 && mfgCount < totalSearchCount,
      '업종 칩「제조업」 클릭 시 결과 건수 축소 반영',
      { detail: `mfgCount=${mfgCount}` }
    );

    await aside.getByRole('button', { name: 'SIF 분석', exact: true }).click();
    await page.waitForTimeout(200);
    const mfgSifText = await aside.locator('h2').first().innerText();
    const mfgSifCount = Number((mfgSifText.match(/\(([\d,]+)건\)/)?.[1] || '0').replace(/,/g, ''));
    api.assert(
      mfgSifCount > 0 && mfgSifCount <= mfgCount,
      '출처 칩「SIF 분석」 중첩 필터 반영',
      { detail: `mfgSifCount=${mfgSifCount}` }
    );

    api.step('검색어 다중 토큰 입력, 0건 메시지, 검색어 지우기 버튼 검증');
    const searchInput = page.locator('#case-search-input');
    await searchInput.fill('절대존재하지않는테스트키워드XYZ999');
    await page.waitForTimeout(250);
    api.assert(
      await aside.getByText('검색 조건과 일치하는 사례가 없습니다.').isVisible(),
      '미일치 키워드 입력 시 빈 결과 안내 메시지 표시'
    );

    await aside.getByRole('button', { name: '검색어 지우기' }).click();
    await page.waitForTimeout(200);
    api.assert((await searchInput.inputValue()) === '', '「검색어 지우기」 클릭 시 입력창 초기화');

    await aside.getByRole('button', { name: '전체 업종', exact: true }).click();
    await aside.getByRole('button', { name: '전체 출처', exact: true }).click();
    await searchInput.fill('지게차');
    await page.waitForTimeout(250);
    const forkliftHeading = await aside.locator('h2').first().innerText();
    const forkliftCount = Number((forkliftHeading.match(/\(([\d,]+)건\)/)?.[1] || '0').replace(/,/g, ''));
    api.assert(forkliftCount >= 10, '키워드「지게차」 검색 결과 정상 반환', { detail: `count=${forkliftCount}` });

    api.step('페이지네이션 다음/이전 버튼 동작 검증');
    const nextBtn = aside.getByRole('button', { name: '다음' });
    const prevBtn = aside.getByRole('button', { name: '이전' });
    await nextBtn.click();
    await page.waitForTimeout(150);
    api.assert(
      await aside.getByText(/^2 \/ \d+$/).isVisible(),
      '페이지네이션「다음」 클릭 시 2페이지로 이동'
    );
    await prevBtn.click();
    await page.waitForTimeout(150);
    api.assert(
      await aside.getByText(/^1 \/ \d+$/).isVisible(),
      '페이지네이션「이전」 클릭 시 1페이지로 복귀'
    );

    api.step('검색 결과 사례 클릭 -> 요약 카드 자동 접힘 -> ◀/▶ 빠른 전환 -> 목록 열기 -> 추천 사례로 전환');
    const searchSection = aside.locator('section[aria-label="사례 검색 및 선택"]');
    const firstCard = searchSection.locator('button[title]').first();
    const firstCardTitle = await firstCard.locator('p').innerText();
    await firstCard.click();
    await page.waitForTimeout(250);

    const collapsedCard = aside.getByRole('button', {
      name: '선택된 사례 요약 카드 다시 클릭해 목록 열기',
    });
    api.assert(
      await collapsedCard.isVisible(),
      '검색 사례 선택 시 STEP 1 목록이 요약 카드로 자동 접힘'
    );
    const opsTitle = await page.locator('main .ops-print-page h1').first().innerText();
    api.assert(
      opsTitle.trim() === firstCardTitle.trim(),
      '선택한 검색 사례 제목이 OPS 1면 헤더에 즉시 반영됨',
      { detail: `ops="${opsTitle.slice(0, 40)}"` }
    );

    // Quick step next result
    await aside.getByRole('button', { name: '다음 검색 사례로 전환' }).click();
    await page.waitForTimeout(250);
    const steppedTitle = await page.locator('main .ops-print-page h1').first().innerText();
    api.assert(
      steppedTitle.trim() !== firstCardTitle.trim() || forkliftCount <= 1,
      '요약 카드 ▶ 버튼 클릭 시 다음 검색 사례로 즉시 전환'
    );

    // Reopen list by clicking collapsed card
    await collapsedCard.click();
    await page.waitForTimeout(200);
    api.assert(
      await page.locator('#case-search-input').isVisible(),
      '요약 카드 재클릭 시 검색 목록 복원'
    );

    // Clear pinned case & return to 기본 탭
    await aside.getByRole('button', { name: '추천 사례로 전환' }).click();
    await page.waitForTimeout(250);
    const pinBtnStillVisible = await aside.getByRole('button', { name: '추천 사례로 전환' }).isVisible().catch(() => false);
    api.assert(!pinBtnStillVisible, '「추천 사례로 전환」 클릭 시 고정 사례 해제 완료');

    await searchInput.fill('');
    await aside.getByRole('button', { name: '제작 설정' }).click();
    await page.waitForTimeout(150);
  },
};
