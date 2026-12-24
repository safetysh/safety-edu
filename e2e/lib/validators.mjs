import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { waitFontsReady } from './monitors.mjs';

export function parsePngDimensions(buf) {
  if (!buf || buf.length < 24) {
    return { valid: false, reason: 'Buffer too short for PNG' };
  }
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  for (let i = 0; i < sig.length; i++) {
    if (buf[i] !== sig[i]) {
      return { valid: false, reason: 'Invalid PNG signature' };
    }
  }
  const chunkType = buf.toString('ascii', 12, 16);
  if (chunkType !== 'IHDR') {
    return { valid: false, reason: `Expected IHDR chunk, got ${chunkType}` };
  }
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  return { valid: width > 0 && height > 0, width, height };
}

function decodeXmlEntities(str) {
  return str
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

export function validateZipOrPptx(buf, kind = 'zip') {
  if (!buf || buf.length < 30) {
    return { valid: false, reason: 'Buffer too short for ZIP/PPTX' };
  }
  const hasPkHeader = buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04;
  if (!hasPkHeader) {
    return { valid: false, reason: 'Missing PK\\x03\\x04 ZIP header signature' };
  }
  // Check End of Central Directory (PK\x05\x06) near end of buffer
  const tailStart = Math.max(0, buf.length - 65558);
  let eocdIdx = -1;
  for (let i = buf.length - 22; i >= tailStart; i--) {
    if (buf[i] === 0x50 && buf[i + 1] === 0x4b && buf[i + 2] === 0x05 && buf[i + 3] === 0x06) {
      eocdIdx = i;
      break;
    }
  }
  if (eocdIdx === -1) {
    return { valid: false, reason: 'Missing ZIP End of Central Directory signature' };
  }

  // Parse Central Directory (handles JSZip bit-3 data descriptors where LFH compSize is 0)
  const cdCount = buf.readUInt16LE(eocdIdx + 10);
  const cdOffset = buf.readUInt32LE(eocdIdx + 16);
  const cdEntries = [];
  let cdPos = cdOffset;
  for (let i = 0; i < cdCount && cdPos + 46 <= buf.length; i++) {
    if (buf.readUInt32LE(cdPos) !== 0x02014b50) break;
    const method = buf.readUInt16LE(cdPos + 10);
    const compSize = buf.readUInt32LE(cdPos + 20);
    const nameLen = buf.readUInt16LE(cdPos + 28);
    const extraLen = buf.readUInt16LE(cdPos + 30);
    const commentLen = buf.readUInt16LE(cdPos + 32);
    const localOff = buf.readUInt32LE(cdPos + 42);
    const name = buf.toString('utf-8', cdPos + 46, cdPos + 46 + nameLen);
    cdEntries.push({ name, method, compSize, localOff });
    cdPos += 46 + nameLen + extraLen + commentLen;
  }

  const entries = cdEntries.map((e) => e.name);

  if (kind === 'pptx') {
    const slideCdEntries = cdEntries.filter((e) => /^ppt\/slides\/slide\d+\.xml$/.test(e.name));
    const hasContentTypes = entries.includes('[Content_Types].xml');

    let emptySlides = 0;
    let htmlLeakSlides = 0;
    let overflowCount = 0;
    let ooxmlChecked = 0;
    const overflowDetails = [];
    const MAX_X_EMU = 9235440; // 10.1" (16:9 slide width 10.0" + 0.1" tolerance)
    const MAX_Y_EMU = 5234940; // 5.725" (16:9 slide height 5.625" + 0.1" tolerance)

    for (const se of slideCdEntries) {
      if (se.localOff + 30 > buf.length) continue;
      const lfhNameLen = buf.readUInt16LE(se.localOff + 26);
      const lfhExtraLen = buf.readUInt16LE(se.localOff + 28);
      const dataStart = se.localOff + 30 + lfhNameLen + lfhExtraLen;
      const dataEnd = dataStart + se.compSize;
      if (dataEnd > buf.length) continue;

      const compBuf = buf.subarray(dataStart, dataEnd);
      const xmlBuf = se.method === 8 ? zlib.inflateRawSync(compBuf) : compBuf;
      const xml = xmlBuf.toString('utf-8');
      ooxmlChecked += 1;

      const texts = [];
      const tRe = /<a:t[^>]*>([\s\S]*?)<\/a:t>/g;
      let tm;
      while ((tm = tRe.exec(xml)) !== null) {
        texts.push(decodeXmlEntities(tm[1]));
      }
      const joined = texts.join(' ').trim();
      if (!joined) emptySlides += 1;
      if (/<\/?(?:div|span|p|br|strong|script)\b/i.test(joined)) {
        htmlLeakSlides += 1;
      }

      const spRe =
        /<p:spPr>[\s\S]*?<a:xfrm[^>]*>[\s\S]*?<a:off\s+x="(-?\d+)"\s+y="(-?\d+)"\/>[\s\S]*?<a:ext\s+cx="(\d+)"\s+cy="(\d+)"\/>/g;
      let sm;
      while ((sm = spRe.exec(xml)) !== null) {
        const x = Number(sm[1]);
        const y = Number(sm[2]);
        const cx = Number(sm[3]);
        const cy = Number(sm[4]);
        if (x + cx > MAX_X_EMU || y + cy > MAX_Y_EMU) {
          overflowCount += 1;
          if (overflowDetails.length < 5) {
            overflowDetails.push(`${se.name}:(${x + cx},${y + cy})`);
          }
        }
      }
    }

    const validStructure = hasContentTypes && slideCdEntries.length > 0;
    const validOoxml = emptySlides === 0 && htmlLeakSlides === 0 && overflowCount === 0;
    return {
      valid: validStructure && validOoxml,
      entryCount: entries.length,
      slideCount: slideCdEntries.length,
      entries: slideCdEntries.map((e) => e.name),
      ooxmlChecked,
      emptySlides,
      htmlLeakSlides,
      overflowCount,
      overflowDetails,
      reason: !hasContentTypes
        ? 'Missing [Content_Types].xml'
        : slideCdEntries.length === 0
          ? 'No slide XML entries found'
          : emptySlides > 0
            ? `Empty text in ${emptySlides} slide(s)`
            : htmlLeakSlides > 0
              ? `Raw HTML leaked in ${htmlLeakSlides} slide(s)`
              : overflowCount > 0
                ? `Slide shape overflow (${overflowCount}): ${overflowDetails.join(', ')}`
                : undefined,
    };
  }

  const pngEntries = entries.filter((e) => /\.png$/i.test(e));
  return {
    valid: entries.length > 0,
    entryCount: entries.length,
    pngCount: pngEntries.length,
    entries,
  };
}

export async function captureAndValidateDownload(
  page,
  ctx,
  { label, kind, triggerFn, timeoutMs = 45_000 }
) {
  const start = Date.now();
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: timeoutMs }),
    triggerFn(),
  ]);
  const suggestedName = download.suggestedFilename();
  const safeName = `${Date.now()}_${suggestedName.replace(/[\\/:*?"<>|]+/g, '_')}`;
  const outPath = path.join(ctx.downloadsDir, safeName);
  await download.saveAs(outPath);

  const buf = fs.readFileSync(outPath);
  const sizeBytes = buf.length;
  const durationMs = Date.now() - start;

  const record = {
    label,
    kind,
    fileName: suggestedName,
    sizeBytes,
    durationMs,
    valid: sizeBytes > 0,
    width: null,
    height: null,
    slideCount: null,
    entryCount: null,
    overflowCount: null,
    notes: '',
  };

  if (kind === 'png') {
    const png = parsePngDimensions(buf);
    record.valid = sizeBytes > 0 && png.valid;
    record.width = png.width ?? null;
    record.height = png.height ?? null;
    if (!png.valid) record.notes = png.reason || 'Invalid PNG';
  } else if (kind === 'pptx' || kind === 'zip') {
    const z = validateZipOrPptx(buf, kind);
    record.valid = sizeBytes > 0 && z.valid;
    record.entryCount = z.entryCount ?? null;
    record.slideCount = z.slideCount ?? null;
    record.overflowCount = z.overflowCount ?? 0;
    if (kind === 'zip') record.notes = `PNG entries: ${z.pngCount ?? 0}`;
    if (kind === 'pptx') {
      record.notes = `Slides: ${z.slideCount ?? 0}, OOXML overflow=${z.overflowCount ?? 0}, empty=${z.emptySlides ?? 0}, htmlLeak=${z.htmlLeakSlides ?? 0}`;
    }
    if (!z.valid) record.notes = z.reason || `Invalid ${kind.toUpperCase()}`;
  } else if (kind === 'json') {
    try {
      const parsed = JSON.parse(buf.toString('utf-8'));
      record.valid = sizeBytes > 0 && (Array.isArray(parsed) || typeof parsed === 'object');
      record.notes = Array.isArray(parsed) ? `Array(${parsed.length})` : 'Object';
    } catch (e) {
      record.valid = false;
      record.notes = `Invalid JSON: ${e.message}`;
    }
  }

  ctx.downloads.push(record);
  return record;
}

