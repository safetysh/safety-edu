import { AccidentCase } from '../types/safety';

function sanitizeName(text: string): string {
  return text.replace(/[\\/:*?"<>|\s·]+/g, '_').replace(/_+/g, '_').slice(0, 40);
}

let cachedFontEmbedCSSPromise: Promise<string | null> | null = null;

function isPrimaryWebfontLoaded(): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  if (typeof document === 'undefined' || !('fonts' in document)) return false;
  try {
    let hasLoadedNoto = false;
    document.fonts.forEach((face) => {
      if (face.status === 'loaded' && /Noto Sans KR/i.test(face.family)) {
        hasLoadedNoto = true;
      }
    });
    return hasLoadedNoto;
  } catch {
    return false;
  }
}

async function getCachedFontEmbedCSS(
  node: HTMLElement,
  getFontEmbedCSS: typeof import('html-to-image').getFontEmbedCSS,
  timeoutMs = 2500
): Promise<string | null> {
  if (!cachedFontEmbedCSSPromise) {
    // In offline / corporate-intranet environments where Google Fonts cannot load,
    // immediately skip getFontEmbedCSS so html-to-image neither stalls nor spams
    // hundreds of console.warn('Failed to fetch') messages for WOFF2 subsets.
    if (!isPrimaryWebfontLoaded()) {
      cachedFontEmbedCSSPromise = Promise.resolve(null);
      return cachedFontEmbedCSSPromise;
    }

    const rootTarget = document.body ?? node;
    const timeoutPromise = new Promise<null>((resolve) =>
      window.setTimeout(() => resolve(null), timeoutMs)
    );

    const runSilentFontEmbed = async (): Promise<string | null> => {
      const origWarn = console.warn;
      console.warn = (...args: unknown[]) => {
        const first = args[0];
        const msg =
          typeof first === 'string'
            ? first
            : first instanceof Error
              ? first.message
              : String(first ?? '');
        if (/Failed to fetch/i.test(msg)) return;
        origWarn.apply(console, args);
      };
      try {
        return await getFontEmbedCSS(rootTarget);
      } catch {
        return null;
      } finally {
        console.warn = origWarn;
      }
    };

    cachedFontEmbedCSSPromise = Promise.race([runSilentFontEmbed(), timeoutPromise]);
  }
  return cachedFontEmbedCSSPromise;
}

export function isIosDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return (
    /iPad|iPhone|iPod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

function isSafariWebKit(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return (
    isIosDevice() ||
    (/Safari/i.test(ua) && !/Chrome|Chromium|Android|Edg|OPR/i.test(ua))
  );
}

function isMobileCaptureEnv(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return (
    isIosDevice() ||
    /Android|Mobile|Silk|Kindle|BlackBerry|Opera Mini|IEMobile/i.test(ua) ||
    (typeof window !== 'undefined' && window.innerWidth < 1024)
  );
}

const SYSFONT_STYLE_ID = 'safety-edu-export-sysfont-style';

/**
 * When capturing with `skipFonts: true` (mobile / WebKit / offline fallback), html-to-image copies
 * `getComputedStyle(el).width` (measured in Google Fonts Noto Sans KR) onto the cloned SVG `<foreignObject>`,
 * which then renders in the OS system font and causes badges/headings to wrap and clip.
 * Temporarily aligning `node` to the OS system sans-serif during capture guarantees exact 1:1 metrics.
 */
async function withSystemFontMetrics<T>(node: HTMLElement, task: () => Promise<T>): Promise<T> {
  let styleEl = document.getElementById(SYSFONT_STYLE_ID) as HTMLStyleElement | null;
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = SYSFONT_STYLE_ID;
    styleEl.textContent =
      '[data-export-sysfont="true"], [data-export-sysfont="true"] * { font-family: -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Malgun Gothic", "Roboto", sans-serif !important; }';
    document.head.appendChild(styleEl);
  }
  node.setAttribute('data-export-sysfont', 'true');
  // Force synchronous reflow so getComputedStyle reflects the exact system font metrics
  void node.offsetHeight;
  try {
    return await task();
  } finally {
    node.removeAttribute('data-export-sysfont');
  }
}

async function captureNodeDataUrl(
  node: HTMLElement,
  targetPixelWidth?: number
): Promise<string> {
  const { toPng, getFontEmbedCSS } = await import('html-to-image');

  const rectWidth = node.offsetWidth || node.clientWidth;
  const rectHeight = node.offsetHeight || node.clientHeight;

  const hasExactTarget =
    typeof targetPixelWidth === 'number' &&
    targetPixelWidth > 0 &&
    rectWidth > 0 &&
    rectHeight > 0;

  const sizeOptions = hasExactTarget
    ? {
        width: rectWidth,
        height: rectHeight,
        canvasWidth: Math.round(targetPixelWidth),
        canvasHeight: Math.round((targetPixelWidth * rectHeight) / rectWidth),
        pixelRatio: 1,
      }
    : {
        ...(rectWidth > 0 && rectHeight > 0 ? { width: rectWidth, height: rectHeight } : {}),
        pixelRatio: 2,
      };

  const exportFilter = (domNode: HTMLElement): boolean => {
    if (domNode && typeof (domNode as Element).getAttribute === 'function') {
      const el = domNode as Element;
      if (
        el.getAttribute('data-export-hide') === 'true' ||
        el.classList?.contains('no-print')
      ) {
        return false;
      }
    }
    return true;
  };

  const webkit = isSafariWebKit();

  // On iOS Safari / WebKit, align metrics to Apple SD Gothic Neo / system sans-serif during capture
  // and run a warm-up pass so WebKit finishes decoding embedded SVG / data-URL QR images into foreignObject.
  if (webkit) {
    const webkitOpts = {
      cacheBust: false,
      backgroundColor: '#ffffff',
      filter: exportFilter,
      skipFonts: true,
      ...sizeOptions,
    };
    return await withSystemFontMetrics(node, async () => {
      try {
        await toPng(node, webkitOpts);
      } catch {
        // ignore warm-up failure and proceed to main pass
      }
      return await toPng(node, webkitOpts);
    });
  }

  // On mobile Android / tablets (<1024px), align metrics to native OS Korean sans-serif fonts
  // without downloading ~100 Google Font WOFF2 subsets, avoiding 5~10s stalls, WebView OOMs,
  // and Web Share API user-gesture expiration.
  if (isMobileCaptureEnv()) {
    return await withSystemFontMetrics(node, () =>
      toPng(node, {
        cacheBust: false,
        backgroundColor: '#ffffff',
        filter: exportFilter,
        skipFonts: true,
        ...sizeOptions,
      })
    );
  }

  // Desktop (>=1024px): try cached webfont embedding with a 2.5s cap; if unavailable/timed out,
  // immediately fall back to metric-aligned skipFonts capture so fonts are never re-fetched twice.
  const fontEmbedCSS = await getCachedFontEmbedCSS(node, getFontEmbedCSS);

  if (fontEmbedCSS) {
    try {
      const first = await toPng(node, {
        cacheBust: false,
        backgroundColor: '#ffffff',
        filter: exportFilter,
        ...sizeOptions,
        fontEmbedCSS,
      });
      if (first && first.length > 4000) {
        return first;
      }
    } catch {
      // Fallback to metric-aligned skipFonts mode below
    }
  }

  return await withSystemFontMetrics(node, () =>
    toPng(node, {
      cacheBust: false,
      backgroundColor: '#ffffff',
      filter: exportFilter,
      ...sizeOptions,
      skipFonts: true,
    })
  );
}

export function isInAppBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /KAKAOTALK|NAVER|FBAN|FBAV|Instagram|Line\/|BAND\/|DaumApps|GSA\/|wv\)/i.test(
    navigator.userAgent || ''
  );
}

