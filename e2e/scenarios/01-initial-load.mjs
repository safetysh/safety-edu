import { waitFontsReady } from '../lib/monitors.mjs';

export const scenario01InitialLoad = {
  id: 'S01-initial-load',
  name: '초기 데이터 로딩 · 기본 OPS 렌더링 · 폰트 준비',
  featureGroup: '초기 로딩 & 정적 JSON',
  async fn(page, ctx, api) {
    api.step('초기 페이지 진입 및 정적 JSON 응답 추적');
    const fetchedDataUrls = new Set();
    const onResp = (res) => {
      if (res.url().includes('/data/') && res.status() === 200) {
        fetchedDataUrls.add(new URL(res.url()).pathname);
      }
    };
    page.on('response', onResp);

    try {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(ctx.baseUrl, { waitUntil: 'networkidle' });
      await waitFontsReady(page);
      // Wait for db_con.json shard to hydrate (case code switches from CON-001 to FATAL-/SIF-/CASE-)
      await page.waitForFunction(
        () => {
          const id = document.querySelector('main')?.getAttribute('data-active-case-id') || '';
          return /^(FATAL|SIF|CASE)-/.test(id);
        },
        null,
        { timeout: 15_000 }
      ).catch(() => {});
      await waitFontsReady(page);

      api.step('필수 정적 JSON 로드 확인');
      const loadedList = Array.from(fetchedDataUrls);
      api.setDetail('loadedDataFiles', loadedList);
      api.assert(
        loadedList.some((p) => p.endsWith('/data/meta_summary.json')),
        'meta_summary.json HTTP 200 로드 성공',
        { detail: `loaded=${loadedList.join(', ')}` }
      );
      api.assert(
        loadedList.some((p) => p.endsWith('/data/refs_legal.json')),
        'refs_legal.json HTTP 200 로드 성공',
        { detail: `loaded=${loadedList.join(', ')}` }
      );
      api.assert(
        loadedList.some((p) => p.endsWith('/data/db_con.json')),
        'db_con.json (건설현장 코어 샤드) HTTP 200 로드 성공',
        { detail: `loaded=${loadedList.join(', ')}` }
      );

      api.step('헤더·사이드바·OPS 1면 핵심 DOM 렌더링 확인');
      const headerVisible = await page.locator('header').first().isVisible();
      api.assert(headerVisible, '데스크톱 상단 헤더 표시됨');

      const asideVisible = await page.locator('aside').isVisible();
      api.assert(asideVisible, '좌측 제어 사이드바 표시됨');

      const opsSheet = page.locator('main .ops-print-page').first();
      await opsSheet.waitFor({ state: 'visible', timeout: 8000 });
      const opsText = await opsSheet.innerText();
      api.assert(
        opsText.includes('01. 중대재해 사고 개요 및 발생 메커니즘') &&
          opsText.includes('04. 작업 전 5분 TBM 현장 실전 점검표'),
        'OPS 1면 필수 섹션(01~04) 렌더링 완료'
      );

      const activeCaseId =
        (await page.locator('main').first().getAttribute('data-active-case-id')) || '';
      const hasRealKoshaCase = /^(FATAL|SIF|CASE)-/.test(activeCaseId);
      api.assert(
        hasRealKoshaCase,
        '초기 로드 후 공단 실제 수집 사례(FATAL/SIF/CASE)로 자동 전환됨',
        { detail: activeCaseId || '사례코드 미검출' }
      );

      api.step('사망속보/SIF/전체 건수 카운트 메타데이터 반영 확인');
      const sidebarText = await page.locator('aside').innerText();
      api.assert(
        /최신 사망속보[\s\S]*?\d+건/.test(sidebarText) &&
          /SIF 공식 분석[\s\S]*?[\d,]+건/.test(sidebarText) &&
          /전체 재해사례[\s\S]*?[\d,]+건/.test(sidebarText),
        '공단 데이터 출처 탭 3종의 건수 메타데이터 표시됨'
      );

      await api.snap('initial_desktop_1440');
    } finally {
      page.off('response', onResp);
    }
  },
};
