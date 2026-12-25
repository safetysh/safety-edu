#!/usr/bin/env python3
"""
Fine-Taxonomy Ambiguity Review Queue Builder & Cumulative Merger
(scripts/build_ambiguity_queue.py)

Decodes `public/data/db_*.json` shards, evaluates fine-taxonomy classification tiering
(defensively calling `taxonomy_engine.evaluate_fine_taxonomy_for_records` when available,
or reading pre-evaluated `mapping_tier`/`fallback_reason`/`_fine_candidates` fields),
and cumulatively merges unresolved cases into:
  - `public/data/kosha_ref/taxonomy_review_queue.json` (CI/analysis only, NOT fetched by UI)
  - `reports/taxonomy_ambiguity_summary.md`

Round 2 A3 Policy:
  - Active Top 14 `eq_grp`: `ambiguous_deferred` cases (reason codes below) count toward
    `active_top14_queued` and `active_top14_ambiguity_pct`.
  - Remaining 15 `eq_grp`: queued under `DEFERRED_NEXT_PHASE` and strictly EXCLUDED from
    `active_top14_ambiguity_pct` threshold calculations.

Read-Only Fact Hygiene (AGENTS.md §4):
  - `raw_snippet` is a verbatim unmodified prefix (max 120 chars) of `overview_raw`.
  - Zero modifications to `src/*` or shard data. Zero external API calls.
"""

import argparse
import glob
import json
import os
import re
import sys
import tempfile
import time
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Sequence, Set, Tuple

SCRIPT_DIR = Path(__file__).resolve().parent
DEFAULT_REPO_ROOT = SCRIPT_DIR.parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

import update_kosha_db as kosha_db  # noqa: E402

try:
    import taxonomy_engine  # noqa: E402
except Exception:  # pragma: no cover
    taxonomy_engine = None

SCHEMA_VERSION = "1.0"
DEFAULT_OUT_JSON_REL = Path("public") / "data" / "kosha_ref" / "taxonomy_review_queue.json"
DEFAULT_OUT_MD_REL = Path("reports") / "taxonomy_ambiguity_summary.md"

ACTIVE_AMBIGUOUS_REASON_CODES = (
    "AMBIGUOUS_MULTI_EQUIP",
    "AMBIGUOUS_MULTI_PROCESS",
    "CAUSE_PARSE_LOW_CONF",
    "FINE_MEASURE_SPARSE",
    "UNSEEN_TERM_CANDIDATE",
    "RAW_TEXT_INSUFFICIENT",
)
ACTIVE_AMBIGUOUS_REASON_SET = set(ACTIVE_AMBIGUOUS_REASON_CODES)
DEFERRED_REASON_CODE = "DEFERRED_NEXT_PHASE"
VALID_RESOLUTION_STATUSES = ("pending", "rule_added", "wont_split")

# Canonical Top 14 equipment groups by corpus volume (5,882 / 8,056 records).
# Automatically overridden if taxonomy_engine exports TOP14_EQUIP_GROUPS / ACTIVE_TOP14_EQUIP_GROUPS.
DEFAULT_TOP14_EQUIP_GROUPS: Tuple[str, ...] = (
    "edge_opening",
    "roof_skylight",
    "forklift",
    "cargo_vehicle",
    "awp",
    "hot_work_fire",
    "formwork_shoring",
    "ladder",
    "crane_rigging",
    "excavation_shoring",
    "mixer_machine_tool",
    "confined_space",
    "electrical",
    "excavator",
)


def _now_iso() -> str:
    return datetime.now(timezone.utc).astimezone().isoformat(timespec="seconds")


def get_top14_equip_groups() -> Set[str]:
    if taxonomy_engine is not None:
        for attr in ("TOP14_EQUIP_GROUPS", "ACTIVE_TOP14_EQUIP_GROUPS", "FINE_TAXONOMY_TOP14"):
            val = getattr(taxonomy_engine, attr, None)
            if isinstance(val, (list, tuple, set, frozenset)) and len(val) > 0:
                return {str(x) for x in val}
    return set(DEFAULT_TOP14_EQUIP_GROUPS)


