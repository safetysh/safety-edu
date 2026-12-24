import { waitFontsReady } from '../lib/monitors.mjs';
import { captureAndValidateDownload, measureA4PagesOverflow } from '../lib/validators.mjs';

// Minimal valid 1x1 PNG buffer (no external fixture file required)
const TINY_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

export const scenario13TbmEvidenceSheet = {
  id: 'S13-tbm-evidence-sheet',
  name: 'TBM 실시 증빙 별지 (20인 서명부 · A4 넘침 · SVG 차단 · 현장 사진 업로드/제거 · PNG 저장)',
  featureGroup: 'TBM 증빙 별지 (3면)',
  async fn(page, ctx, api) {
    await page.setViewportSize({ width: 1440, height: 900 });
    const aside = page.locator('aside');
    await aside.getByRole('button', { name: '제작 설정' }).click();
    await page.waitForTimeout(150);

    api.step('TBM 증빙 별지 스위치 활성화 및 20인 서명부 렌더링 · A4 넘침 확인');
    const evidenceSwitch = aside
      .locator('label', { hasText: /TBM 증빙 별지 출력/ })
      .first()
      .getByRole('switch');
    await evidenceSwitch.waitFor({ state: 'visible', timeout: 3000 });
    if ((await evidenceSwitch.getAttribute('aria-checked')) !== 'true') {
      await evidenceSwitch.click();
    }
    await waitFontsReady(page);
    await page.waitForTimeout(400);

    const mainText = await page.locator('main').innerText();
    api.assert(
      mainText.includes('작업 전 5분 TBM 교육 실시 사진 대지 및 참석자 서명부 (20인)'),
      'TBM 증빙 별지 제목 및 20인 서명부 렌더링 확인'
    );

    const ov = await measureA4PagesOverflow(page, 'main');
    const evPage = ov.pages[ov.pages.length - 1];
    api.assert(
      Boolean(evPage) && !evPage.hasOverflow,
      'TBM 증빙 별지 A4 넘침 0건 확인',
      evPage
        ? {
            detail: `page ${evPage.scrollHeight}/${evPage.clientHeight}px, inner +${evPage.maxInnerOverflowPx}px, footer +${evPage.footerClippedPx}px`,
          }
        : undefined
    );

    api.step('현장 사진 슬롯 SVG 업로드 차단 및 유효 PNG 업로드/미리보기/제거 검증');
    const photoInput = page.locator('main input[type="file"][accept="image/*"]').first();
    api.assert((await photoInput.count()) >= 1, '증빙 별지 현장 사진 파일 입력 존재');

    // SVG upload must be rejected
    await photoInput.setInputFiles({
      name: 'blocked_xss.svg',
      mimeType: 'image/svg+xml',
      buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>', 'utf-8'),
    });
    await page.waitForTimeout(250);
    const afterSvgText = await page.locator('body').innerText();
    api.assert(
      /래스터|JPG\/PNG\/WebP|SVG|차단|첨부할 수 없/.test(afterSvgText),
      '증빙 별지 SVG 이미지 업로드 차단 안내 표시'
    );

    // Valid PNG upload -> preview and remove button appear
    await photoInput.setInputFiles({
      name: 'tbm_photo_1.png',
      mimeType: 'image/png',
      buffer: Buffer.from(TINY_PNG_BASE64, 'base64'),
    });
    await page.waitForTimeout(450);
    const removeBtn = page.getByRole('button', { name: '사진 1 제거' });
    await removeBtn.waitFor({ state: 'visible', timeout: 3000 });
    api.assert(await removeBtn.isVisible(), '유효 PNG 업로드 시 사진 1 미리보기 및 제거 버튼 노출');

    api.step('새로고침 후 IndexedDB 증빙 사진 드래프트 복원 확인');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('main .ops-print-page').first().waitFor({ state: 'visible', timeout: 10000 });
    await waitFontsReady(page);
    await page.waitForTimeout(350);
    await aside.getByRole('button', { name: '제작 설정' }).click();
    await page.waitForTimeout(150);
    const evidenceSwitchAfter = aside
      .locator('label', { hasText: /TBM 증빙 별지 출력/ })
      .first()
      .getByRole('switch');
    await evidenceSwitchAfter.waitFor({ state: 'visible', timeout: 3000 });
    if ((await evidenceSwitchAfter.getAttribute('aria-checked')) !== 'true') {
      await evidenceSwitchAfter.click();
    }
    await waitFontsReady(page);
    await page.waitForTimeout(400);
    const removeBtnAfterReload = page.getByRole('button', { name: '사진 1 제거' });
    await removeBtnAfterReload.waitFor({ state: 'visible', timeout: 3000 });
    api.assert(
      await removeBtnAfterReload.isVisible(),
      '페이지 새로고침 후 IndexedDB Blob 드래프트에서 사진 1 자동 복원 확인'
    );

    api.step('증빙 별지 PNG 저장 다운로드 실측 검증');
    const pngRes = await captureAndValidateDownload(page, ctx, {
      label: 'TBM 실시 증빙 별지 PNG',
      kind: 'png',
      triggerFn: () => page.getByRole('button', { name: '증빙 PNG 저장' }).click(),
    });
    api.assert(
      pngRes.valid && pngRes.width >= 1000,
      `TBM 증빙 별지 PNG 해상도 실측 통과 (${pngRes.width}×${pngRes.height}px, ${pngRes.sizeBytes}B)`,
      { detail: pngRes.notes }
    );

    // Remove uploaded photo -> confirm removed and disable switch cleanly
    await removeBtnAfterReload.click();
    await page.waitForTimeout(200);
    api.assert(
      (await removeBtnAfterReload.count()) === 0,
      '사진 1 제거 클릭 시 미리보기 및 드래프트 정리 확인'
    );
    if ((await evidenceSwitchAfter.getAttribute('aria-checked')) === 'true') {
      await evidenceSwitchAfter.click();
      await page.waitForTimeout(150);
    }
  },
};
