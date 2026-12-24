import { AccidentCase, SourceBrandStyle, SOURCE_BRAND_STYLES, SourceType } from '../types/safety';
import { getEquipGroupLabel } from '../data/taxonomyDict';

export interface OverviewFitResult {
  fontSizeCss: string;
  lineHeightCss: number;
  tierLabel: '10.5pt' | '9.5pt' | '8.8pt';
  displayText: string;
  fullText: string;
  isExcerpted: boolean;
}

const STRAY_HTML_TAG_RE =
  /<\/?(?:img|div|span|p|br|em|strong|b|i|a|table|tbody|thead|tr|td|th|ul|ol|li|font|style|o:p)\b[^>]*>/gi;

/**
 * Strips stray CMS HTML tags (e.g. `</img>`, `<em>`) without altering statutory text
 * or Korean legal amendment tags (`<개정 2024.6.28>`) and technical abbreviations (`<MCT>`).
 */
export function stripStrayHtmlTags(rawText: string): string {
  return (rawText || '').replace(STRAY_HTML_TAG_RE, '').trim();
}

const ATTACHMENT_NOTICE_RE =
  /\s*(?:[※*＊☞·\-–—]\s*)?(?:(?:자세한|상세한|상세|세부|기타|관련)\s*내용\s*(?:은|을|이)?\s*(?:보시려면\s*)?)?(?:아래\s*)?첨부\s*(?:파일|자료|문서|화일)\s*(?:을|를)?\s*(?:참조|참고|확인)\s*(?:하[시사]기\s*바랍니다|하시기\s*바랍니다|하세요|바랍니다|요망)?[.,]*(?:\s*게시하오니[^.。\n]*[.,]*)?/g;
const PAREN_ATTACHMENT_RE = /\s*\(\s*첨부\s*(?:파일|자료)\s*\)/g;
const BOARD_HEADER_PREFIX_RE =
  /^(?:(?:[ㅁ□◎○●■◇◆]\s*)?(?:사고\s*일시|재해\s*개요|재해\s*내용|사고\s*개요)\s*[:：\-]?\s*|[◎]\s*)+/;

/**
 * Hides KOSHA board boilerplate notices referring to unavailable attachments
 * (e.g. `※ 자세한 내용은 첨부파일을 참조하시기 바랍니다.`, `※ 자세한 내용은첨부파일을 참조하사기 바랍니다`,
 * `＊상세내용은 첨부파일을 참조하세요`, `- 자세한 내용은 첨부파일 참조`).
 */