def load_decoded_shard_records(data_dir: Path) -> List[Dict[str, Any]]:
    records: List[Dict[str, Any]] = []
    seen_ids: Set[str] = set()
    for fpath in sorted(glob.glob(str(data_dir / "db_*.json"))):
        with open(fpath, "r", encoding="utf-8") as f:
            shard = json.load(f)
        for rec in kosha_db._decode_shard_cases(shard):
            cid = str(rec.get("id") or "").strip()
            if not cid or cid in seen_ids:
                continue
            seen_ids.add(cid)
            records.append(rec)
    return records


def _extract_candidate_labels(rec: Dict[str, Any]) -> List[str]:
    raw = rec.get("_fine_candidates")
    if raw is None:
        raw = rec.get("candidate_fine_labels")
    if raw is None:
        return []
    out: List[str] = []
    seen: Set[str] = set()
    if isinstance(raw, (list, tuple)):
        for item in raw:
            if isinstance(item, dict):
                lbl = str(item.get("eq_sub_grp") or item.get("label") or item.get("id") or "").strip()
            else:
                lbl = str(item or "").strip()
            if lbl and lbl not in seen:
                seen.add(lbl)
                out.append(lbl)
    elif isinstance(raw, str) and raw.strip():
        out.append(raw.strip())
    return out


def _extract_unseen_terms_from_rec(rec: Dict[str, Any]) -> List[str]:
    raw = rec.get("_unseen_terms") or rec.get("unseen_terms") or []
    terms: List[str] = []
    if isinstance(raw, (list, tuple)):
        for x in raw:
            s = str(x or "").strip()
            if s:
                terms.append(s)
    elif isinstance(raw, str) and raw.strip():
        terms.append(raw.strip())
    if not terms and str(rec.get("fallback_reason") or "").strip() == "UNSEEN_TERM_CANDIDATE":
        eq = str(rec.get("equipment") or "").strip()
        if eq and eq not in ("기타", "미분류", "없음"):
            terms.append(eq)
    return terms


def _make_verbatim_snippet(rec: Dict[str, Any], limit: int = 120) -> str:
    """Verbatim unmodified prefix (up to `limit` chars) from Read-Only `overview_raw`."""
    ov = str(rec.get("overview_raw") or "")
    if not ov:
        ov = str(rec.get("title") or "")
    return ov[:limit]


def evaluate_records_defensively(
    records: List[Dict[str, Any]],
    top14_set: Optional[Set[str]] = None,
) -> Tuple[List[Dict[str, Any]], str]:
    """
    Calls `taxonomy_engine.evaluate_fine_taxonomy_for_records(records)` when available.
    Falls back cleanly to inspecting existing record fields (`mapping_tier`, `fallback_reason`,
    `_fine_candidates`) while tagging non-Top-14 equipment groups as `DEFERRED_NEXT_PHASE`.
    Returns `(evaluated_records, eval_mode)`.
    """
    active_top14 = top14_set if top14_set is not None else get_top14_equip_groups()

    if taxonomy_engine is not None and callable(getattr(taxonomy_engine, "evaluate_fine_taxonomy_for_records", None)):
        res = taxonomy_engine.evaluate_fine_taxonomy_for_records(records)
        eval_mode = "taxonomy_engine.evaluate_fine_taxonomy_for_records"
        if isinstance(res, dict) and isinstance(res.get("records_meta"), dict):
            meta_map = res["records_meta"]
            out: List[Dict[str, Any]] = []
            for r in records:
                copied = dict(r)
                cid = str(copied.get("id") or "").strip()
                meta = meta_map.get(cid)
                if isinstance(meta, dict):
                    # Preserve Read-Only verbatim fact fields; merge derived taxonomy metadata only
                    for mk, mv in meta.items():
                        if mk in ("id", "overview_raw", "hazard_factor", "high_risk_work", "occurred_date", "source_ref", "title", "source_type", "sif_meta"):
                            continue
                        copied[mk] = mv
                out.append(copied)
            return out, eval_mode
        if isinstance(res, list) and len(res) == len(records):
            out = res
        elif isinstance(res, dict) and isinstance(res.get("records"), list):
            out = res["records"]
        elif isinstance(res, tuple) and res and isinstance(res[0], list):
            out = res[0]
        else:
            # Function mutated records in-place
            out = records
        return out, eval_mode

    # Fallback mode (e.g., before Builder 1A lands evaluate_fine_taxonomy_for_records)
    has_pre_eval = any(r.get("mapping_tier") or r.get("fallback_reason") for r in records)
    eval_mode = "record_fields_fallback" if has_pre_eval else "top14_deferred_only_fallback"
    out: List[Dict[str, Any]] = []
    for r in records:
        copied = dict(r)
        eg = str(copied.get("eq_grp") or "").strip()
        mt = str(copied.get("mapping_tier") or "").strip()
        fr = str(copied.get("fallback_reason") or "").strip()
        if not mt and not fr:
            if eg and eg not in active_top14:
                copied["mapping_tier"] = "deferred_next_phase"
                copied["fallback_reason"] = DEFERRED_REASON_CODE
            else:
                # Without Builder 1A's fine evaluator, do not fabricate false ambiguity alerts.
                copied["mapping_tier"] = "pending_engine_eval"
                copied["fallback_reason"] = ""
        out.append(copied)
    return out, eval_mode


