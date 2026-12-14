import { waitFontsReady } from '../lib/monitors.mjs';

/**
 * Overlay & empty-state responsive audit.
 * S11 only measures header/nav/bottom-bar chrome on the default OPS screen; this scenario
 * re-checks modals, the legal drawer and the "no search result" empty state across the
 * three reference viewports (incl. the 375px small-phone baseline).
 */
const VIEWPORTS = [
  { name: 'mobile_375', width: 375, height: 812 },
  { name: 'tablet_768', width: 768, height: 1024 },
  { name: 'desktop_1440', width: 1440, height: 900 },
];

async function measureOverlay(page, dialogName) {
  return page.evaluate((name) => {
    const iw = window.innerWidth;
    const ih = window.innerHeight;
    const docOverflow = Math.max(0, document.documentElement.scrollWidth - iw);
    const dialog = name ? document.querySelector(`[role="dialog"][aria-label="${name}"]`) : null;
    let dialogRect = null;
    let dialogInner = 0;
    const clippedButtons = [];
    if (dialog) {
      const r = dialog.getBoundingClientRect();
      dialogRect = { left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom) };
      dialogInner = Math.max(0, dialog.scrollWidth - dialog.clientWidth);
      for (const btn of dialog.querySelectorAll('button')) {
        const cs = getComputedStyle(btn);
        if (cs.display === 'none' || cs.visibility === 'hidden') continue;
        const br = btn.getBoundingClientRect();
        if (br.width === 0 || br.height === 0) continue;
        if (br.left < r.left - 1 || br.right > r.right + 1) {
          clippedButtons.push((btn.textContent || btn.getAttribute('aria-label') || '').trim().slice(0, 24));
        }
      }
    }
    return { iw, ih, docOverflow, found: Boolean(dialog), dialogRect, dialogInner, clippedButtons };
  }, dialogName);
}

function describe(m) {
  const parts = [];
  if (m.docOverflow > 1) parts.push(`문서 가로 넘침 +${m.docOverflow}px`);
  if (m.dialogRect && (m.dialogRect.left < -1 || m.dialogRect.right > m.iw + 1)) {
    parts.push(`대화상자 화면 밖(L${m.dialogRect.left}/R${m.dialogRect.right}, 폭 ${m.iw})`);
  }
  if (m.dialogInner > 1) parts.push(`대화상자 내부 가로 넘침 +${m.dialogInner}px`);
  if (m.clippedButtons.length) parts.push(`잘린 버튼 ${m.clippedButtons.join(', ')}`);
  return parts;
}

