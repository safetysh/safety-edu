import {
  EducationHistoryRecord,
  ForeignLanguageCode,
  HazardType,
  IndustryType,
  OutputFormat,
  SiteEducationHistoryFile,
} from '../types/safety';

const DB_NAME = 'safety_edu_history_v1';
const DB_VERSION = 2;
const RECORDS_STORE = 'records';
const META_STORE = 'meta';
const EVIDENCE_DRAFTS_STORE = 'evidence_drafts';
const META_KEY_DELETED_IDS = 'deleted_ids';
const META_KEY_DIR_HANDLE = 'linked_dir_handle';
const META_KEY_DIR_NAME = 'linked_dir_name';
const HISTORY_FILE_SUFFIX = '_안전교육이력.json';
const MAX_TOMBSTONES = 2000;

interface DirectoryHandleLike {
  name: string;
  getFileHandle(name: string, options?: { create?: boolean }): Promise<FileHandleLike>;
  values(): AsyncIterable<{ kind: 'file' | 'directory'; name: string } & Partial<FileHandleLike>>;
  queryPermission?: (descriptor?: { mode?: 'read' | 'readwrite' }) => Promise<'granted' | 'denied' | 'prompt'>;
  requestPermission?: (descriptor?: { mode?: 'read' | 'readwrite' }) => Promise<'granted' | 'denied' | 'prompt'>;
}

interface FileHandleLike {
  name: string;
  getFile(): Promise<File>;
  createWritable(): Promise<{
    write(data: string | Blob): Promise<void>;
    close(): Promise<void>;
  }>;
}

export interface LinkedFolderInfo {
  supported: boolean;
  connected: boolean;
  dirName: string;
  permission: 'granted' | 'prompt' | 'denied' | 'none';
}

