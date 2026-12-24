import React, { useRef, useState } from 'react';
import {
  Camera,
  ClipboardCheck,
  Copy,
  Image as ImageIcon,
  Loader2,
  Trash2,
} from 'lucide-react';
import { CustomSiteInfo, GeneratedMaterial } from '../types/safety';
import {
  CapturedPngAsset,
  captureNodeAsPngResult,
  copyNodeAsPngToClipboard,
  downloadNodeAsPng,
  isInAppBrowser,
  isIosDevice,
  triggerBlobDownload,
} from '../utils/exportImage';
import { formatDisplayEquipment, getPublicSourceRef } from '../utils/textFit';

interface TbmEvidenceSheetViewProps {
  material: GeneratedMaterial;
  siteInfo: CustomSiteInfo;
  photos: [string | null, string | null];
  onUpdatePhoto?: (slotIdx: 0 | 1, dataUrl: string | null) => void;
  sheetRef?: React.RefObject<HTMLDivElement | null>;
  isPrintClone?: boolean;
  isMobileViewport?: boolean;
  pageLabel?: string;
  onNotify?: (type: 'success' | 'error', message: string) => void;
  onOpenImageFallback?: (asset: CapturedPngAsset, label: string, autoDownloaded: boolean) => void;
}

const PHOTO_SLOT_LABELS: readonly [string, string] = [
  '사진 1 · 작업 전 5분 TBM 교육 실시 전경',
  '사진 2 · 필수 보호구 착용 및 현장 안전조치 확인',
];

const MAX_EVIDENCE_PHOTO_BYTES = 15 * 1024 * 1024;

