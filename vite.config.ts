import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    base: './',
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'inject-production-csp',
        apply: 'build',
        transformIndexHtml(html) {
          const csp = [
            "default-src 'self'",
            "script-src 'self'",
            "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
            "font-src 'self' https://fonts.gstatic.com data:",
            "img-src 'self' data: blob:",
            "connect-src 'self' data: blob: https://fonts.googleapis.com https://fonts.gstatic.com",
            "worker-src 'self'",
            "object-src 'none'",
            "base-uri 'self'",
            "form-action 'self'",
          ].join('; ');
          return html.replace(
            '<head>',
            `<head>\n    <meta http-equiv="Content-Security-Policy" content="${csp}" />`
          );
        },
      },
      {
        name: 'inject-sw-build-manifest',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) return;
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const swPath = path.join(distDir, 'sw.js');
          const assetsDir = path.join(distDir, 'assets');
          if (!fs.existsSync(swPath) || !fs.existsSync(assetsDir)) return;

          const allAssets = fs.readdirSync(assetsDir).sort();
          const coreShellFiles = allAssets
            .filter((name) =>
              /^(?:index|vendor-react|vendor-lucide|engine-generator|data-seed|rolldown-runtime)-.*\.(?:js|css)$/i.test(
                name
              )
            )
            .map((name) => `./assets/${name}`);

          const hash = crypto
            .createHash('sha256')
            .update(allAssets.join('|'))
            .digest('hex')
            .slice(0, 8);
          const cacheVersion = `safety-edu-pwa-${hash}`;

          const swSrc = fs.readFileSync(swPath, 'utf-8');
          const updated = swSrc
            .replace('__SAFETY_EDU_CACHE_VERSION__', cacheVersion)
            .replace('/*__BUILD_ASSETS__*/[]', JSON.stringify(coreShellFiles));
          fs.writeFileSync(swPath, updated, 'utf-8');
        },
      },
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {
                name: 'vendor-react',
                test: /node_modules[\\/](?:react|react-dom|scheduler)[\\/]/,
                priority: 30,
              },
              {
                name: 'vendor-lucide',
                test: /node_modules[\\/]lucide-react[\\/]/,
                priority: 25,
              },
              {
                name: 'engine-generator',
                test: /[\\/]src[\\/]engine[\\/]generator\.ts$/,
                priority: 20,
              },
              {
                name: 'data-seed',
                test: /[\\/]src[\\/]data[\\/]seedCases\.ts$/,
                priority: 15,
              },
            ],
          },
        },
      },
    },
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