def _normalize_existing_queue(existing: Optional[Dict[str, Any]]) -> Tuple[Dict[str, Dict[str, Any]], int]:
    """Indexes existing queue items by `case_id` and returns `(by_id, prev_resolved_total)`."""
    by_id: Dict[str, Dict[str, Any]] = {}
    if not existing or not isinstance(existing, dict):
        return by_id, 0
    for item in existing.get("items") or []:
        if not isinstance(item, dict):
            continue
        cid = str(item.get("case_id") or "").strip()
        if not cid:
            continue
        status = str(item.get("resolution_status") or "pending").strip()
        if status not in VALID_RESOLUTION_STATUSES:
            status = "pending"
        try:
            seen_cnt = max(1, int(item.get("seen_count") or 1))
        except (TypeError, ValueError):
            seen_cnt = 1
        norm = dict(item)
        norm["case_id"] = cid
        norm["resolution_status"] = status
        norm["seen_count"] = seen_cnt
        # Deduplicate defensively: keep earliest first_seen_at & highest seen_count
        if cid in by_id:
            prev = by_id[cid]
            if prev.get("first_seen_at") and (not norm.get("first_seen_at") or prev["first_seen_at"] < norm["first_seen_at"]):
                norm["first_seen_at"] = prev["first_seen_at"]
            norm["seen_count"] = max(prev["seen_count"], norm["seen_count"])
            if prev["resolution_status"] != "pending" and norm["resolution_status"] == "pending":
                norm["resolution_status"] = prev["resolution_status"]
        by_id[cid] = norm
    try:
        prev_resolved = max(0, int(existing.get("resolved_count") or 0))
    except (TypeError, ValueError):
        prev_resolved = 0
    return by_id, prev_resolved


