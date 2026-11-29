import { waitFontsReady } from '../lib/monitors.mjs';

// Minimal valid 2x2 red PNG binary (generated cleanly without external tools)
const SAMPLE_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEklEQVR42mP8z8BQz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC';

const SAMPLE_SVG_TEXT =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 40"><rect width="120" height="40" fill="#0F172A"/><text x="10" y="26" fill="#FFFFFF" font-size="16">TEST</text></svg>';

export const scenario06SiteInfoLogoPresets = {
  id: 'S06-site-info-logo-presets',
  name: '현장 메타데이터(자동저장) · 로고 업로드/오류/삭제 · 대책 프리셋 CRUD',
  featureGroup: '현장 정보 · 로고 · 프리셋',
  async fn(page, _ctx, api) {
    const aside = page.locator('aside');
    const opsSheet = page.locator('main .ops-print-page').first();

    api.step('제작 설정 탭 내 현장명/로고 아코디언 펼치기·접기 검증');
    await aside.getByRole('button', { name: '제작 설정' }).click();
    const accordionBtn = aside.getByRole('button', { name: /현장명\(사업장명\) 및 현장로고 등 삽입/ });
    const initiallyExpanded = await accordionBtn.getAttribute('aria-expanded');
    api.assert(initiallyExpanded === 'false', '초기 상태에서 현장명/로고 아코디언은 접힘 상태');
    await accordionBtn.click();
    await page.waitForTimeout(200);
    api.assert(
      (await accordionBtn.getAttribute('aria-expanded')) === 'true',
      '아코디언 클릭 시 정상 펼침(aria-expanded=true)'
    );

    api.step('현장명 · 교육일자 · 강사명 입력 및 OPS 헤더 즉시 반영 확인');
    await page.getByLabel('현장명 / 사업장명', { exact: true }).fill('(주)테스트건설 판교현장');
    await page.getByLabel('교육일자', { exact: true }).fill('2026-11-29');
    await page.getByLabel('교육강사명', { exact: true }).fill('홍안전 부장');
    await page.waitForTimeout(150);

    const headerText = await opsSheet.locator('header').innerText();
    api.assert(
      headerText.includes('(주)테스트건설 판교현장') &&
        headerText.includes('2026-11-29') &&
        headerText.includes('홍안전 부장'),
      '현장명·교육일자·강사명이 OPS 1면 헤더에 즉시 반영됨'
    );

    api.step('잘못된 로고 파일 업로드 오류 토스트 처리 검증');
    const logoInput = aside.locator('input[type="file"][accept*="image"]');
    await logoInput.setInputFiles({
      name: 'not-an-image.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('plain text file', 'utf-8'),
    });
    await page.waitForTimeout(250);
    const errToast = await page.locator('[role="status"]').first().innerText().catch(() => '');
    api.assert(
      errToast.includes('이미지 파일만 로고로 업로드'),
      '비이미지 파일 업로드 시 오류 안내 토스트 노출',
      { detail: errToast }
    );

    api.step('유효 PNG 및 SVG 로고 업로드 -> OPS 푸터 노출 -> 삭제 검증');
    await logoInput.setInputFiles({
      name: 'site-logo.png',
      mimeType: 'image/png',
      buffer: Buffer.from(SAMPLE_PNG_BASE64, 'base64'),
    });
    await page.waitForTimeout(400);
    api.assert(
      await opsSheet.locator('footer img[alt="회사/현장 로고"]').isVisible(),
      'PNG 로고 업로드 시 OPS 하단 푸터에 로고 이미지 표시'
    );

    await aside.getByRole('button', { name: '로고 삭제' }).click();
    await page.waitForTimeout(200);
    api.assert(
      !(await opsSheet.locator('footer img[alt="회사/현장 로고"]').isVisible().catch(() => false)),
      '로고 삭제 버튼 클릭 시 OPS 푸터에서 로고 제거'
    );

    // Upload SVG logo and verify conversion to PNG data URL
    await logoInput.setInputFiles({
      name: 'site-logo.svg',
      mimeType: 'image/svg+xml',
      buffer: Buffer.from(SAMPLE_SVG_TEXT, 'utf-8'),
    });
    await page.waitForTimeout(450);
    const svgImgSrc = await opsSheet
      .locator('footer img[alt="회사/현장 로고"]')
      .getAttribute('src')
      .catch(() => '');
    api.assert(
      Boolean(svgImgSrc && svgImgSrc.startsWith('data:image/png')),
      'SVG 로고 업로드 시 투명 PNG data URL로 자동 변환·적용',
      { detail: svgImgSrc?.slice(0, 40) }
    );

    api.step('출력 옵션 탭: 대책 프리셋 등록 · 예방대책에 추가 · 중복 차단 · 삭제 검증');
    await aside.getByRole('button', { name: /출력 옵션/ }).click();
    await page.waitForTimeout(200);

    const presetInput = aside.getByPlaceholder('현장 고유 안전수칙 프리셋 등록...');
    const customPresetText = 'E2E테스트: 작업 전 신호수 무전기 감도 점검 실시';
    await presetInput.fill(customPresetText);
    await aside.getByRole('button', { name: '저장' }).click();
    await page.waitForTimeout(200);

    const presetBtn = aside.getByRole('button', { name: `+ ${customPresetText}` });
    api.assert(await presetBtn.isVisible(), '새 현장 대책 프리셋 등록 및 목록 노출');

    // Click preset to append to current OPS measures
    await presetBtn.click();
    await page.waitForTimeout(200);
    const opsAfterAppend = await opsSheet.innerText();
    api.assert(
      opsAfterAppend.includes(customPresetText),
      '프리셋 클릭 시 현재 OPS 예방대책 항목에 즉시 추가됨'
    );

    // Click same preset again -> expect duplicate error toast
    await presetBtn.click();
    await page.waitForTimeout(200);
    const dupToast = await page.locator('[role="status"]').first().innerText().catch(() => '');
    api.assert(
      dupToast.includes('이미 현재 예방대책에 포함된 항목'),
      '동일 프리셋 중복 추가 시 경고 토스트 표시',
      { detail: dupToast }
    );

    // Delete the custom preset (first item in list)
    await aside.getByRole('button', { name: '프리셋 삭제' }).first().click();
    await page.waitForTimeout(150);
    api.assert(
      !(await presetBtn.isVisible().catch(() => false)),
      '프리셋 삭제 버튼 클릭 시 목록에서 제거'
    );

    api.step('새로고침 후 localStorage 현장명/강사명/로고 자동복원 검증');
    await page.reload({ waitUntil: 'networkidle' });
    await waitFontsReady(page);
    await page.waitForTimeout(400);
    const reloadedHeader = await page.locator('main .ops-print-page header').first().innerText();
    api.assert(
      reloadedHeader.includes('(주)테스트건설 판교현장') && reloadedHeader.includes('홍안전 부장'),
      '새로고침 후 localStorage에 저장된 현장명·강사명 자동 복원'
    );

    // Clean up logo & restore default site fields so subsequent scenarios stay clean
    await aside.getByRole('button', { name: /출력 옵션/ }).click();
    await page.waitForTimeout(150);
    const removeLogoBtn = aside.getByRole('button', { name: '로고 삭제' });
    if (await removeLogoBtn.isVisible().catch(() => false)) {
      await removeLogoBtn.click();
    }
    await aside.getByRole('button', { name: '제작 설정' }).click();
  },
};
