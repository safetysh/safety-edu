import {
  AccidentCase,
  CustomSiteInfo,
  GeneratedMaterial,
  IndustryType,
  PerspectiveMode,
  SourceFilterTab,
  TaxonomyFilter,
} from '../types/safety';
import { GenerationHistoryState, generateEducationMaterial } from '../engine/generator';
import { getForeignLanguageNativeLabel } from '../data/multilingualMeta';
import { loadMultilingualDict } from './multilingualLoader';
import {
  fitFactualOverviewForA4,
  formatSourceHeaderBadge,
  getCaseOverviewVerbatim,
  getPublicSourceRef,
  getSourceBrandStyle,
} from './textFit';

export interface WeeklyPackageDayItem {
  dayIndex: number; // 0..4
  weekdayLabel: string; // '월' | '화' | '수' | '목' | '금'
  dateStr: string; // YYYY-MM-DD
  material: GeneratedMaterial;
}

const WEEKDAY_LABELS = ['월', '화', '수', '목', '금'] as const;
const WEEKLY_PERSPECTIVES: PerspectiveMode[] = [
  'reconstruction',
  'ox_compare',
  'kyt_quiz',
  'reconstruction',
  'ox_compare',
];

function computeWeekdayDates(anchorDateStr: string): string[] {
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(anchorDateStr)
    ? new Date(`${anchorDateStr}T00:00:00`)
    : new Date();
  const base = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  // Snap to Monday of the anchor week (Sun -> next Mon or same week Mon)
  const dow = base.getDay(); // 0=Sun..6=Sat
  const diffToMon = dow === 0 ? 1 : 1 - dow;
  const monday = new Date(base);
  monday.setDate(base.getDate() + diffToMon);

  return WEEKDAY_LABELS.map((_, idx) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + idx);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  });
}

/**
 * Generates a 5-day (Mon–Fri) non-overlapping TBM package within the active filter scope.
 */
export function buildWeeklyTbmPackage(params: {
  allCases: AccidentCase[];
  industry: IndustryType;
  workType: string;
  sourceFilter: SourceFilterTab;
  taxonomyFilter: TaxonomyFilter;
  includeCrossProcess: boolean;
  anchorDate: string;
  seedOffset?: number;
}): WeeklyPackageDayItem[] {
  const {
    allCases,
    industry,
    workType,
    sourceFilter,
    taxonomyFilter,
    includeCrossProcess,
    anchorDate,
    seedOffset = 0,
  } = params;

  const dates = computeWeekdayDates(anchorDate);
  const pickedIds: string[] = [];
  const days: WeeklyPackageDayItem[] = [];
  let rollingHistory: GenerationHistoryState = {
    version: seedOffset * 11,
    recentPrimaryIds: [],
    recentPrimaryTitles: [],
    recentRelatedIds: [],
  };

  for (let i = 0; i < 5; i++) {
    const variation = WEEKLY_PERSPECTIVES[i];
    const nonce = (seedOffset + 1) * 7919 + (i + 1) * 1013;

    // Try active filter scope first, passing rollingHistory so already-picked IDs are excluded
    let res = generateEducationMaterial({
      allCases,
      industry,
      workType,
      sourceFilter,
      taxonomyFilter,
      variationOption: variation,
      includeCrossProcess,
      history: rollingHistory,
      isRegenerate: true,
      regenNonce: nonce,
    });

    // If narrowest filter had fewer than 5 unique items, relax taxonomy filter to industry scope
    if (pickedIds.includes(res.material.primaryCase.id)) {
      res = generateEducationMaterial({
        allCases,
        industry,
        workType: 'ALL',
        sourceFilter,
        taxonomyFilter: null,
        variationOption: variation,
        includeCrossProcess,
        history: rollingHistory,
        isRegenerate: true,
        regenNonce: nonce + 503,
      });
    }

    pickedIds.push(res.material.primaryCase.id);
    rollingHistory = {
      ...res.nextHistory,
      recentPrimaryIds: [...pickedIds],
    };

    days.push({
      dayIndex: i,
      weekdayLabel: WEEKDAY_LABELS[i],
      dateStr: dates[i],
      material: res.material,
    });
  }

  return days;
}

