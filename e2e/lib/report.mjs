import fs from 'node:fs';
import path from 'node:path';

export function saveDeepCheckpoint(checkpointsDir, index, payload) {
  const fileName = `checkpoint_${String(index).padStart(3, '0')}.json`;
  const filePath = path.join(checkpointsDir, fileName);
  fs.writeFileSync(filePath, JSON.stringify(payload, null, 2), 'utf-8');
  return filePath;
}

export function buildSummaryObject(ctx, { finishedAt, totalDurationMs, buildDurationMs }) {
  const passedScenarios = ctx.scenarios.filter((s) => s.status === 'PASS').length;
  const failedScenarios = ctx.scenarios.filter((s) => s.status === 'FAIL').length;
  const totalAssertions = ctx.scenarios.reduce(
    (acc, s) => acc + s.assertionsPassed + s.assertionsFailed,
    0
  );
  const passedAssertions = ctx.scenarios.reduce((acc, s) => acc + s.assertionsPassed, 0);

  const severityCounts = {
    치명: ctx.errors.filter((e) => e.severity === '치명').length,
    보통: ctx.errors.filter((e) => e.severity === '보통').length,
    사소: ctx.errors.filter((e) => e.severity === '사소').length,
  };

  const overallStatus = failedScenarios === 0 && ctx.errors.length === 0 ? 'PASS' : 'FAIL';

  return {
    schemaVersion: 1,
    mode: ctx.mode,
    status: overallStatus,
    startedAt: ctx.startedAt,
    finishedAt,
    buildDurationMs,
    totalDurationMs,
    baseUrl: ctx.baseUrl,
    totals: {
      scenariosTotal: ctx.scenarios.length,
      scenariosPassed: passedScenarios,
      scenariosFailed: failedScenarios,
      assertionsTotal: totalAssertions,
      assertionsPassed: passedAssertions,
      errorsTotal: ctx.errors.length,
      severityCounts,
      consoleErrors: ctx.consoleErrors.length,
      consoleWarnings: ctx.consoleWarnings.length,
      pageErrors: ctx.pageErrors.length,
      networkInternalFailures: ctx.networkInternalFailures.length,
      networkExternalWarnings: ctx.networkExternalWarnings.length,
    },
    errorFingerprints: ctx.errors.map((e) => e.fingerprint).sort(),
    errors: ctx.errors,
    scenarios: ctx.scenarios,
    downloads: ctx.downloads,
    printMetrics: ctx.printMetrics,
    viewportMetrics: ctx.viewportMetrics,
    deepMetrics: ctx.deepMetrics,
    logs: {
      consoleErrors: ctx.consoleErrors,
      consoleWarnings: ctx.consoleWarnings,
      pageErrors: ctx.pageErrors,
      networkInternalFailures: ctx.networkInternalFailures,
      networkExternalWarnings: ctx.networkExternalWarnings,
    },
  };
}

