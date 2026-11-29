import { waitFontsReady } from '../lib/monitors.mjs';

export const scenario03VariationAndKyt = {
  id: 'S03-variation-and-kyt',
  name: '교육 구성 변주 옵션(5종) 및 KYT 정답 숨김/보기 토글',
  featureGroup: '교육 구성 변주 & KYT',
  async fn(page, _ctx, api) {
    const variationSelect = page.getByLabel('5. 교육 구성 변주 옵션');
    const opsSheet = page.locator('main .ops-print-page').first();

    api.step('사고 재구성형 선택 확인');
    await variationSelect.selectOption('reconstruction');
    await waitFontsReady(page);
    await page.waitForTimeout(150);
    const reconText = await page.locator('main').first().innerText();
    api.assert(reconText.includes('사고 재구성형'), '상태바에「사고 재구성형」 반영');

    api.step('관행 vs 원칙 O·X 대조형 선택 확인');
    await variationSelect.selectOption('ox_compare');
    await page.waitForTimeout(150);
    const oxText = await opsSheet.innerText();
    api.assert(
      oxText.includes('X') && oxText.includes('O') && (await page.locator('main').first().innerText()).includes('관행 vs 원칙 O·X 대조형'),
      'O·X 대조형 전환 시 X/O 비교 카드 및 상태바 라벨 반영'
    );

    api.step('5분 TBM 실전형 선택 확인');
    await variationSelect.selectOption('tbm_practice');
    await page.waitForTimeout(150);
    const tbmText = await opsSheet.innerText();
    api.assert(
      tbmText.includes('현장 즉시 점검 중심') && tbmText.includes('점검자 확인란'),
      '5분 TBM 실전형 전환 시 강조 배지 및 점검자 확인란 표시'
    );

    api.step('위험예지 KYT 퀴즈형 선택 및 정답 숨기기/보기 토글 확인');
    await variationSelect.selectOption('kyt_quiz');
    await page.waitForTimeout(150);
    const kytText = await opsSheet.innerText();
    api.assert(
      kytText.includes('현장 위험예지(KYT) 토의 질문 · 모범 안전조치'),
      'KYT 퀴즈형 전환 시 통합 KYT 토의 질문 영역 표시'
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
