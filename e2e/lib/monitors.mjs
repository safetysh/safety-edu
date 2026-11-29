import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export function normalizeForFingerprint(text) {
  return String(text || '')
    .replace(/https?:\/\/(127\.0\.0\.1|localhost):\d+/g, 'http://LOCAL')
    .replace(/\b\d{4}-\d{2}-\d{2}\b/g, 'DATE')
    .replace(/\b\d+ms\b/g, 'Nms')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 220);
}

export function makeFingerprint(category, scenarioId, message) {
  const norm = `${category}|${scenarioId}|${normalizeForFingerprint(message)}`;
  return crypto.createHash('sha256').update(norm).digest('hex').slice(0, 12);
}

export function isInternalUrl(urlStr) {
  try {
    const u = new URL(urlStr);
    return u.hostname === '127.0.0.1' || u.hostname === 'localhost';
  } catch {
    return false;
  }
}

export async function waitFontsReady(page) {
  try {
    await page.evaluate(async () => {
      if (document.fonts && document.fonts.ready) {
        await Promise.race([
          document.fonts.ready,
          new Promise((r) => setTimeout(r, 4000)),
        ]);
      }
    });
  } catch {
    // Page might be navigating
  }
}

export class AuditContext {
  constructor({ mode, baseUrl, reportDir }) {
    this.mode = mode;
    this.baseUrl = baseUrl;
    this.reportDir = reportDir;
    this.screenshotsDir = path.join(reportDir, 'screenshots');
    this.downloadsDir = path.join(reportDir, 'downloads');
    this.checkpointsDir = path.join(reportDir, 'checkpoints');
    fs.mkdirSync(this.screenshotsDir, { recursive: true });
    fs.mkdirSync(this.downloadsDir, { recursive: true });
    fs.mkdirSync(this.checkpointsDir, { recursive: true });

    this.startedAt = new Date().toISOString();
    this.currentScenarioId = 'global';
    this.currentReproStep = '초기 로드';

    this.consoleErrors = [];
    this.consoleWarnings = [];
    this.pageErrors = [];
    this.networkInternalFailures = [];
    this.networkExternalWarnings = [];

    this.scenarios = [];
    this.downloads = [];
    this.printMetrics = [];
    this.viewportMetrics = [];
    this.deepMetrics = null;
    this.errors = [];
    this._errorFingerprints = new Set();
    this._screenshotCounter = 0;
  }

  setCurrentContext(scenarioId, step) {
    this.currentScenarioId = scenarioId;
    if (step) this.currentReproStep = step;
  }

  async captureScreenshot(page, slug, options = {}) {
    this._screenshotCounter += 1;
    const safeSlug = String(slug || 'screen')
      .replace(/[^a-zA-Z0-9가-힣_-]+/g, '_')
      .slice(0, 60);
    const fileName = `${String(this._screenshotCounter).padStart(3, '0')}_${safeSlug}.png`;
    const absPath = path.join(this.screenshotsDir, fileName);
    const relPath = `e2e-reports/screenshots/${fileName}`;
    try {
      await page.screenshot({ path: absPath, fullPage: Boolean(options.fullPage) });
      return relPath;
    } catch {
      return null;
    }
  }

  recordError({
    severity = '보통',
    category,
    scenarioId = this.currentScenarioId,
    message,
    reproPath = this.currentReproStep,
    screenshot = null,
    meta = undefined,
  }) {
    const fingerprint = makeFingerprint(category, scenarioId, message);
    const entry = {
      fingerprint,
      severity,
      category,
      scenarioId,
      message: String(message),
      reproPath,
      screenshot,
      ...(meta ? { meta } : {}),
    };
    if (!this._errorFingerprints.has(fingerprint)) {
      this._errorFingerprints.add(fingerprint);
      this.errors.push(entry);
    }
    return entry;
  }

  attachPageMonitors(page) {
    const onConsole = (msg) => {
      const type = msg.type();
      if (type !== 'error' && type !== 'warning') return;
      const text = msg.text();
      const loc = msg.location();
      const item = {
        timestamp: new Date().toISOString(),
        scenarioId: this.currentScenarioId,
        step: this.currentReproStep,
        type,
        text,
        url: loc?.url || '',
        lineNumber: loc?.lineNumber ?? null,
      };
      if (type === 'error') {
        this.consoleErrors.push(item);
        // External resource failures (e.g., Google Fonts blocked offline) also emit console.error
        const isExternalNetNoise =
          /Failed to load resource/i.test(text) &&
          loc?.url &&
          !isInternalUrl(loc.url);
        if (!isExternalNetNoise) {
          this.recordError({
            severity: '치명',
            category: 'console-error',
            scenarioId: this.currentScenarioId,
            message: `Console error: ${text}`,
            reproPath: `${this.currentScenarioId} > ${this.currentReproStep}`,
          });
        }
      } else {
        this.consoleWarnings.push(item);
      }
    };

    const onPageError = (err) => {
      const message = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
      const stack = err instanceof Error ? err.stack || '' : '';
      this.pageErrors.push({
        timestamp: new Date().toISOString(),
        scenarioId: this.currentScenarioId,
        step: this.currentReproStep,
        message,
        stack: stack.slice(0, 800),
      });
      this.recordError({
        severity: '치명',
        category: 'pageerror',
        scenarioId: this.currentScenarioId,
        message: `Uncaught pageerror: ${message}`,
        reproPath: `${this.currentScenarioId} > ${this.currentReproStep}`,
      });
    };

    const onResponse = (response) => {
      const status = response.status();
      if (status < 400) return;
      const url = response.url();
      const internal = isInternalUrl(url);
      const record = {
        timestamp: new Date().toISOString(),
        scenarioId: this.currentScenarioId,
        step: this.currentReproStep,
        status,
        statusText: response.statusText(),
        url,
        resourceType: response.request().resourceType(),
        scope: internal ? 'INTERNAL' : 'EXTERNAL',
      };
      if (internal) {
        this.networkInternalFailures.push(record);
        this.recordError({
          severity: '치명',
          category: 'network-internal',
          scenarioId: this.currentScenarioId,
          message: `Internal HTTP ${status} on ${url}`,
          reproPath: `${this.currentScenarioId} > ${this.currentReproStep}`,
        });
      } else {
        this.networkExternalWarnings.push(record);
      }
    };

    page.on('console', onConsole);
    page.on('pageerror', onPageError);
    page.on('response', onResponse);

    return () => {
      page.off('console', onConsole);
      page.off('pageerror', onPageError);
      page.off('response', onResponse);
    };
  }
}

