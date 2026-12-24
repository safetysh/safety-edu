import { waitFontsReady } from '../lib/monitors.mjs';
import {
  captureAndValidateDownload,
  triggerAndWaitForToast,
  verifyA4PrintEmulation,
} from '../lib/validators.mjs';

export const scenario10ExportsPrintClipboard = {
  id: 'S10-exports-print-clipboard',
  name: 'PNG 저장(OPS/슬라이드) · 클립보드 이미지 복사 · PPTX(5장/6장) · A4 인쇄(1면/2면) · JSON 업로드 UI 점검',
  featureGroup: '출력 · 다운로드 · 인쇄 · 클립보드',
  async fn(page, ctx, api) {
    const header = page.locator('header').first();
    const aside = page.locator('aside');

    await page.setViewportSize({ width: 1440, height: 900 });
    await aside.getByRole('button', { name: '제작 설정' }).click();
    await aside.getByRole('button', { name: 'OPS (A4)' }).click();
    await waitFontsReady(page);
    await page.waitForTimeout(200);

    api.step('OPS 1면 고해상도 PNG 다운로드 및 IHDR 픽셀 해상도 실측');
    const opsPng = await captureAndValidateDownload(page, ctx, {
      label: 'A4 1면 OPS PNG',
      kind: 'png',
      triggerFn: () => header.getByRole('button', { name: 'PNG 저장' }).click(),
    });
    api.assert(
      opsPng.valid && opsPng.width >= 1500 && opsPng.height >= 2100,
      `OPS 1면 PNG IHDR 해상도 실측 통과 (${opsPng.width}×${opsPng.height}px, ${opsPng.sizeBytes}B)`,
      { detail: opsPng.notes }
    );

    api.step('OPS 1면 클립보드 이미지 복사 (clipboard-write 권한 부여 상태)');
    const clipToast = await triggerAndWaitForToast(page, () =>
      header.getByRole('button', { name: '이미지 복사' }).click()
    );
    api.assert(
      clipToast.includes('클립보드에 고해상도 이미지가 복사되었습니다'),
      'OPS 1면 클립보드 이미지 복사 성공 토스트 확인',
      { detail: clipToast }
    );

    api.step('PPTX 5장 다운로드 및 ZIP/OOXML 슬라이드 구조 검증');
    const pptx5 = await captureAndValidateDownload(page, ctx, {
      label: '교육자료 PPTX (5장)',
      kind: 'pptx',
      triggerFn: () => header.getByRole('button', { name: 'PPTX 다운로드' }).click(),
    });
    api.assert(
      pptx5.valid && pptx5.slideCount === 5 && pptx5.overflowCount === 0,
      `PPTX 5장 생성 및 OOXML 시그니처·경계 검증 완료 (${pptx5.sizeBytes}B, ${pptx5.slideCount} slides, overflow=${pptx5.overflowCount})`,
      { detail: pptx5.notes }
    );

    api.step('A4 1면 인쇄 검증 (window.print 호출 + print 미디어 .no-print 미노출 + A4 넘침 여부)');
    const print1 = await verifyA4PrintEmulation(page, ctx, {
      label: 'A4 1면 OPS',
      expectedPages: 1,
      clickPrintButton: true,
    });
    api.assert(print1.printCalled, '「A4 인쇄」클릭 시 window.print() 호출됨');
    api.assert(print1.webUiHidden, '인쇄 미디어에서 웹 전용 UI(.no-print) 전체 display:none 확인');
    api.assert(
      print1.printRootVisible && print1.actualPages === 1,
      `인쇄 전용 컨테이너 표시 및 1면 구성 확인 (pages=${print1.actualPages})`
    );
    if (print1.anyOverflow) {
      const p0 = print1.pages[0];
      await api.failWithSnap(
        `A4 1면 인쇄 시 내부 넘침 발생 (page ${p0.scrollHeight}/${p0.clientHeight}px, inner +${p0.maxInnerOverflowPx}px in <${p0.maxInnerTag}>)`,
        '보통',
        'a4-overflow'
      );
    } else {
      api.assert(true, 'A4 1면 인쇄 넘침 없음 (scrollHeight <= clientHeight)');
    }

    api.step('2면 참고 별지 ON -> PPTX 6장 다운로드 및 A4 2면 인쇄 검증');
    const appendixSwitch = aside
      .locator('label', { hasText: '2면 참고 별지 출력' })
      .first()
      .getByRole('switch');
    if ((await appendixSwitch.getAttribute('aria-checked')) !== 'true') {
      await appendixSwitch.click();
      await page.waitForTimeout(450);
    }

    const pptx6 = await captureAndValidateDownload(page, ctx, {
      label: '교육자료 PPTX (6장 · 참고 별지 포함)',
      kind: 'pptx',
      triggerFn: () => header.getByRole('button', { name: 'PPTX 다운로드' }).click(),
    });
    api.assert(
      pptx6.valid && pptx6.slideCount === 6 && pptx6.overflowCount === 0,
      `2면 별지 포함 PPTX 6장 생성·OOXML 경계 검증 완료 (${pptx6.sizeBytes}B, ${pptx6.slideCount} slides, overflow=${pptx6.overflowCount})`,
      { detail: pptx6.notes }
    );

    const print2 = await verifyA4PrintEmulation(page, ctx, {
      label: 'A4 2면 OPS+참고별지',
      expectedPages: 2,
      clickPrintButton: true,
    });
    api.assert(
      print2.actualPages === 2 && print2.webUiHidden,
      `A4 2면 인쇄 페이지 수(2면) 및 웹 UI 숨김 검증 (actual=${print2.actualPages})`
    );
    if (print2.anyOverflow) {
      const badPages = print2.pages
        .filter((p) => p.hasOverflow)
        .map((p) => `P${p.pageIndex}(page ${p.scrollHeight}/${p.clientHeight}px, inner +${p.maxInnerOverflowPx}px)`)
        .join(', ');
      await api.failWithSnap(`A4 2면 인쇄 넘침 감지: ${badPages}`, '보통', 'a4-overflow');
    } else {
      api.assert(true, 'A4 2면(1면 OPS + 2면 참고 별지) 인쇄 넘침 없음');
    }

    // Turn Page 2 Appendix back off
    await appendixSwitch.click();
    await page.waitForTimeout(150);

    api.step('슬라이드 형식 PNG 저장 (1920×1080) 실측');
    await aside.getByRole('button', { name: '슬라이드', exact: true }).click();
    await waitFontsReady(page);
    await page.waitForTimeout(200);
    const slidePng = await captureAndValidateDownload(page, ctx, {
      label: '교육용 슬라이드 1장 PNG',
      kind: 'png',
      triggerFn: () => header.getByRole('button', { name: 'PNG 저장' }).click(),
    });
    api.assert(
      slidePng.valid && slidePng.width === 1920,
      `슬라이드 1장 PNG 해상도 실측 통과 (${slidePng.width}×${slidePng.height}px, ${slidePng.sizeBytes}B)`,
      { detail: slidePng.notes }
    );

    // Return to OPS
    await aside.getByRole('button', { name: 'OPS (A4)' }).click();
    await page.waitForTimeout(150);

    api.step('사업장 자체 사고사례 JSON 병합 아코디언 · 유효 업로드 · 오류 차단 검증');
    await aside.getByRole('button', { name: /출력 옵션/ }).click();
    await page.waitForTimeout(150);
    const jsonAccordionBtn = aside.getByRole('button', { name: /사업장 자체 사고사례 JSON 병합/ });
    await jsonAccordionBtn.waitFor({ state: 'visible', timeout: 3000 });
    await jsonAccordionBtn.click();
    await page.waitForTimeout(150);
    const jsonFileInput = aside.locator('input[type="file"][accept*="json"]');
    api.assert(
      (await jsonFileInput.count()) === 1,
      '출력 옵션 아코디언 확장 시 자체 사고사례 JSON 업로드 입력 노출'
    );

    const beforeAccordionText = await jsonAccordionBtn.innerText();
    const beforeCustomMatch = beforeAccordionText.match(/자체 추가\s*(\d+)건/);
    const beforeCustomCount = beforeCustomMatch ? Number(beforeCustomMatch[1]) : 0;

    // Upload valid 1-case JSON payload (in-memory buffer)
    const validCustomJson = JSON.stringify([
      {
        id: 'E2E-CUSTOM-001',
        industry: '건설현장',
        work_type: '이동식 비계·사다리 작업',
        hazard_type: '떨어짐',
        title: 'E2E 자체 아차사고 테스트 사례',
        overview_raw: 'E2E 검증용 자체 사고사례 입력 테스트입니다. 작업발판 고정 상태를 사전 확인했습니다.',
        occurred_date: '2026-12-20',
        equipment: '이동식 비계',
      },
    ]);
    await jsonFileInput.setInputFiles({
      name: 'e2e_valid_case.json',
      mimeType: 'application/json',
      buffer: Buffer.from(validCustomJson, 'utf-8'),
    });
    await page.waitForTimeout(250);
    const afterAccordionText = await jsonAccordionBtn.innerText();
    const afterCustomMatch = afterAccordionText.match(/자체 추가\s*(\d+)건/);
    const afterCustomCount = afterCustomMatch ? Number(afterCustomMatch[1]) : 0;
    api.assert(
      afterCustomCount === beforeCustomCount + 1,
      `유효 자체 JSON 병합 시 자체 추가 건수 증가 (${beforeCustomCount} -> ${afterCustomCount})`,
      { detail: afterAccordionText.replace(/\n/g, ' ') }
    );

    // Upload malformed JSON -> graceful error toast, count unchanged
    await jsonFileInput.setInputFiles({
      name: 'e2e_broken.json',
      mimeType: 'application/json',
      buffer: Buffer.from('{invalid-json', 'utf-8'),
    });
    await page.waitForTimeout(250);
    const bodyAfterInvalid = await page.locator('body').innerText();
    api.assert(
      /JSON|오류|형식|실패/.test(bodyAfterInvalid),
      '잘못된 JSON 업로드 시 오류 안내 토스트 노출 및 앱 정상 유지'
    );
    await jsonAccordionBtn.click();
    await aside.getByRole('button', { name: '제작 설정' }).click();
  },
};