/**
 * Measures A4 page overflow on `.ops-print-page` elements AND their inner `overflow-hidden`
 * content containers (`main` / flex body) so vertical clipping masked by `overflow: hidden`
 * is faithfully detected.
 */
export async function measureA4PagesOverflow(page, rootSelector = '.print-only-root') {
  return await page.evaluate((sel) => {
    const root = document.querySelector(sel);
    if (!root) return { foundRoot: false, pages: [] };
    const pageEls = Array.from(root.querySelectorAll('.ops-print-page'));
    const pages = pageEls.map((el, idx) => {
      const pageOverflowPx = Math.max(0, el.scrollHeight - el.clientHeight);
      const pageHorizOverflowPx = Math.max(0, el.scrollWidth - el.clientWidth);

      // Inspect direct flex body (data-ops-body, main, or overflow-hidden body div) inside the A4 page
      const innerOverflowEls = Array.from(
        el.querySelectorAll('[data-ops-body="true"], main, .overflow-hidden')
      ).filter((child) => {
        // Ignore tiny badges/rounded pills (< 100px tall)
        return child.clientHeight >= 150 && child !== el;
      });

      let maxInnerOverflowPx = 0;
      let maxInnerTag = '';
      for (const child of innerOverflowEls) {
        const diff = Math.max(0, child.scrollHeight - child.clientHeight);
        if (diff > maxInnerOverflowPx) {
          maxInnerOverflowPx = diff;
          maxInnerTag = child.tagName.toLowerCase();
        }
      }

      // Also check if footer bottom exceeds page bottom rect
      const pageRect = el.getBoundingClientRect();
      const footer = el.querySelector('footer');
      const footerClippedPx = footer
        ? Math.max(0, Math.round(footer.getBoundingClientRect().bottom - pageRect.bottom))
        : 0;

      return {
        pageIndex: idx + 1,
        isAppendix: el.classList.contains('ops-appendix-page'),
        clientWidth: el.clientWidth,
        clientHeight: el.clientHeight,
        scrollWidth: el.scrollWidth,
        scrollHeight: el.scrollHeight,
        pageOverflowPx,
        pageHorizOverflowPx,
        maxInnerOverflowPx,
        maxInnerTag,
        footerClippedPx,
        hasOverflow:
          pageOverflowPx > 2 ||
          pageHorizOverflowPx > 2 ||
          maxInnerOverflowPx > 4 ||
          footerClippedPx > 2,
      };
    });
    return { foundRoot: true, pages };
  }, rootSelector);
}

