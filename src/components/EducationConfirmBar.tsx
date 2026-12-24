import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FolderCheck,
  FolderPlus,
  Loader2,
  X,
} from 'lucide-react';
import {
  CustomSiteInfo,
  EDUCATION_TYPE_LABELS,
  EducationHistoryRecord,
  EducationType,
  GeneratedMaterial,
} from '../types/safety';
import { LinkedFolderInfo, normalizeSiteKey } from '../utils/educationHistory';
import { formatDisplayEquipment } from '../utils/textFit';

export interface EducationConfirmPayload {
  siteName: string;
  educationDate: string;
  educationType: EducationType;
  educationTime: string;
  instructorName: string;
  attendeeCount: number | null;
  hasSignSheet: boolean;
  hasPhotos: boolean;
  notes: string;
}

interface EducationConfirmBarProps {
  open: boolean;
  isMobileViewport: boolean;
  material: GeneratedMaterial;
  siteInfo: CustomSiteInfo;
  hasEvidencePhotos: boolean;
  knownSiteNames: string[];
  existingRecords: EducationHistoryRecord[];
  linkedFolder: LinkedFolderInfo;
  isSaving: boolean;
  onClose: () => void;
  onLinkFolder: () => void;
  onConfirmSave: (payload: EducationConfirmPayload) => void;
}

const EDUCATION_TYPE_OPTIONS: EducationType[] = ['tbm', 'regular', 'special'];