export async function runScenario(ctx, page, { id, name, featureGroup, fn }) {
  const start = Date.now();
  const assertions = [];
  const failures = [];
  const warnings = [];
  const screenshots = [];
  const details = {};

  const beforeConsoleErrCount = ctx.consoleErrors.length;
  const beforePageErrCount = ctx.pageErrors.length;
  const beforeInternalNetCount = ctx.networkInternalFailures.length;

  ctx.setCurrentContext(id, '시작');

  const api = {
    step(label) {
      ctx.setCurrentContext(id, label);
    },
    assert(condition, label, { severity = '치명', detail = '' } = {}) {
      if (condition) {
        assertions.push({ label, pass: true });
        return true;
      }
      const msg = detail ? `${label} — ${detail}` : label;
      assertions.push({ label, pass: false, detail });
      failures.push({ severity, message: msg, step: ctx.currentReproStep });
      return false;
    },
    warn(label, detail = '') {
      warnings.push({ label, detail, step: ctx.currentReproStep });
    },
    async snap(slug, options = {}) {
      const rel = await ctx.captureScreenshot(page, `${id}_${slug}`, options);
      if (rel) screenshots.push(rel);
      return rel;
    },
    setDetail(key, val) {
      details[key] = val;
    },
    async failWithSnap(message, severity = '보통', category = 'assertion') {
      const rel = await ctx.captureScreenshot(page, `${id}_FAIL_${failures.length + 1}`);
      if (rel) screenshots.push(rel);
      failures.push({ severity, message, step: ctx.currentReproStep, screenshot: rel });
      ctx.recordError({
        severity,
        category,
        scenarioId: id,
        message,
        reproPath: `${id} > ${ctx.currentReproStep}`,
        screenshot: rel,
      });
    },
  };

  try {
    await fn(page, ctx, api);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const rel = await ctx.captureScreenshot(page, `${id}_EXCEPTION`);
    if (rel) screenshots.push(rel);
    failures.push({ severity: '치명', message: `Unhandled scenario error: ${message}`, step: ctx.currentReproStep, screenshot: rel });
    ctx.recordError({
      severity: '치명',
      category: 'scenario-exception',
      scenarioId: id,
      message,
      reproPath: `${id} > ${ctx.currentReproStep}`,
      screenshot: rel,
    });
  }

  // Record assertion failures that weren't recorded via failWithSnap
  for (const f of failures) {
    if (!f.screenshot) {
      const rel = await ctx.captureScreenshot(page, `${id}_ASSERT_FAIL`);
      if (rel) {
        f.screenshot = rel;
        screenshots.push(rel);
      }
      ctx.recordError({
        severity: f.severity || '보통',
        category: 'assertion',
        scenarioId: id,
        message: f.message,
        reproPath: `${id} > ${f.step}`,
        screenshot: f.screenshot || null,
      });
    }
  }

  const newConsoleErrors = ctx.consoleErrors.slice(beforeConsoleErrCount).filter((e) => {
    return !(/Failed to load resource/i.test(e.text) && e.url && !isInternalUrl(e.url));
  });
  const newPageErrors = ctx.pageErrors.slice(beforePageErrCount);
  const newInternalNet = ctx.networkInternalFailures.slice(beforeInternalNetCount);

  const hasFailure =
    failures.length > 0 ||
    newConsoleErrors.length > 0 ||
    newPageErrors.length > 0 ||
    newInternalNet.length > 0;

  const durationMs = Date.now() - start;
  const result = {
    id,
    name,
    featureGroup,
    status: hasFailure ? 'FAIL' : 'PASS',
    durationMs,
    assertionsPassed: assertions.filter((a) => a.pass).length,
    assertionsFailed: assertions.filter((a) => !a.pass).length,
    failures,
    warnings,
    screenshots,
    details,
  };
  ctx.scenarios.push(result);
  const icon = result.status === 'PASS' ? 'PASS' : 'FAIL';
  console.log(
    `[E2E] [${icon}] ${id} (${name}) — ${result.assertionsPassed}/${assertions.length} assertions (${(durationMs / 1000).toFixed(2)}s)`
  );
  if (hasFailure) {
    for (const f of failures) {
      console.log(`       ↳ [${f.severity}] ${f.message}`);
    }
  }
  return result;
}
