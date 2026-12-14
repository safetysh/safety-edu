import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ClipboardList,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FolderCheck,
  FolderPlus,
  RefreshCw,
  Search,
  Trash2,
  Unlink,
  Upload,
  X,
} from 'lucide-react';
import { EducationHistoryRecord, EducationType } from '../types/safety';
import {
  LinkedFolderInfo,
  downloadHistoryCsv,
  downloadSiteHistoryJson,
  formatEvidenceSummary,
  getEducationTypeLabel,
  normalizeSiteKey,
} from '../utils/educationHistory';

interface EducationHistoryModalProps {
  open: boolean;
  records: EducationHistoryRecord[];
  deletedIds: string[];
  linkedFolder: LinkedFolderInfo;
  isSyncingFolder: boolean;
  onClose: () => void;
  onLinkFolder: () => void;
  onSyncFolder: () => void;
  onDisconnectFolder: () => void;
  onRestoreRecord: (record: EducationHistoryRecord) => void;
  onDeleteRecord: (record: EducationHistoryRecord) => void;
  onImportHistoryJsonFile: (file: File) => void;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

type PeriodFilter = 'ALL' | 'THIS_MONTH' | 'LAST_3M';
type TypeFilter = 'ALL' | EducationType;

function getMonthPrefix(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function getThreeMonthsAgoStr(now: Date): string {
  const d = new Date(now);
  d.setMonth(d.getMonth() - 3);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export const EducationHistoryModal: React.FC<EducationHistoryModalProps> = ({
  open,
  records,
  deletedIds,
  linkedFolder,
  isSyncingFolder,
  onClose,
  onLinkFolder,
  onSyncFolder,
  onDisconnectFolder,
  onRestoreRecord,
  onDeleteRecord,
  onImportHistoryJsonFile,
  onNotify,
}) => {
  const [siteFilter, setSiteFilter] = useState<string>('ALL');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('ALL');
  const [periodFilter, setPeriodFilter] = useState<PeriodFilter>('ALL');
  const [query, setQuery] = useState<string>('');
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setPendingDeleteId(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const siteOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of records) {
      const key = normalizeSiteKey(r.site_name);
      if (!key) continue;
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    return Array.from(counts.entries())
      .sort((a, b) => a[0].localeCompare(b[0], 'ko'))
      .map(([name, count]) => ({ name, count }));
  }, [records]);

  // Reset site filter cleanly if the selected site no longer has records
  useEffect(() => {
    if (siteFilter !== 'ALL' && !siteOptions.some((s) => s.name === siteFilter)) {
      setSiteFilter('ALL');
    }
  }, [siteFilter, siteOptions]);

  const now = useMemo(() => new Date(), [open]);
  const thisMonthPrefix = useMemo(() => getMonthPrefix(now), [now]);
  const threeMonthsAgo = useMemo(() => getThreeMonthsAgoStr(now), [now]);

  const filteredRecords = useMemo(() => {
    const q = query.trim().toLowerCase();
    return records.filter((r) => {
      if (siteFilter !== 'ALL' && normalizeSiteKey(r.site_name) !== siteFilter) {
        return false;
      }
      const normalizedType: EducationType = r.education_type ?? 'tbm';
      if (typeFilter !== 'ALL' && normalizedType !== typeFilter) {
        return false;
      }
      if (periodFilter === 'THIS_MONTH' && !r.education_date.startsWith(thisMonthPrefix)) {
        return false;
      }
      if (periodFilter === 'LAST_3M' && r.education_date < threeMonthsAgo) {
        return false;
      }
      if (q) {
        const typeLabel = getEducationTypeLabel(r.education_type);
        const hay =
          `${r.site_name} ${typeLabel} ${r.education_time || ''} ${r.instructor_name} ${r.case_title} ${r.equipment} ${r.hazard_type} ${r.notes}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [records, siteFilter, typeFilter, periodFilter, query, thisMonthPrefix, threeMonthsAgo]);

  const stats = useMemo(() => {
    let thisMonthCount = 0;
    let recordedAttendeesSum = 0;
    let recordedAttendeesRows = 0;
    for (const r of filteredRecords) {
      if (r.education_date.startsWith(thisMonthPrefix)) thisMonthCount += 1;
      if (typeof r.attendee_count === 'number' && r.attendee_count > 0) {
        recordedAttendeesSum += r.attendee_count;
        recordedAttendeesRows += 1;
      }
    }
    return {
      total: filteredRecords.length,
      thisMonthCount,
      recordedAttendeesSum,
      recordedAttendeesRows,
    };
  }, [filteredRecords, thisMonthPrefix]);

  if (!open) return null;

  const handleDownloadCsv = () => {
    if (filteredRecords.length === 0) {
      onNotify('error', '내보낼 교육 실시 이력이 없습니다.');
      return;
    }
    const fileName = downloadHistoryCsv(filteredRecords, siteFilter);
    onNotify('success', `엑셀 호환 교육 실시 대장(CSV)을 저장했습니다: ${fileName}`);
  };

  const handleDownloadJson = () => {
    if (filteredRecords.length === 0) {
      onNotify('error', '백업할 교육 실시 이력이 없습니다.');
      return;
    }
    const fileName = downloadSiteHistoryJson(siteFilter, records, deletedIds);
    onNotify('success', `교육 이력 JSON 백업 파일을 저장했습니다: ${fileName}`);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onImportHistoryJsonFile(file);
    }
    e.target.value = '';
  };

  return (
    <div
      data-export-hide="true"
      className="no-print fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-[1px] p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="교육 실시 이력 대장"
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-[920px] max-h-[90dvh] bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="shrink-0 bg-slate-900 text-white px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <ClipboardList className="w-5 h-5 text-emerald-400 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-[15px] font-extrabold max-lg:line-clamp-2 lg:truncate">
                교육 실시 이력 대장 ({records.length.toLocaleString('ko-KR')}건)
              </h2>
              <p className="text-[11.5px] text-slate-300 max-lg:line-clamp-2 lg:truncate">
                현장명/사업장명 단위 통합 보관 · 전용 PC 및 연결 폴더에만 저장 (외부 서버 미전송)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="교육 이력 대장 닫기"
            className="min-w-[36px] min-h-[36px] rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Folder Sync Strip */}
        <div className="shrink-0 bg-slate-50 border-b border-slate-200 px-4 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[12px]">
          {linkedFolder.supported ? (
            linkedFolder.connected ? (
              <>
                <div className="flex items-center gap-2 min-w-0">
                  <FolderCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span className="font-bold text-slate-900 truncate">
                    연결 폴더: {linkedFolder.dirName}
                  </span>
                  <span className="hidden sm:inline text-[11px] text-slate-500">
                    ({`{현장명}_안전교육이력.json`} 자동 읽기·병합·저장)
                  </span>
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={onSyncFolder}
                    disabled={isSyncingFolder}
                    className="min-h-[32px] px-2.5 rounded-md border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-60 text-slate-800 text-[11.5px] font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${isSyncingFolder ? 'animate-spin' : ''}`}
                    />
                    <span>폴더 동기화</span>
                  </button>
                  <button
                    type="button"
                    onClick={onLinkFolder}
                    className="min-h-[32px] px-2.5 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-[11.5px] font-bold cursor-pointer"
                  >
                    폴더 변경
                  </button>
                  <button
                    type="button"
                    onClick={onDisconnectFolder}
                    className="min-h-[32px] px-2 rounded-md border border-slate-300 bg-white hover:bg-red-50 hover:text-red-700 hover:border-red-200 text-slate-600 text-[11.5px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Unlink className="w-3 h-3" />
                    <span>해제</span>
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="min-w-0 text-slate-700">
                  <strong className="text-slate-900">PC · 사내 드라이브 폴더 1회 연결:</strong>{' '}
                  <span className="keep-all">
                    폴더를 연결하면 확정 저장 시 현장별 JSON 파일이 자동 병합 저장됩니다.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onLinkFolder}
                  className="min-h-[34px] px-3 rounded-md bg-slate-900 hover:bg-slate-800 text-white text-[12px] font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <FolderPlus className="w-3.5 h-3.5 text-emerald-400" />
                  <span>저장 폴더 연결</span>
                </button>
              </>
            )
          ) : (
            <p className="text-[11.5px] text-slate-600 keep-all">
              현재 브라우저는 로컬 폴더 자동 연결을 지원하지 않아 기기 내 자동 보관으로 동작합니다.
              하단의 <strong className="text-slate-800">JSON 백업 저장 / 불러오기</strong>로 사내
              드라이브와 안전하게 이력을 공유할 수 있습니다.
            </p>
          )}
        </div>

        {/* Filters & Summary Strip */}
        <div className="shrink-0 bg-white border-b border-slate-200 px-4 sm:px-5 py-3 space-y-2.5">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
            <div className="sm:col-span-3">
              <label htmlFor="history-site-filter" className="sr-only">
                현장명 필터
              </label>
              <select
                id="history-site-filter"
                value={siteFilter}
                onChange={(e) => setSiteFilter(e.target.value)}
                className="w-full min-h-[38px] rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[12.5px] font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900"
              >
                <option value="ALL">전체 현장 ({records.length}건)</option>
                {siteOptions.map((opt) => (
                  <option key={opt.name} value={opt.name}>
                    {opt.name} ({opt.count}건)
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="history-type-filter" className="sr-only">
                실시형태 필터
              </label>
              <select
                id="history-type-filter"
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as TypeFilter)}
                className="w-full min-h-[38px] rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[12.5px] font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900"
              >
                <option value="ALL">전체 형태</option>
                <option value="tbm">5분 TBM</option>
                <option value="regular">정기교육</option>
                <option value="special">특별교육</option>
              </select>
            </div>

            <div className="sm:col-span-3">
              <div className="grid grid-cols-3 gap-0.5 p-0.5 rounded-lg bg-slate-100 border border-slate-200 h-full min-h-[38px]">
                {(
                  [
                    { id: 'ALL', label: '전체' },
                    { id: 'THIS_MONTH', label: '이번 달' },
                    { id: 'LAST_3M', label: '3개월' },
                  ] as const
                ).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setPeriodFilter(p.id)}
                    className={`rounded-md text-[11.5px] font-bold transition-colors cursor-pointer ${
                      periodFilter === p.id
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="sm:col-span-4 relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="사례명·강사명·기인물·비고 검색"
                className="w-full min-h-[38px] rounded-lg border border-slate-300 bg-white pl-9 pr-8 py-1.5 text-base sm:text-[12.5px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="검색어 지우기"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-slate-600 tabular-nums">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>
                조회 결과 <strong className="text-slate-900">{stats.total}건</strong>
              </span>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <span>
                이번 달 <strong className="text-slate-900">{stats.thisMonthCount}건</strong>
              </span>
              {stats.recordedAttendeesRows > 0 && (
                <>
                  <span className="text-slate-300" aria-hidden="true">·</span>
                  <span>
                    기록된 참석인원 합계{' '}
                    <strong className="text-slate-900">
                      {stats.recordedAttendeesSum.toLocaleString('ko-KR')}명
                    </strong>{' '}
                    ({stats.recordedAttendeesRows}건 기준)
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Records List */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 bg-slate-50/70 space-y-2.5">
          {filteredRecords.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white py-12 px-4 text-center space-y-2">
              <ClipboardList className="w-8 h-8 text-slate-400 mx-auto" />
              <p className="text-[13.5px] font-bold text-slate-800">
                {records.length === 0
                  ? '아직 확정 기록된 교육 실시 이력이 없습니다.'
                  : '검색 조건에 해당하는 교육 이력이 없습니다.'}
              </p>
              <p className="text-[12px] text-slate-500 keep-all">
                {records.length === 0
                  ? '현장 교육을 마친 뒤 상단의「교육 실시 완료」버튼으로 기록을 확정하면 이곳에 누적됩니다.'
                  : '현장명·실시형태·기간·검색어 필터를 조정해 다시 확인해 주세요.'}
              </p>
            </div>
          ) : (
            filteredRecords.map((rec) => {
              const isConfirmingDelete = pendingDeleteId === rec.record_id;
              const evidenceLabel = formatEvidenceSummary(rec.evidence_flags);
              return (
                <article
                  key={rec.record_id}
                  className="rounded-xl border border-slate-200 bg-white px-3.5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] tabular-nums text-slate-600">
                      <span className="font-extrabold text-slate-950">
                        {rec.education_date}
                        {rec.education_time ? ` (${rec.education_time})` : ''}
                      </span>
                      <span className="text-slate-300" aria-hidden="true">·</span>
                      <span className="font-bold text-slate-900">
                        {getEducationTypeLabel(rec.education_type)}
                      </span>
                      <span className="text-slate-300" aria-hidden="true">·</span>
                      <span className="font-bold text-emerald-800">{rec.site_name}</span>
                      <span className="text-slate-300" aria-hidden="true">·</span>
                      <span>강사: {rec.instructor_name || '미기재'}</span>
                      <span className="text-slate-300" aria-hidden="true">·</span>
                      <span>
                        참석: {rec.attendee_count !== null ? `${rec.attendee_count}명` : '-'}
                      </span>
                      {evidenceLabel !== '-' && (
                        <>
                          <span className="text-slate-300" aria-hidden="true">·</span>
                          <span className="font-semibold text-slate-700">증빙: {evidenceLabel}</span>
                        </>
                      )}
                      {rec.is_custom_edited && (
                        <>
                          <span className="text-slate-300" aria-hidden="true">·</span>
                          <span className="font-bold text-amber-800">현장 맞춤 편집본</span>
                        </>
                      )}
                    </div>

                    <p className="text-[13.5px] font-extrabold text-slate-950 leading-snug keep-all">
                      {rec.case_title}
                    </p>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] text-slate-500">
                      <span>
                        {rec.industry} · {rec.equipment} · {rec.hazard_type}
                      </span>
                      {rec.notes && (
                        <>
                          <span className="text-slate-300" aria-hidden="true">|</span>
                          <span className="text-slate-700 font-medium keep-all">
                            비고: {rec.notes}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                    <button
                      type="button"
                      onClick={() => onRestoreRecord(rec)}
                      className="min-h-[34px] px-2.5 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-[11.5px] font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <ExternalLink className="w-3 h-3 shrink-0" />
                      <span>그날 자료 열기</span>
                    </button>

                    {isConfirmingDelete ? (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setPendingDeleteId(null);
                            onDeleteRecord(rec);
                          }}
                          className="min-h-[34px] px-2.5 rounded-md bg-red-700 hover:bg-red-800 text-white text-[11.5px] font-bold cursor-pointer whitespace-nowrap"
                        >
                          삭제 확인
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingDeleteId(null)}
                          className="min-h-[34px] px-2 rounded-md border border-slate-300 bg-white text-slate-600 text-[11.5px] font-semibold cursor-pointer"
                        >
                          취소
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setPendingDeleteId(rec.record_id)}
                        aria-label={`${rec.education_date} ${rec.case_title} 기록 삭제`}
                        className="min-w-[34px] min-h-[34px] rounded-md border border-slate-200 bg-white hover:bg-red-50 hover:border-red-200 text-slate-500 hover:text-red-700 flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </article>
              );
            })
          )}
        </div>

        {/* Footer Export / Import Actions */}
        <div
          className="shrink-0 bg-white border-t border-slate-200 px-4 sm:px-5 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
          style={{ paddingBottom: 'calc(0.75rem + env(safe-area-inset-bottom))' }}
        >
          <div className="grid grid-cols-2 sm:flex items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[38px] px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-[12px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5 shrink-0" />
              <span>JSON 불러오기(병합)</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadJson}
              disabled={filteredRecords.length === 0}
              className="min-h-[38px] px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-800 text-[12px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span>JSON 백업 저장</span>
            </button>
          </div>

          <button
            type="button"
            onClick={handleDownloadCsv}
            disabled={filteredRecords.length === 0}
            className="w-full sm:w-auto min-h-[40px] sm:min-h-[38px] px-4 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-[12px] font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>엑셀(CSV) 대장 다운로드</span>
          </button>
        </div>
      </div>
    </div>
  );
};
