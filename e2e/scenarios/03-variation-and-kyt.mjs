import { waitFontsReady } from '../lib/monitors.mjs';

export const scenario03VariationAndKyt = {
  id: 'S03-variation-and-kyt',
  name: '교육 구성 변주 옵션(4종: 자동+3관점) · 통합 TBM 점검표 및 KYT 토글',
  featureGroup: '교육 구성 변주 & KYT',
  async fn(page, _ctx, api) {
    const variationSelect = page.getByLabel('5. 교육 구성 변주 옵션');
    const opsSheet = page.locator('main .ops-print-page').first();

    api.step('사고 재구성형 선택 및 통합 2열 구조·TBM 점검표 확인');
    await variationSelect.selectOption('reconstruction');
    await waitFontsReady(page);
    await page.waitForTimeout(150);
    const reconMainText = await page.locator('main').first().innerText();
    const reconSheetText = await opsSheet.innerText();
    api.assert(
      reconMainText.includes('사고 재구성형') && reconSheetText.includes('관리적 근본 원인'),
      '상태바에「사고 재구성형」 및 통합 2열「관리적 근본 원인」 반영'
    );
    api.assert(
      reconSheetText.includes('현장 즉시 점검 중심') && reconSheetText.includes('점검자 확인란'),
      '사고 재구성형에서도 통합 실전형 TBM 배지 및 점검자 확인란 상시 표시'
    );

    api.step('관행 vs 원칙 O·X 대조형 선택 확인');
    await variationSelect.selectOption('ox_compare');
    await page.waitForTimeout(150);
    const oxText = await opsSheet.innerText();
    api.assert(
      oxText.includes('X') &&
        oxText.includes('O') &&
        oxText.includes('점검자 확인란') &&
        (await page.locator('main').first().innerText()).includes('관행 vs 원칙 O·X 대조형'),
      'O·X 대조형 전환 시 X/O 비교 카드, 상태바 라벨 및 통합 점검자 확인란 반영'
    );

    api.step('위험예지 KYT 퀴즈형 선택 및 정답 숨기기/보기 토글 확인');
    await variationSelect.selectOption('kyt_quiz');
    await page.waitForTimeout(150);
    const kytText = await opsSheet.innerText();
    api.assert(
      kytText.includes('현장 위험예지(KYT) 토의 질문 · 모범 안전조치') &&
        kytText.includes('점검자 확인란'),
      'KYT 퀴즈형 전환 시 통합 KYT 토의 질문 영역 및 점검자 확인란 표시'
    );

    const hideBtn = opsSheet.getByRole('button', { name: '정답 숨기기' });
    await hideBtn.click();
    await page.waitForTimeout(150);
    const hiddenText = await opsSheet.innerText();
    api.assert(
      hiddenText.includes('근로자 토의·핵심 안전조치 기록:') &&
        (await opsSheet.getByRole('button', { name: '모범 정답 보기' }).isVisible()),
      '「정답 숨기기」 클릭 시 빈칸 기록 카드로 전환 및 버튼명 변경'
    );

    await opsSheet.getByRole('button', { name: '모범 정답 보기' }).click();
    await page.waitForTimeout(150);
    const shownAgain = await opsSheet.getByRole('button', { name: '정답 숨기기' }).isVisible();
    api.assert(shownAgain, '「모범 정답 보기」 클릭 시 모범 안전조치 카드 복원');

    api.step('자동 다양화(추천)로 복귀');
    await variationSelect.selectOption('auto');
    await page.waitForTimeout(150);
    api.assert((await variationSelect.inputValue()) === 'auto', '변주 옵션「자동 다양화」 복귀 완료');
  },
};
