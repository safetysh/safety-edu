import { waitFontsReady } from '../lib/monitors.mjs';

export const scenario08InlineEditAndGuard = {
  id: 'S08-inline-edit-and-guard',
  name: '사실 원문 고정(Read-Only) · 대책/TBM 인라인 편집·추가·삭제·복원 · 전환 보호 모달 · 전체 원문 토글',
  featureGroup: '데이터 무결성 & 인라인 편집',
  async fn(page, _ctx, api) {
    const aside = page.locator('aside');
    const opsSheet = page.locator('main .ops-print-page').first();

    await aside.getByRole('button', { name: '제작 설정' }).click();
    // Switch to SIF so we verify KOSHA official measures attribution transition too
    await aside.getByRole('button', { name: /SIF 공식 분석/ }).click();
    await page.getByLabel('5. 교육 구성 변주 옵션').selectOption('reconstruction');
    await waitFontsReady(page);
    await page.waitForTimeout(250);

    api.step('사실 영역(재해개요/발생원인) Read-Only 원문 고정 확인');
    const section01Inputs = await opsSheet.locator('section').first().locator('input, textarea, [contenteditable="true"]').count();
    api.assert(section01Inputs === 0, '01번 재해개요 영역에 편집 가능한 input/textarea 없음 (원문 고정 준수)');

    api.step('예방대책 인라인 편집 -> 출처 표기 자동 전환 -> 대책 추가/삭제 -> 원문 복원');
    const beforeFooter = await opsSheet.locator('footer').innerText();
    api.assert(
      beforeFooter.includes('안전보건 교육자료') && !beforeFooter.includes('현장 맞춤 반영'),
      'SIF 미편집 초기 푸터 출처가 공개 교육자료 기본 표기로 노출됨',
      { detail: beforeFooter }
    );

    const firstMeasureCard = opsSheet.locator('[title="클릭하여 현장 여건에 맞게 수정·요약"]').first();
    await firstMeasureCard.click();
    const measureTextarea = opsSheet.locator('textarea').first();
    await measureTextarea.waitFor({ state: 'visible', timeout: 3000 });
    await measureTextarea.fill('E2E 현장 맞춤 수정 대책: 작업 전 안전대 체결 2인 확인');
    await measureTextarea.press('Enter');
    await page.waitForTimeout(200);

    const afterEditText = await opsSheet.innerText();
    const afterFooter = await opsSheet.locator('footer').innerText();
    api.assert(
      afterEditText.includes('E2E 현장 맞춤 수정 대책') &&
        afterEditText.includes('공단 권고안 기반 · 현장 맞춤 반영') &&
        afterFooter.includes('공단 권고안 기반 · 현장 맞춤 반영'),
      '예방대책 인라인 수정 즉시 반영 및 출처 표기「공단 권고안 기반 · 현장 맞춤 반영」자동 전환'
    );

    // Add measure item
    const addMeasureBtn = opsSheet.getByRole('button', { name: '대책 추가' });
    if (await addMeasureBtn.isVisible()) {
      await addMeasureBtn.click();
      await page.waitForTimeout(150);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(150);
      api.assert(
        (await opsSheet.innerText()).includes('현장 추가 안전대책을 입력하세요.'),
        '「대책 추가」 버튼 클릭 시 새 예방대책 항목 추가됨'
      );
      const addedDeleteBtn = opsSheet.getByRole('button', { name: '대책 삭제' }).last();
      await addedDeleteBtn.hover().catch(() => {});
      await addedDeleteBtn.click({ force: true });
      await page.waitForTimeout(150);
      api.assert(
        !(await opsSheet.innerText()).includes('현장 추가 안전대책을 입력하세요.'),
        '추가한 예방대책 항목「× 대책 삭제」클릭 시 즉시 삭제됨'
      );
    }

    api.step('사례 전환 보호 모달(pendingCaseSwitch): 취소 시 편집 유지, 계속 전환 시 사례 전환');
    await aside.getByRole('button', { name: '다른 사례로 새로운 교육자료 제작' }).click();
    const guardDialog = page.getByRole('dialog', { name: '현장 맞춤 편집 내용 확인' });
    await guardDialog.waitFor({ state: 'visible', timeout: 3000 });
    api.assert(await guardDialog.isVisible(), '편집 상태에서 사례 전환 시 확인 모달 표시');

    // Click Cancel -> edit stays intact
    await guardDialog.getByRole('button', { name: '취소' }).click();
    await page.waitForTimeout(150);
    api.assert(
      !(await guardDialog.isVisible().catch(() => false)) &&
        (await opsSheet.innerText()).includes('E2E 현장 맞춤 수정 대책'),
      '전환 확인 모달「취소」 클릭 시 현재 사례 및 편집 내용 보존'
    );

    // Click Confirm -> case switches cleanly
    await aside.getByRole('button', { name: '다른 사례로 새로운 교육자료 제작' }).click();
    await guardDialog.waitFor({ state: 'visible', timeout: 3000 });
    await guardDialog.getByRole('button', { name: '계속 전환' }).click();
    await page.waitForTimeout(250);
    api.assert(
      !(await guardDialog.isVisible().catch(() => false)) &&
        !(await opsSheet.innerText()).includes('E2E 현장 맞춤 수정 대책'),
      '전환 확인 모달「계속 전환」 클릭 시 새 사례로 전환'
    );

    // Re-apply an inline edit so we also verify full restore on the new active case
    await opsSheet.locator('[title="클릭하여 현장 여건에 맞게 수정·요약"]').first().click();
    const restoreTextarea = opsSheet.locator('textarea').first();
    await restoreTextarea.waitFor({ state: 'visible', timeout: 3000 });
    await restoreTextarea.fill('E2E 복원 검증용 임시 수정 대책');
    await restoreTextarea.press('Enter');
    await page.waitForTimeout(200);

    // Restore official measures
    const resetMeasureBtn = opsSheet
      .getByRole('button', { name: /원문 복원|권고안 복원|가이드 복원/ })
      .first();
    await resetMeasureBtn.click();
    await page.waitForTimeout(200);
    const restoredText = await opsSheet.innerText();
    const restoredFooter = await opsSheet.locator('footer').innerText();
    api.assert(
      !restoredText.includes('E2E 복원 검증용 임시 수정 대책') &&
        restoredFooter.includes('안전보건 교육자료') &&
        !restoredFooter.includes('현장 맞춤 반영'),
      '「↺ 공단 원문 복원」 클릭 시 원문 내용 및 기본 출처 표기 완전 복원'
    );

    api.step('TBM 점검표 인라인 편집 · 추가 · 복원 확인');
    const firstTbmSpan = opsSheet.locator('[title="클릭하여 점검항목 수정"]').first();
    await firstTbmSpan.click();
    const tbmInput = opsSheet.locator('table input[type="text"]').first();
    await tbmInput.waitFor({ state: 'visible', timeout: 3000 });
    await tbmInput.fill('E2E 맞춤 TBM 점검항목 확인했는가?');
    await tbmInput.press('Enter');
    await page.waitForTimeout(150);

    api.assert(
      (await opsSheet.innerText()).includes('E2E 맞춤 TBM 점검항목 확인했는가?'),
      'TBM 점검항목 인라인 수정 반영'
    );

    // Cross-format attribution check: TBM-only edit must NOT falsely mark preventive measures as edited in CardNews
    await aside.getByRole('button', { name: '카드뉴스', exact: true }).click();
    await page.waitForTimeout(200);
    const card3HeaderText = await page
      .locator('main')
      .first()
      .getByText('02. 위험 관행(X) vs 안전 원칙(O)')
      .locator('..')
      .innerText()
      .catch(() => '');
    if (card3HeaderText.includes('현장 맞춤 반영')) {
      await api.failWithSnap(
        `TBM만 편집했는데 카드뉴스 3번 예방대책 출처가「현장 맞춤 반영」으로 오표기됨 (${card3HeaderText.replace(/\n/g, ' ')})`,
        '보통',
        'attribution-mismatch'
      );
    } else {
      api.assert(true, 'TBM 단독 편집 시 카드뉴스 3번 예방대책 출처 정상 유지');
    }
    await aside.getByRole('button', { name: 'OPS (A4)' }).click();
    await page.waitForTimeout(150);

    await opsSheet.getByRole('button', { name: '점검 추가' }).click();
    await page.waitForTimeout(150);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);

    await opsSheet.getByRole('button', { name: /표준 복원/ }).first().click();
    await page.waitForTimeout(150);
    api.assert(
      !(await opsSheet.innerText()).includes('E2E 맞춤 TBM 점검항목'),
      'TBM 「↺ 표준 복원」 클릭 시 원본 점검표 복원'
    );

    api.step('초장문 재해개요 사례에서「전체 원문 보기」토글 동작 검증');
    await aside.getByRole('button', { name: /사례 검색/ }).click();
    await page.waitForTimeout(200);
    const searchInput = page.locator('#case-search-input');
    // Search for known ultra-long overview case (SIF-4A3D8919F74C: 485 chars or CASE-20141016111520N9JSQ4: 393 chars)
    await searchInput.fill('터널 라이닝 타설');
    await page.waitForTimeout(300);
    const firstHit = aside.locator('section[aria-label="사례 검색 및 선택"] button[title]').first();
    if (await firstHit.isVisible().catch(() => false)) {
      await firstHit.click();
      await page.waitForTimeout(300);
      const expandBtn = opsSheet.getByRole('button', { name: /전체 원문 보기/ });
      if (await expandBtn.isVisible().catch(() => false)) {
        await expandBtn.click();
        await page.waitForTimeout(150);
        const foldBtn = opsSheet.getByRole('button', { name: 'A4 발췌 규격으로 접기' });
        api.assert(await foldBtn.isVisible(), '초장문 사례「전체 원문 보기」클릭 시 전문 펼침 및 접기 버튼 전환');
        await foldBtn.click();
        await page.waitForTimeout(150);
      } else {
        api.warn('초장문 사례에서 발췌 버튼 미노출 (글자 수 예산 내 완전문 표시)');
      }
      await aside.getByRole('button', { name: '추천 사례로 전환' }).click().catch(() => {});
      await page.waitForTimeout(150);
      if (await guardDialog.isVisible().catch(() => false)) {
        await guardDialog.getByRole('button', { name: '계속 전환' }).click();
        await page.waitForTimeout(150);
      }
    }
    await aside.getByRole('button', { name: '제작 설정' }).click();
    await aside.getByRole('button', { name: /전체 재해사례/ }).click();
    await page.waitForTimeout(150);
    if (await guardDialog.isVisible().catch(() => false)) {
      await guardDialog.getByRole('button', { name: '계속 전환' }).click();
      await page.waitForTimeout(200);
    }
    await page.getByLabel('5. 교육 구성 변주 옵션').selectOption('auto');
  },
};