export function isFolderSyncSupported(): boolean {
  if (typeof window === 'undefined') return false;
  return typeof (window as Window & { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function';
}

export function normalizeSiteKey(siteName: string): string {
  return (siteName || '').trim().replace(/\s+/g, ' ');
}

export function sanitizeSiteFileName(siteName: string): string {
  const normalized = normalizeSiteKey(siteName);
  const safe = normalized
    .replace(/[\\/:*?"<>|]+/g, '_')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60);
  return `${safe || '미지정현장'}${HISTORY_FILE_SUFFIX}`;
}

export function generateHistoryRecordId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `EDU-${crypto.randomUUID()}`;
  }
  const rand = Math.random().toString(36).slice(2, 10);
  return `EDU-${Date.now()}-${rand}`;
}

export function sortHistoryRecords(records: EducationHistoryRecord[]): EducationHistoryRecord[] {
  return [...records].sort((a, b) => {
    const dateDiff = (b.education_date || '').localeCompare(a.education_date || '');
    if (dateDiff !== 0) return dateDiff;
    return (b.recorded_at || '').localeCompare(a.recorded_at || '');
  });
}

/**
 * Union-merges local and remote education records with tombstone support (deleted_ids)
 * so concurrent PCs on a shared drive never overwrite additions AND deletions never resurrect.
 */
export function mergeHistoryRecords(
  localRecords: EducationHistoryRecord[],
  localDeletedIds: string[],
  remoteRecords: EducationHistoryRecord[],
  remoteDeletedIds: string[]
): { records: EducationHistoryRecord[]; deletedIds: string[] } {
  const mergedDeletedSet = new Set<string>();
  for (const id of localDeletedIds) {
    if (typeof id === 'string' && id.trim()) mergedDeletedSet.add(id.trim());
  }
  for (const id of remoteDeletedIds) {
    if (typeof id === 'string' && id.trim()) mergedDeletedSet.add(id.trim());
  }

  const byId = new Map<string, EducationHistoryRecord>();
  const ingest = (rec: EducationHistoryRecord) => {
    if (!rec || !rec.record_id || mergedDeletedSet.has(rec.record_id)) return;
    const prev = byId.get(rec.record_id);
    if (!prev || (rec.recorded_at || '') >= (prev.recorded_at || '')) {
      byId.set(rec.record_id, rec);
    }
  };

  for (const rec of localRecords) ingest(rec);
  for (const rec of remoteRecords) ingest(rec);

  const deletedIds = Array.from(mergedDeletedSet).slice(-MAX_TOMBSTONES);
  return {
    records: sortHistoryRecords(Array.from(byId.values())),
    deletedIds,
  };
}

function openHistoryDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || typeof window.indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(RECORDS_STORE)) {
          db.createObjectStore(RECORDS_STORE, { keyPath: 'record_id' });
        }
        if (!db.objectStoreNames.contains(META_STORE)) {
          db.createObjectStore(META_STORE);
        }
        if (!db.objectStoreNames.contains(EVIDENCE_DRAFTS_STORE)) {
          db.createObjectStore(EVIDENCE_DRAFTS_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function idbReqToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function loadLocalEducationHistory(): Promise<{
  records: EducationHistoryRecord[];
  deletedIds: string[];
}> {
  const db = await openHistoryDb();
  if (!db) return { records: [], deletedIds: [] };

  try {
    const tx = db.transaction([RECORDS_STORE, META_STORE], 'readonly');
    const recordsStore = tx.objectStore(RECORDS_STORE);
    const metaStore = tx.objectStore(META_STORE);

    const [rawRecords, rawDeleted] = await Promise.all([
      idbReqToPromise(recordsStore.getAll()),
      idbReqToPromise(metaStore.get(META_KEY_DELETED_IDS)),
    ]);

    const deletedIds = Array.isArray(rawDeleted)
      ? rawDeleted.filter((x): x is string => typeof x === 'string')
      : [];
    const deletedSet = new Set(deletedIds);
    const validRecords = Array.isArray(rawRecords)
      ? (rawRecords as EducationHistoryRecord[]).filter(
          (r) => r && typeof r.record_id === 'string' && !deletedSet.has(r.record_id)
        )
      : [];

    return {
      records: sortHistoryRecords(validRecords),
      deletedIds,
    };
  } catch {
    return { records: [], deletedIds: [] };
  } finally {
    db.close();
  }
}

export async function saveLocalEducationHistory(
  records: EducationHistoryRecord[],
  deletedIds: string[]
): Promise<boolean> {
  const db = await openHistoryDb();
  if (!db) return false;

  try {
    const tx = db.transaction([RECORDS_STORE, META_STORE], 'readwrite');
    const recordsStore = tx.objectStore(RECORDS_STORE);
    const metaStore = tx.objectStore(META_STORE);

    // Incremental upsert synchronously inside onsuccess to guarantee active IDB transaction across all browsers
    const keysReq = recordsStore.getAllKeys();
    keysReq.onsuccess = () => {
      const existingKeys = Array.isArray(keysReq.result) ? keysReq.result : [];
      const keepIds = new Set(records.map((r) => r.record_id));
      for (const k of existingKeys) {
        if (typeof k === 'string' && !keepIds.has(k)) {
          recordsStore.delete(k);
        }
      }
      for (const rec of records) {
        recordsStore.put(rec);
      }
      metaStore.put(deletedIds.slice(-MAX_TOMBSTONES), META_KEY_DELETED_IDS);
    };

    return await new Promise((resolve) => {
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    });
  } catch {
    return false;
  } finally {
    db.close();
  }
}

function dataUrlToBlobSafe(dataUrl: string): Blob | null {
  try {
    const [header, base64] = dataUrl.split(',');
    if (!header || !base64) return null;
    const mimeMatch = header.match(/data:([^;]+)/);
    const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: mime });
  } catch {
    return null;
  }
}

function blobToDataUrl(blob: Blob): Promise<string | null> {
  return new Promise((resolve) => {
    try {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    } catch {
      resolve(null);
    }
  });
}

/**
 * Loads the active session's 2 temporary TBM evidence photo drafts from IndexedDB Blob storage
 * (keeps history JSON files lean under the 10MB limit and preserves photos across reloads).
 */
export async function loadEvidencePhotoDrafts(): Promise<[string | null, string | null]> {
  const db = await openHistoryDb();
  if (!db || !db.objectStoreNames.contains(EVIDENCE_DRAFTS_STORE)) return [null, null];
  try {
    const tx = db.transaction([EVIDENCE_DRAFTS_STORE], 'readonly');
    const store = tx.objectStore(EVIDENCE_DRAFTS_STORE);
    const [raw0, raw1] = await Promise.all([
      idbReqToPromise(store.get('slot_0')),
      idbReqToPromise(store.get('slot_1')),
    ]);
    const url0 = raw0 instanceof Blob ? await blobToDataUrl(raw0) : null;
    const url1 = raw1 instanceof Blob ? await blobToDataUrl(raw1) : null;
    return [url0, url1];
  } catch {
    return [null, null];
  } finally {
    db.close();
  }
}

export async function saveEvidencePhotoDraft(
  slotIdx: 0 | 1,
  dataUrl: string | null
): Promise<void> {
  const db = await openHistoryDb();
  if (!db || !db.objectStoreNames.contains(EVIDENCE_DRAFTS_STORE)) return;
  try {
    const tx = db.transaction([EVIDENCE_DRAFTS_STORE], 'readwrite');
    const store = tx.objectStore(EVIDENCE_DRAFTS_STORE);
    const key = slotIdx === 0 ? 'slot_0' : 'slot_1';
    if (!dataUrl) {
      store.delete(key);
    } else {
      const blob = dataUrlToBlobSafe(dataUrl);
      if (blob) store.put(blob, key);
    }
    await new Promise<void>((resolve) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
  } catch {
    // Non-fatal: UI state remains functional
  } finally {
    db.close();
  }
}

export async function clearEvidencePhotoDrafts(): Promise<void> {
  const db = await openHistoryDb();
  if (!db || !db.objectStoreNames.contains(EVIDENCE_DRAFTS_STORE)) return;
  try {
    const tx = db.transaction([EVIDENCE_DRAFTS_STORE], 'readwrite');
    tx.objectStore(EVIDENCE_DRAFTS_STORE).clear();
    await new Promise<void>((resolve) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
  } catch {
    // ignore
  } finally {
    db.close();
  }
}

async function getStoredDirHandle(): Promise<{
  handle: DirectoryHandleLike | null;
  dirName: string;
}> {
  const db = await openHistoryDb();
  if (!db) return { handle: null, dirName: '' };
  try {
    const tx = db.transaction([META_STORE], 'readonly');
    const store = tx.objectStore(META_STORE);
    const [handle, dirName] = await Promise.all([
      idbReqToPromise(store.get(META_KEY_DIR_HANDLE)),
      idbReqToPromise(store.get(META_KEY_DIR_NAME)),
    ]);
    return {
      handle: (handle as DirectoryHandleLike) || null,
      dirName: typeof dirName === 'string' ? dirName : (handle as DirectoryHandleLike)?.name || '',
    };
  } catch {
    return { handle: null, dirName: '' };
  } finally {
    db.close();
  }
}

async function setStoredDirHandle(handle: DirectoryHandleLike | null): Promise<void> {
  const db = await openHistoryDb();
  if (!db) return;
  try {
    const tx = db.transaction([META_STORE], 'readwrite');
    const store = tx.objectStore(META_STORE);
    if (handle) {
      store.put(handle, META_KEY_DIR_HANDLE);
      store.put(handle.name, META_KEY_DIR_NAME);
    } else {
      store.delete(META_KEY_DIR_HANDLE);
      store.delete(META_KEY_DIR_NAME);
    }
    await new Promise<void>((resolve) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
  } catch {
    // non-fatal
  } finally {
    db.close();
  }
}

export async function getLinkedFolderInfo(): Promise<LinkedFolderInfo> {
  const supported = isFolderSyncSupported();
  if (!supported) {
    return { supported: false, connected: false, dirName: '', permission: 'none' };
  }
  const { handle, dirName } = await getStoredDirHandle();
  if (!handle) {
    return { supported: true, connected: false, dirName: '', permission: 'none' };
  }
  let permission: 'granted' | 'prompt' | 'denied' = 'prompt';
  try {
    if (typeof handle.queryPermission === 'function') {
      permission = await handle.queryPermission({ mode: 'readwrite' });
    } else {
      permission = 'granted';
    }
  } catch {
    permission = 'prompt';
  }
  return {
    supported: true,
    connected: true,
    dirName: dirName || handle.name || '연결된 폴더',
    permission,
  };
}

async function ensureDirPermission(
  handle: DirectoryHandleLike,
  requestIfPrompt: boolean
): Promise<boolean> {
  try {
    if (typeof handle.queryPermission !== 'function') return true;
    const current = await handle.queryPermission({ mode: 'readwrite' });
    if (current === 'granted') return true;
    if (!requestIfPrompt || typeof handle.requestPermission !== 'function') return false;
    const requested = await handle.requestPermission({ mode: 'readwrite' });
    return requested === 'granted';
  } catch {
    return false;
  }
}

function coerceRecord(raw: unknown): EducationHistoryRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const recordId = typeof r.record_id === 'string' ? r.record_id.trim() : '';
  const siteName = normalizeSiteKey(typeof r.site_name === 'string' ? r.site_name : '');
  const educationDate = typeof r.education_date === 'string' ? r.education_date.trim() : '';
  const caseId = typeof r.case_id === 'string' ? r.case_id.trim() : '';
  const caseTitle = typeof r.case_title === 'string' ? r.case_title.trim() : '';

  if (!recordId || !siteName || !educationDate || !caseId || !caseTitle) return null;

  const rawAttendee = r.attendee_count;
  const attendeeCount =
    typeof rawAttendee === 'number' && Number.isFinite(rawAttendee) && rawAttendee > 0
      ? Math.round(rawAttendee)
      : null;

  const validIndustries = new Set<IndustryType>(['건설현장', '제조업', '서비스업']);
  const industry: IndustryType = validIndustries.has(r.industry as IndustryType)
    ? (r.industry as IndustryType)
    : '건설현장';

  const validFormats = new Set<OutputFormat>(['ops', 'slides', 'cardnews']);
  const outputFormat: OutputFormat = validFormats.has(r.output_format as OutputFormat)
    ? (r.output_format as OutputFormat)
    : 'ops';

  const validLangs = new Set<ForeignLanguageCode>(['none', 'en', 'vi', 'zh', 'th', 'km', 'uz']);
  const foreignLanguage: ForeignLanguageCode = validLangs.has(
    r.foreign_language as ForeignLanguageCode
  )
    ? (r.foreign_language as ForeignLanguageCode)
    : 'none';

  return {
    schema_version: 1,
    record_id: recordId,
    recorded_at: typeof r.recorded_at === 'string' ? r.recorded_at : new Date().toISOString(),
    site_name: siteName,
    education_date: educationDate,
    instructor_name: typeof r.instructor_name === 'string' ? r.instructor_name.trim() : '',
    attendee_count: attendeeCount,
    notes: typeof r.notes === 'string' ? r.notes.trim() : '',
    case_id: caseId,
    case_title: caseTitle,
    industry,
    work_type: typeof r.work_type === 'string' ? r.work_type : '',
    equipment: typeof r.equipment === 'string' ? r.equipment : '',
    hazard_type: (typeof r.hazard_type === 'string' ? r.hazard_type : '기타') as HazardType,
    output_format: outputFormat,
    foreign_language: foreignLanguage,
    is_custom_edited: Boolean(r.is_custom_edited),
    custom_measures: Array.isArray(r.custom_measures)
      ? r.custom_measures.filter((x): x is string => typeof x === 'string')
      : undefined,
    custom_tbm: Array.isArray(r.custom_tbm)
      ? r.custom_tbm.filter((x): x is string => typeof x === 'string')
      : undefined,
    education_type:
      r.education_type === 'tbm' || r.education_type === 'regular' || r.education_type === 'special'
        ? r.education_type
        : undefined,
    education_time: typeof r.education_time === 'string' ? r.education_time : undefined,
    evidence_flags:
      r.evidence_flags && typeof r.evidence_flags === 'object'
        ? (r.evidence_flags as EducationHistoryRecord['evidence_flags'])
        : undefined,
  };
}

export function parseImportedHistoryJson(rawText: string): {
  records: EducationHistoryRecord[];
  deletedIds: string[];
  siteName: string;
  error?: string;
} {
  try {
    const parsed = JSON.parse(rawText) as unknown;
    let rawRecords: unknown[] = [];
    let rawDeleted: unknown[] = [];
    let siteName = '';

    if (Array.isArray(parsed)) {
      rawRecords = parsed;
    } else if (parsed && typeof parsed === 'object') {
      const obj = parsed as Record<string, unknown>;
      if (Array.isArray(obj.records)) rawRecords = obj.records;
      if (Array.isArray(obj.deleted_ids)) rawDeleted = obj.deleted_ids;
      if (typeof obj.site_name === 'string') siteName = normalizeSiteKey(obj.site_name);
    } else {
      return { records: [], deletedIds: [], siteName: '', error: '올바른 JSON 형식이 아닙니다.' };
    }

    const records = rawRecords
      .map((item) => coerceRecord(item))
      .filter((item): item is EducationHistoryRecord => item !== null);
    const deletedIds = rawDeleted.filter((x): x is string => typeof x === 'string' && Boolean(x.trim()));

    if (records.length === 0 && deletedIds.length === 0) {
      return {
        records: [],
        deletedIds: [],
        siteName,
        error: '유효한 교육 실시 이력 데이터를 찾지 못했습니다.',
      };
    }

    return { records, deletedIds, siteName };
  } catch {
    return {
      records: [],
      deletedIds: [],
      siteName: '',
      error: 'JSON 파일을 읽을 수 없습니다. 파일 형식을 확인해 주세요.',
    };
  }
}

export async function syncAllFilesFromLinkedFolder(
  localRecords: EducationHistoryRecord[],
  localDeletedIds: string[],
  requestPermissionIfNeeded: boolean
): Promise<{
  synced: boolean;
  permissionNeeded?: boolean;
  dirName: string;
  records: EducationHistoryRecord[];
  deletedIds: string[];
  folderSiteNames: string[];
}> {
  const { handle, dirName } = await getStoredDirHandle();
  if (!handle) {
    return {
      synced: false,
      dirName: '',
      records: localRecords,
      deletedIds: localDeletedIds,
      folderSiteNames: [],
    };
  }

  const permitted = await ensureDirPermission(handle, requestPermissionIfNeeded);
  if (!permitted) {
    return {
      synced: false,
      permissionNeeded: true,
      dirName,
      records: localRecords,
      deletedIds: localDeletedIds,
      folderSiteNames: [],
    };
  }

  const remoteRecords: EducationHistoryRecord[] = [];
  const remoteDeleted: string[] = [];
  const siteNamesSet = new Set<string>();

  try {
    for await (const entry of handle.values()) {
      if (entry.kind !== 'file' || !entry.name.endsWith(HISTORY_FILE_SUFFIX)) continue;
      if (typeof entry.getFile !== 'function') continue;
      try {
        const file = await entry.getFile();
        if (file.size > 10 * 1024 * 1024) continue;
        const text = await file.text();
        const parsed = parseImportedHistoryJson(text);
        if (parsed.siteName) siteNamesSet.add(parsed.siteName);
        for (const r of parsed.records) {
          remoteRecords.push(r);
          siteNamesSet.add(r.site_name);
        }
        for (const d of parsed.deletedIds) remoteDeleted.push(d);
      } catch {
        // Ignore single unreadable file without breaking entire folder scan
      }
    }

    const merged = mergeHistoryRecords(localRecords, localDeletedIds, remoteRecords, remoteDeleted);
    await saveLocalEducationHistory(merged.records, merged.deletedIds);

    return {
      synced: true,
      dirName,
      records: merged.records,
      deletedIds: merged.deletedIds,
      folderSiteNames: Array.from(siteNamesSet).sort((a, b) => a.localeCompare(b, 'ko')),
    };
  } catch {
    return {
      synced: false,
      dirName,
      records: localRecords,
      deletedIds: localDeletedIds,
      folderSiteNames: [],
    };
  }
}

export async function pickAndLinkHistoryFolder(
  localRecords: EducationHistoryRecord[],
  localDeletedIds: string[]
): Promise<{
  cancelled?: boolean;
  error?: string;
  dirName?: string;
  records?: EducationHistoryRecord[];
  deletedIds?: string[];
  folderSiteNames?: string[];
}> {
  if (!isFolderSyncSupported()) {
    return {
      error: '현재 브라우저는 폴더 자동 연결을 지원하지 않습니다. Chrome 또는 Edge(PC)를 이용해 주세요.',
    };
  }

  try {
    const picker = (
      window as Window & {
        showDirectoryPicker?: (opts?: {
          id?: string;
          mode?: 'read' | 'readwrite';
        }) => Promise<DirectoryHandleLike>;
      }
    ).showDirectoryPicker;
    if (typeof picker !== 'function') {
      return {
        error: '현재 브라우저는 폴더 자동 연결을 지원하지 않습니다. Chrome 또는 Edge(PC)를 이용해 주세요.',
      };
    }
    const handle = await picker({ id: 'safety-edu-history', mode: 'readwrite' });
    await setStoredDirHandle(handle);

    const synced = await syncAllFilesFromLinkedFolder(localRecords, localDeletedIds, true);
    return {
      dirName: handle.name,
      records: synced.records,
      deletedIds: synced.deletedIds,
      folderSiteNames: synced.folderSiteNames,
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { cancelled: true };
    }
    return { error: '저장 폴더를 연결하지 못했습니다. 권한을 확인해 주세요.' };
  }
}

export async function disconnectLinkedFolder(): Promise<void> {
  await setStoredDirHandle(null);
}

/**
 * Performs atomic Read-Merge-Write on `{sanitizedSiteName}_안전교육이력.json` in the linked folder.
 */
export async function syncSiteFileToLinkedFolder(
  siteName: string,
  allLocalRecords: EducationHistoryRecord[],
  localDeletedIds: string[],
  requestPermissionIfNeeded: boolean
): Promise<{
  synced: boolean;
  reason?: 'no_folder' | 'permission_needed' | 'error';
  fileName: string;
  records: EducationHistoryRecord[];
  deletedIds: string[];
}> {
  const normalizedSite = normalizeSiteKey(siteName);
  const fileName = sanitizeSiteFileName(normalizedSite);
  const { handle } = await getStoredDirHandle();

  if (!handle) {
    return {
      synced: false,
      reason: 'no_folder',
      fileName,
      records: allLocalRecords,
      deletedIds: localDeletedIds,
    };
  }

  const permitted = await ensureDirPermission(handle, requestPermissionIfNeeded);
  if (!permitted) {
    return {
      synced: false,
      reason: 'permission_needed',
      fileName,
      records: allLocalRecords,
      deletedIds: localDeletedIds,
    };
  }

  try {
    // 1. Read existing site file from disk (if it exists) so concurrent PCs never overwrite each other
    let remoteRecords: EducationHistoryRecord[] = [];
    let remoteDeleted: string[] = [];
    try {
      const existingHandle = await handle.getFileHandle(fileName, { create: false });
      const existingFile = await existingHandle.getFile();
      const parsed = parseImportedHistoryJson(await existingFile.text());
      remoteRecords = parsed.records;
      remoteDeleted = parsed.deletedIds;
    } catch {
      // File does not exist yet — safe to create new
    }

    // 2. Union-merge with tombstones
    const mergedAll = mergeHistoryRecords(
      allLocalRecords,
      localDeletedIds,
      remoteRecords,
      remoteDeleted
    );

    // 3. Filter records belonging to this exact site for this site's JSON file
    const siteRecords = mergedAll.records.filter(
      (r) => normalizeSiteKey(r.site_name) === normalizedSite
    );

    const payload: SiteEducationHistoryFile = {
      schema_version: 1,
      site_name: normalizedSite,
      updated_at: new Date().toISOString(),
      records: siteRecords,
      deleted_ids: mergedAll.deletedIds,
    };

    // 4. Write merged JSON back to folder
    const writeHandle = await handle.getFileHandle(fileName, { create: true });
    const writable = await writeHandle.createWritable();
    await writable.write(JSON.stringify(payload, null, 2));
    await writable.close();

    // 5. Persist merged records back to local IndexedDB as well
    await saveLocalEducationHistory(mergedAll.records, mergedAll.deletedIds);

    return {
      synced: true,
      fileName,
      records: mergedAll.records,
      deletedIds: mergedAll.deletedIds,
    };
  } catch {
    return {
      synced: false,
      reason: 'error',
      fileName,
      records: allLocalRecords,
      deletedIds: localDeletedIds,
    };
  }
}

export function downloadSiteHistoryJson(
  siteNameOrAll: string,
  records: EducationHistoryRecord[],
  deletedIds: string[]
): string {
  const isAll = siteNameOrAll === 'ALL' || !siteNameOrAll.trim();
  const normalizedSite = isAll ? '전체현장' : normalizeSiteKey(siteNameOrAll);
  const targetRecords = isAll
    ? records
    : records.filter((r) => normalizeSiteKey(r.site_name) === normalizedSite);

  const fileName = isAll
    ? `전체현장_안전교육이력_${new Date().toISOString().slice(0, 10)}.json`
    : sanitizeSiteFileName(normalizedSite);

  const payload: SiteEducationHistoryFile = {
    schema_version: 1,
    site_name: normalizedSite,
    updated_at: new Date().toISOString(),
    records: sortHistoryRecords(targetRecords),
    deleted_ids: deletedIds,
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return fileName;
}

function escapeCsvCell(val: string | number | null | undefined): string {
  const raw = val === null || val === undefined ? '' : String(val);
  const s =
    raw !== '-' && /^[\t\r\n]*[=+\-@]|^[\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function getEducationTypeLabel(type?: EducationHistoryRecord['education_type']): string {
  if (type === 'regular') return '정기교육';
  if (type === 'special') return '특별교육';
  return '5분 TBM';
}

export function formatEvidenceSummary(flags?: EducationHistoryRecord['evidence_flags']): string {
  if (!flags) return '-';
  const parts: string[] = [];
  if (flags.has_sign_sheet) parts.push('서명부');
  if (flags.has_photos) parts.push('현장사진');
  return parts.length > 0 ? parts.join(' · ') : '-';
}

export function downloadHistoryCsv(
  records: EducationHistoryRecord[],
  scopeSiteName: string
): string {
  const header = [
    '교육일자',
    '교육시간',
    '실시형태',
    '현장명/사업장명',
    '강사명',
    '참석인원',
    '증빙보유',
    '교육 사례 제목',
    '업종',
    '기인물',
    '재해유형',
    '출력형식',
    '외국어병기',
    '현장맞춤편집',
    '비고',
  ];

  const formatMap: Record<OutputFormat, string> = {
    ops: '한페이지 OPS',
    slides: '교육 슬라이드',
    cardnews: '4컷 카드뉴스',
  };

  const rows = sortHistoryRecords(records).map((r) => [
    r.education_date,
    r.education_time || '-',
    getEducationTypeLabel(r.education_type),
    r.site_name,
    r.instructor_name || '-',
    r.attendee_count !== null ? `${r.attendee_count}` : '-',
    formatEvidenceSummary(r.evidence_flags),
    r.case_title,
    r.industry,
    r.equipment,
    r.hazard_type,
    formatMap[r.output_format] || r.output_format,
    r.foreign_language === 'none' ? '한국어 단독' : r.foreign_language.toUpperCase(),
    r.is_custom_edited ? '현장 맞춤 편집' : '공단 원문/표준',
    r.notes || '',
  ]);

  const csvBody = [header, ...rows]
    .map((line) => line.map((cell) => escapeCsvCell(cell)).join(','))
    .join('\r\n');

  // UTF-8 BOM ensures Korean opens cleanly in Microsoft Excel on Windows
  const blob = new Blob([`\uFEFF${csvBody}`], { type: 'text/csv;charset=utf-8' });
  const safeScope =
    scopeSiteName === 'ALL' || !scopeSiteName.trim()
      ? '전체현장'
      : normalizeSiteKey(scopeSiteName).replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 40);
  const fileName = `${safeScope}_안전교육실시대장_${new Date().toISOString().slice(0, 10)}.csv`;

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return fileName;
}
