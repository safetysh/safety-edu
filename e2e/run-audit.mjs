import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { REPO_ROOT, runProductionBuild, startPreviewServer } from './lib/server.mjs';
import { AuditContext, runScenario } from './lib/monitors.mjs';
import { writeAuditReports } from './lib/report.mjs';
import { DAILY_SCENARIOS } from './scenarios/index.mjs';
import { scenario01InitialLoad } from './scenarios/01-initial-load.mjs';
import { scenario12StratifiedRegression } from './scenarios/12-stratified-regression.mjs';
import { runDeepAudit } from './deep/deep-audit.mjs';

function parseArgs(argv) {
  let mode = 'daily';
  for (const arg of argv.slice(2)) {
    if (arg === '--mode=deep' || arg === 'deep') mode = 'deep';
    if (arg === '--mode=daily' || arg === 'daily') mode = 'daily';
    if (arg === '--mode=stratified' || arg === 'stratified') mode = 'stratified';
  }
  return { mode };
}

function resolveChromiumExecutablePath() {
  try {
    const defaultPath = chromium.executablePath();
    if (defaultPath && fs.existsSync(defaultPath)) {
      return undefined;
    }
  } catch {
    // Ignore and fall back to system Chromium/Chrome candidates
  }
  const candidates = [
    process.env.PLAYWRIGHT_CHROME_PATH,
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean);
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      console.log(`[E2E] Playwright bundled Chromium not found — using fallback: ${candidate}`);
      return candidate;
    }
  }
  return undefined;
}

async function main() {
  const { mode } = parseArgs(process.argv);
  const headed = process.env.HEADED === '1';
  const reportDir = path.join(REPO_ROOT, 'e2e-reports');

  // Reset e2e-reports directory cleanly on each run
  fs.rmSync(reportDir, { recursive: true, force: true });
  fs.mkdirSync(reportDir, { recursive: true });

  const globalStart = Date.now();
  const buildRes = runProductionBuild();

  let server = null;
  let browser = null;
  let ctx = null;
  let exitCode = 1;

  try {
    server = await startPreviewServer();
    ctx = new AuditContext({
      mode,
      baseUrl: server.baseUrl,
      reportDir,
    });

    const executablePath = resolveChromiumExecutablePath();
    browser = await chromium.launch({
      ...(executablePath ? { executablePath } : {}),
      headless: !headed,
      slowMo: headed ? 400 : 0,
      args: ['--no-sandbox', '--disable-dev-shm-usage'],
    });

    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      acceptDownloads: true,
      permissions: ['clipboard-read', 'clipboard-write'],
      locale: 'ko-KR',
    });

    const page = await context.newPage();
    const detachMonitors = ctx.attachPageMonitors(page);

    try {
      const scenariosToRun =
        mode === 'stratified'
          ? [scenario01InitialLoad, scenario12StratifiedRegression]
          : DAILY_SCENARIOS;

      for (const scenario of scenariosToRun) {
        await runScenario(ctx, page, scenario);
      }

      if (mode === 'deep') {
        await runDeepAudit(page, ctx, globalStart);
      }
    } finally {
      detachMonitors();
      await context.close();
    }

    const finishedAt = new Date().toISOString();
    const totalDurationMs = Date.now() - globalStart;
    const { summary, summaryPath, reportPath } = writeAuditReports(ctx, {
      finishedAt,
      totalDurationMs,
      buildDurationMs: buildRes.durationMs,
    });

    console.log('');
    console.log('============================================================');
    console.log(`[E2E] Mode: ${summary.mode.toUpperCase()} | Status: ${summary.status}`);
    console.log(
      `[E2E] Scenarios: ${summary.totals.scenariosPassed}/${summary.totals.scenariosTotal} PASS | Assertions: ${summary.totals.assertionsPassed}/${summary.totals.assertionsTotal}`
    );
    console.log(
      `[E2E] Errors: ${summary.totals.errorsTotal} (치명 ${summary.totals.severityCounts.치명}, 보통 ${summary.totals.severityCounts.보통}, 사소 ${summary.totals.severityCounts.사소})`
    );
    console.log(`[E2E] Summary JSON: ${summaryPath}`);
    console.log(`[E2E] Markdown Report: ${reportPath}`);
    console.log('============================================================');

    exitCode = summary.status === 'PASS' ? 0 : 1;
  } catch (err) {
    console.error('[E2E] Fatal runner failure:', err);
    if (ctx) {
      ctx.recordError({
        severity: '치명',
        category: 'runner-fatal',
        scenarioId: 'runner',
        message: err instanceof Error ? err.message : String(err),
        reproPath: 'runner',
      });
      writeAuditReports(ctx, {
        finishedAt: new Date().toISOString(),
        totalDurationMs: Date.now() - globalStart,
        buildDurationMs: buildRes.durationMs,
      });
    }
    exitCode = 1;
  } finally {
    if (browser) {
      await browser.close().catch(() => {});
    }
    if (server) {
      await server.stop().catch(() => {});
      console.log('[E2E] Preview server stopped cleanly.');
    }
  }

  process.exit(exitCode);
}

main();