async function compressPhotoForA4(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('파일을 읽지 못했습니다.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('이미지 디코딩에 실패했습니다.'));
      img.onload = () => {
        const maxDim = 960;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('이미지 압축 컨텍스트를 생성할 수 없습니다.'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export const TbmEvidenceSheetView: React.FC<TbmEvidenceSheetViewProps> = React.memo(
  ({
    material,
    siteInfo,
    photos,
    onUpdatePhoto,
    sheetRef,
    isPrintClone = false,
    isMobileViewport = false,
    pageLabel = 'TBM 실시 증빙 별지 (A4)',
    onNotify,
    onOpenImageFallback,
  }) => {
    const { primaryCase: c } = material;
    const inkSaver = Boolean(siteInfo.inkSaverMode);
    const dateLabel = siteInfo.educationDate || new Date().toISOString().slice(0, 10);
    const siteLabel = siteInfo.siteName.trim() || '________________________';
    const instructorLabel = siteInfo.instructorName.trim() || '________________';

    const localRef = useRef<HTMLDivElement | null>(null);
    const evidenceRef = sheetRef ?? localRef;
    const fileInput0 = useRef<HTMLInputElement | null>(null);
    const fileInput1 = useRef<HTMLInputElement | null>(null);

    const [isExportingPng, setIsExportingPng] = useState(false);
    const [isCopying, setIsCopying] = useState(false);

    const handlePhotoFile = async (slotIdx: 0 | 1, file?: File) => {
      if (!file || !onUpdatePhoto) return;
      const mime = (file.type || '').toLowerCase();
      const lowerName = file.name.toLowerCase();
      if (!mime.startsWith('image/') || mime === 'image/svg+xml' || lowerName.endsWith('.svg')) {
        onNotify?.('error', '래스터 이미지 파일(JPG/PNG/WebP)만 첨부할 수 있습니다.');
        return;
      }
      if (file.size > MAX_EVIDENCE_PHOTO_BYTES) {
        onNotify?.('error', '현장 사진은 15MB 이하 파일만 첨부할 수 있습니다.');
        return;
      }
      try {
        const dataUrl = await compressPhotoForA4(file);
        onUpdatePhoto(slotIdx, dataUrl);
        onNotify?.('success', `TBM 현장 증빙 사진 ${slotIdx + 1}이 첨부되었습니다. (브라우저 로컬 처리)`);
      } catch {
        onNotify?.('error', '사진 처리 중 오류가 발생했습니다.');
      }
    };

    const handleExportPng = async () => {
      if (!evidenceRef.current || isExportingPng) return;
      setIsExportingPng(true);
      try {
        const prefix = `TBM증빙서명부_${material.selectedWorkType}`;
        if (isMobileViewport && onOpenImageFallback) {
          const asset = await captureNodeAsPngResult(evidenceRef.current, prefix, dateLabel, 1588);
          const didDownload = !isIosDevice() && !isInAppBrowser();
          if (didDownload) triggerBlobDownload(asset.blob, asset.fileName);
          onOpenImageFallback(asset, 'TBM 실시 증빙 별지 (20인 서명부 · 사진 대지)', didDownload);
          return;
        }
        const fileName = await downloadNodeAsPng(evidenceRef.current, prefix, dateLabel, 1588);
        onNotify?.('success', `TBM 증빙 별지 PNG가 저장되었습니다: ${fileName}`);
      } catch {
        onNotify?.('error', 'TBM 증빙 별지 PNG 저장 중 오류가 발생했습니다.');
      } finally {
        setIsExportingPng(false);
      }
    };

    const handleCopyImage = async () => {
      if (!evidenceRef.current || isCopying) return;
      setIsCopying(true);
      try {
        const res = await copyNodeAsPngToClipboard(evidenceRef.current, 1588);
        if (res === 'copied') {
          onNotify?.('success', 'TBM 증빙 별지 이미지가 클립보드에 복사되었습니다.');
        } else {
          onNotify?.('error', '클립보드 복사를 지원하지 않는 환경입니다. PNG 저장을 이용해 주세요.');
        }
      } catch {
        onNotify?.('error', 'TBM 증빙 별지 이미지 복사 중 오류가 발생했습니다.');
      } finally {
        setIsCopying(false);
      }
    };

    return (
      <div className={isPrintClone ? 'ops-evidence-print-wrap' : 'w-[794px] lg:space-y-2'}>
        {/* Desktop screen-only action bar */}
        {!isPrintClone && (
          <div
            data-export-hide="true"
            className="no-print hidden lg:flex items-center justify-between gap-2 px-1"
          >
            <div className="flex items-center gap-2 text-[11.5px] font-bold text-slate-700">
              <span className="px-2 py-0.5 rounded bg-slate-900 text-white text-[10px] font-extrabold">
                A4 증빙 별지
              </span>
              <span>TBM 실시 사진 대지 (2컷) · 참석자 확인 서명부 (20인)</span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleCopyImage}
                disabled={isCopying}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-700 hover:bg-emerald-600 disabled:opacity-60 text-white text-[11px] font-bold transition-colors cursor-pointer"
              >
                {isCopying ? <Loader2 className="w-3 h-3 animate-spin" /> : <Copy className="w-3 h-3" />}
                <span>증빙 이미지 복사</span>
              </button>
              <button
                type="button"
                onClick={handleExportPng}
                disabled={isExportingPng}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 disabled:opacity-60 text-white text-[11px] font-semibold transition-colors cursor-pointer"
              >
                {isExportingPng ? <Loader2 className="w-3 h-3 animate-spin" /> : <ImageIcon className="w-3 h-3" />}
                <span>증빙 PNG 저장</span>
              </button>
            </div>
          </div>
        )}

        {/* Hidden local photo inputs (browser memory only, never uploaded to server) */}
        {!isPrintClone && (
          <>
            <input
              ref={fileInput0}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                void handlePhotoFile(0, e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            <input
              ref={fileInput1}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                void handlePhotoFile(1, e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </>
        )}

        {/* A4 210mm x 297mm Evidence Sheet */}
        <div
          ref={evidenceRef}
          className={`ops-print-page ops-evidence-page bg-white text-slate-900 border border-slate-300 flex flex-col overflow-hidden ${
            isPrintClone ? 'w-[210mm] h-[296.6mm]' : 'w-[794px] h-[1123px] ops-sheet-shadow'
          }`}
        >
          {/* Header */}
          <div
            className={`shrink-0 px-6 py-3.5 flex items-center justify-between gap-3 ${
              inkSaver
                ? 'bg-white text-slate-950 border-b-2 border-slate-950'
                : 'bg-slate-900 text-white'
            }`}
          >
            <div className="min-w-0 space-y-0.5">
              <div className="flex items-center gap-1.5 text-[10.8px] font-bold">
                <span
                  className={`px-1.5 py-0.5 rounded-sm ${
                    inkSaver
                      ? 'border border-slate-900 text-slate-950'
                      : 'bg-orange-700 text-white'
                  }`}
                >
                  TBM 실시 증빙
                </span>
                <span className={inkSaver ? 'text-slate-700' : 'text-slate-300'}>
                  {material.selectedIndustry} · {material.selectedWorkType}
                </span>
              </div>
              <h2 className="text-[16px] font-extrabold tracking-tight leading-snug">
                작업 전 5분 TBM 교육 실시 사진 대지 및 참석자 서명부 (20인)
              </h2>
            </div>
            <div className="shrink-0 text-right text-[10.8px] tabular-nums leading-snug">
              <p className="font-bold">교육일자: {dateLabel}</p>
              <p className={inkSaver ? 'text-slate-700' : 'text-slate-300'}>
                실시시간: ____ : ____ ~ ____ : ____
              </p>
            </div>
          </div>

          <div className="flex-1 px-6 py-4 flex flex-col gap-3.5 overflow-hidden">
            {/* 1. TBM Overview Table */}
            <section className="space-y-1.5 shrink-0">
              <div className="flex items-center gap-1.5 border-b border-slate-300 pb-1">
                <ClipboardCheck className="w-4 h-4 text-slate-900 shrink-0" />
                <h3 className="text-[13.5px] font-extrabold text-slate-950">
                  1. TBM 안전교육 실시 개요
                </h3>
              </div>
              <table className="w-full border-collapse border border-slate-400 text-[11.2px] keep-all">
                <tbody>
                  <tr className="border-b border-slate-300">
                    <th className="w-28 bg-slate-100 border-r border-slate-300 px-2.5 py-2 text-left font-bold text-slate-800">
                      사업장 / 현장명
                    </th>
                    <td className="border-r border-slate-300 px-2.5 py-2 font-semibold text-slate-950">
                      {siteLabel}
                    </td>
                    <th className="w-28 bg-slate-100 border-r border-slate-300 px-2.5 py-2 text-left font-bold text-slate-800">
                      관리감독자·강사
                    </th>
                    <td className="w-48 px-2.5 py-2 font-semibold text-slate-950">
                      {instructorLabel} (서명)
                    </td>
                  </tr>
                  <tr className="border-b border-slate-300">
                    <th className="bg-slate-100 border-r border-slate-300 px-2.5 py-2 text-left font-bold text-slate-800">
                      금일 교육 주제
                    </th>
                    <td colSpan={3} className="px-2.5 py-2 font-bold text-slate-950 leading-snug">
                      {c.title} <span className="font-medium text-slate-600" title={formatDisplayEquipment(c, Boolean(siteInfo.showAdminMeta)).titleHint}>(기인물: {formatDisplayEquipment(c, Boolean(siteInfo.showAdminMeta)).label})</span>
                    </td>
                  </tr>
                  <tr>
                    <th className="bg-slate-100 border-r border-slate-300 px-2.5 py-2 text-left font-bold text-slate-800">
                      핵심 전달 수칙
                    </th>
                    <td colSpan={3} className="px-2.5 py-2 text-slate-900 leading-snug">
                      {c.preventive_measures.slice(0, 2).join(' / ')}
                    </td>
                  </tr>
                </tbody>
              </table>
            </section>

            {/* 2. Field Photo Evidence Grid (2 slots) */}
            <section className="space-y-1.5 shrink-0">
              <div className="flex items-center justify-between border-b border-slate-300 pb-1">
                <div className="flex items-center gap-1.5">
                  <Camera className="w-4 h-4 text-slate-900 shrink-0" />
                  <h3 className="text-[13.5px] font-extrabold text-slate-950">
                    2. TBM 실시 현장 증빙 사진 대지
                  </h3>
                </div>
                {!isPrintClone && (
                  <span data-export-hide="true" className="no-print text-[10px] font-medium text-slate-500">
                    사진 영역 클릭 시 로컬 사진 첨부 가능 (서버 미전송)
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                {([0, 1] as const).map((slotIdx) => {
                  const photoUrl = photos[slotIdx];
                  const inputRef = slotIdx === 0 ? fileInput0 : fileInput1;
                  return (
                    <div
                      key={slotIdx}
                      className="rounded-md border border-slate-400 overflow-hidden flex flex-col bg-white"
                    >
                      <div className="relative h-[204px] bg-slate-50 flex items-center justify-center overflow-hidden">
                        {photoUrl ? (
                          <>
                            <img
                              src={photoUrl}
                              alt={PHOTO_SLOT_LABELS[slotIdx]}
                              className="w-full h-full object-cover"
                            />
                            {!isPrintClone && onUpdatePhoto && (
                              <button
                                type="button"
                                data-export-hide="true"
                                onClick={() => onUpdatePhoto(slotIdx, null)}
                                aria-label={`사진 ${slotIdx + 1} 제거`}
                                className="no-print absolute top-2 right-2 p-1.5 rounded-md bg-slate-900/80 hover:bg-red-700 text-white cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </>
                        ) : !isPrintClone && onUpdatePhoto ? (
                          <button
                            type="button"
                            onClick={() => inputRef.current?.click()}
                            className="w-full h-full flex flex-col items-center justify-center gap-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100/70 transition-colors cursor-pointer px-4 text-center"
                          >
                            <Camera className="w-7 h-7 text-slate-400" />
                            <span className="text-[11.5px] font-bold">
                              현장 TBM 증빙 사진 부착란
                            </span>
                            <span data-export-hide="true" className="no-print text-[10px] text-slate-500">
                              클릭하여 사진 파일 첨부 (미첨부 시 출력 후 수기 부착)
                            </span>
                          </button>
                        ) : (
                          <div className="flex flex-col items-center justify-center gap-1.5 text-slate-400">
                            <Camera className="w-6 h-6" />
                            <span className="text-[11px] font-semibold">현장 증빙 사진 부착란</span>
                          </div>
                        )}
                      </div>
                      <div className="border-t border-slate-300 px-2.5 py-1.5 bg-slate-50 flex items-center justify-between text-[10.2px] text-slate-700">
                        <span className="font-bold">{PHOTO_SLOT_LABELS[slotIdx]}</span>
                        <span className="tabular-nums text-slate-500">일자: {dateLabel}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* 3. 20-Person Attendance & Sign-in Sheet (2 cols x 10 rows) */}
            <section className="flex-1 flex flex-col space-y-1.5 min-h-0">
              <div className="flex items-center justify-between border-b border-slate-300 pb-1">
                <h3 className="text-[13.5px] font-extrabold text-slate-950">
                  3. TBM 교육 참석자 확인 서명부 (20인)
                </h3>
                <span className="text-[10.5px] font-semibold text-slate-700 tabular-nums">
                  참석 인원: 총 _____ 명 / 이상 유무: □ 적정 □ 부적정(조치완료)
                </span>
              </div>

              <div className="flex-1 grid grid-cols-2 gap-3 min-h-0">
                {[0, 10].map((offset) => (
                  <table
                    key={offset}
                    className="w-full h-full border-collapse border border-slate-400 text-[11px] table-fixed"
                  >
                    <thead>
                      <tr
                        className={
                          inkSaver
                            ? 'bg-slate-100 text-slate-950 border-b border-slate-500'
                            : 'bg-slate-800 text-white'
                        }
                      >
                        <th className="w-10 py-2 border-r border-slate-400 text-center font-bold">
                          번호
                        </th>
                        <th className="w-28 py-2 border-r border-slate-400 text-center font-bold">
                          소속 / 공종
                        </th>
                        <th className="py-2 border-r border-slate-400 text-center font-bold">
                          성명
                        </th>
                        <th className="w-20 py-2 text-center font-bold">서명</th>
                      </tr>
                    </thead>
                    <tbody>
                      {Array.from({ length: 10 }, (_, idx) => {
                        const num = offset + idx + 1;
                        return (
                          <tr
                            key={num}
                            className={`border-t border-slate-300 ${
                              idx % 2 === 1 ? 'bg-slate-50/60' : 'bg-white'
                            }`}
                          >
                            <td className="border-r border-slate-300 text-center font-bold text-slate-700 tabular-nums">
                              {num}
                            </td>
                            <td className="border-r border-slate-300 px-1.5" />
                            <td className="border-r border-slate-300 px-1.5" />
                            <td className="px-2 text-right text-[9.8px] text-slate-400">(인)</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                ))}
              </div>
            </section>
          </div>

          {/* Footer */}
          <footer className="mt-auto shrink-0 border-t border-slate-300 px-6 py-2 bg-slate-50 flex items-center justify-between gap-3 text-[10.2px] text-slate-600 tabular-nums">
            <div className="flex items-center gap-2 min-w-0">
              {siteInfo.logoDataUrl && (
                <img
                  src={siteInfo.logoDataUrl}
                  alt="회사/현장 로고"
                  className="h-4 max-w-[78px] object-contain shrink-0 bg-white px-1 py-0.5 rounded-sm border border-slate-300"
                />
              )}
              <span className="truncate">
                현장: {siteLabel} · 교육일자: {dateLabel} · 연계 출처: {getPublicSourceRef(c)}
              </span>
            </div>
            <span className="font-bold text-slate-800 shrink-0">{pageLabel}</span>
          </footer>
        </div>
      </div>
    );
  }
);