export function stripAttachmentNotice(rawText: string): string {
  return (rawText || '')
    .replace(ATTACHMENT_NOTICE_RE, ' ')
    .replace(PAREN_ATTACHMENT_RE, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/**
 * Strips KOSHA web-board column header prefixes (`재해개요 `, `재해내용 `, `ㅁ 사고일시`, `◎`)
 * that occasionally leak at the start of raw CMS text without altering any factual prose.
 */
export function stripBoardHeaderPrefix(rawText: string): string {
  return (rawText || '').trim().replace(BOARD_HEADER_PREFIX_RE, '').trim();
}

/**
 * Non-destructive display-layer spacing hygiene for unmistakable glued Korean phrases
 * from KOSHA raw CMS exports (e.g. `신축공사에서재해자가` -> `신축공사에서 재해자가`).
 * Strictly inserts spaces at unambiguous particle/clause boundaries without changing any word.
 */
export function normalizeGluedKoreanSpacing(rawText: string): string {
  return (rawText || '')
    .replace(
      /(소재|공사|현장|공장|사업장|창고|건물|창가|옥상|작업장|도로|차량|선박|지하|내부)(에서)(재해자|작업자|근로자|피재자|내장공사|철거|보수|도장|이동|작업|설치|해체|청소|점검|용접|운반)/g,
      '$1$2 $3'
    )
    .replace(/(굴러떨어지며|떨어지며|넘어지며|무너지며|부러지며)(드럼에|바닥에|지면에|재해자|작업자|근로자|피재자)/g, '$1 $2')
    .replace(/(소재)([O○□△]{2,}|[가-힣]{2,}(?:공사|현장|공장|빌딩|아파트|사업장|창고))/g, '$1 $2')
    .replace(/(현장|공장|건물)(\d+층)/g, '$1 $2')
    .replace(/(\d+층)(창가|바닥|옥상|슬라브|외벽|내부|복도|계단)/g, '$1 $2')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/**
 * Unified display-layer hygiene for KOSHA verbatim factual overview text:
 * strips stray CMS HTML tags, unavailable attachment notices, leading board column headers,
 * and fixes unmistakable glued Korean spacing — with ZERO summarization or rewording.
 */
export function cleanFactualDisplayText(rawText: string): string {
  return normalizeGluedKoreanSpacing(
    stripBoardHeaderPrefix(stripAttachmentNotice(stripStrayHtmlTags(rawText)))
  );
}

/**
 * Splits Korean text strictly at sentence boundaries (e.g., '.', '다.', '임.', '됨.', '사망')
 * without modifying or summarizing a single character of the original sentence.
 */
export function splitKoreanSentencesVerbatim(rawText: string): string[] {
  const normalized = (rawText || '').trim();
  if (!normalized) return [];

  // Split after period followed by space (avoiding date numbers like '2026. 11. 23.' or section '1.2.')
  const parts = normalized
    .split(/(?<=[가-힣a-zA-Z)%\]』])\.\s+/)
    .map((seg, idx, arr) => {
      const s = seg.trim();
      if (!s) return '';
      if (idx < arr.length - 1 && !s.endsWith('.')) {
        return `${s}.`;
      }
      return s;
    })
    .filter(Boolean);

  if (parts.length > 1) {
    return parts;
  }

  // Secondary split at Korean formal clause endings when a multi-sentence report omits periods
  const clauseParts = normalized
    .split(/(?<=(?:사망함|발생함|매몰됨|추락함|깔림|끼임|맞음|감전됨|재해임|사망))\s+(?=[가-힣0-9‘'(\[※*])/)
    .map((s) => s.trim())
    .filter(Boolean);

  return clauseParts.length > 0 ? clauseParts : [normalized];
}

/**
 * Implements 3-stage dynamic typography ('10.5pt' -> '9.5pt' -> '8.8pt') to fit A4 1-page
 * slot budget without CSS line-clamp or '...' mid-sentence truncation.
 * Only when text exceeds `maxCharsThreshold` (default 230 chars) at minimum 8.8pt font,
 * extracts the first 2~3 complete sentences verbatim and sets `isExcerpted = true`.
 */
export function fitFactualOverviewForA4(
  rawText: string,
  extraModuleCount = 0,
  expandFullOnWeb = false,
  maxCharsThreshold = 230
): OverviewFitResult {
  const fullText = (rawText || '').trim();
  const effectiveLen = fullText.length + extraModuleCount * 28;

  let fontSizeCss = '10.5pt';
  let lineHeightCss = 1.42;
  let tierLabel: '10.5pt' | '9.5pt' | '8.8pt' = '10.5pt';

  if (effectiveLen > 185) {
    fontSizeCss = '8.8pt';
    lineHeightCss = 1.3;
    tierLabel = '8.8pt';
  } else if (effectiveLen > 125) {
    fontSizeCss = '9.5pt';
    lineHeightCss = 1.36;
    tierLabel = '9.5pt';
  }

  const budgetChars = Math.max(175, maxCharsThreshold - extraModuleCount * 18);

  if (expandFullOnWeb || fullText.length <= budgetChars) {
    return {
      fontSizeCss,
      lineHeightCss,
      tierLabel,
      displayText: fullText,
      fullText,
      isExcerpted: false,
    };
  }

  const sentences = splitKoreanSentencesVerbatim(fullText);
  if (sentences.length > 1) {
    const picked: string[] = [];
    let currentLen = 0;
    for (let i = 0; i < Math.min(3, sentences.length); i++) {
      const next = sentences[i];
      if (picked.length >= 1 && currentLen + next.length + 1 > budgetChars + 35) {
        break;
      }
      picked.push(next);
      currentLen += next.length + 1;
    }
    const joined = picked.join(' ').trim();
    if (joined && joined.length < fullText.length) {
      return {
        fontSizeCss: '8.8pt',
        lineHeightCss: 1.3,
        tierLabel: '8.8pt',
        displayText: joined,
        fullText,
        isExcerpted: true,
      };
    }
  }

  // Single ultra-long unpunctuated paragraph (>230 chars): cut ONLY at the LAST natural Korean clause boundary within window, never '...'
  if (fullText.length > budgetChars + 40) {
    const windowSlice = fullText.slice(0, budgetChars + 30);
    const clauseMatch = windowSlice.match(
      /^(.+(?:현장에서|공장에서|사업장에서|창고에서|작업\s*중|이동\s*중|과정에서|하던\s*중|사망함|사망하였고|사망하고|발생함|발생하였고|발생하고|전복되어|추락하여|추락|끼임|깔림|맞음|매몰됨))(?=[.,]?\s|$)/
    );
    if (clauseMatch && clauseMatch[1].length >= 90 && clauseMatch[1].length < fullText.length) {
      return {
        fontSizeCss: '8.8pt',
        lineHeightCss: 1.3,
        tierLabel: '8.8pt',
        displayText: clauseMatch[1].trim(),
        fullText,
        isExcerpted: true,
      };
    }
  }

  return {
    fontSizeCss: '8.8pt',
    lineHeightCss: 1.3,
    tierLabel: '8.8pt',
    displayText: fullText,
    fullText,
    isExcerpted: false,
  };
}

/**
 * Returns up to 2 complete sentences for Section 03 (Cross-Process Warning) without '...' truncation.
 */
export function formatCrossProcessSummaryVerbatim(c: AccidentCase): {
  text: string;
  isExcerpted: boolean;
} {
  const raw = cleanFactualDisplayText(
    c.overview_raw || c.summary_3lines.filter(Boolean).join(' ')
  );
  if (raw.length <= 155) {
    return { text: raw, isExcerpted: false };
  }
  const sentences = splitKoreanSentencesVerbatim(raw);
  if (sentences.length >= 2) {
    const two = sentences.slice(0, 2).join(' ').trim();
    if (two.length <= 185) {
      return { text: two, isExcerpted: two.length < raw.length };
    }
    return { text: sentences[0], isExcerpted: true };
  }
  return { text: raw, isExcerpted: false };
}

export interface HighlightSegment {
  text: string;
  emphasized: boolean;
}

/**
 * Parses SIF `disasterFactor` so phrases wrapped in double corner brackets (`『...』`)
 * can be highlighted with inline `<strong>` while keeping 100% of the verbatim text.
 */
export function splitSifBracketHighlights(rawText: string): HighlightSegment[] {
  const src = rawText || '';
  if (!src.includes('『')) {
    return [{ text: src, emphasized: false }];
  }
  const parts = src.split(/(『[^』]+』)/g).filter(Boolean);
  return parts.map((part) => ({
    text: part,
    emphasized: part.startsWith('『') && part.endsWith('』'),
  }));
}

export function getCaseOverviewVerbatim(c: AccidentCase): string {
  if (c.overview_raw && c.overview_raw.trim()) {
    return cleanFactualDisplayText(c.overview_raw);
  }
  return cleanFactualDisplayText(c.summary_3lines.filter(Boolean).join(' '));
}

const STANDARD_MODEL_ID_RE = /^(?:CON|MFG|SVC)-\d{3}$/;

export const STANDARD_MODEL_SOURCE_REF =
  '산업안전 표준 교육모델 (공단 대표사례 기반 재구성)';

const STANDARD_MODEL_BRAND_STYLE: SourceBrandStyle = {
  sourceType: 'CASE',
  shortLabel: '표준 교육모델',
  badgePrefix: '표준 교육모델',
  primaryHex: '#475569',
  darkHex: '#334155',
  softBgHex: '#F8FAFC',
  borderHex: '#CBD5E1',
  textHex: '#334155',
  pptxHex: '475569',
  pptxSoftBg: 'F8FAFC',
  defaultSourceRef: STANDARD_MODEL_SOURCE_REF,
};

/**
 * Returns true when a case is one of the built-in offline fallback templates
 * (`CON-001`, `MFG-001`, `SVC-001`, etc.) rather than a KOSHA API-collected record.
 */
export function isStandardModelCase(c: AccidentCase): boolean {
  return Boolean(c.is_standard_model) || STANDARD_MODEL_ID_RE.test(c.id);
}

/**
 * Returns true strictly for real KOSHA Open API collected cases (`SIF` | `FATALITY` | `CASE`),
 * excluding built-in offline standard templates and user-uploaded custom cases.
 */
export function isOfficialKoshaApiCase(c: AccidentCase): boolean {
  if (c.source === 'custom' || isStandardModelCase(c)) return false;
  return c.source_type === 'SIF' || c.source_type === 'FATALITY' || c.source_type === 'CASE';
}

/**
 * Returns true strictly when preventive measures originated verbatim from KOSHA API
 * (e.g., SIF reduction measures). Returns false for FATALITY / CASE auto-matched
 * equipment templates and built-in standard models.
 */
export function hasOfficialKoshaMeasures(c: AccidentCase): boolean {
  if (!isOfficialKoshaApiCase(c)) return false;
  if (c.measure_source === 'kosha_sif_official') return true;
  if (c.measure_source === 'kosha_sif_matched' || c.measure_source === 'equip_standard') return false;
  if (typeof c.has_official_measures === 'boolean') {
    return c.has_official_measures;
  }
  return c.source_type === 'SIF';
}

export function isSifMatchedMeasures(c: AccidentCase): boolean {
  return isOfficialKoshaApiCase(c) && c.measure_source === 'kosha_sif_matched';
}

export function getMeasuresSourceCaption(c: AccidentCase, isEdited: boolean): string {
  if (hasOfficialKoshaMeasures(c)) {
    if (isEdited) return '공단 권고안 기반 · 현장 맞춤 반영';
    return c.source_type === 'SIF' ? '공단 원문 (SIF 위험성감소대책)' : '공단 원문 가이드';
  }
  if (isSifMatchedMeasures(c)) {
    return isEdited ? '공단 SIF 권고 기반 · 현장 맞춤 반영' : '공단 SIF 유사공정 권고 기반';
  }
  return isEdited ? '표준 가이드 기반 · 현장 맞춤 반영' : '기인물 표준 안전가이드';
}

export function getTbmSourceCaption(c: AccidentCase, isEdited: boolean): string {
  if (isEdited) {
    return hasOfficialKoshaMeasures(c) || isSifMatchedMeasures(c)
      ? '공단 권고안 기반 · 현장 맞춤 반영'
      : '표준 가이드 기반 · 현장 맞춤 반영';
  }
  return '기인물 표준 점검표';
}

export function getFooterSourceCaption(c: AccidentCase, isCustomEdited: boolean): string {
  if (hasOfficialKoshaMeasures(c)) {
    return isCustomEdited
      ? '대책: 공단 권고안 기반 · 현장 맞춤 반영'
      : '사실·대책: 공단 공식 원문 기준';
  }
  if (isSifMatchedMeasures(c)) {
    return isCustomEdited
      ? '사실: 공단 원문 · 대책: 현장 맞춤 반영'
      : '사실: 공단 원문 · 대책: 공단 SIF 유사공정 권고';
  }
  if (isOfficialKoshaApiCase(c)) {
    return isCustomEdited
      ? '사실: 공단 원문 · 대책: 현장 맞춤 반영'
      : '사실: 공단 원문 · 대책: 기인물 표준 가이드';
  }
  return isCustomEdited
    ? '대책: 표준 가이드 기반 · 현장 맞춤 반영'
    : '사실·대책: 표준 교육모델 기준';
}

export function getPublicFooterCaption(c: AccidentCase, isCustomEdited: boolean): string {
  if (isCustomEdited) {
    if (hasOfficialKoshaMeasures(c) || isSifMatchedMeasures(c)) {
      return '공단 권고안 기반 · 현장 맞춤 반영';
    }
    return '표준 가이드 기반 · 현장 맞춤 반영';
  }
  return '안전보건 교육자료';
}

export function getResetMeasuresLabel(c: AccidentCase): string {
  if (hasOfficialKoshaMeasures(c)) return '↺ 공단 원문 복원';
  if (isSifMatchedMeasures(c)) return '↺ 공단 권고안 복원';
  return '↺ 표준 가이드 복원';
}

/**
 * Dynamically synchronizes the KYT quiz question count (e.g., "3가지는?" -> "4가지는?" / "5가지는?")
 * to the actual rendered number of preventive measures (with safe >=1 lower bound).
 */
export function formatDynamicKytQuestion(rawQuestion: string, measureCount: number): string {
  const q = (rawQuestion || '').trim();
  const safeCount = Math.max(1, Number.isFinite(measureCount) ? Math.floor(measureCount) : 1);
  if (!q) {
    return `유사 작업 시작 전, 반드시 점검해야 할 핵심 안전조치 ${safeCount}가지는?`;
  }
  if (/\d+\s*가지는\??/.test(q)) {
    return q.replace(/\d+\s*가지는\??/g, `${safeCount}가지는?`);
  }
  return q;
}

export function getDisplaySourceRef(c: AccidentCase): string {
  if (isStandardModelCase(c)) {
    return STANDARD_MODEL_SOURCE_REF;
  }
  return c.source_ref || getSourceBrandStyle(c).defaultSourceRef;
}

/**
 * Clean worker-facing source attribution without trailing internal API record IDs
 * such as "(2026111210294213NUE9)" or "(123456)".
 */
export function getPublicSourceRef(c: AccidentCase): string {
  const full = getDisplaySourceRef(c);
  return full.replace(/\s*\([A-Za-z0-9_-]{4,}\)\s*$/, '').trim();
}

export function getCrossProcessSourceBadge(c: AccidentCase): {
  label: string;
  isStandard: boolean;
} {
  if (isStandardModelCase(c)) {
    return { label: '표준 모델', isStandard: true };
  }
  if (c.source === 'custom') {
    return { label: '현장 등록', isStandard: false };
  }
  if (c.source_type === 'FATALITY') {
    return { label: '공단 사망속보', isStandard: false };
  }
  if (c.source_type === 'SIF') {
    return { label: '공단 SIF', isStandard: false };
  }
  return { label: '공단 사례', isStandard: false };
}

export function getSourceBrandStyle(c: AccidentCase): SourceBrandStyle {
  if (isStandardModelCase(c)) {
    return STANDARD_MODEL_BRAND_STYLE;
  }
  const st: SourceType = c.source_type || 'CASE';
  return SOURCE_BRAND_STYLES[st] || SOURCE_BRAND_STYLES.CASE;
}

export function formatOccurredDateLabel(occurredDate?: string): string {
  if (!occurredDate) return '';
  return occurredDate.replace(/-/g, '.');
}

export function formatSourceHeaderBadge(c: AccidentCase): string {
  if (isStandardModelCase(c)) {
    return '표준 교육모델';
  }
  const st: SourceType = c.source_type || 'CASE';
  const dateDot = formatOccurredDateLabel(c.occurred_date);
  if (st === 'FATALITY') {
    const parts = ['최신 사망속보'];
    if (dateDot) parts.push(dateDot);
    if (c.region) parts.push(c.region);
    return parts.join(' · ');
  }
  if (st === 'SIF') {
    return dateDot ? `공단 SIF 공식 분석 · ${dateDot}` : '공단 SIF 공식 분석';
  }
  if (c.source === 'custom') {
    return '사업장 등록 사고사례';
  }
  return dateDot ? `유사 재해사례 · ${dateDot}` : '유사 재해사례';
}

export function isOccurredWithinDays(occurredDate?: string, days = 30): boolean {
  if (!occurredDate || !/^\d{4}-\d{2}-\d{2}$/.test(occurredDate)) {
    return false;
  }
  const [y, m, d] = occurredDate.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  if (Number.isNaN(dt.getTime())) return false;
  const now = new Date();
  const diffMs = now.getTime() - dt.getTime();
  // Allow slight timezone ahead tolerance (-2 days) up to `days`
  return diffMs >= -2 * 86400_000 && diffMs <= days * 86400_000;
}

const AMBIGUOUS_EQUIPMENT_RE = /^(?:분류\s*불가|분류불능|원인\s*미상|미상|기타|해당\s*없음)$/i;

export function isAmbiguousEquipment(raw?: string): boolean {
  const s = (raw || '').trim();
  return !s || AMBIGUOUS_EQUIPMENT_RE.test(s);
}

/**
 * Returns a clean field-friendly equipment label when the raw KOSHA `orgtNm`
 * is ambiguous (`분류 불가`, `분류불능`, `원인미상`, etc.), WITHOUT ever mutating
 * the underlying Read-Only `c.equipment` / `c.sif_meta.orgtNm` field.
 */
export function formatDisplayEquipment(
  c: Pick<AccidentCase, 'equipment' | 'equip_group'>,
  showAdminMeta = false
): { label: string; titleHint?: string; isSubstituted: boolean } {
  const raw = (c.equipment || '').trim();
  if (!isAmbiguousEquipment(raw)) {
    return { label: raw, isSubstituted: false };
  }
  const groupLabel = c.equip_group ? getEquipGroupLabel(c.equip_group) : '';
  if (!groupLabel) {
    return { label: raw || '일반 설비', isSubstituted: false };
  }
  if (showAdminMeta) {
    return {
      label: raw ? `${groupLabel} (원문: ${raw})` : groupLabel,
      titleHint: raw ? `공단 원문 기인물: ${raw}` : undefined,
      isSubstituted: true,
    };
  }
  return {
    label: groupLabel,
    titleHint: raw ? `공단 원문 기인물: ${raw}` : undefined,
    isSubstituted: true,
  };
}