export const EducationConfirmBar: React.FC<EducationConfirmBarProps> = ({
  open,
  isMobileViewport,
  material,
  siteInfo,
  hasEvidencePhotos,
  knownSiteNames,
  existingRecords,
  linkedFolder,
  isSaving,
  onClose,
  onLinkFolder,
  onConfirmSave,
}) => {
  const [siteName, setSiteName] = useState(siteInfo.siteName);
  const [educationDate, setEducationDate] = useState(siteInfo.educationDate);
  const [educationType, setEducationType] = useState<EducationType>('tbm');
  const [educationTime, setEducationTime] = useState('');
  const [instructorName, setInstructorName] = useState(siteInfo.instructorName);
  const [attendeeText, setAttendeeText] = useState('');
  const [hasSignSheet, setHasSignSheet] = useState(false);
  const [hasPhotos, setHasPhotos] = useState(false);
  const [notes, setNotes] = useState('');
  const [validationError, setValidationError] = useState('');

  const sameDayDuplicateCount = useMemo(() => {
    const normSite = normalizeSiteKey(siteName);
    if (!normSite || !educationDate) return 0;
    const caseId = material.primaryCase.id;
    let count = 0;
    for (const r of existingRecords) {
      if (
        normalizeSiteKey(r.site_name) === normSite &&
        r.education_date === educationDate &&
        r.case_id === caseId
      ) {
        count += 1;
      }
    }
    return count;
  }, [existingRecords, siteName, educationDate, material.primaryCase.id]);

  // Sync latest site defaults every time the bar opens
  useEffect(() => {
    if (!open) return;
    setSiteName(siteInfo.siteName);
    setEducationDate(siteInfo.educationDate);
    setEducationType('tbm');
    setEducationTime('');
    setInstructorName(siteInfo.instructorName);
    setAttendeeText('');
    setHasSignSheet(Boolean(siteInfo.showTbmSignTable || siteInfo.showEvidenceSheet));
    setHasPhotos(hasEvidencePhotos);
    setNotes('');
    setValidationError('');
  }, [
    open,
    siteInfo.siteName,
    siteInfo.educationDate,
    siteInfo.instructorName,
    siteInfo.showTbmSignTable,
    siteInfo.showEvidenceSheet,
    hasEvidencePhotos,
  ]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedSite = normalizeSiteKey(siteName);
    if (!cleanedSite) {
      setValidationError('현장명/사업장명을 입력하거나 기존 현장을 선택해 주세요.');
      return;
    }
    const cleanedDate = educationDate.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanedDate)) {
      setValidationError('교육일자를 올바르게 선택해 주세요.');
      return;
    }

    let attendeeCount: number | null = null;
    if (attendeeText.trim()) {
      const parsed = Number(attendeeText.trim());
      if (!Number.isFinite(parsed) || parsed < 1 || parsed > 9999) {
        setValidationError('참석인원은 1명 이상 숫자로 입력하거나 비워두세요.');
        return;
      }
      attendeeCount = Math.round(parsed);
    }

    setValidationError('');
    onConfirmSave({
      siteName: cleanedSite,
      educationDate: cleanedDate,
      educationType,
      educationTime: educationTime.trim(),
      instructorName: instructorName.trim(),
      attendeeCount,
      hasSignSheet,
      hasPhotos,
      notes: notes.trim(),
    });
  };

  const c = material.primaryCase;
  const folderHint = linkedFolder.connected
    ? `연결 폴더 자동 저장: ${linkedFolder.dirName}`
    : linkedFolder.supported
      ? '전용 PC 브라우저 저장 (폴더 연결 시 JSON 자동 병합)'
      : '기기 브라우저 자동 보관 (JSON·엑셀 내보내기 지원)';

  const formContent = (
    <form onSubmit={handleSubmit} className="space-y-2.5">
      {/* Duplicate Warning Banner */}
      {sameDayDuplicateCount > 0 && (
        <div
          role="status"
          className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-[12px] text-amber-950 font-semibold flex items-center gap-2"
        >
          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
          <span className="keep-all">
            선택한 일자({educationDate})에 동일 사례 기록이 이미 {sameDayDuplicateCount}건 있습니다.
            오전·오후조 등 추가 회차인 경우에만 확정 저장하세요.
          </span>
        </div>
      )}

      {/* Row 1: 실시형태 (Segmented) + 교육시간 + 증빙보유 체크 */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-[11.5px] font-bold text-slate-700 shrink-0">실시형태</span>
          <div
            role="radiogroup"
            aria-label="교육 실시형태 선택"
            className="inline-flex p-0.5 rounded-lg bg-slate-200/80 border border-slate-300/70"
          >
            {EDUCATION_TYPE_OPTIONS.map((typeId) => (
              <button
                key={typeId}
                type="button"
                role="radio"
                aria-checked={educationType === typeId}
                onClick={() => setEducationType(typeId)}
                className={`min-h-[30px] px-2.5 rounded-md text-[11.5px] font-bold transition-[color,background-color,box-shadow] cursor-pointer whitespace-nowrap ${
                  educationType === typeId
                    ? 'bg-slate-900 text-white shadow-2xs'
                    : 'text-slate-700 hover:text-slate-950'
                }`}
              >
                {EDUCATION_TYPE_LABELS[typeId]}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-3 flex-wrap text-[12px]">
          <div className="flex items-center gap-1.5">
            <label
              htmlFor="edu-confirm-time"
              className="text-[11.5px] font-bold text-slate-700 shrink-0"
            >
              시간 <span className="text-slate-400 font-normal">(선택)</span>
            </label>
            <input
              id="edu-confirm-time"
              type="text"
              value={educationTime}
              onChange={(e) => setEducationTime(e.target.value)}
              placeholder="07:30~07:40"
              className="w-[122px] min-h-[34px] lg:min-h-[30px] rounded-md border border-slate-300 bg-white px-2 py-1 text-base lg:text-[12px] text-slate-900 tabular-nums placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700"
            />
          </div>

          <div className="flex items-center gap-3 text-[11.5px] font-semibold text-slate-800">
            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={hasSignSheet}
                onChange={(e) => setHasSignSheet(e.target.checked)}
                className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-700 cursor-pointer"
              />
              <span>서명부 보유</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={hasPhotos}
                onChange={(e) => setHasPhotos(e.target.checked)}
                className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-700 cursor-pointer"
              />
              <span>현장사진 보유</span>
            </label>
          </div>
        </div>
      </div>

      {/* Row 2: 5 Compact Inputs: 현장명/사업장명, 교육일자, 강사명, 참석인원, 비고 */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2">
        <div className="lg:col-span-3">
          <label
            htmlFor="edu-confirm-site"
            className="block text-[11.5px] font-bold text-slate-700 mb-1"
          >
            현장명 / 사업장명 <span className="text-red-600">*</span>
          </label>
          <input
            id="edu-confirm-site"
            type="text"
            list="edu-known-sites-list"
            value={siteName}
            onChange={(e) => {
              setSiteName(e.target.value);
              if (validationError) setValidationError('');
            }}
            placeholder="예: (주)대한건설 성수현장"
            className="w-full min-h-[40px] lg:min-h-[34px] rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-base lg:text-[12.5px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700"
          />
          <datalist id="edu-known-sites-list">
            {knownSiteNames.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
        </div>

        <div className="lg:col-span-2">
          <label
            htmlFor="edu-confirm-date"
            className="block text-[11.5px] font-bold text-slate-700 mb-1"
          >
            교육일자
          </label>
          <input
            id="edu-confirm-date"
            type="date"
            value={educationDate}
            onChange={(e) => setEducationDate(e.target.value)}
            className="w-full min-h-[40px] lg:min-h-[34px] rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-base lg:text-[12.5px] text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-700"
          />
        </div>

        <div className="lg:col-span-2">
          <label
            htmlFor="edu-confirm-instructor"
            className="block text-[11.5px] font-bold text-slate-700 mb-1"
          >
            강사명
          </label>
          <input
            id="edu-confirm-instructor"
            type="text"
            value={instructorName}
            onChange={(e) => setInstructorName(e.target.value)}
            placeholder="예: 홍길동 반장"
            className="w-full min-h-[40px] lg:min-h-[34px] rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-base lg:text-[12.5px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700"
          />
        </div>

        <div className="lg:col-span-2">
          <label
            htmlFor="edu-confirm-attendees"
            className="block text-[11.5px] font-bold text-slate-700 mb-1"
          >
            참석인원 <span className="text-slate-400 font-normal">(선택)</span>
          </label>
          <input
            id="edu-confirm-attendees"
            type="number"
            min={1}
            max={9999}
            inputMode="numeric"
            value={attendeeText}
            onChange={(e) => setAttendeeText(e.target.value)}
            placeholder="예: 12"
            className="w-full min-h-[40px] lg:min-h-[34px] rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-base lg:text-[12.5px] text-slate-900 tabular-nums placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700"
          />
        </div>

        <div className="sm:col-span-2 lg:col-span-3">
          <label
            htmlFor="edu-confirm-notes"
            className="block text-[11.5px] font-bold text-slate-700 mb-1"
          >
            비고 <span className="text-slate-400 font-normal">(선택)</span>
          </label>
          <input
            id="edu-confirm-notes"
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="특이사항·현장 조치 메모"
            className="w-full min-h-[40px] lg:min-h-[34px] rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-base lg:text-[12.5px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-700"
          />
        </div>
      </div>

      {/* Quick Existing Site Selection Row */}
      {knownSiteNames.length > 0 && (
        <div className="flex items-center gap-1.5 flex-wrap text-[11px]">
          <span className="text-slate-500 font-semibold shrink-0">기존 등록 현장:</span>
          {knownSiteNames.slice(0, 6).map((savedSite) => (
            <button
              key={savedSite}
              type="button"
              onClick={() => {
                setSiteName(savedSite);
                setValidationError('');
              }}
              className={`px-2 py-0.5 rounded border text-[11px] font-semibold transition-colors cursor-pointer ${
                normalizeSiteKey(siteName) === savedSite
                  ? 'border-emerald-700 bg-emerald-700 text-white'
                  : 'border-slate-300 bg-white hover:bg-slate-100 text-slate-700'
              }`}
            >
              {savedSite}
            </button>
          ))}
        </div>
      )}

      {validationError && (
        <p role="alert" className="text-[12px] font-bold text-red-700">
          {validationError}
        </p>
      )}

      {/* Action Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-emerald-200/70">
        <div className="flex items-center gap-2 min-w-0 flex-wrap text-[11.5px] text-slate-600">
          {linkedFolder.connected ? (
            <span className="inline-flex items-center gap-1 font-semibold text-emerald-800">
              <FolderCheck className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate max-w-[260px]">{folderHint}</span>
            </span>
          ) : (
            <>
              <span className="font-medium text-slate-600">{folderHint}</span>
              {linkedFolder.supported && (
                <button
                  type="button"
                  onClick={onLinkFolder}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-[11px] font-bold cursor-pointer"
                >
                  <FolderPlus className="w-3 h-3 shrink-0" />
                  <span>폴더 연결</span>
                </button>
              )}
            </>
          )}
        </div>

        <div className="flex items-center gap-2 ml-auto">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] lg:min-h-[34px] px-3 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-[12px] font-bold transition-colors cursor-pointer"
          >
            취소
          </button>
          <button
            type="submit"
            disabled={isSaving}
            className="min-h-[38px] lg:min-h-[34px] px-4 rounded-md bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-[12.5px] font-extrabold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            {isSaving ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            ) : (
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>실시 완료 확정 저장</span>
          </button>
        </div>
      </div>
    </form>
  );

  // Mobile (<1024px): compact bottom sheet with active case summary at top
  if (isMobileViewport) {
    return (
      <div
        data-export-hide="true"
        className="no-print lg:hidden fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 backdrop-blur-[1px]"
        onClick={onClose}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label="교육 실시 완료 확정 저장"
          onClick={(e) => e.stopPropagation()}
          className="animate-sheet-up w-full max-h-[86dvh] bg-white rounded-t-2xl shadow-2xl border-t border-slate-200 flex flex-col overflow-hidden"
        >
          <div className="shrink-0 bg-emerald-900 text-white px-4 py-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
              <h2 className="text-[14px] font-extrabold truncate">교육 실시 완료 확정 저장</h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="확정 저장 창 닫기"
              className="min-w-[36px] min-h-[36px] rounded-lg text-emerald-100 hover:text-white flex items-center justify-center shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div
            className="flex-1 overflow-y-auto p-4 space-y-3"
            style={{ paddingBottom: 'calc(1rem + env(safe-area-inset-bottom))' }}
          >
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 space-y-0.5">
              <p className="text-[11px] font-semibold text-slate-500">
                확정 대상 교육자료 · {c.industry} · {formatDisplayEquipment(c, Boolean(siteInfo.showAdminMeta)).label} · {c.hazard_type}
                {material.isCustomEdited ? ' · 현장 맞춤 편집 반영' : ''}
              </p>
              <p className="text-[13px] font-extrabold text-slate-900 leading-snug keep-all">
                {c.title}
              </p>
            </div>

            {formContent}
          </div>
        </div>
      </div>
    );
  }

  // Desktop (>=1024px): non-blocking inline bar directly above the A4 OPS sheet
  return (
    <section
      data-export-hide="true"
      aria-label="교육 실시 완료 확정 저장"
      className="no-print hidden lg:block bg-emerald-50/75 border-b border-emerald-200 px-6 xl:px-8 py-3"
    >
      <div className="max-w-[1040px] mx-auto space-y-2.5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <h2 className="text-[13.5px] font-extrabold text-slate-900 shrink-0">
              교육 실시 완료 확정
            </h2>
            <span className="text-slate-300" aria-hidden="true">|</span>
            <p className="text-[12.5px] font-semibold text-slate-700 truncate">
              아래 교육자료({c.title}) 기준으로 기록합니다
              {material.isCustomEdited ? ' · 현장 맞춤 편집 포함' : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="교육 실시 완료 바 닫기"
            className="p-1 rounded hover:bg-emerald-100 text-slate-600 hover:text-slate-900 shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {formContent}
      </div>
    </section>
  );
};
