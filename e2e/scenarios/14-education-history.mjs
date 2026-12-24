import { waitFontsReady } from '../lib/monitors.mjs';
import { captureAndValidateDownload } from '../lib/validators.mjs';

export const scenario14EducationHistory = {
  id: 'S14-education-history',
  name: '교육 실시 완료 확정 저장 · 이력 대장 모달 · 검색 · CSV/JSON 다운로드 · 기록 삭제',
  featureGroup: '교육 실시 이력 대장',
  async fn(page, ctx, api) {
    await page.setViewportSize({ width: 1440, height: 900 });
    const header = page.locator('header').first();
    await waitFontsReady(page);

    api.step('교육 실시 완료 확정 저장 바 열기 및 기록 저장');
    const confirmOpenBtn = page.getByRole('button', { name: /교육 실시 완료|오늘 기록됨/ }).first();
    await confirmOpenBtn.waitFor({ state: 'visible', timeout: 4000 });
    await confirmOpenBtn.click();
    await page.waitForTimeout(200);

    const saveBtn = page.getByRole('button', { name: /실시 완료 확정 저장/ }).first();
    await saveBtn.waitFor({ state: 'visible', timeout: 4000 });
    await saveBtn.click();
    await page.waitForTimeout(350);

    api.step('교육 실시 이력 대장 모달 열기 및 기록 건수 확인');
    const historyBtn = page.getByRole('button', { name: /이력|대장/ }).first();
    await historyBtn.waitFor({ state: 'visible', timeout: 4000 });
    await historyBtn.click();

    const dialog = page.getByRole('dialog', { name: '교육 실시 이력 대장' });
    await dialog.waitFor({ state: 'visible', timeout: 5000 });
    const dialogTitleText = await dialog.innerText();
    api.assert(
      /교육 실시 이력 대장 \([1-9]\d*건\)/.test(dialogTitleText),
      '교육 실시 이력 대장에 확정 기록 1건 이상 누적 확인'
    );

    api.step('엑셀(CSV) 대장 다운로드 및 JSON 백업 저장 검증');
    const csvDownloadPromise = page.waitForEvent('download', { timeout: 10000 });
    await dialog.getByRole('button', { name: '엑셀(CSV) 대장 다운로드' }).click();
    const csvDownload = await csvDownloadPromise;
    api.assert(
      csvDownload.suggestedFilename().endsWith('.csv'),
      `CSV 대장 다운로드 성공 (${csvDownload.suggestedFilename()})`
    );

    const jsonDownloadPromise = page.waitForEvent('download', { timeout: 10000 });
    await dialog.getByRole('button', { name: 'JSON 백업 저장' }).click();
    const jsonDownload = await jsonDownloadPromise;
    api.assert(
      jsonDownload.suggestedFilename().endsWith('.json'),
      `JSON 백업 저장 성공 (${jsonDownload.suggestedFilename()})`
    );

    api.step('테스트 기록 삭제 및 모달 닫기');
    const deleteRecordBtn = dialog.locator('button[aria-label$="기록 삭제"]').first();
    if (await deleteRecordBtn.isVisible().catch(() => false)) {
      await deleteRecordBtn.click();
      await page.waitForTimeout(200);
      // Confirm deletion button if shown inline
      const confirmDelete = dialog.getByRole('button', { name: /삭제 확인|확인/ }).first();
      if (await confirmDelete.isVisible().catch(() => false)) {
        await confirmDelete.click();
        await page.waitForTimeout(200);
      }
    }

    await dialog.getByRole('button', { name: '교육 이력 대장 닫기' }).click();
    await page.waitForTimeout(200);
    api.assert(!(await dialog.isVisible().catch(() => false)), '교육 이력 대장 모달 정상 닫힘 확인');
    void header;
    void captureAndValidateDownload;
  },
};