def build_and_merge_queue(
    evaluated_records: Sequence[Dict[str, Any]],
    existing_queue: Optional[Dict[str, Any]] = None,
    top14_set: Optional[Set[str]] = None,
    now_iso: Optional[str] = None,
    eval_mode: str = "",
) -> Dict[str, Any]:
    """
    Builds the current ambiguity queue from evaluated records and cumulatively merges it
    with `existing_queue` by `case_id`.
    """
    ts = now_iso or _now_iso()
    active_top14 = top14_set if top14_set is not None else get_top14_equip_groups()
    prev_by_id, prev_resolved_total = _normalize_existing_queue(existing_queue)

    active_top14_total = 0
    active_top14_queued = 0
    deferred_next_phase_count = 0
    fine_resolved_ids: Set[str] = set()
    by_reason: Counter = Counter()
    unseen_terms_counter: Counter = Counter()
    competing_pairs_counter: Counter = Counter()
    new_items_by_id: Dict[str, Dict[str, Any]] = {}

    for rec in evaluated_records:
        cid = str(rec.get("id") or "").strip()
        if not cid:
            continue
        eg = str(rec.get("eq_grp") or "").strip()
        mt = str(rec.get("mapping_tier") or "").strip()
        fr = str(rec.get("fallback_reason") or "").strip()
        is_top14 = eg in active_top14

        if is_top14:
            active_top14_total += 1

        # Determine queue eligibility
        is_deferred_phase = (fr == DEFERRED_REASON_CODE) or (mt == "deferred_next_phase") or (bool(eg) and not is_top14)
        is_active_ambig = (
            is_top14
            and (
                fr in ACTIVE_AMBIGUOUS_REASON_SET
                or mt in ("ambiguous_deferred", "ambiguous")
            )
        )

        if mt in ("fine", "fine_matched", "fine_resolved") and not is_active_ambig and not is_deferred_phase:
            fine_resolved_ids.add(cid)
            continue

        if not is_active_ambig and not is_deferred_phase:
            continue

        reason_code = DEFERRED_REASON_CODE if is_deferred_phase else (fr if fr in ACTIVE_AMBIGUOUS_REASON_SET else "AMBIGUOUS_MULTI_EQUIP")
        if is_deferred_phase:
            deferred_next_phase_count += 1
        else:
            active_top14_queued += 1

        by_reason[reason_code] += 1
        candidates = _extract_candidate_labels(rec)
        if not is_deferred_phase:
            if len(candidates) >= 2:
                pair_key = " vs ".join(sorted(candidates[:2]))
                competing_pairs_counter[pair_key] += 1
            for term in _extract_unseen_terms_from_rec(rec):
                unseen_terms_counter[term] += 1

        parent_keys = {
            "work_type": str(rec.get("work_type") or ""),
            "sub_process": str(rec.get("sub_process") or ""),
            "eq_grp": eg,
            "rf_cat": str(rec.get("rf_cat") or ""),
            "legal_grp": str(rec.get("legal_grp") or rec.get("work_type") or ""),
        }

        prev = prev_by_id.get(cid)
        if prev is not None:
            first_seen_at = str(prev.get("first_seen_at") or ts)
            seen_count = int(prev.get("seen_count") or 1) + 1
            resolution_status = str(prev.get("resolution_status") or "pending")
            if resolution_status not in VALID_RESOLUTION_STATUSES:
                resolution_status = "pending"
        else:
            first_seen_at = ts
            seen_count = 1
            resolution_status = "pending"

        new_items_by_id[cid] = {
            "case_id": cid,
            "source_type": str(rec.get("source_type") or ""),
            "industry": str(rec.get("industry") or ""),
            "parent_keys": parent_keys,
            "candidate_fine_labels": candidates,
            "reason_code": reason_code,
            "raw_snippet": _make_verbatim_snippet(rec, limit=120),
            "first_seen_at": first_seen_at,
            "seen_count": seen_count,
            "resolution_status": resolution_status,
        }

    # Count items that were previously queued (pending) and are now resolved as `fine`
    resolved_since_prev = 0
    for prev_cid, prev_item in prev_by_id.items():
        if prev_cid not in new_items_by_id and prev_cid in fine_resolved_ids:
            if prev_item.get("resolution_status") == "pending":
                resolved_since_prev += 1

    # Preserve cumulative resolved total
    explicit_resolved_in_items = sum(
        1 for it in new_items_by_id.values() if it["resolution_status"] in ("rule_added", "wont_split")
    )
    resolved_count = max(prev_resolved_total + resolved_since_prev, explicit_resolved_in_items)

    # Sort items deterministically: active Top 14 ambiguous first (highest seen_count), then deferred
    ordered_items = sorted(
        new_items_by_id.values(),
        key=lambda x: (
            1 if x["reason_code"] == DEFERRED_REASON_CODE else 0,
            x["reason_code"],
            -x["seen_count"],
            x["case_id"],
        ),
    )

    active_pct = round((active_top14_queued / active_top14_total) * 100.0, 2) if active_top14_total > 0 else 0.0

    top_unseen_terms = [
        {"term": term, "count": cnt}
        for term, cnt in unseen_terms_counter.most_common(20)
    ]
    top_competing_pairs = [
        {"pair": pair, "count": cnt}
        for pair, cnt in competing_pairs_counter.most_common(20)
    ]

    result: Dict[str, Any] = {
        "schema_version": SCHEMA_VERSION,
        "updated_at": ts,
        "eval_mode": eval_mode,
        "total_queued": len(ordered_items),
        "active_top14_total": active_top14_total,
        "active_top14_queued": active_top14_queued,
        "active_top14_ambiguity_pct": active_pct,
        "deferred_next_phase_count": deferred_next_phase_count,
        "resolved_count": resolved_count,
        "resolved_since_prev": resolved_since_prev,
        "by_reason_code": dict(sorted(by_reason.items())),
        "top_unseen_terms": top_unseen_terms,
        "top_competing_pairs": top_competing_pairs,
        "items": ordered_items,
    }
    return result


