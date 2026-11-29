import fs from 'node:fs';
import path from 'node:path';

const ISSUE_TITLE = '[E2E 정기점검] 누적 오류 로그';
const ISSUE_LABEL = 'e2e-audit';
const FP_MARKER_RE = /<!--\s*e2e-audit-fingerprints:(\[[^\]]*\])\s*-->/;

async function ghFetch(endpoint, { method = 'GET', body } = {}) {
  const token = process.env.GITHUB_TOKEN;
  const repo = process.env.GITHUB_REPOSITORY;
  if (!token || !repo) {
    throw new Error('GITHUB_TOKEN and GITHUB_REPOSITORY environment variables are required.');
  }
  const url = `https://api.github.com/repos/${repo}${endpoint}`;
  const res = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`GitHub API ${method} ${endpoint} failed (${res.status}): ${text}`);
  }
  return text ? JSON.parse(text) : null;
}

async function ensureLabelExists() {
  try {
    await ghFetch(`/labels/${encodeURIComponent(ISSUE_LABEL)}`);
  } catch {
    await ghFetch('/labels', {
      method: 'POST',
      body: {
        name: ISSUE_LABEL,
        color: 'D93F0B',
        description: 'Playwright E2E 정기점검 누적 오류 추적',
      },
    }).catch(() => {});
  }
}

async function findOrCreateAuditIssue(initialBody) {
  const issues = await ghFetch(
    `/issues?state=open&labels=${encodeURIComponent(ISSUE_LABEL)}&per_page=30`
  );
  const existing = (issues || []).find((i) => !i.pull_request && i.title === ISSUE_TITLE);
  if (existing) {
    return { issue: existing, created: false };
  }
  const created = await ghFetch('/issues', {
    method: 'POST',
    body: {
      title: ISSUE_TITLE,
      labels: [ISSUE_LABEL],
      body: initialBody,
    },
  });
  return { issue: created, created: true };
}

function formatKstDate(isoStr) {
  const dt = new Date(isoStr || Date.now());
  return new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(dt);
}

function parsePreviousFingerprints(body) {
  if (!body) return null;
  const m = body.match(FP_MARKER_RE);
  if (!m) return null;
  try {
    const arr = JSON.parse(m[1]);
    return Array.isArray(arr) ? arr.map(String).sort() : null;
  } catch {
    return null;
  }
}

function buildIssueBody({ summary, runUrl, shaShort, kstTime, mode }) {
  const fps = (summary.errorFingerprints || []).slice().sort();
  const errors = summary.errors || [];
  const totals = summary.totals || {};

  const lines = [];
  lines.push(`<!-- e2e-audit-fingerprints:${JSON.stringify(fps)} -->`);
  lines.push(`# [E2E 정기점검] 현재 미해결 오류 현황`);
  lines.push('');
  lines.push(`- **최근 점검 시각 (KST):** ${kstTime}`);
  lines.push(`- **점검 모드:** \`${mode}\``);
  lines.push(`- **커밋 SHA:** \`${shaShort}\``);
  lines.push(`- **Actions 실행 로그:** ${runUrl}`);
  lines.push(
    `- **최신 결과:** **${summary.status}** (시나리오 ${totals.scenariosPassed ?? 0}/${totals.scenariosTotal ?? 0} PASS · Assertions ${totals.assertionsPassed ?? 0}/${totals.assertionsTotal ?? 0})`
  );
  lines.push(
    `- **현재 미해결 오류:** 총 **${errors.length}건** (치명 ${totals.severityCounts?.치명 ?? 0} / 보통 ${totals.severityCounts?.보통 ?? 0} / 사소 ${totals.severityCounts?.사소 ?? 0})`
  );
  lines.push('');

  if (errors.length === 0) {
    lines.push('> ✅ 현재 미해결 E2E 오류가 0건입니다. 모든 점검 시나리오가 100% PASS 상태입니다.');
  } else {
    lines.push('## 현재 미해결 오류 현황표');
    lines.push('');
    lines.push('| Fingerprint | 심각도 | 분류 | 시나리오 | 오류 내용 | 재현 경로 |');
    lines.push('|---|---|---|---|---|---|');
    for (const err of errors) {
      const msg = String(err.message || '').replace(/\|/g, '\\|').replace(/\n/g, ' ').slice(0, 160);
      const repro = String(err.reproPath || '').replace(/\|/g, '\\|');
      lines.push(
        `| \`${err.fingerprint}\` | **${err.severity}** | ${err.category} | \`${err.scenarioId}\` | ${msg} | ${repro} |`
      );
    }
  }

  lines.push('');
  lines.push('---');
  lines.push(
    '_이 이슈 본문은 `.github/workflows/e2e-audit.yml`에 의해 자동 갱신되며, 오류 핑거프린트 목록이 직전 실행과 달라졌을 때만 변경 이력 코멘트가 추가됩니다._'
  );
  return lines.join('\n');
}