export function writeAuditReports(ctx, meta) {
  const summary = buildSummaryObject(ctx, meta);
  const summaryPath = path.join(ctx.reportDir, 'summary.json');
  fs.writeFileSync(summaryPath, JSON.stringify(summary, null, 2), 'utf-8');

  const lines = [];
  lines.push(`# Playwright E2E 정기점검 리포트 (${summary.mode.toUpperCase()})`);
  lines.push('');
  lines.push(`- **최종 상태:** \`${summary.status}\``);
  lines.push(`- **실행 시각:** ${summary.startedAt} ~ ${summary.finishedAt}`);
  lines.push(`- **총 소요 시간:** ${(summary.totalDurationMs / 1000).toFixed(2)}s (빌드 ${(summary.buildDurationMs / 1000).toFixed(2)}s)`);
  lines.push(
    `- **시나리오:** ${summary.totals.scenariosPassed} / ${summary.totals.scenariosTotal} PASS (Assertions: ${summary.totals.assertionsPassed} / ${summary.totals.assertionsTotal})`
  );
  lines.push(
    `- **오류 집계:** 총 ${summary.totals.errorsTotal}건 (치명 ${summary.totals.severityCounts.치명} / 보통 ${summary.totals.severityCounts.보통} / 사소 ${summary.totals.severityCounts.사소})`
  );
  lines.push('');

  lines.push('## ① 기능별 Pass / Fail 요약표');
  lines.push('');
  lines.push('| 시나리오 ID | 기능 영역 | 시나리오명 | 결과 | Assertions | 소요 시간 |');
  lines.push('|---|---|---|---|---|---|');
  for (const sc of summary.scenarios) {
    const dur = `${(sc.durationMs / 1000).toFixed(2)}s`;
    const ratio = `${sc.assertionsPassed}/${sc.assertionsPassed + sc.assertionsFailed}`;
    lines.push(`| \`${sc.id}\` | ${sc.featureGroup} | ${sc.name} | **${sc.status}** | ${ratio} | ${dur} |`);
  }
  lines.push('');

  lines.push('## ③ 콘솔 에러·경고 / 런타임 예외 / 네트워크 4xx·5xx 로그');
  lines.push('');
  lines.push(`- **Console Error:** ${summary.totals.consoleErrors}건`);
  lines.push(`- **Console Warning:** ${summary.totals.consoleWarnings}건`);
  lines.push(`- **Uncaught PageError:** ${summary.totals.pageErrors}건`);
  lines.push(`- **네트워크 4xx·5xx (내부 FAIL):** ${summary.totals.networkInternalFailures}건`);
  lines.push(`- **네트워크 4xx·5xx (외부 WARN):** ${summary.totals.networkExternalWarnings}건`);
  if (summary.logs.consoleErrors.length > 0) {
    lines.push('');
    lines.push('### Console Errors');
    for (const e of summary.logs.consoleErrors.slice(0, 30)) {
      lines.push(`- [${e.scenarioId}] ${e.text} (${e.url || 'inline'})`);
    }
  }
  if (summary.logs.consoleWarnings.length > 0) {
    lines.push('');
    lines.push('### Console Warnings');
    for (const w of summary.logs.consoleWarnings.slice(0, 30)) {
      lines.push(`- [${w.scenarioId}] ${w.text}`);
    }
  }
  if (summary.logs.pageErrors.length > 0) {
    lines.push('');
    lines.push('### PageErrors');
    for (const p of summary.logs.pageErrors.slice(0, 20)) {
      lines.push(`- [${p.scenarioId}] ${p.message}`);
    }
  }
  if (summary.logs.networkInternalFailures.length > 0) {
    lines.push('');
    lines.push('### Internal Network Failures (FAIL)');
    for (const n of summary.logs.networkInternalFailures.slice(0, 20)) {
      lines.push(`- [${n.scenarioId}] HTTP ${n.status} ${n.url}`);
    }
  }
  if (summary.logs.networkExternalWarnings.length > 0) {
    lines.push('');
    lines.push('### External Network Warnings (WARN)');
    for (const n of summary.logs.networkExternalWarnings.slice(0, 20)) {
      lines.push(`- [${n.scenarioId}] HTTP ${n.status} ${n.url}`);
    }
  }
  lines.push('');

  lines.push('## ④ 다운로드 · 인쇄 · 뷰포트 실측치');
  lines.push('');
  lines.push('### 다운로드 검증');
  if (summary.downloads.length === 0) {
    lines.push('- 다운로드 기록 없음');
  } else {
    lines.push('| 항목 | 파일명 | 크기(bytes) | 해상도/구성 | 유효성 |');
    lines.push('|---|---|---|---|---|');
    for (const d of summary.downloads) {
      const dim =
        d.width && d.height
          ? `${d.width}×${d.height}px`
          : d.notes || (d.entryCount ? `${d.entryCount} entries` : '-');
      lines.push(
        `| ${d.label} | \`${d.fileName}\` | ${d.sizeBytes.toLocaleString('ko-KR')} B | ${dim} | ${d.valid ? 'PASS' : 'FAIL'} |`
      );
    }
  }
  lines.push('');

  lines.push('### A4 인쇄 에뮬레이션 검증');
  if (summary.printMetrics.length === 0) {
    lines.push('- 인쇄 기록 없음');
  } else {
    lines.push('| 대상 | window.print 호출 | 웹 UI 미노출 | 페이지 수 | A4 넘침 여부 | 상세(scrollH/clientH) |');
    lines.push('|---|---|---|---|---|---|');
    for (const pm of summary.printMetrics) {
      const pageDesc = pm.pages
        .map(
          (p) =>
            `P${p.pageIndex}: page ${p.scrollHeight}/${p.clientHeight}px, inner +${p.maxInnerOverflowPx}px`
        )
        .join('; ');
      lines.push(
        `| ${pm.label} | ${pm.printCalled ? 'YES' : 'NO'} | ${pm.webUiHidden ? 'PASS' : 'FAIL'} | ${pm.actualPages}/${pm.expectedPages} | ${pm.anyOverflow ? 'OVERFLOW' : 'OK'} | ${pageDesc} |`
      );
    }
  }
  lines.push('');

  lines.push('### 4개 뷰포트 반응형 레이아웃 검증');
  if (summary.viewportMetrics.length === 0) {
    lines.push('- 뷰포트 기록 없음');
  } else {
    lines.push('| 뷰포트 | scrollWidth / innerWidth | 가로 넘침 | 잘림 요소 | 겹침 쌍 | 결과 | 스크린샷 |');
    lines.push('|---|---|---|---|---|---|---|');
    for (const vp of summary.viewportMetrics) {
      lines.push(
        `| ${vp.name} (${vp.viewport}) | ${vp.scrollWidth} / ${vp.innerWidth} | ${vp.horizontalOverflowPx}px | ${vp.clippedElements.length}건 | ${vp.overlapPairs.length}쌍 | ${vp.pass ? 'PASS' : 'FAIL'} | \`${vp.screenshot || '-'}\` |`
      );
    }
  }
  lines.push('');

  if (summary.deepMetrics) {
    lines.push('### Deep 모드 전수 스캔 요약');
    lines.push(`- 샘플 수: ${summary.deepMetrics.sampledCount}건 / 검사 완료: ${summary.deepMetrics.checkedCount}건`);
    lines.push(`- A4 1면 넘침 감지: ${summary.deepMetrics.overflowCases.length}건`);
    lines.push(`- 옵션 매트릭스 검사: ${summary.deepMetrics.matrixChecks}건 (실패 ${summary.deepMetrics.matrixFailures}건)`);
    lines.push(`- 스트레스 전환 횟수: ${summary.deepMetrics.stressIterations}회`);
    lines.push('');
  }

  lines.push('## ⑤ 발견된 전체 오류 · UI 결함 목록');
  lines.push('');
  if (summary.errors.length === 0) {
    lines.push('- 발견된 E2E 오류 0건 (100% PASS)');
  } else {
    lines.push('| Fingerprint | 심각도 | 분류 | 시나리오 | 내용 | 재현 경로 | 스크린샷 |');
    lines.push('|---|---|---|---|---|---|---|');
    for (const err of summary.errors) {
      const msgSafe = err.message.replace(/\|/g, '\\|').replace(/\n/g, ' ');
      const reproSafe = (err.reproPath || '').replace(/\|/g, '\\|');
      lines.push(
        `| \`${err.fingerprint}\` | **${err.severity}** | ${err.category} | \`${err.scenarioId}\` | ${msgSafe} | ${reproSafe} | \`${err.screenshot || '-'}\` |`
      );
    }
  }
  lines.push('');

  const reportPath = path.join(ctx.reportDir, 'report.md');
  fs.writeFileSync(reportPath, lines.join('\n'), 'utf-8');
  return { summary, summaryPath, reportPath };
}
