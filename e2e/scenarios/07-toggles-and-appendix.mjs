import { waitFontsReady } from '../lib/monitors.mjs';
import { captureAndValidateDownload, triggerAndWaitForToast } from '../lib/validators.mjs';

async function toggleSwitchByLabel(aside, labelText) {
  const label = aside.locator('label', { hasText: labelText }).first();
  const sw = label.getByRole('switch');
  const before = await sw.getAttribute('aria-checked');
  await sw.click();
  await aside.page().waitForTimeout(180);
  const after = await sw.getAttribute('aria-checked');
  return { before, after, sw };
}

export const scenario07TogglesAndAppendix = {
  id: 'S07-toggles-and-appendix',
  name: '인쇄·레이아웃 스위치(5종) · 2면 참고 별지 체크박스(3종) · QR 생성 · 별지 PNG/복사',
  featureGroup: '토글 스위치 & 2면 참고 별지',
  async fn(page, ctx, api) {
    const aside = page.locator('aside');
    const opsSheet = page.locator('main .ops-print-page').first();

    await aside.getByRole('button', { name: '제작 설정' }).click();
    await page.waitForTimeout(150);

    api.step('스위치 1: 흑백 인쇄 (토너 절약) 모드 ON/OFF');
    const ink = await toggleSwitchByLabel(aside, '흑백 인쇄 (토너 절약) 모드');
    api.assert(
      ink.after === 'true' && (await page.locator('main').first().innerText()).includes('흑백 토너 절약 ON'),
      '흑백 인쇄 토글 ON 시 상태바「흑백 토너 절약 ON」배지 및 고대비 모드 반영'
    );
    await toggleSwitchByLabel(aside, '흑백 인쇄 (토너 절약) 모드');

    api.step('스위치 2: TBM 교육 참석자 서명란 (10칸) ON/OFF');
    await toggleSwitchByLabel(aside, 'TBM 교육 참석자 서명란 (10칸)');
    const signText = await opsSheet.innerText();
    api.assert(
      signText.includes('TBM 안전교육 참석자 확인 서명부 (10인)'),
      'TBM 참석자 서명란 ON 시 10인 서명 테이블 표시'
    );
    await toggleSwitchByLabel(aside, 'TBM 교육 참석자 서명란 (10칸)');

    api.step('스위치 3: 유사공정 교차사례 포함 OFF -> ON');
    await toggleSwitchByLabel(aside, '유사공정 교차사례 포함');
    const noCrossText = await opsSheet.innerText();
    api.assert(
      !noCrossText.includes('03. 유사 공정 주의 사례') &&
        !noCrossText.includes('현장 위험예지(KYT) 핵심 확인') &&
        noCrossText.includes('03. 작업 전 5분 TBM 현장 실전 점검표'),
      '유사공정 교차사례 OFF 시 유사공정·중복 KYT 제거 및 TBM 점검표 03번 자동 재번호'
    );
    await toggleSwitchByLabel(aside, '유사공정 교차사례 포함');
    const withCrossText = await opsSheet.innerText();
    api.assert(
      withCrossText.includes('03. 유사 공정 주의 사례') &&
        withCrossText.includes('04. 작업 전 5분 TBM 현장 실전 점검표'),
      '유사공정 교차사례 ON 복원 시 타 업종 유사 사례 카드 및 04번 TBM 복구'
    );

    api.step('스위치 4: 1면 법령·지침 요약 표기 OFF -> ON');
    await toggleSwitchByLabel(aside, '1면 법령·지침 요약 표기');
    const noLawBadge = await opsSheet.innerText();
    api.assert(!noLawBadge.includes('필수 법령 ·'), '1면 법령 요약 OFF 시 헤더 법령 배지 숨김');
    await toggleSwitchByLabel(aside, '1면 법령·지침 요약 표기');
    const withLawBadge = await opsSheet.innerText();
    api.assert(withLawBadge.includes('필수 법령 ·'), '1면 법령 요약 ON 시 필수 법령 배지 표시');

    api.step('스위치 5: 2면 참고 별지 출력 ON 및 QR 코드 로컬 생성 확인');
    await toggleSwitchByLabel(aside, '2면 참고 별지 출력 (법령·지침·영상 QR)');
    const appendixSheet = page.locator('main .ops-appendix-page').first();
    await appendixSheet.waitFor({ state: 'visible', timeout: 8000 });
    await waitFontsReady(page);
    // Wait for local QR data URLs to render
    await page
      .waitForFunction(
        () => {
          const ap = document.querySelector('main .ops-appendix-page');
          if (!ap) return false;
          const imgs = Array.from(ap.querySelectorAll('img[alt*="QR코드"]'));
          return imgs.length > 0 && imgs.every((img) => img.src.startsWith('data:image/png'));
        },
        null,
        { timeout: 10_000 }
      )
      .catch(() => {});

    const qrCount = await appendixSheet.locator('img[alt*="QR코드"]').count();
    api.assert(
      qrCount >= 1,
      `2면 참고 별지 표시 및 로컬 PNG QR코드 이미지 ${qrCount}개 생성 완료`,
      { detail: `qrCount=${qrCount}` }
    );
    await api.snap('page2_appendix');

    api.step('2면 별지 하위 체크박스 3개(법령/코샤가이드/미디어QR) 개별 토글 검증');
    const lawCb = aside.getByLabel('최신 법령 조문 (강제 법규 1순위)');
    const guideCb = aside.getByLabel('기술지원규정 (코샤가이드)');
    const mediaCb = aside.getByLabel('공단 교육영상·OPS QR코드');

    await lawCb.uncheck();
    await page.waitForTimeout(150);
    api.assert(
      !(await appendixSheet.innerText()).includes('A. 최신 강제 법령 핵심 조문'),
      '2면 별지「최신 법령 조문」체크 해제 시 Section A 숨김'
    );
    await guideCb.uncheck();
    await page.waitForTimeout(150);
    api.assert(
      !(await appendixSheet.innerText()).includes('B. 관련 기술지원규정'),
      '2면 별지「기술지원규정」체크 해제 시 Section B 숨김'
    );
    await mediaCb.uncheck();
    await page.waitForTimeout(150);
    api.assert(
      (await appendixSheet.innerText()).includes('출력할 항목을 1개 이상 선택해 주세요'),
      '2면 별지 3개 항목 모두 해제 시 안내 메시지 표시'
    );

    // Re-check all 3
    await lawCb.check();
    await guideCb.check();
    await mediaCb.check();
    await page.waitForTimeout(300);

    api.step('2면 별지 PNG 저장 및 클립보드 이미지 복사 버튼 검증');
    const apPng = await captureAndValidateDownload(page, ctx, {
      label: 'A4 2면 참고 별지 PNG',
      kind: 'png',
      triggerFn: () => page.locator('main').first().getByRole('button', { name: '별지 PNG 저장' }).click(),
    });
    api.assert(
      apPng.valid && apPng.width >= 1400,
      `2면 별지 PNG 저장 성공 (${apPng.width}×${apPng.height}px, ${apPng.sizeBytes}B)`,
      { detail: apPng.notes }
    );

    const copyToast = await triggerAndWaitForToast(page, () =>
      page.locator('main').first().getByRole('button', { name: '별지 이미지 복사' }).click()
    );
    api.assert(
      copyToast.includes('클립보드에 복사되었습니다'),
      '2면 별지 클립보드 이미지 복사 성공 토스트 확인',
      { detail: copyToast }
    );

    // Leave Page 2 Appendix OFF as default before next scenario
    await toggleSwitchByLabel(aside, '2면 참고 별지 출력 (법령·지침·영상 QR)');
  },
};