export async function verifyA4PrintEmulation(page, ctx, { label, expectedPages = 1, clickPrintButton = true }) {
  // Stub window.print before clicking
  await page.evaluate(() => {
    window.__e2ePrintCallCount = 0;
    window.__e2eOrigPrint = window.print;
    window.print = () => {
      window.__e2ePrintCallCount += 1;
    };
  });

  let printCalled = false;
  if (clickPrintButton) {
    const printBtn = page.getByRole('button', { name: 'A4 인쇄' }).first();
    await printBtn.click();
    printCalled = await page.evaluate(() => window.__e2ePrintCallCount > 0);
  }

  // Emulate print media and verify .no-print hidden + A4 overflow
  await page.emulateMedia({ media: 'print' });
  await waitFontsReady(page);
  await page.waitForTimeout(150);

  const printCheck = await page.evaluate(() => {
    const noPrintEls = Array.from(document.querySelectorAll('.no-print'));
    const visibleNoPrint = noPrintEls.filter((el) => {
      const style = window.getComputedStyle(el);
      return style.display !== 'none';
    });
    const printRoot = document.querySelector('.print-only-root');
    const printRootDisplay = printRoot ? window.getComputedStyle(printRoot).display : 'missing';
    return {
      noPrintCount: noPrintEls.length,
      visibleNoPrintCount: visibleNoPrint.length,
      printRootDisplay,
    };
  });

  const overflow = await measureA4PagesOverflow(page, '.print-only-root');
  const snapPath = await ctx.captureScreenshot(
    page,
    `print_${label.replace(/\s+/g, '_')}`,
    { fullPage: true }
  );

  // Restore screen media and window.print
  await page.emulateMedia({ media: 'screen' });
  await page.evaluate(() => {
    if (window.__e2eOrigPrint) {
      window.print = window.__e2eOrigPrint;
    }
  });
  await page.waitForTimeout(100);

  const metric = {
    label,
    expectedPages,
    actualPages: overflow.pages.length,
    printCalled,
    webUiHidden: printCheck.visibleNoPrintCount === 0 && printCheck.noPrintCount > 0,
    printRootVisible: printCheck.printRootDisplay !== 'none' && printCheck.printRootDisplay !== 'missing',
    pages: overflow.pages,
    anyOverflow: overflow.pages.some((p) => p.hasOverflow),
    screenshot: snapPath,
  };
  ctx.printMetrics.push(metric);
  return metric;
}

