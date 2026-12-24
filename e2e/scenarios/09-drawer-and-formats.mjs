import { waitFontsReady } from '../lib/monitors.mjs';
import { captureAndValidateDownload, triggerAndWaitForToast } from '../lib/validators.mjs';

export const scenario09DrawerAndFormats = {
  id: 'S09-drawer-and-formats',
  name: '법령·지침·영상 참고 서랍(3탭) · 슬라이드 5장(키보드 단축키·편집) · 4컷 카드뉴스(PNG/복사/ZIP)',
  featureGroup: '참고 서랍 & 슬라이드/카드뉴스',
  async fn(page, ctx, api) {
    const aside = page.locator('aside');

    api.step('법령·지침·영상 참고 서랍 열기 및 3개 탭(최신 법령/코샤가이드/영상·OPS) + Escape 닫기');
    await page.locator('main').first().getByRole('button', { name: '법령·지침·영상 참고' }).click();
    const drawer = page.getByRole('dialog', { name: '법령·지침·공단 미디어 참고 서랍' });
    await drawer.waitFor({ state: 'visible', timeout: 4000 });
    await waitFontsReady(page);

    const lawsText = await drawer.innerText();
    api.assert(
      lawsText.includes('1순위 강제 법규') && lawsText.includes('국가법령정보센터'),
      '참고 서랍「최신 법령」탭 1순위 강제 법규 및 law.go.kr 링크 표시'
    );

    await drawer.getByRole('button', { name: /코샤가이드/ }).click();
    await page.waitForTimeout(150);
    const guidesText = await drawer.innerText();
    api.assert(
      guidesText.includes('KOSHA GUIDE') || guidesText.includes('매칭된 기술지원규정이 없습니다'),
      '참고 서랍「코샤가이드」탭 정상 전환'
    );

    await drawer.getByRole('button', { name: /영상·OPS/ }).click();
    await page.waitForTimeout(150);
    const mediaText = await drawer.innerText();
    api.assert(
      mediaText.includes('한국어 공단 공식 자료'),
      '참고 서랍「영상·OPS」탭 공단 공식 자료 표시'
    );
    await api.snap('legal_drawer_media');

    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    api.assert(
      !(await drawer.isVisible().catch(() => false)),
      'Escape 키 입력 시 법령·지침 참고 서랍 닫힘'
    );

    api.step('전기·감전 사례 법령 서랍(제321조) HTML 태그 누출 여부 점검');
    await aside.getByRole('button', { name: /사례 검색/ }).click();
    await page.waitForTimeout(200);
    const reopenCard = aside.getByRole('button', {
      name: '선택된 사례 요약 카드 다시 클릭해 목록 열기',
    });
    if (await reopenCard.isVisible().catch(() => false)) {
      await reopenCard.click();
    }
    await page.locator('#case-search-input').fill('감전 분전반');
    await page.waitForTimeout(250);
    const elecCard = aside.locator('section[aria-label="사례 검색 및 선택"] button[title]').first();
    if (await elecCard.isVisible().catch(() => false)) {
      await elecCard.click();
      await page.waitForTimeout(250);
    }
    await page.locator('main').first().getByRole('button', { name: '법령·지침·영상 참고' }).click();
    await drawer.waitFor({ state: 'visible', timeout: 4000 });
    await drawer.getByRole('button', { name: /최신 법령/ }).click();
    await page.waitForTimeout(150);
    const elecLawText = await drawer.innerText();
    const leakedTagMatch = elecLawText.match(/<\/(?:img|div|span|p|br|em|table|tr|td)>/i);
    if (leakedTagMatch) {
      await api.failWithSnap(
        `법령 참고 서랍 조문 본문에 원본 HTML 태그(${leakedTagMatch[0]}) 그대로 노출됨`,
        '보통',
        'html-tag-leak'
      );
    } else {
      api.assert(true, '법령 참고 서랍 조문 본문에 미정제 HTML 태그 누출 없음');
    }
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
    await aside.getByRole('button', { name: '추천 사례로 전환' }).click().catch(() => {});
    await aside.getByRole('button', { name: '제작 설정' }).click();
    await page.waitForTimeout(200);

    api.step('출력 형식「슬라이드」전환 -> 버튼 & ArrowRight/ArrowLeft 단축키로 1~5장 순회');
    await aside.getByRole('button', { name: '슬라이드', exact: true }).click();
    await page.getByRole('button', { name: '다음 슬라이드' }).waitFor({ state: 'visible', timeout: 8000 });
    await waitFontsReady(page);
    await page.waitForTimeout(150);

    // Move 1 -> 2 -> 3 -> 4 -> 5 using ArrowRight & Next button
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(150);
    api.assert(
      (await page.locator('main').first().innerText()).includes('2 / 5'),
      '키보드 ArrowRight 단축키로 슬라이드 2장 이동'
    );

    await page.getByRole('button', { name: '다음 슬라이드' }).click();
    await page.waitForTimeout(150);
    api.assert(
      (await page.locator('main').first().innerText()).includes('3 / 5'),
      '「다음 슬라이드」버튼 클릭으로 슬라이드 3장 이동'
    );

    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(150);
    api.assert(
      (await page.locator('main').first().innerText()).includes('4 / 5'),
      '슬라이드 4장(예방대책·유사공정) 이동 확인'
    );

    // Test Slide 4 inline edit + reset
    await page.locator('main').first().getByRole('button', { name: '추가', exact: true }).click();
    await page.waitForTimeout(150);
    api.assert(
      (await page.locator('main').first().innerText()).includes('현장 추가 안전대책을 입력하세요.'),
      '슬라이드 4장 예방대책 추가 동작 확인'
    );
    await page.locator('main').first().getByRole('button', { name: /원문 복원|권고안 복원|가이드 복원/ }).first().click();
    await page.waitForTimeout(150);

    // Move to Slide 5 (TBM + KYT)
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(150);
    api.assert(
      (await page.locator('main').first().innerText()).includes('5 / 5'),
      '슬라이드 5장(TBM·KYT) 이동 확인'
    );

    // Toggle KYT hide/show on Slide 5
    await page.locator('main').first().getByRole('button', { name: '숨김' }).click();
    await page.waitForTimeout(150);
    api.assert(
      (await page.locator('main').first().innerText()).includes('토의 기록:'),
      '슬라이드 5장 KYT 정답 숨김 토글 정상'
    );
    await page.locator('main').first().getByRole('button', { name: '정답' }).click();
    await page.waitForTimeout(150);

    // Test ArrowLeft back to slide 4 & thumbnail click to slide 1
    await page.keyboard.press('ArrowLeft');
    await page.waitForTimeout(150);
    api.assert(
      (await page.locator('main').first().innerText()).includes('4 / 5'),
      '키보드 ArrowLeft 단축키로 이전 슬라이드(4장) 이동'
    );
    await page.locator('main').first().getByRole('button', { name: /1장/ }).click();
    await page.waitForTimeout(150);
    await api.snap('slide_1_cover');

    api.step('출력 형식「카드뉴스」전환 -> 4컷 렌더링 -> 개별 PNG 저장 · 복사 · 4장 ZIP 다운로드');
    await aside.getByRole('button', { name: '카드뉴스', exact: true }).click();
    await waitFontsReady(page);
    await page.waitForTimeout(250);

    const cardText = await page.locator('main').first().innerText();
    api.assert(
      cardText.includes('카드 1 · 표지·구호') &&
        cardText.includes('카드 2 · 재해개요·원인') &&
        cardText.includes('카드 3 · 관행X vs 원칙O') &&
        cardText.includes('카드 4 · 5분 TBM 체크'),
      '4컷 카드뉴스 전체 4장 렌더링 완료'
    );
    await api.snap('cardnews_4cards');

    const card1Png = await captureAndValidateDownload(page, ctx, {
      label: '카드뉴스 1번 PNG (1080×1080)',
      kind: 'png',
      triggerFn: () => page.locator('main').first().getByRole('button', { name: 'PNG 저장' }).first().click(),
    });
    api.assert(
      card1Png.valid && card1Png.width === 1080 && card1Png.height === 1080,
      `카드뉴스 1번 PNG 해상도 실측 통과 (${card1Png.width}×${card1Png.height}px, ${card1Png.sizeBytes}B)`,
      { detail: card1Png.notes }
    );

    const cardCopyToast = await triggerAndWaitForToast(page, () =>
      page.locator('main').first().getByRole('button', { name: '복사', exact: true }).first().click()
    );
    api.assert(
      cardCopyToast.includes('클립보드에 복사되었습니다'),
      '카드뉴스 1번 클립보드 이미지 복사 성공',
      { detail: cardCopyToast }
    );

    const zipRes = await captureAndValidateDownload(page, ctx, {
      label: '카드뉴스 4컷 ZIP',
      kind: 'zip',
      triggerFn: () => page.locator('main').first().getByRole('button', { name: '4장 한번에 ZIP 다운로드' }).click(),
      timeoutMs: 60_000,
    });
    api.assert(
      zipRes.valid && zipRes.notes.includes('PNG entries: 4'),
      `카드뉴스 4컷 ZIP 생성 및 PK 시그니처/PNG 4개 검증 완료 (${zipRes.sizeBytes}B, ${zipRes.notes})`
    );

    // Return to OPS format
    await aside.getByRole('button', { name: 'OPS (A4)' }).click();
    await page.waitForTimeout(200);
  },
};
