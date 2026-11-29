import { spawn, spawnSync } from 'node:child_process';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(__dirname, '..', '..');

function isPortFree(host, port) {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', () => resolve(false));
    srv.listen(port, host, () => {
      srv.close(() => resolve(true));
    });
  });
}

async function findAvailablePort(host, preferredPort) {
  for (let p = preferredPort; p < preferredPort + 30; p++) {
    if (await isPortFree(host, p)) return p;
  }
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, host, () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : preferredPort;
      srv.close(() => resolve(port));
    });
  });
}

export function runProductionBuild() {
  if (process.env.E2E_SKIP_BUILD === '1') {
    console.log('[E2E] E2E_SKIP_BUILD=1 -> skipping npm run build');
    return { skipped: true, durationMs: 0, output: '' };
  }
  const start = Date.now();
  console.log('[E2E] Running `npm run build`...');
  const res = spawnSync('npm', ['run', 'build'], {
    cwd: REPO_ROOT,
    encoding: 'utf-8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const durationMs = Date.now() - start;
  const output = `${res.stdout || ''}\n${res.stderr || ''}`.trim();
  if (res.status !== 0) {
    throw new Error(`Production build failed (exit ${res.status}):\n${output}`);
  }
  console.log(`[E2E] Production build succeeded in ${(durationMs / 1000).toFixed(2)}s`);
  return { skipped: false, durationMs, output };
}

async function waitForHealth(baseUrl, timeoutMs = 20_000) {
  const deadline = Date.now() + timeoutMs;
  let lastError = '';
  while (Date.now() < deadline) {
    try {
      const [rootRes, metaRes] = await Promise.all([
        fetch(baseUrl, { cache: 'no-store' }),
        fetch(`${baseUrl}/data/meta_summary.json`, { cache: 'no-store' }),
      ]);
      if (rootRes.ok && metaRes.ok) {
        return;
      }
      lastError = `HTTP root=${rootRes.status}, meta=${metaRes.status}`;
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Preview server healthcheck timed out at ${baseUrl} (${lastError})`);
}

export async function startPreviewServer() {
  const host = '127.0.0.1';
  const preferredPort = Number(process.env.E2E_PORT || 4173);
  const port = await findAvailablePort(host, preferredPort);
  const baseUrl = `http://${host}:${port}`;

  const child = spawn(
    'npx',
    ['vite', 'preview', '--host', host, '--port', String(port), '--strictPort'],
    {
      cwd: REPO_ROOT,
      detached: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, FORCE_COLOR: '0' },
    }
  );

  let stderrLog = '';
  child.stderr?.on('data', (chunk) => {
    stderrLog += chunk.toString();
  });

  let exitedEarly = false;
  let exitCode = null;
  child.on('exit', (code) => {
    exitedEarly = true;
    exitCode = code;
  });

  const stop = async () => {
    if (child.killed || exitedEarly) return;
    try {
      // Kill entire detached process group (npx + vite preview)
      process.kill(-child.pid, 'SIGTERM');
    } catch {
      try {
        child.kill('SIGTERM');
      } catch {
        // ignore
      }
    }
    await new Promise((resolve) => {
      const timer = setTimeout(() => {
        try {
          process.kill(-child.pid, 'SIGKILL');
        } catch {
          try {
            child.kill('SIGKILL');
          } catch {
            // ignore
          }
        }
        resolve();
      }, 2500);
      child.once('exit', () => {
        clearTimeout(timer);
        resolve();
      });
    });
  };

  try {
    await waitForHealth(baseUrl, 20_000);
    if (exitedEarly) {
      throw new Error(`vite preview exited early (code=${exitCode}): ${stderrLog}`);
    }
    console.log(`[E2E] Preview server healthy at ${baseUrl}`);
    return { baseUrl, port, host, stop };
  } catch (err) {
    await stop();
    throw err;
  }
}
