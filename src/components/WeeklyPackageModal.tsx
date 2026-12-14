import React, { useEffect, useState } from 'react';
import {
  CalendarDays,
  Download,
  ExternalLink,
  Loader2,
  Printer,
  RefreshCw,
  X,
} from 'lucide-react';
import { CustomSiteInfo } from '../types/safety';
import { WeeklyPackageDayItem, exportWeeklyPackagePptx } from '../utils/weeklyPackage';

interface WeeklyPackageModalProps {
  open: boolean;
  days: WeeklyPackageDayItem[];
  scopeLabel: string;
  siteInfo: CustomSiteInfo;
  onClose: () => void;
  onShuffle: () => void;
  onOpenDayCase: (day: WeeklyPackageDayItem) => void;
  onPrintWeekly: () => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

export const WeeklyPackageModal: React.FC<WeeklyPackageModalProps> = ({
  open,
  days,
  scopeLabel,
  siteInfo,
  onClose,
  onShuffle,
  onOpenDayCase,
  onPrintWeekly,
  onNotify,
}) => {
  const [isExportingPptx, setIsExportingPptx] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleExportPptx = async () => {
    if (isExportingPptx || days.length === 0) return;
    setIsExportingPptx(true);
    try {
      const fileName = await exportWeeklyPackagePptx(days, siteInfo, scopeLabel);
      onNotify('success', `주간 5일 TBM 통합 PPTX(11장)가 저장되었습니다: ${fileName}`);
    } catch {
      onNotify('error', '주간 5일 PPTX 생성 중 오류가 발생했습니다.');
    } finally {
      setIsExportingPptx(false);
    }
  };

  return (
    <div
      data-export-hide="true"
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-[1px] p-3 lg:p-5"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="주간 5일분 TBM 교육자료 패키지"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[680px] max-h-[88vh] bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="shrink-0 bg-slate-900 text-white px-5 py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <CalendarDays className="w-5 h-5 text-orange-400 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-[15px] font-extrabold max-lg:line-clamp-2 lg:truncate">
                주간 5일분(월~금) TBM 교육자료 패키지
              </h2>
              <p className="text-[11.5px] text-slate-300 max-lg:line-clamp-2 lg:truncate tabular-nums">
                편성 범위: {scopeLabel} · 중복 없는 5건 자동 편성
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="주간 패키지 모달 닫기"
            className="min-w-[36px] min-h-[36px] rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 5-Day Schedule List */}
        <div className="flex-1 overflow-y-auto p-4 lg:p-5 space-y-2.5 bg-slate-50/70">
          {days.map((day) => {
            const c = day.material.primaryCase;
            return (
              <div
                key={`${day.dayIndex}-${c.id}`}
                className="rounded-xl border border-slate-200 bg-white px-3.5 py-3 flex items-start justify-between gap-3 shadow-2xs"
              >
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <div className="shrink-0 w-14 rounded-lg bg-slate-900 text-white py-1.5 text-center tabular-nums">
                    <span className="block text-[12px] font-extrabold">{day.weekdayLabel}요일</span>
                    <span className="block text-[9.8px] text-slate-300">
                      {day.dateStr.slice(5)}
                    </span>
                  </div>
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-1.5 flex-wrap text-[11px]">
                      <span className="px-1.5 py-0.5 rounded bg-orange-50 border border-orange-200 text-orange-900 font-bold">
                        {day.material.perspectiveLabel}
                      </span>
                      <span className="text-slate-600 font-semibold">
                        {c.equipment} · {c.hazard_type}
                      </span>
                    </div>
                    <p className="text-[13px] font-extrabold text-slate-950 leading-snug keep-all">
                      {c.title}
                    </p>
                    <p className="text-[11.2px] text-slate-600 leading-snug keep-all line-clamp-1">
                      핵심 수칙: {c.preventive_measures[0]}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onOpenDayCase(day)}
                  className="shrink-0 min-h-[34px] px-2.5 py-1 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <span>열기</span>
                  <ExternalLink className="w-3 h-3" />
                </button>
              </div>
            );
          })}
        </div>

        {/* Action Footer */}
        <div className="shrink-0 px-5 py-3.5 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 max-sm:flex-col max-sm:items-stretch">
          <button
            type="button"
            onClick={onShuffle}
            className="min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-[12px] font-bold inline-flex items-center justify-center gap-1.5 max-sm:w-full max-sm:min-h-[44px] cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>5일 편성 다시 뽑기</span>
          </button>

          <div className="flex items-center gap-2 flex-wrap max-sm:flex-col max-sm:items-stretch">
            <button
              type="button"
              onClick={onPrintWeekly}
              className="min-h-[40px] px-3.5 py-1.5 rounded-lg border border-slate-300 bg-slate-900 hover:bg-slate-800 text-white text-[12px] font-bold inline-flex items-center justify-center gap-1.5 max-sm:w-full max-sm:min-h-[44px] cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>5장 A4 일괄 인쇄</span>
            </button>

            <button
              type="button"
              onClick={handleExportPptx}
              disabled={isExportingPptx}
              className="min-h-[40px] px-4 py-1.5 rounded-lg bg-orange-700 hover:bg-orange-800 disabled:opacity-60 text-white text-[12px] font-extrabold inline-flex items-center justify-center gap-1.5 max-sm:w-full max-sm:min-h-[44px] cursor-pointer"
            >
              {isExportingPptx ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>5일 통합 PPTX (11장)</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