export const scenario12ResponsiveOverlays = {
  id: 'S12-responsive-overlays',
  name: '3개 기준 뷰포트(375·768·1440)에서 모달·서랍·검색 빈 상태 가로 넘침·잘림 검증',
  featureGroup: '반응형 레이아웃 & 모바일 UX',
  async fn(page, ctx, api) {
    const aside = page.locator('aside');
    const settingsTab = page.getByRole('button', { name: '설정 · 사례 선택' });
    const previewTab = page.getByRole('button', { name: /A4 미리보기 · 편집/ });

    const overlays = [
      {
        key: 'history',
        label: '교육 실시 이력 대장',
        dialog: '교육 실시 이력 대장',
        open: async (isMobile) => {
          if (isMobile) await previewTab.click();
          await page.getByRole('button', { name: /^이력/ }).filter({ visible: true }).first().click();
        },
        close: () => page.getByRole('button', { name: '교육 이력 대장 닫기' }).click(),
      },
      {
        key: 'legal',
        label: '법령·지침·영상 참고 서랍',
        dialog: '법령·지침·공단 미디어 참고 서랍',
        open: async (isMobile) => {
          if (isMobile) await previewTab.click();
          await page.getByRole('button', { name: /법령·(지침·)?영상/ }).filter({ visible: true }).first().click();
        },
        close: () => page.getByRole('button', { name: '참고 서랍 닫기' }).click(),
      },
      {
        key: 'weekly',
        label: '주간 5일분 TBM 패키지',
        dialog: '주간 5일분 TBM 교육자료 패키지',
        open: async (isMobile) => {
          if (isMobile) await settingsTab.click();
          await aside.getByRole('button', { name: '제작 설정' }).click();
          await aside.getByRole('button', { name: /주간 5일분/ }).click();
        },
        close: () => page.getByRole('button', { name: '주간 패키지 모달 닫기' }).click(),
      },
    ];

    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await waitFontsReady(page);
      await page.waitForTimeout(250);
      const isMobile = vp.width < 1024;

      for (const ov of overlays) {
        api.step(`${vp.name} ${ov.label} 열기 · 넘침/잘림 측정 · 닫기`);
        await ov.open(isMobile);
        const dlg = page.getByRole('dialog', { name: ov.dialog });
        await dlg.waitFor({ state: 'visible', timeout: 6000 });
        await page.waitForTimeout(350);
        const m = await measureOverlay(page, ov.dialog);
        const problems = describe(m);
        if (problems.length === 0) {
          api.assert(true, `${vp.name} ${ov.label}: 가로 넘침 0px · 화면 밖 이탈/버튼 잘림 없음`);
        } else {
          await api.failWithSnap(`${vp.name} ${ov.label} 레이아웃 결함: ${problems.join(' / ')}`, '보통', 'viewport-layout');
        }
        if (isMobile && (ov.key === 'weekly' || ov.key === 'history')) {
          // Mobile/tablet (<1024px): modal title & subtitle wrap up to 2 lines instead of 1-line ellipsis
          const clamp = await dlg.locator('h2').first().evaluate((el) => getComputedStyle(el).webkitLineClamp);
          api.assert(clamp === '2', `${vp.name} ${ov.label} 제목 최대 2줄 표시(line-clamp=${clamp})`);
        }
        if (ov.key === 'weekly' && vp.width < 640) {
          // Small phones: weekly footer actions are full-width stacked buttons
          const widths = await dlg.locator('button', { hasText: /5일 편성 다시 뽑기|5장 A4 일괄 인쇄|5일 통합 PPTX/ }).evaluateAll((els) => {
            const dw = els[0]?.closest('[role="dialog"]')?.getBoundingClientRect().width || 1;
            return els.map((e) => e.getBoundingClientRect().width / dw);
          });
          api.assert(
            widths.length === 3 && widths.every((r) => r > 0.8),
            `${vp.name} 주간 패키지 하단 버튼 3개 화면 폭 배치(폭 비율 ${widths.map((r) => r.toFixed(2)).join('/')})`
          );
        }
        await ov.close();
        await dlg.waitFor({ state: 'hidden', timeout: 4000 }).catch(() => {});
        await page.waitForTimeout(150);
      }

      api.step(`${vp.name} 카드뉴스 2번 재해개요 칸 폰트 자동 맞춤(넘침 없음·11~18px) 측정`);
      if (isMobile) await settingsTab.click();
      await aside.getByRole('button', { name: '제작 설정' }).click();
      await aside.getByRole('button', { name: '카드뉴스', exact: true }).click();
      if (isMobile) await previewTab.click();
      const overviewBox = page.locator('.card-overview-box').first();
      await overviewBox.waitFor({ state: 'visible', timeout: 8000 });
      await page.waitForTimeout(400);
      const fit = await overviewBox.evaluate((el) => ({
        px: Number(el.dataset.overviewFontPx),
        overflow: el.scrollHeight - el.clientHeight,
      }));
      api.assert(
        fit.px >= 11 && fit.px <= 18 && fit.overflow <= 1,
        `${vp.name} 카드뉴스 재해개요 칸 ${fit.px}px 자동 맞춤 · 넘침 ${Math.max(0, fit.overflow)}px`
      );
      if (isMobile) await settingsTab.click();
      await aside.getByRole('button', { name: /OPS/ }).click();
      if (isMobile) await previewTab.click();
      await page.waitForTimeout(250);

      api.step(`${vp.name} 사례 검색 결과 없음(빈 상태) 및 초장문 검색어 넘침 측정`);
      if (isMobile) await settingsTab.click();
      await aside.getByRole('button', { name: '사례 검색', exact: true }).first().click();
      await page.waitForTimeout(200);
      const reopenBtn = aside.getByRole('button', { name: '선택된 사례 요약 카드 다시 클릭해 목록 열기' });
      if (await reopenBtn.isVisible().catch(() => false)) await reopenBtn.click();
      const input = page.locator('#case-search-input');
      await input.fill('없는검색어'.repeat(16));
      await page.waitForTimeout(400);
      const emptyVisible = await aside.getByText('일치하는 사례가 없습니다.').first().isVisible().catch(() => false);
      const emptyMetrics = await page.evaluate(() => {
        const a = document.querySelector('aside');
        return {
          docOverflow: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
          asideOverflow: a ? Math.max(0, a.scrollWidth - a.clientWidth) : 0,
        };
      });
      if (emptyVisible && emptyMetrics.docOverflow <= 1 && emptyMetrics.asideOverflow <= 1) {
        api.assert(true, `${vp.name} 검색 빈 상태 안내 표시 · 가로 넘침 0px`);
      } else {
        await api.failWithSnap(
          `${vp.name} 검색 빈 상태 결함: 안내표시=${emptyVisible}, 문서넘침=${emptyMetrics.docOverflow}px, 사이드바넘침=${emptyMetrics.asideOverflow}px`,
          '보통',
          'viewport-layout'
        );
      }
      await input.fill('');
      await aside.getByRole('button', { name: '제작 설정' }).click();
      await page.waitForTimeout(150);
    }

    // Restore the baseline desktop viewport for subsequent (deep) scenarios
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.waitForTimeout(200);
  },
};
