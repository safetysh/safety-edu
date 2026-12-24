import { waitFontsReady } from '../lib/monitors.mjs';

export const scenario15WeeklyPackage = {
  id: 'S15-weekly-package',
  name: '주간 5일분(월~금) TBM 교육자료 패키지 모달 동적 로드 · 5일 목록 · 닫기',
  featureGroup: '주간 5일 TBM 패키지',
  async fn(page, _ctx, api) {
    await page.setViewportSize({ width: 1440, height: 900 });
    const aside = page.locator('aside');
    await aside.getByRole('button', { name: '제작 설정' }).click();
    await waitFontsReady(page);

    api.step('주간 5일분(월~금) TBM 패키지 모달 열기 및 동적 로드 검증');
    const openBtn = aside.getByRole('button', { name: /주간 5일분\(월~금\) TBM 패키지/ });
    await openBtn.waitFor({ state: 'visible', timeout: 4000 });
    await openBtn.click();

    const dialog = page.getByRole('dialog', { name: '주간 5일분 TBM 교육자료 패키지' });
    await dialog.waitFor({ state: 'visible', timeout: 8000 });
    await page.waitForTimeout(600);

    const dialogText = await dialog.innerText();
    const weekdaysFound = ['월', '화', '수', '목', '금'].filter((d) =>
      dialogText.includes(`${d}요일`) || new RegExp(`\\(${d}\\)|\\b${d}\\b`).test(dialogText)
    );
    api.assert(
      weekdaysFound.length === 5,
      `주간 5일분(월~금) 항목 렌더링 확인 (${weekdaysFound.join(', ')})`
    );

    await dialog.getByRole('button', { name: '주간 패키지 모달 닫기' }).click();
    await page.waitForTimeout(200);
    api.assert(!(await dialog.isVisible().catch(() => false)), '주간 패키지 모달 정상 닫힘 확인');
  },
};