function buildDiffComment({ prevFps, currFps, errors, runUrl, shaShort, kstTime, mode }) {
  const prevSet = new Set(prevFps || []);
  const currSet = new Set(currFps || []);
  const added = currFps.filter((fp) => !prevSet.has(fp));
  const resolved = (prevFps || []).filter((fp) => !currSet.has(fp));
  const errByFp = new Map(errors.map((e) => [e.fingerprint, e]));

  let headline = '🔄 오류 목록 변동 감지';
  if (currFps.length === 0 && (prevFps?.length || 0) > 0) {
    headline = '🎉 전체 오류 복구 완료 (100% PASS)';
  } else if (added.length > 0 && resolved.length === 0) {
    headline = `🚨 신규 오류 ${added.length}건 감지`;
  } else if (added.length === 0 && resolved.length > 0) {
    headline = `✅ 일부 오류 ${resolved.length}건 해결 (잔여 ${currFps.length}건)`;
  }

  const lines = [];
  lines.push(`### ${headline}`);
  lines.push('');
  lines.push(`- **점검 일시 (KST):** ${kstTime}`);
  lines.push(`- **점검 모드:** \`${mode}\` | **커밋:** \`${shaShort}\``);
  lines.push(`- **Actions 실행 링크:** ${runUrl}`);
  lines.push(`- **변동 요약:** 신규 +${added.length}건 / 해결 -${resolved.length}건 / 현재 미해결 ${currFps.length}건`);
  lines.push('');

  if (added.length > 0) {
    lines.push('#### ➕ 신규 발생 오류');
    for (const fp of added) {
      const e = errByFp.get(fp);
      lines.push(
        `- \`${fp}\` **[${e?.severity || '보통'}]** \`${e?.scenarioId || '-'}\` — ${e?.message || '(상세 없음)'}`
      );
    }
    lines.push('');
  }

  if (resolved.length > 0) {
    lines.push('#### ✅ 해결된 오류 핑거프린트');
    for (const fp of resolved) {
      lines.push(`- \`${fp}\``);
    }
    lines.push('');
  }

  return lines.join('\n');
}

async function main() {
  const summaryPath = path.resolve(process.cwd(), 'e2e-reports', 'summary.json');
  const mode = process.env.E2E_MODE || 'daily';
  const sha = process.env.GITHUB_SHA || 'local';
  const shaShort = sha.slice(0, 7);
  const serverUrl = process.env.GITHUB_SERVER_URL || 'https://github.com';
  const repo = process.env.GITHUB_REPOSITORY || '';
  const runId = process.env.GITHUB_RUN_ID || '';
  const runUrl = runId ? `${serverUrl}/${repo}/actions/runs/${runId}` : '(local run)';

  let summary;
  if (fs.existsSync(summaryPath)) {
    summary = JSON.parse(fs.readFileSync(summaryPath, 'utf-8'));
  } else {
    // Fallback summary when static lint/build failed before Playwright ran
    const fallbackFp = 'static-gate-fail';
    summary = {
      mode,
      status: 'FAIL',
      finishedAt: new Date().toISOString(),
      totals: {
        scenariosTotal: 0,
        scenariosPassed: 0,
        scenariosFailed: 0,
        assertionsTotal: 0,
        assertionsPassed: 0,
        errorsTotal: 1,
        severityCounts: { 치명: 1, 보통: 0, 사소: 0 },
      },
      errorFingerprints: [fallbackFp],
      errors: [
        {
          fingerprint: fallbackFp,
          severity: '치명',
          category: 'static-or-runner',
          scenarioId: 'pre-e2e',
          message: 'summary.json 미생성 (lint/build 실패 또는 E2E 러너 조기 종료)',
          reproPath: 'CI pre-check',
        },
      ],
    };
  }

  const kstTime = formatKstDate(summary.finishedAt);
  const currFps = (summary.errorFingerprints || []).slice().sort();
  const nextBody = buildIssueBody({ summary, runUrl, shaShort, kstTime, mode });

  await ensureLabelExists();
  const { issue, created } = await findOrCreateAuditIssue(nextBody);

  if (created) {
    console.log(`[CI Issue] Created cumulative issue #${issue.number}`);
    if (currFps.length > 0) {
      const comment = buildDiffComment({
        prevFps: [],
        currFps,
        errors: summary.errors || [],
        runUrl,
        shaShort,
        kstTime,
        mode,
      });
      await ghFetch(`/issues/${issue.number}/comments`, {
        method: 'POST',
        body: { body: comment },
      });
    }
    return;
  }

  const prevFps = parsePreviousFingerprints(issue.body) || [];
  const changed = JSON.stringify(prevFps) !== JSON.stringify(currFps);

  // Always keep issue body top table synchronized with latest status
  await ghFetch(`/issues/${issue.number}`, {
    method: 'PATCH',
    body: { body: nextBody },
  });
  console.log(`[CI Issue] Updated issue #${issue.number} body (changed=${changed})`);

  // Only post a comment when error fingerprint list changed (prevent duplicate spam)
  if (changed) {
    const comment = buildDiffComment({
      prevFps,
      currFps,
      errors: summary.errors || [],
      runUrl,
      shaShort,
      kstTime,
      mode,
    });
    await ghFetch(`/issues/${issue.number}/comments`, {
      method: 'POST',
      body: { body: comment },
    });
    console.log(`[CI Issue] Posted fingerprint diff comment on issue #${issue.number}`);
  } else {
    console.log('[CI Issue] Fingerprint list unchanged — skipping duplicate comment.');
  }
}

main().catch((err) => {
  console.error('[CI Issue] Sync failed:', err);
  process.exit(1);
});