export async function verifyViewportLayout(page, ctx, { name, width, height }) {
  await page.setViewportSize({ width, height });
  await waitFontsReady(page);
  await page.waitForTimeout(300);

  const metrics = await page.evaluate(() => {
    const innerWidth = window.innerWidth;
    const innerHeight = window.innerHeight;
    const scrollWidth = document.documentElement.scrollWidth;
    const horizontalOverflowPx = Math.max(0, scrollWidth - innerWidth);

    // Check visible UI chrome containers separately so position:fixed bars don't false-positive against scrollable document content
    const chromeContainers = [
      ...Array.from(document.querySelectorAll('header')),
      ...Array.from(document.querySelectorAll('nav')),
      ...Array.from(document.querySelectorAll('div.fixed.bottom-0')),
    ];

    const clippedElements = [];
    const overlapPairs = [];

    for (const container of chromeContainers) {
      const cStyle = window.getComputedStyle(container);
      if (cStyle.display === 'none' || cStyle.visibility === 'hidden') continue;
      const buttons = Array.from(container.querySelectorAll('button')).filter((el) => {
        const style = window.getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
          return false;
        }
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && r.bottom >= 0 && r.top <= innerHeight;
      });

      const rects = buttons.map((el) => ({
        text: (el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 30),
        rect: el.getBoundingClientRect(),
      }));

      for (const item of rects) {
        if (item.rect.right > innerWidth + 2 || item.rect.left < -2) {
          clippedElements.push({
            text: item.text,
            left: Math.round(item.rect.left),
            right: Math.round(item.rect.right),
            innerWidth,
          });
        }
      }

      for (let i = 0; i < rects.length; i++) {
        for (let j = i + 1; j < rects.length; j++) {
          const a = rects[i].rect;
          const b = rects[j].rect;
          const overlapX = Math.min(a.right, b.right) - Math.max(a.left, b.left);
          const overlapY = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
          if (overlapX > 4 && overlapY > 4) {
            overlapPairs.push({
              a: rects[i].text,
              b: rects[j].text,
              overlapX: Math.round(overlapX),
              overlapY: Math.round(overlapY),
            });
          }
        }
      }
    }

    return {
      innerWidth,
      innerHeight,
      scrollWidth,
      horizontalOverflowPx,
      clippedElements,
      overlapPairs,
    };
  });

  const snap = await ctx.captureScreenshot(page, `viewport_${name}_${width}x${height}`);
  const result = {
    name,
    viewport: `${width}x${height}`,
    ...metrics,
    pass:
      metrics.horizontalOverflowPx <= 1 &&
      metrics.clippedElements.length === 0 &&
      metrics.overlapPairs.length === 0,
    screenshot: snap,
  };
  ctx.viewportMetrics.push(result);
  return result;
}

export async function triggerAndWaitForToast(page, triggerFn, timeoutMs = 20_000) {
  // Dismiss any currently visible toast so we never read a stale message from a prior action
  const closeBtns = page.locator('[role="status"] button[aria-label="알림 닫기"]');
  const closeCount = await closeBtns.count();
  for (let i = 0; i < closeCount; i++) {
    const btn = closeBtns.nth(i);
    if (await btn.isVisible().catch(() => false)) {
      await btn.click().catch(() => {});
    }
  }
  await page.waitForTimeout(100);

  await triggerFn();

  const visibleToast = page.locator('[role="status"]:visible').first();
  await visibleToast.waitFor({ state: 'visible', timeout: timeoutMs });
  return (await visibleToast.innerText()).trim();
}

