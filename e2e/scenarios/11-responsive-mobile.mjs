import { waitFontsReady } from '../lib/monitors.mjs';
import {
  captureAndValidateDownload,
  verifyViewportLayout,
} from '../lib/validators.mjs';

const VIEWPORTS = [
  { name: 'desktop_1440', width: 1440, height: 900 },
  { name: 'laptop_1280', width: 1280, height: 720 },
  { name: 'tablet_768', width: 768, height: 1024 },
  { name: 'mobile_375', width: 375, height: 812 },
  { name: 'mobile_393', width: 393, height: 852 },
];

export const scenario11ResponsiveMobile = {
  id: 'S11-responsive-mobile',
  name: '5개 뷰포트 반응형 레이아웃(가로 넘침·겹침·잘림) 및 모바일 전용 UX(2탭·확대·편집시트·공유모달)',
  featureGroup: '반응형 레이아웃 & 모바일 UX',
  async fn(page, ctx, api) {
    api.step('5개 뷰포트(1440x900, 1280x720, 768x1024, 375x812, 393x852) 가로 스크롤·겹침·잘림 실측');
    for (const vp of VIEWPORTS) {
      const res = await verifyViewportLayout(page, ctx, vp);
      if (res.pass) {
        api.assert(
          true,
          `뷰포트 ${vp.name}(${res.viewport}) 가로 넘침 0px · 잘림/겹침 없음`
        );
      } else {
        const reasons = [];
        if (res.horizontalOverflowPx > 1) {
          reasons.push(`가로 넘침 +${res.horizontalOverflowPx}px (${res.scrollWidth}/${res.innerWidth})`);
        }
        if (res.clippedElements.length > 0) {
          reasons.push(`화면 밖 잘림 ${res.clippedElements.length}건`);
        }
        if (res.overlapPairs.length > 0) {
          reasons.push(
            `요소 겹침 ${res.overlapPairs.length}쌍 (${res.overlapPairs
              .slice(0, 2)
              .map((p) => `${p.a}↔${p.b}`)
              .join(', ')})`
          );
        }
        await api.failWithSnap(
          `뷰포트 ${vp.name}(${res.viewport}) 레이아웃 결함: ${reasons.join(' / ')}`,
          '보통',
          'viewport-layout'
        );
      }
    }

    // Currently at mobile 393x852
    api.step('모바일(393×852) 상단 2-탭 전환(설정·사례 선택 <-> A4 미리보기·편집)');
    const settingsTab = page.getByRole('button', { name: '설정 · 사례 선택' });
    const previewTab = page.getByRole('button', { name: /A4 미리보기 · 편집/ });
    await settingsTab.click();
    await page.waitForTimeout(200);
    api.assert(
      await page.locator('aside').isVisible(),
      '모바일「설정 · 사례 선택」탭 클릭 시 제어 사이드바 표시'
    );

    // Enable 2면 참고 별지 to test mobile 1면/2면 pill toggle
    const page2Switch = page
      .locator('aside label', { hasText: '2면 참고 별지 출력' })
      .first()
      .getByRole('switch');
    if ((await page2Switch.getAttribute('aria-checked')) !== 'true') {
      await page2Switch.click();
      await page.waitForTimeout(200);
    }

    await previewTab.click();
    await waitFontsReady(page);
    await page.waitForTimeout(250);
    api.assert(
      await page.locator('main .ops-print-page').first().isVisible(),
      '모바일「A4 미리보기 · 편집」탭 전환 시 OPS 1면 표시'
    );

    api.step('모바일 1면 OPS / 2면 참고 별지 필 토글 및 100% 확대/화면 맞춤 토글 검증');
    await page.getByRole('button', { name: '2면 참고 별지' }).click();
    await page.waitForTimeout(250);
    api.assert(
      await page.locator('main .ops-appendix-page').first().isVisible(),
      '모바일「2면 참고 별지」필 클릭 시 2면 별지 표시'
    );
    await page.getByRole('button', { name: '1면 OPS' }).click();
    await page.waitForTimeout(200);

    await page.getByRole('button', { name: '100% 확대' }).click();
    await page.waitForTimeout(200);
    api.assert(
      await page.getByRole('button', { name: '화면 맞춤' }).isVisible(),
      '모바일「100% 확대」토글 클릭 시 실제 크기 모드 및「화면 맞춤」버튼 전환'
    );
    await page.getByRole('button', { name: '화면 맞춤' }).click();
    await page.waitForTimeout(150);

    api.step('모바일 전용 하단 편집 시트(MobileEditSheet) 열기 · 수정 · 복원 · 닫기');
    await page.getByRole('button', { name: '대책·TBM 편집' }).click();
    const editSheet = page.getByRole('dialog', { name: '예방대책 및 TBM 현장 맞춤 편집' });
    await editSheet.waitFor({ state: 'visible', timeout: 4000 });
    api.assert(await editSheet.isVisible(), '모바일「대책·TBM 편집」바텀시트 정상 열림');

    const firstTextarea = editSheet.getByLabel('예방대책 1번', { exact: true });
    await firstTextarea.fill('모바일 E2E 편집 대책 테스트');
    await page.waitForTimeout(150);

    await editSheet.getByRole('button', { name: /5분 TBM/ }).click();
    await page.waitForTimeout(150);
    api.assert(
      await editSheet.getByLabel('TBM 점검항목 1번', { exact: true }).isVisible(),
      '모바일 편집 시트「5분 TBM」탭 전환 정상'
    );

    await editSheet.getByRole('button', { name: /원문 복원|권고안 복원|가이드 복원|표준 복원/ }).click();
    await page.waitForTimeout(150);
    await editSheet.getByRole('button', { name: '완료' }).click();
    await page.waitForTimeout(200);
    api.assert(
      !(await editSheet.isVisible().catch(() => false)),
      '모바일 편집 시트「완료」클릭 시 시트 닫힘'
    );

    api.step('모바일 하단 액션 바: PNG 저장 -> ImageShareFallbackModal + 파일 다운로드 확인');
    const mobilePng = await captureAndValidateDownload(page, ctx, {
      label: '모바일 하단바 PNG 저장',
      kind: 'png',
      triggerFn: () => page.getByRole('button', { name: 'PNG 저장' }).last().click(),
    });
    const fallbackModal = page.getByRole('dialog', { name: '고해상도 이미지 저장 및 공유' });
    await fallbackModal.waitFor({ state: 'visible', timeout: 5000 });
    api.assert(
      mobilePng.valid && (await fallbackModal.isVisible()),
      `모바일 PNG 저장 시 파일 다운로드(${mobilePng.width}×${mobilePng.height}px) 및 고해상도 미리보기 모달 표시`
    );
    await api.snap('mobile_fallback_modal');
    await fallbackModal.getByRole('button', { name: '이미지 미리보기 닫기' }).click();
    await page.waitForTimeout(200);

    // Disable Page 2 Appendix and restore desktop viewport
    await settingsTab.click();
    await page.waitForTimeout(150);
    await page
      .locator('aside label', { hasText: '2면 참고 별지 출력' })
      .first()
      .getByRole('switch')
      .click();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.waitForTimeout(200);
  },
};