export interface CapturedPngAsset {
  dataUrl: string;
  blob: Blob;
  file: File;
  fileName: string;
}

/**
 * Captures a DOM node into a high-res PNG dataUrl + Blob + File bundle suitable for
 * direct download, Web Share API, or mobile long-press preview fallback modal.
 */
export async function captureNodeAsPngResult(
  node: HTMLElement,
  baseTitle: string,
  dateStr: string,
  targetPixelWidth?: number
): Promise<CapturedPngAsset> {
  const dataUrl = await captureNodeDataUrl(node, targetPixelWidth);
  const blob = dataUrlToBlob(dataUrl);
  const fileName = `${sanitizeName(baseTitle)}_${dateStr}.png`;
  const file = new File([blob], fileName, { type: 'image/png' });
  return { dataUrl, blob, file, fileName };
}

export function triggerBlobDownload(blob: Blob, fileName: string): void {
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.download = fileName;
  link.href = objectUrl;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  // Keep ObjectURL alive briefly so mobile browsers finish reading the blob
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 15_000);
}

export function triggerDownload(href: string, fileName: string): void {
  if (href.startsWith('data:')) {
    triggerBlobDownload(dataUrlToBlob(href), fileName);
    return;
  }
  const link = document.createElement('a');
  link.download = fileName;
  link.href = href;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('파일 데이터를 읽을 수 없습니다.'));
      }
    };
    reader.onerror = () => reject(new Error('파일 읽기 중 오류가 발생했습니다.'));
    reader.readAsDataURL(file);
  });
}