def render_summary_markdown(queue: Dict[str, Any]) -> str:
    lines = [
        "# 세분화(Fine Taxonomy) 모호 데이터 검토 큐 요약",
        "",
        f"- **갱신 시각:** `{queue.get('updated_at', '')}`",
        f"- **스키마 버전:** `{queue.get('schema_version', SCHEMA_VERSION)}`",
        f"- **평가 모드:** `{queue.get('eval_mode', 'unknown')}`",
        f"- **전체 큐 적재 건수:** **{queue.get('total_queued', 0):,}건** (활성 Top 14 모호={queue.get('active_top14_queued', 0):,}건 · 다음 단계 보류 `DEFERRED_NEXT_PHASE`={queue.get('deferred_next_phase_count', 0):,}건)",
        f"- **활성 Top 14 모호율:** **{queue.get('active_top14_ambiguity_pct', 0.0):.2f}%** ({queue.get('active_top14_queued', 0):,} / {queue.get('active_top14_total', 0):,}건 — `DEFERRED_NEXT_PHASE` 제외)",
        f"- **누적 해소 건수:** {queue.get('resolved_count', 0):,}건 (직전 실행 대비 신규 해소: {queue.get('resolved_since_prev', 0):,}건)",
        "",
        "## 사유 코드별 분포",
        "",
        "| `reason_code` | 건수 | 임계치 산정 포함 |",
        "|---|---:|---|",
    ]
    by_reason = queue.get("by_reason_code") or {}
    if by_reason:
        for rc, cnt in sorted(by_reason.items(), key=lambda kv: (-kv[1], kv[0])):
            included = "제외 (Round 2 A3)" if rc == DEFERRED_REASON_CODE else "포함"
            lines.append(f"| `{rc}` | {cnt:,}건 | {included} |")
    else:
        lines.append("| (없음) | 0건 | - |")

    lines.extend(["", "## 상위 경합 쌍 (Top 10)", ""])
    pairs = list((queue.get("top_competing_pairs") or [])[:10])
    if pairs:
        for idx, p in enumerate(pairs, 1):
            lines.append(f"{idx}. `{p['pair']}` — {p['count']:,}건")
    else:
        lines.append("- 탐지된 경합 쌍 없음.")

    lines.extend(["", "## 상위 미등록 용어 후보 (Top 10)", ""])
    terms = list((queue.get("top_unseen_terms") or [])[:10])
    if terms:
        for idx, t in enumerate(terms, 1):
            lines.append(f"{idx}. `{t['term']}` — {t['count']:,}건")
    else:
        lines.append("- 탐지된 미등록 용어 후보 없음.")

    lines.extend([
        "",
        "---",
        "_이 문서는 `scripts/build_ambiguity_queue.py`가 생성한 분석/CI 전용 리포트이며 프론트엔드(`src/`)에서 직접 로드하지 않습니다._",
    ])
    return "\n".join(lines) + "\n"