function sanitizeFilePart(s: string): string {
  return (s || '안전교육').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 28);
}

/**
 * Exports a unified 11-slide Weekly 5-Day TBM PowerPoint deck:
 * Slide 1: Cover + Mon~Fri Weekly Schedule Overview Table
 * Slides 2~11: 2 slides per day (Day N Overview & Safety Measures + Day N 5-Min TBM & Slogan)
 */
export async function exportWeeklyPackagePptx(
  days: WeeklyPackageDayItem[],
  siteInfo: CustomSiteInfo,
  scopeLabel: string
): Promise<string> {
  const PptxGenJS = (await import('pptxgenjs')).default;
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_16x9';
  pptx.author = '산업안전 교육자료 제작기';
  pptx.subject = '주간 5일분 TBM 교육자료 패키지';
  pptx.title = `주간 5일 TBM 교육 패키지 (${scopeLabel})`;

  const FONT = 'Malgun Gothic';
  const inkSaver = Boolean(siteInfo.inkSaverMode);
  const siteLabel = siteInfo.siteName.trim() || '현장명 미기재';
  const instructorLabel = siteInfo.instructorName.trim() || '관리감독자';
  const langLabel = getForeignLanguageNativeLabel(siteInfo.foreignLanguage);
  const multilingualDict =
    siteInfo.foreignLanguage !== 'none'
      ? await loadMultilingualDict(siteInfo.foreignLanguage)
      : null;
  const totalSlides = 1 + days.length * 2;

  // =========================================================================
  // SLIDE 1: Weekly 5-Day Schedule Cover
  // =========================================================================
  {
    const slide = pptx.addSlide();
    slide.background = { color: inkSaver ? 'FFFFFF' : '0F172A' };
    const fg = inkSaver ? '0F172A' : 'FFFFFF';
    const subFg = inkSaver ? '475569' : 'CBD5E1';

    slide.addShape(pptx.ShapeType.rect, {
      x: 0,
      y: 0,
      w: 10,
      h: 0.14,
      fill: { color: inkSaver ? '0F172A' : 'C2410C' },
      line: { width: 0 },
    });

    slide.addText(`주간 5일 TBM 안전교육 패키지 (${days[0]?.dateStr} ~ ${days[days.length - 1]?.dateStr})`, {
      x: 0.5,
      y: 0.35,
      w: 9,
      h: 0.32,
      fontFace: FONT,
      fontSize: 11,
      bold: true,
      color: inkSaver ? '334155' : 'FB923C',
    });

    slide.addText(`${scopeLabel} · 월~금 5일 연속 현장 TBM 교안`, {
      x: 0.5,
      y: 0.68,
      w: 9,
      h: 0.52,
      fontFace: FONT,
      fontSize: 22,
      bold: true,
      color: fg,
    });

    slide.addText(`현장: ${siteLabel}   |   교육강사: ${instructorLabel}   |   총 ${totalSlides}장`, {
      x: 0.5,
      y: 1.24,
      w: 9,
      h: 0.28,
      fontFace: FONT,
      fontSize: 10,
      color: subFg,
    });

    // Weekly Schedule Table
    const rows: Array<Array<{ text: string; options?: Record<string, unknown> }>> = [
      [
        { text: '요일 · 일자', options: { bold: true, fill: { color: inkSaver ? 'E2E8F0' : '1E293B' }, color: fg, align: 'center' } },
        { text: '금일 TBM 교육 주제 (중대재해 사례)', options: { bold: true, fill: { color: inkSaver ? 'E2E8F0' : '1E293B' }, color: fg } },
        { text: '중점 기인물', options: { bold: true, fill: { color: inkSaver ? 'E2E8F0' : '1E293B' }, color: fg, align: 'center' } },
        { text: '재해유형', options: { bold: true, fill: { color: inkSaver ? 'E2E8F0' : '1E293B' }, color: fg, align: 'center' } },
      ],
    ];

    days.forEach((d) => {
      const c = d.material.primaryCase;
      rows.push([
        {
          text: `${d.weekdayLabel} (${d.dateStr.slice(5)})`,
          options: { bold: true, align: 'center', color: '0F172A', fill: { color: 'FFFFFF' } },
        },
        {
          text: c.title,
          options: { bold: true, color: '0F172A', fill: { color: 'FFFFFF' } },
        },
        {
          text: c.equipment,
          options: { align: 'center', color: '334155', fill: { color: 'FFFFFF' } },
        },
        {
          text: c.hazard_type,
          options: { bold: true, align: 'center', color: inkSaver ? '0F172A' : 'B91C1C', fill: { color: 'FFFFFF' } },
        },
      ]);
    });

    slide.addTable(rows as never, {
      x: 0.5,
      y: 1.66,
      w: 9.0,
      rowH: [0.4, 0.58, 0.58, 0.58, 0.58, 0.58],
      colW: [1.3, 4.7, 1.8, 1.2],
      fontFace: FONT,
      fontSize: 9.8,
      border: { type: 'solid', pt: 0.6, color: 'CBD5E1' },
      valign: 'middle',
    });

    slide.addText(`출처: 한국산업안전보건공단 공개 중대재해 자료 기반  |  1 / ${totalSlides}`, {
      x: 0.5,
      y: 5.2,
      w: 9.0,
      h: 0.25,
      fontFace: FONT,
      fontSize: 8.5,
      color: subFg,
      align: 'right',
    });
  }

  // =========================================================================
  // SLIDES 2~11: 2 Slides per Day (Overview+Measures / 5-Min TBM+Slogan)
  // =========================================================================
  days.forEach((d, idx) => {
    const c = d.material.primaryCase;
    const brand = getSourceBrandStyle(c);
    const accentHex = inkSaver ? '0F172A' : brand.primaryHex.replace('#', '');
    const translations = multilingualDict
      ? multilingualDict.getCaseTranslations(c, siteInfo.foreignLanguage)
      : null;
    const overviewFit = fitFactualOverviewForA4(getCaseOverviewVerbatim(c), 0, false, 240);
    const pageA = 2 + idx * 2;
    const pageB = pageA + 1;

    // Day Slide A: Case Overview (Read-Only Verbatim) + Core Preventive Measures
    {
      const slide = pptx.addSlide();
      slide.background = { color: 'FFFFFF' };

      slide.addShape(pptx.ShapeType.rect, {
        x: 0,
        y: 0,
        w: 10,
        h: 0.62,
        fill: { color: inkSaver ? 'FFFFFF' : '0F172A' },
        line: inkSaver ? { color: '0F172A', width: 1 } : { width: 0 },
      });
      slide.addText(
        `[${d.weekdayLabel}요일 · ${d.dateStr}] ${c.title}`,
        {
          x: 0.45,
          y: 0.08,
          w: 7.3,
          h: 0.46,
          fontFace: FONT,
          fontSize: 13.5,
          bold: true,
          color: inkSaver ? '0F172A' : 'FFFFFF',
          valign: 'middle',
        }
      );
      slide.addText(`${formatSourceHeaderBadge(c)}`, {
        x: 7.8,
        y: 0.14,
        w: 1.75,
        h: 0.34,
        fontFace: FONT,
        fontSize: 8.8,
        bold: true,
        color: 'FFFFFF',
        fill: { color: accentHex },
        align: 'center',
        valign: 'middle',
      });

      // Verbatim Overview Box
      slide.addShape(pptx.ShapeType.rect, {
        x: 0.45,
        y: 0.78,
        w: 9.1,
        h: 1.38,
        fill: { color: 'F8FAFC' },
        line: { color: 'CBD5E1', width: 0.8 },
      });
      slide.addText(`01. 중대재해 사고 개요 (공단 원문)   ·   기인물: ${c.equipment}   ·   재해유형: ${c.hazard_type}`, {
        x: 0.6,
        y: 0.84,
        w: 8.8,
        h: 0.24,
        fontFace: FONT,
        fontSize: 9.5,
        bold: true,
        color: accentHex,
      });
      slide.addText(overviewFit.displayText, {
        x: 0.6,
        y: 1.1,
        w: 8.8,
        h: 1.0,
        fontFace: FONT,
        fontSize: 10.6,
        bold: true,
        color: '0F172A',
        valign: 'top',
      });

      // Core Preventive Measures
      slide.addText(
        `02. 동종재해 예방 핵심 안전조치${translations?.hasRenderedMeasureTranslations ? ` (${langLabel} 병기)` : ''}`,
        {
          x: 0.45,
          y: 2.28,
          w: 9.1,
          h: 0.26,
          fontFace: FONT,
          fontSize: 10.5,
          bold: true,
          color: '0F172A',
        }
      );

      const measures = c.preventive_measures.slice(0, 4);
      const hasFallback = Boolean(translations && translations.fallbackCoreRules.length > 0);
      const cardH = hasFallback ? 0.5 : 0.62;
      measures.forEach((m, mIdx) => {
        const y = 2.6 + mIdx * (cardH + 0.06);
        slide.addShape(pptx.ShapeType.rect, {
          x: 0.45,
          y,
          w: 9.1,
          h: cardH,
          fill: { color: 'FFFFFF' },
          line: { color: 'CBD5E1', width: 0.6 },
        });
        slide.addText(`0${mIdx + 1}`, {
          x: 0.45,
          y,
          w: 0.45,
          h: cardH,
          fontFace: FONT,
          fontSize: 10,
          bold: true,
          color: 'FFFFFF',
          fill: { color: accentHex },
          align: 'center',
          valign: 'middle',
        });
        const mTrans = translations?.measures[mIdx];
        slide.addText(mTrans ? `${m}\n${mTrans}` : m, {
          x: 1.0,
          y: y + 0.03,
          w: 8.45,
          h: cardH - 0.06,
          fontFace: FONT,
          fontSize: mTrans ? 9.1 : 10,
          bold: true,
          color: '0F172A',
          valign: 'middle',
        });
      });

      if (hasFallback && translations) {
        const coreLines = translations.fallbackCoreRules
          .map((r) => `• ${r.ko} / ${r.translated}`)
          .join('\n');
        slide.addShape(pptx.ShapeType.rect, {
          x: 0.45,
          y: 4.84,
          w: 9.1,
          h: 0.36,
          fill: { color: 'F1F5F9' },
          line: { color: '94A3B8', width: 0.5 },
        });
        slide.addText(`기인물 공통 필수 수칙 (${langLabel}): ${coreLines.replace(/\n/g, '  |  ')}`, {
          x: 0.55,
          y: 4.85,
          w: 8.9,
          h: 0.34,
          fontFace: FONT,
          fontSize: 7.6,
          color: '1E293B',
          valign: 'middle',
        });
      }

      slide.addText(`현장: ${siteLabel}  |  출처: ${getPublicSourceRef(c)}  |  ${pageA} / ${totalSlides}`, {
        x: 0.45,
        y: 5.26,
        w: 9.1,
        h: 0.24,
        fontFace: FONT,
        fontSize: 8.2,
        color: '64748B',
        align: 'right',
      });
    }

    // Day Slide B: 5-Min TBM Checklist + Worker Slogan
    {
      const slide = pptx.addSlide();
      slide.background = { color: 'FFFFFF' };

      slide.addShape(pptx.ShapeType.rect, {
        x: 0,
        y: 0,
        w: 10,
        h: 0.62,
        fill: { color: inkSaver ? 'FFFFFF' : '0F172A' },
        line: inkSaver ? { color: '0F172A', width: 1 } : { width: 0 },
      });
      slide.addText(`[${d.weekdayLabel}요일 · ${d.dateStr}] 작업 전 5분 TBM 현장 실전 점검표`, {
        x: 0.45,
        y: 0.08,
        w: 8.5,
        h: 0.46,
        fontFace: FONT,
        fontSize: 13.5,
        bold: true,
        color: inkSaver ? '0F172A' : 'FFFFFF',
        valign: 'middle',
      });

      const tbmItems = c.tbm_checklist.slice(0, 5);
      const tbmRows: Array<Array<{ text: string; options?: Record<string, unknown> }>> = [
        [
          { text: '번호', options: { bold: true, align: 'center', fill: { color: inkSaver ? 'E2E8F0' : '1E293B' }, color: inkSaver ? '0F172A' : 'FFFFFF' } },
          { text: '작업 전 필수 안전점검 항목', options: { bold: true, fill: { color: inkSaver ? 'E2E8F0' : '1E293B' }, color: inkSaver ? '0F172A' : 'FFFFFF' } },
          { text: '점검 결과', options: { bold: true, align: 'center', fill: { color: inkSaver ? 'E2E8F0' : '1E293B' }, color: inkSaver ? '0F172A' : 'FFFFFF' } },
        ],
      ];

      tbmItems.forEach((item, tIdx) => {
        const tTrans = translations?.tbm[tIdx];
        tbmRows.push([
          { text: `0${tIdx + 1}`, options: { bold: true, align: 'center', color: '0F172A' } },
          { text: tTrans ? `${item}\n${tTrans}` : item, options: { bold: true, color: '0F172A' } },
          { text: '□ 적정   □ 부적정', options: { align: 'center', color: '334155' } },
        ]);
      });

      slide.addTable(tbmRows as never, {
        x: 0.45,
        y: 0.82,
        w: 9.1,
        rowH: [0.36, 0.56, 0.56, 0.56, 0.56, 0.56],
        colW: [0.7, 6.7, 1.7],
        fontFace: FONT,
        fontSize: 9.6,
        border: { type: 'solid', pt: 0.6, color: 'CBD5E1' },
        valign: 'middle',
      });

      // Slogan Banner
      slide.addShape(pptx.ShapeType.rect, {
        x: 0.45,
        y: 4.18,
        w: 9.1,
        h: 0.92,
        fill: { color: inkSaver ? 'FFFFFF' : accentHex },
        line: inkSaver ? { color: '0F172A', width: 1.5 } : { width: 0 },
      });
      slide.addText(
        translations?.slogan
          ? `작업 전 근로자 다짐 구호\n“${c.worker_slogan}”\n${translations.slogan}`
          : `작업 전 근로자 다짐 구호\n“${c.worker_slogan}”`,
        {
          x: 0.65,
          y: 4.24,
          w: 8.7,
          h: 0.8,
          fontFace: FONT,
          fontSize: translations?.slogan ? 10.5 : 12.5,
          bold: true,
          color: inkSaver ? '0F172A' : 'FFFFFF',
          valign: 'middle',
        }
      );

      slide.addText(`현장: ${siteLabel}  |  강사: ${instructorLabel}  |  ${pageB} / ${totalSlides}`, {
        x: 0.45,
        y: 5.26,
        w: 9.1,
        h: 0.24,
        fontFace: FONT,
        fontSize: 8.2,
        color: '64748B',
        align: 'right',
      });
    }
  });

  const fileName = `주간5일_TBM교육패키지_${sanitizeFilePart(scopeLabel)}_${days[0]?.dateStr || 'weekly'}.pptx`;
  await pptx.writeFile({ fileName });
  return fileName;
}