function parseSvgIntrinsicSize(svgText: string): { width: number; height: number } | null {
  const viewBoxMatch = svgText.match(/viewBox\s*=\s*["']\s*([-\d.]+)[\s,]+([-\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)\s*["']/i);
  if (viewBoxMatch) {
    const w = parseFloat(viewBoxMatch[3]);
    const h = parseFloat(viewBoxMatch[4]);
    if (w > 0 && h > 0) return { width: w, height: h };
  }
  const wMatch = svgText.match(/\bwidth\s*=\s*["']\s*([\d.]+)(?:px)?\s*["']/i);
  const hMatch = svgText.match(/\bheight\s*=\s*["']\s*([\d.]+)(?:px)?\s*["']/i);
  if (wMatch && hMatch) {
    const w = parseFloat(wMatch[1]);
    const h = parseFloat(hMatch[1]);
    if (w > 0 && h > 0) return { width: w, height: h };
  }
  return null;
}

/**
 * Normalizes and downscales ANY uploaded company/site logo image (including 5~15MB smartphone photos)
 * via offscreen Canvas to max 400px longest edge so localStorage never hits QuotaExceededError
 * while preserving crisp quality on A4 footers, PNG exports, and PPTX slides.
 */
export async function normalizeLogoFileToDataUrl(
  file: File,
  maxLongestEdge = 400
): Promise<{ dataUrl: string; convertedToPng: boolean; compressed: boolean }> {
  const mime = (file.type || '').toLowerCase();
  const lowerName = file.name.toLowerCase();
  const isSvg = mime === 'image/svg+xml' || lowerName.endsWith('.svg');
  const isWebp = mime === 'image/webp' || lowerName.endsWith('.webp');
  const isJpeg = mime === 'image/jpeg' || /\.(jpe?g)$/i.test(lowerName);

  let objectUrl = '';
  let svgHintSize: { width: number; height: number } | null = null;

  try {
    if (isSvg) {
      const rawSvg = await file.text();
      svgHintSize = parseSvgIntrinsicSize(rawSvg);
      let normalizedSvg = rawSvg;
      if (svgHintSize && !/\bwidth\s*=/i.test(rawSvg.split('>')[0] || '')) {
        normalizedSvg = rawSvg.replace(
          /<svg\b/i,
          `<svg width="${svgHintSize.width}" height="${svgHintSize.height}"`
        );
      }
      const svgBlob = new Blob([normalizedSvg], { type: 'image/svg+xml;charset=utf-8' });
      objectUrl = URL.createObjectURL(svgBlob);
    } else {
      objectUrl = URL.createObjectURL(file);
    }

    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.decoding = 'async';
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('로고 이미지를 디코딩할 수 없습니다.'));
      el.src = objectUrl;
    });

    const baseW = img.naturalWidth || svgHintSize?.width || 400;
    const baseH = img.naturalHeight || svgHintSize?.height || 160;
    const maxEdge = Math.max(baseW, baseH, 1);

    // Downscale oversized images (or rasterize SVG/WebP) to <= maxLongestEdge (default 400px)
    const targetLongest = isSvg
      ? Math.min(maxLongestEdge, Math.max(240, maxEdge))
      : Math.min(maxLongestEdge, maxEdge);
    const scale = targetLongest / maxEdge;
    const targetW = Math.max(1, Math.round(baseW * scale));
    const targetH = Math.max(1, Math.round(baseH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Canvas 2D 컨텍스트를 생성할 수 없습니다.');
    }

    ctx.clearRect(0, 0, targetW, targetH);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    if (isJpeg) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, targetW, targetH);
    }
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const outMime = isJpeg ? 'image/jpeg' : 'image/png';
    const dataUrl = isJpeg ? canvas.toDataURL(outMime, 0.85) : canvas.toDataURL(outMime);

    return {
      dataUrl,
      convertedToPng: isSvg || isWebp,
      compressed: maxEdge > maxLongestEdge || file.size > 150 * 1024,
    };
  } catch {
    // Graceful fallback only for raster formats accepted by localPrefs RASTER_DATA_URL_RE
    const isAllowedRasterFallback =
      /^image\/(?:png|jpeg|jpg|webp)$/i.test(file.type) ||
      /\.(?:png|jpe?g|webp)$/i.test(file.name);
    if (isAllowedRasterFallback && file.size <= 300 * 1024) {
      const dataUrl = await readFileAsDataUrl(file);
      return { dataUrl, convertedToPng: false, compressed: false };
    }
    throw new Error('로고 이미지를 변환할 수 없습니다.');
  } finally {
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}

function dataUrlToBlob(dataUrl: string): Blob {
  const [header, base64] = dataUrl.split(',');
  const mimeMatch = header.match(/data:([^;]+)/);
  const mime = mimeMatch ? mimeMatch[1] : 'image/png';
  const binary = atob(base64 || '');
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

/**
 * Exports a DOM node (OPS A4 sheet, active 16:9 slide, or single 1:1 card) as high-res PNG.
 */
export async function downloadNodeAsPng(
  node: HTMLElement,
  baseTitle: string,
  dateStr: string,
  targetPixelWidth?: number
): Promise<string> {
  const dataUrl = await captureNodeDataUrl(node, targetPixelWidth);
  const fileName = `${sanitizeName(baseTitle)}_${dateStr}.png`;
  triggerDownload(dataUrl, fileName);
  return fileName;
}

/**
 * Copies a DOM node directly to the system clipboard as a high-res PNG image
 * so managers can press Ctrl+V / Paste immediately in KakaoTalk, Band, or Messenger.
 * Returns `'unsupported'` when ClipboardItem image write is unavailable in the browser.
 */
export async function copyNodeAsPngToClipboard(
  node: HTMLElement,
  targetPixelWidth?: number
): Promise<'copied' | 'unsupported'> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.clipboard ||
    typeof navigator.clipboard.write !== 'function' ||
    typeof ClipboardItem === 'undefined'
  ) {
    return 'unsupported';
  }

  const blobPromise = captureNodeDataUrl(node, targetPixelWidth).then(dataUrlToBlob);

  try {
    // Passing Promise<Blob> to ClipboardItem preserves transient user activation in Safari/WebKit
    const item = new ClipboardItem({ 'image/png': blobPromise });
    await navigator.clipboard.write([item]);
    return 'copied';
  } catch {
    const resolvedBlob = await blobPromise;
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': resolvedBlob })]);
    return 'copied';
  }
}

/**
 * Exports all 4 mobile card news DOM nodes (1080x1080px each) packed into a single ZIP file.
 */
export async function downloadCardNewsZip(
  nodes: Array<{ node: HTMLElement; slug: string }>,
  workType: string,
  dateStr: string
): Promise<string> {
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();

  for (let i = 0; i < nodes.length; i++) {
    const { node, slug } = nodes[i];
    const dataUrl = await captureNodeDataUrl(node, 1080);
    const base64Data = dataUrl.split(',')[1];
    if (base64Data) {
      zip.file(`0${i + 1}_${slug}.png`, base64Data, { base64: true });
    }
  }

  const blob = await zip.generateAsync({ type: 'blob' });
  const fileName = `카드뉴스4컷_${sanitizeName(workType)}_${dateStr}.zip`;
  triggerBlobDownload(blob, fileName);
  return fileName;
}

/**
 * Downloads a valid sample JSON template so safety managers can quickly prepare
 * additional serious accident cases and merge them into the local DB.
 */
export function downloadSampleCaseTemplate(): void {
  const sample: AccidentCase[] = [
    {
      id: 'CUSTOM-001',
      industry: '제조업',
      work_type: '프레스·절곡·전단기 작업',
      equipment: '110톤 동력프레스 및 금형 이송부',
      hazard_type: '끼임',
      title: '동력프레스 금형 이물질 제거 중 광전자식 방호장치 해제 상태로 손 협착',
      summary_3lines: [
        '자동차 차체 부품 성형 중 프레스 하부 금형에 스크랩 조각이 걸려 정상 성형이 지연됨.',
        '작업자가 광전자식 안전장치를 꺼둔 상태에서 주전원 차단 없이 손으로 스크랩을 제거하려 함.',
        '발판 페달이 오조작되며 상부 슬라이드가 하강해 작업자 손이 금형 사이에 협착됨.',
      ],
      timeline: [
        { step: '1단계', label: '방호장치 해제', detail: '작업 속도 향상을 위해 광전자식 방호장치 전원을 임의로 끔.' },
        { step: '2단계', label: '스크랩 걸림', detail: '성형 완료 후 잔여 금속 조각이 하부 금형에 걸림.' },
        { step: '3단계', label: '수작업 진입', detail: '전용 집게(수공구) 없이 금형 내부로 맨손을 집어넣음.' },
        { step: '4단계', label: '슬라이드 하강', detail: '풋스위치 오조작으로 프레스 상형이 급하강하며 협착 발생.' },
      ],
      direct_causes: [
        '광전자식 방호장치(안전센서) 임의 해제 및 무력화',
        '금형 내 이물질 제거 시 전원 차단·안전블록 미설치',
        '전용 수공구(긴 집게·자석봉) 미사용 및 위험점 신체 진입',
      ],
      root_causes: [
        '방호장치 정상 작동 여부에 대한 일상점검 및 관리자 확인 누락',
        '프레스 금형 트러블 발생 시 정지·안전블록 삽입 표준절차 교육 미흡',
      ],
      preventive_measures: [
        '광전자식·양수조작식 방호장치 상시 정상 작동 유지 및 임의 해제 엄격 금지',
        '금형 청소·점검·교체 시 주전원 차단 후 안전블록(Safety Block) 반드시 삽입',
        '금형 내부 이물질 제거 시 절대 손을 넣지 말고 전용 긴 집게·에어건 사용',
        '풋스위치(발판) 오조작 방지용 견고한 덮개 설치 및 양수조작 모드 우선 적용',
      ],
      tbm_checklist: [
        '광전자식·양수조작식 방호장치가 정상 작동하는지 시험 확인했는가?',
        '금형 점검·교체용 안전블록이 설비 옆 지정 위치에 비치되어 있는가?',
        '스크랩 제거용 전용 집게와 에어건이 준비되어 있는가?',
        '풋스위치 오조작 방지 덮개가 파손 없이 고정되어 있는가?',
        '금형 내부 손 진입 절대 금지 원칙을 작업자 전원이 숙지했는가?',
      ],
      ox_comparison: [
        {
          wrong: '“센서가 자꾸 걸려서 작업이 느리니 광전자 스위치를 끄고 작업하자.”',
          right: '방호장치 없이는 절대 프레스를 가동하지 않으며 이상 시 즉시 보고한다.',
          note: '방호장치 해제는 프레스 끼임 중대재해의 1순위 직접 원인입니다.',
        },
        {
          wrong: '“금형 사이에 낀 조각만 손으로 재빨리 빼고 다시 밟자.”',
          right: '설비를 정지하고 안전블록을 끼우거나 반드시 전용 긴 집게로 제거한다.',
          note: '슬라이드 하강 속도는 사람이 손을 빼는 반응 속도보다 훨씬 빠릅니다.',
        },
      ],
      kyt_quiz: {
        question: '동력프레스 작업 중 금형에 스크랩이 걸렸을 때 협착을 막는 3대 수칙은?',
        answers: [
          '광전자식·양수조작식 방호장치 상시 정상 작동 유지(임의 해제 금지)',
          '금형 점검·조치 시 전원 차단 및 안전블록 삽입 후 작업',
          '금형 내 손 진입 절대 금지 및 전용 긴 집게·수공구 사용',
        ],
      },
      worker_slogan: '방호장치 해제 금지! 금형 안엔 손 대신 집게와 안전블록!',
      legal_ref: '산업안전보건기준에 관한 규칙 제103조(프레스 등의 위험 방지)',
      related_work_types: ['컨베이어·회전체 점검/청소', '폐기물 파쇄·압축기 작업'],
    },
  ];

  const blob = new Blob([JSON.stringify(sample, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  triggerBlobDownload(blob, '사고사례_추가_샘플양식.json');
}