def _atomic_write_text(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_path = tempfile.mkstemp(dir=str(path.parent), suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            f.write(text)
        os.replace(tmp_path, str(path))
    except Exception:
        if os.path.exists(tmp_path):
            os.unlink(tmp_path)
        raise


def run_test_merge() -> int:
    """In-memory unit verification for deduplication, cumulative merge, status preservation, and resolution tracking."""
    top14 = {"ladder", "awp", "roof_skylight"}
    prev_queue = {
        "schema_version": SCHEMA_VERSION,
        "updated_at": "2026-12-01T00:00:00+00:00",
        "resolved_count": 2,
        "items": [
            {
                "case_id": "C-AMB-1",
                "source_type": "SIF",
                "industry": "건설현장",
                "parent_keys": {"work_type": "이동식 비계·사다리 작업", "sub_process": "", "eq_grp": "ladder", "rf_cat": "RF_FALL", "legal_grp": ""},
                "candidate_fine_labels": ["ladder:A형", "ladder:일자형"],
                "reason_code": "AMBIGUOUS_MULTI_EQUIP",
                "raw_snippet": "사다리 작업 중 추락",
                "first_seen_at": "2026-11-15T00:00:00+00:00",
                "seen_count": 3,
                "resolution_status": "wont_split",
            },
            {
                "case_id": "C-RESOLVED-1",
                "source_type": "SIF",
                "industry": "건설현장",
                "parent_keys": {"work_type": "고소작업대·설비 보수", "sub_process": "", "eq_grp": "awp", "rf_cat": "RF_CAUGHT", "legal_grp": ""},
                "candidate_fine_labels": ["awp:시저형", "awp:붐형"],
                "reason_code": "AMBIGUOUS_MULTI_PROCESS",
                "raw_snippet": "고소작업대 상승 중 협착",
                "first_seen_at": "2026-11-20T00:00:00+00:00",
                "seen_count": 1,
                "resolution_status": "pending",
            },
            # Intentional duplicate in previous queue to test deduplication
            {
                "case_id": "C-AMB-1",
                "source_type": "SIF",
                "industry": "건설현장",
                "parent_keys": {"work_type": "이동식 비계·사다리 작업", "sub_process": "", "eq_grp": "ladder", "rf_cat": "RF_FALL", "legal_grp": ""},
                "candidate_fine_labels": ["ladder:A형", "ladder:일자형"],
                "reason_code": "AMBIGUOUS_MULTI_EQUIP",
                "raw_snippet": "사다리 작업 중 추락",
                "first_seen_at": "2026-11-18T00:00:00+00:00",
                "seen_count": 2,
                "resolution_status": "pending",
            },
        ],
    }

    long_overview = "가나다라마바사아자차카타파하 " * 15  # > 120 chars to verify verbatim truncation only
    current_records = [
        {
            "id": "C-AMB-1",
            "source_type": "SIF",
            "industry": "건설현장",
            "work_type": "이동식 비계·사다리 작업",
            "sub_process": "사다리 설치",
            "eq_grp": "ladder",
            "rf_cat": "RF_FALL",
            "legal_grp": "이동식 비계·사다리 작업",
            "mapping_tier": "ambiguous_deferred",
            "fallback_reason": "AMBIGUOUS_MULTI_EQUIP",
            "_fine_candidates": ["ladder:A형", "ladder:일자형"],
            "overview_raw": long_overview,
        },
        {
            "id": "C-RESOLVED-1",
            "source_type": "SIF",
            "industry": "건설현장",
            "work_type": "고소작업대·설비 보수",
            "eq_grp": "awp",
            "mapping_tier": "fine",
            "fallback_reason": "",
            "overview_raw": "시저형 고소작업대 상승 중 끼임",
        },
        {
            "id": "C-UNSEEN-1",
            "source_type": "CASE",
            "industry": "건설현장",
            "work_type": "철골·지붕 고소 작업",
            "eq_grp": "roof_skylight",
            "equipment": "특수신소재돔패널",
            "mapping_tier": "ambiguous_deferred",
            "fallback_reason": "UNSEEN_TERM_CANDIDATE",
            "overview_raw": "특수신소재돔패널 파손으로 추락",
        },
        {
            "id": "C-DEFERRED-1",
            "source_type": "CASE",
            "industry": "서비스업",
            "work_type": "주방·조리실 화상/절단 작업",
            "eq_grp": "kitchen_food",
            "mapping_tier": "deferred_next_phase",
            "fallback_reason": DEFERRED_REASON_CODE,
            "overview_raw": "튀김기 기름 화상",
        },
    ]

    merged = build_and_merge_queue(
        evaluated_records=current_records,
        existing_queue=prev_queue,
        top14_set=top14,
        now_iso="2026-12-25T12:00:00+00:00",
        eval_mode="test-merge",
    )
    md = render_summary_markdown(merged)

    items_by_id = {it["case_id"]: it for it in merged["items"]}
    checks = {
        "no_duplicates": len(merged["items"]) == len(items_by_id) == 3,
        "first_seen_preserved": items_by_id["C-AMB-1"]["first_seen_at"] == "2026-11-15T00:00:00+00:00",
        "seen_count_incremented": items_by_id["C-AMB-1"]["seen_count"] == 4,
        "resolution_status_preserved": items_by_id["C-AMB-1"]["resolution_status"] == "wont_split",
        "verbatim_snippet_120": items_by_id["C-AMB-1"]["raw_snippet"] == long_overview[:120],
        "resolved_since_prev": merged["resolved_since_prev"] == 1,
        "resolved_count_cumulative": merged["resolved_count"] == 3,
        "deferred_excluded_from_active_pct": (
            merged["active_top14_total"] == 3
            and merged["active_top14_queued"] == 2
            and merged["deferred_next_phase_count"] == 1
            and merged["active_top14_ambiguity_pct"] == 66.67
        ),
        "unseen_terms_captured": any(t["term"] == "특수신소재돔패널" for t in merged["top_unseen_terms"]),
        "competing_pairs_captured": any(p["pair"] == "ladder:A형 vs ladder:일자형" for p in merged["top_competing_pairs"]),
        "markdown_ok": "DEFERRED_NEXT_PHASE" in md and "특수신소재돔패널" in md and "ladder:A형 vs ladder:일자형" in md,
    }
    failed = [k for k, v in checks.items() if not v]
    if failed:
        print(f"[TEST-MERGE FAIL] failed={failed} merged_summary={{total:{merged['total_queued']}, resolved_since_prev:{merged['resolved_since_prev']}, active_pct:{merged['active_top14_ambiguity_pct']}}}", file=sys.stderr)
        return 1

    print(
        f"[TEST-MERGE PASS] total_queued={merged['total_queued']} | active_top14={merged['active_top14_queued']}/{merged['active_top14_total']} "
        f"({merged['active_top14_ambiguity_pct']:.2f}%) | deferred={merged['deferred_next_phase_count']} | "
        f"resolved_since_prev={merged['resolved_since_prev']} | resolved_total={merged['resolved_count']} | checks={len(checks)}/{len(checks)}"
    )
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(
        description="세분화(Fine Taxonomy) 모호 데이터 축적·누적 병합기"
    )
    parser.add_argument("--repo-root", default=str(DEFAULT_REPO_ROOT), help="저장소 루트 경로")
    parser.add_argument("--out-json", default="", help="출력 JSON 경로 (기본: public/data/kosha_ref/taxonomy_review_queue.json)")
    parser.add_argument("--out-md", default="", help="출력 Markdown 요약 경로 (기본: reports/taxonomy_ambiguity_summary.md)")
    parser.add_argument("--dry-run", action="store_true", help="파일을 쓰지 않고 집계 결과만 출력합니다.")
    parser.add_argument("--test-merge", action="store_true", help="가상 누적·해소·중복방지 단위 검증을 수행합니다.")
    args = parser.parse_args()

    if args.test_merge:
        return run_test_merge()

    repo_root = Path(args.repo_root)
    data_dir = repo_root / "public" / "data"
    out_json = Path(args.out_json) if args.out_json else (repo_root / DEFAULT_OUT_JSON_REL)
    out_md = Path(args.out_md) if args.out_md else (repo_root / DEFAULT_OUT_MD_REL)

    records = load_decoded_shard_records(data_dir)
    top14_set = get_top14_equip_groups()
    evaluated, eval_mode = evaluate_records_defensively(records, top14_set=top14_set)

    existing_queue: Optional[Dict[str, Any]] = None
    if out_json.exists():
        with out_json.open("r", encoding="utf-8") as f:
            existing_queue = json.load(f)

    merged = build_and_merge_queue(
        evaluated_records=evaluated,
        existing_queue=existing_queue,
        top14_set=top14_set,
        eval_mode=eval_mode,
    )
    md = render_summary_markdown(merged)

    print(
        f"[AMBIGUITY QUEUE] mode={eval_mode} | records={len(records):,} | "
        f"total_queued={merged['total_queued']:,} | "
        f"active_top14={merged['active_top14_queued']:,}/{merged['active_top14_total']:,} "
        f"({merged['active_top14_ambiguity_pct']:.2f}%) | "
        f"deferred_next_phase={merged['deferred_next_phase_count']:,} | "
        f"resolved_since_prev={merged['resolved_since_prev']:,} | "
        f"dry_run={args.dry_run}"
    )

    if args.dry_run:
        return 0

    _atomic_write_text(out_json, json.dumps(merged, ensure_ascii=False, indent=2) + "\n")
    _atomic_write_text(out_md, md)
    print(f"[AMBIGUITY QUEUE WRITTEN] json={out_json} | md={out_md}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
