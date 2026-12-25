#!/usr/bin/env python3
"""
Weekly Auto-Learning Feedback Report Generator (scripts/ci_feedback_report.py)

Aggregates signals from:
  1. `public/data/kosha_ref/learned_taxonomy.json`
     - `unmapped_official_machinery_names` / `unmapped_official_machinery_details`
     - `api_alignment_audit` (`raw_api_text_hygiene_observed`, conflicts)
     - `legal_media_audit` (missing groups, invalid URLs)
  2. Optional `--coherence-json` (output of `scripts/audit_coherence.py --report-json`)
  3. Optional `--drift-json` (output of `scripts/audit_moleg_drift.py --report-json`)
  4. Optional `--review-queue-json` (auto-loads `public/data/kosha_ref/taxonomy_review_queue.json` if present)

Outputs:
  - `--out-json`: structured report JSON (`triggered`, `reasons`, `metrics`, ...)
  - `--out-md`: concise Korean Markdown suitable for GitHub Issue & Draft PR bodies
  - `--github-output`: appends `triggered=true|false`, `reason_count=<n>`, `summary=<1-line>`
  - `--test-threshold`: validates trigger logic in-memory with synthetic threshold breaches

Security:
  - Zero-External-API (local files only).
  - Never prints, inspects, or writes environment variables, API keys, or tokens.
  - Never modifies `public/data/*` or `src/*`.
"""

import argparse
import json
import os
import sys
import time
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

SCRIPT_DIR = Path(__file__).resolve().parent
DEFAULT_REPO_ROOT = SCRIPT_DIR.parent
DEFAULT_TAXONOMY_REL = Path("public") / "data" / "kosha_ref" / "learned_taxonomy.json"
DEFAULT_REVIEW_QUEUE_REL = Path("public") / "data" / "kosha_ref" / "taxonomy_review_queue.json"
DEFERRED_REASON_CODE = "DEFERRED_NEXT_PHASE"


def _load_json_if_exists(path_str: Optional[str]) -> Optional[Dict[str, Any]]:
    if not path_str:
        return None
    p = Path(path_str)
    if not p.exists():
        return None
    with p.open("r", encoding="utf-8") as f:
        data = json.load(f)
    return data if isinstance(data, dict) else None


def _extract_unmapped_machinery(tax: Dict[str, Any]) -> Tuple[int, List[Dict[str, Any]]]:
    details = tax.get("unmapped_official_machinery_details")
    detail_list = details if isinstance(details, list) else []

    raw_names = tax.get("unmapped_official_machinery_names")
    if isinstance(raw_names, list):
        count = len(raw_names)
    elif isinstance(raw_names, int):
        count = raw_names
    else:
        lc = tax.get("learned_counts")
        lc_val = lc.get("unmapped_official_machinery_names") if isinstance(lc, dict) else None
        if isinstance(lc_val, int):
            count = lc_val
        elif isinstance(lc_val, list):
            count = len(lc_val)
        else:
            count = len(detail_list)

    return count, detail_list


def evaluate_feedback(
    taxonomy_data: Dict[str, Any],
    coherence_data: Optional[Dict[str, Any]] = None,
    drift_data: Optional[Dict[str, Any]] = None,
    review_queue_data: Optional[Dict[str, Any]] = None,
    max_unmapped: int = 40,
    max_hygiene_drift: int = 250,
    min_coherence_avg: float = 85.0,
    max_coherence_warn: int = 20,
    max_moleg_drift: int = 0,
    max_active_ambiguity_pct: float = 20.0,
    max_unseen_terms: int = 15,
) -> Dict[str, Any]:
    reasons: List[Dict[str, Any]] = []

    def add_reason(code: str, severity: str, message: str, actual: Any, threshold: Any) -> None:
        reasons.append({
            "code": code,
            "severity": severity,
            "message": message,
            "actual": actual,
            "threshold": threshold,
        })

    # 1. Learned taxonomy: unmapped machinery
    unmapped_count, unmapped_details = _extract_unmapped_machinery(taxonomy_data)
    if unmapped_count > max_unmapped:
        add_reason(
            "UNMAPPED_MACHINERY_EXCEEDED",
            "WARN",
            f"미매핑 공단 공식 기계·설비 용어 {unmapped_count}건이 임계치({max_unmapped}건)를 초과했습니다.",
            unmapped_count,
            max_unmapped,
        )

    # 2. API alignment & raw text hygiene drift
    align = taxonomy_data.get("api_alignment_audit") or {}
    hygiene_map_raw = align.get("raw_api_text_hygiene_observed") or {}
    hygiene_map: Dict[str, int] = {}
    if isinstance(hygiene_map_raw, dict):
        for k, v in hygiene_map_raw.items():
            try:
                hygiene_map[str(k)] = int(v)
            except (TypeError, ValueError):
                continue
    hygiene_total = sum(hygiene_map.values())
    if hygiene_total > max_hygiene_drift:
        add_reason(
            "RAW_HYGIENE_DRIFT_EXCEEDED",
            "WARN",
            f"원본 API 텍스트 노이즈 관찰치 합계 {hygiene_total}건이 임계치({max_hygiene_drift}건)를 초과했습니다.",
            hygiene_total,
            max_hygiene_drift,
        )

    equip_conflicts = int(align.get("api_equip_conflicts_count") or 0)
    hz_lg_conflicts = int(align.get("api_hazard_legal_conflicts_count") or 0)
    dangling_lg = int(align.get("dangling_legal_group_count") or 0)
    boundary_alerts = int(align.get("industry_boundary_alerts_count") or 0)
    if equip_conflicts > 0:
        add_reason(
            "API_EQUIP_CONFLICT",
            "CRITICAL",
            f"API 설비 매핑 충돌 {equip_conflicts}건 감지",
            equip_conflicts,
            0,
        )
    if hz_lg_conflicts > 0:
        add_reason(
            "API_HAZARD_LEGAL_CONFLICT",
            "CRITICAL",
            f"API 재해유형↔법령그룹 충돌 {hz_lg_conflicts}건 감지",
            hz_lg_conflicts,
            0,
        )
    if dangling_lg > 0:
        add_reason(
            "DANGLING_LEGAL_GROUP",
            "CRITICAL",
            f"참조 불가(dangling) 법령그룹 {dangling_lg}건 감지",
            dangling_lg,
            0,
        )

    # 3. Legal & media completeness
    lma = taxonomy_data.get("legal_media_audit") or {}
    missing_laws = list(lma.get("missing_law_groups") or [])
    missing_guides = list(lma.get("missing_guide_groups") or [])
    missing_qr = list(lma.get("missing_qr_groups") or [])
    missing_i18n = list(lma.get("missing_i18n_groups") or [])
    invalid_legal = int(lma.get("invalid_url_or_empty_law_count") or 0)
    if missing_laws or missing_guides or missing_qr or missing_i18n or invalid_legal > 0:
        add_reason(
            "LEGAL_MEDIA_GAP",
            "CRITICAL",
            (
                f"법령·미디어 누락/오류 감지 (법령누락={len(missing_laws)}, "
                f"지침누락={len(missing_guides)}, QR누락={len(missing_qr)}, "
                f"다국어누락={len(missing_i18n)}, URL/조문오류={invalid_legal})"
            ),
            len(missing_laws) + len(missing_guides) + len(missing_qr) + len(missing_i18n) + invalid_legal,
            0,
        )

    # 4. Optional coherence audit report
    coherence_metrics: Optional[Dict[str, Any]] = None
    if coherence_data is not None:
        ss = coherence_data.get("score_summary") or {}
        c_avg = float(ss.get("avg") or 0.0)
        c_warn = int(ss.get("warn_count") or 0)
        c_hard = int(coherence_data.get("hard_conflicts") or 0)
        c_total = int(coherence_data.get("total_records") or 0)
        coherence_metrics = {
            "total_records": c_total,
            "avg": c_avg,
            "median": float(ss.get("median") or 0.0),
            "p10": float(ss.get("p10") or 0.0),
            "warn_count": c_warn,
            "hard_conflicts": c_hard,
            "lowest_buckets_top5": list((coherence_data.get("lowest_buckets_top10") or [])[:5]),
        }
        if c_hard > 0:
            add_reason(
                "COHERENCE_HARD_CONFLICT",
                "CRITICAL",
                f"1면↔2면 Coherence Hard Conflict {c_hard}건 감지",
                c_hard,
                0,
            )
        if c_avg < min_coherence_avg:
            add_reason(
                "COHERENCE_AVG_LOW",
                "WARN",
                f"Coherence 평균 점수 {c_avg:.2f}점이 목표 하한({min_coherence_avg:.2f}점) 미만입니다.",
                c_avg,
                min_coherence_avg,
            )
        if c_warn > max_coherence_warn:
            add_reason(
                "COHERENCE_WARN_EXCEEDED",
                "WARN",
                f"Coherence 경고 건수 {c_warn}건이 임계치({max_coherence_warn}건)를 초과했습니다.",
                c_warn,
                max_coherence_warn,
            )

    # 5. Optional MOLEG statutory drift report
    drift_metrics: Optional[Dict[str, Any]] = None
    if drift_data is not None:
        d_count = int(drift_data.get("drift_count") or 0)
        d_scanned = int(drift_data.get("scanned_entries") or 0)
        d_mode = str(drift_data.get("mode") or "unknown")
        live_diffs = list(drift_data.get("live_law_diffs") or [])
        drift_metrics = {
            "mode": d_mode,
            "scanned_entries": d_scanned,
            "drift_count": d_count,
            "live_law_diffs_count": len(live_diffs),
            "live_law_diffs": live_diffs[:10],
            "sample_findings": list((drift_data.get("findings") or [])[:10]),
        }
        if d_count > max_moleg_drift:
            add_reason(
                "MOLEG_DRIFT_DETECTED",
                "CRITICAL",
                f"MOLEG 규정 드리프트(상충) {d_count}건이 허용치({max_moleg_drift}건)를 초과했습니다.",
                d_count,
                max_moleg_drift,
            )

    # 6. Optional fine-taxonomy ambiguity review queue (Round 2 A3: exclude DEFERRED_NEXT_PHASE)
    review_queue_metrics: Optional[Dict[str, Any]] = None
    if review_queue_data is not None:
        by_reason_raw = review_queue_data.get("by_reason_code") or {}
        by_reason: Dict[str, int] = {}
        if isinstance(by_reason_raw, dict):
            for k, v in by_reason_raw.items():
                try:
                    by_reason[str(k)] = int(v)
                except (TypeError, ValueError):
                    continue
        deferred_cnt = int(
            review_queue_data.get("deferred_next_phase_count")
            if review_queue_data.get("deferred_next_phase_count") is not None
            else by_reason.get(DEFERRED_REASON_CODE, 0)
        )
        rq_items = review_queue_data.get("items")
        if isinstance(rq_items, list) and rq_items:
            active_queued = sum(
                1 for it in rq_items
                if isinstance(it, dict) and str(it.get("reason_code") or "") != DEFERRED_REASON_CODE
            )
            unseen_cnt = sum(
                1 for it in rq_items
                if isinstance(it, dict) and str(it.get("reason_code") or "") == "UNSEEN_TERM_CANDIDATE"
            )
        else:
            active_queued = int(
                review_queue_data.get("active_top14_queued")
                if review_queue_data.get("active_top14_queued") is not None
                else sum(v for k, v in by_reason.items() if k != DEFERRED_REASON_CODE)
            )
            unseen_cnt = int(by_reason.get("UNSEEN_TERM_CANDIDATE") or 0)
        active_total = int(review_queue_data.get("active_top14_total") or 0)
        if active_total > 0:
            active_pct = round((active_queued / active_total) * 100.0, 2)
        else:
            active_pct = float(review_queue_data.get("active_top14_ambiguity_pct") or 0.0)

        top_pairs = list((review_queue_data.get("top_competing_pairs") or [])[:10])
        top_terms = list((review_queue_data.get("top_unseen_terms") or [])[:10])
        review_queue_metrics = {
            "total_queued": int(review_queue_data.get("total_queued") or (active_queued + deferred_cnt)),
            "active_top14_total": active_total,
            "active_top14_queued": active_queued,
            "active_top14_ambiguity_pct": active_pct,
            "deferred_next_phase_count": deferred_cnt,
            "unseen_term_candidate_count": unseen_cnt,
            "resolved_count": int(review_queue_data.get("resolved_count") or 0),
            "resolved_since_prev": int(review_queue_data.get("resolved_since_prev") or 0),
            "by_reason_code": by_reason,
            "top_competing_pairs": top_pairs,
            "top_unseen_terms": top_terms,
        }
        if active_pct > max_active_ambiguity_pct:
            add_reason(
                "AMBIGUITY_PCT_EXCEEDED",
                "WARN",
                f"활성 Top 14 모호율 {active_pct:.2f}%가 임계치({max_active_ambiguity_pct:.1f}%)를 초과했습니다. (DEFERRED_NEXT_PHASE {deferred_cnt:,}건 제외)",
                active_pct,
                max_active_ambiguity_pct,
            )
        if unseen_cnt > max_unseen_terms:
            add_reason(
                "UNSEEN_TERMS_EXCEEDED",
                "WARN",
                f"미등록 용어 후보(UNSEEN_TERM_CANDIDATE) {unseen_cnt}건이 임계치({max_unseen_terms}건)를 초과했습니다.",
                unseen_cnt,
                max_unseen_terms,
            )

    triggered = len(reasons) > 0
    if triggered:
        short_codes = ", ".join(r["code"] for r in reasons[:4])
        extra = f" 외 {len(reasons) - 4}건" if len(reasons) > 4 else ""
        summary = f"피드백 트리거({len(reasons)}건): {short_codes}{extra}"
    else:
        c_part = f", coherence={coherence_metrics['avg']:.2f}" if coherence_metrics else ""
        d_part = f", drift={drift_metrics['drift_count']}" if drift_metrics else ""
        q_part = (
            f", ambig={review_queue_metrics['active_top14_ambiguity_pct']:.2f}%"
            if review_queue_metrics
            else ""
        )
        summary = f"정상(트리거 0건): unmapped={unmapped_count}/{max_unmapped}, hygiene={hygiene_total}/{max_hygiene_drift}{c_part}{d_part}{q_part}"

    # Remove any accidental newline characters for GITHUB_OUTPUT safety
    summary_one_line = " ".join(summary.splitlines()).strip()

    return {
        "generated_at": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
        "taxonomy_version": str(taxonomy_data.get("version") or ""),
        "taxonomy_generated_at": str(taxonomy_data.get("generated_at") or ""),
        "triggered": triggered,
        "reason_count": len(reasons),
        "summary": summary_one_line,
        "thresholds": {
            "max_unmapped": max_unmapped,
            "max_hygiene_drift": max_hygiene_drift,
            "min_coherence_avg": min_coherence_avg,
            "max_coherence_warn": max_coherence_warn,
            "max_moleg_drift": max_moleg_drift,
            "max_active_ambiguity_pct": max_active_ambiguity_pct,
            "max_unseen_terms": max_unseen_terms,
        },
        "reasons": reasons,
        "metrics": {
            "unmapped_official_machinery_count": unmapped_count,
            "unmapped_samples": [
                {
                    "name": str(d.get("name") or ""),
                    "reason_code": str(d.get("reason_code") or ""),
                    "d1": str(d.get("d1") or ""),
                }
                for d in unmapped_details[:10]
                if isinstance(d, dict)
            ],
            "api_alignment": {
                "total_records_audited": int(align.get("total_records_audited") or 0),
                "raw_api_text_hygiene_observed": hygiene_map,
                "raw_api_text_hygiene_total": hygiene_total,
                "api_equip_conflicts_count": equip_conflicts,
                "api_hazard_legal_conflicts_count": hz_lg_conflicts,
                "dangling_legal_group_count": dangling_lg,
                "industry_boundary_alerts_count": boundary_alerts,
            },
            "legal_media": {
                "legal_group_count": int(lma.get("legal_group_count") or 0),
                "law_article_count": int(lma.get("law_article_count") or 0),
                "kosha_guide_count": int(lma.get("kosha_guide_count") or 0),
                "i18n_group_count": int(lma.get("i18n_group_count") or 0),
                "i18n_media_total": int(lma.get("i18n_media_total") or 0),
                "missing_law_groups": missing_laws,
                "missing_guide_groups": missing_guides,
                "missing_qr_groups": missing_qr,
                "missing_i18n_groups": missing_i18n,
                "invalid_url_or_empty_law_count": invalid_legal,
            },
            "coherence": coherence_metrics,
            "moleg_drift": drift_metrics,
            "review_queue": review_queue_metrics,
        },
    }


def render_markdown(report: Dict[str, Any]) -> str:
    th = report["thresholds"]
    m = report["metrics"]
    aa = m["api_alignment"]
    lm = m["legal_media"]
    coh = m["coherence"]
    dr = m["moleg_drift"]
    rq = m.get("review_queue")

    status_badge = "⚠️ 임계치 초과 (검토 필요)" if report["triggered"] else "✅ 정상 (임계치 이내)"
    lines = [
        "# [주간 자동학습 피드백] 미매핑 용어·텍스트 드리프트·규정 정합성 리포트",
        "",
        f"- **상태:** {status_badge}",
        f"- **생성 시각:** `{report['generated_at']}`",
        f"- **한 줄 요약:** {report['summary']}",
        "",
        "## 핵심 지표 현황",
        "",
        "| 항목 | 현재값 | 임계치 | 판정 |",
        "|---|---:|---:|---|",
        f"| 미매핑 공식 기계·설비 용어 | {m['unmapped_official_machinery_count']}건 | `<= {th['max_unmapped']}` | {'초과' if m['unmapped_official_machinery_count'] > th['max_unmapped'] else '정상'} |",
        f"| 원본 API 텍스트 노이즈 합계 | {aa['raw_api_text_hygiene_total']}건 | `<= {th['max_hygiene_drift']}` | {'초과' if aa['raw_api_text_hygiene_total'] > th['max_hygiene_drift'] else '정상'} |",
        f"| API 충돌 (설비/재해·법령/dangling) | {aa['api_equip_conflicts_count']}/{aa['api_hazard_legal_conflicts_count']}/{aa['dangling_legal_group_count']}건 | `0/0/0` | {'초과' if (aa['api_equip_conflicts_count'] or aa['api_hazard_legal_conflicts_count'] or aa['dangling_legal_group_count']) else '정상'} |",
        f"| 법령·미디어 자산 (그룹/조문/지침/다국어) | {lm['legal_group_count']}/{lm['law_article_count']}/{lm['kosha_guide_count']}/{lm['i18n_group_count']} | 누락 `0` | {'누락/오류' if (lm['missing_law_groups'] or lm['missing_guide_groups'] or lm['missing_qr_groups'] or lm['missing_i18n_groups'] or lm['invalid_url_or_empty_law_count']) else '정상'} |",
    ]
    if coh is not None:
        coh_bad = coh["hard_conflicts"] > 0 or coh["avg"] < th["min_coherence_avg"] or coh["warn_count"] > th["max_coherence_warn"]
        lines.append(
            f"| Coherence 점수 (평균 / 경고 / Hard) | {coh['avg']:.2f}점 / {coh['warn_count']}건 / {coh['hard_conflicts']}건 | `>= {th['min_coherence_avg']:.1f}` / `<= {th['max_coherence_warn']}` / `0` | {'초과' if coh_bad else '정상'} |"
        )
    if dr is not None:
        lines.append(
            f"| MOLEG 규정 드리프트 (`{dr['mode']}`) | {dr['drift_count']}건 (스캔 {dr['scanned_entries']:,}건) | `<= {th['max_moleg_drift']}` | {'초과' if dr['drift_count'] > th['max_moleg_drift'] else '정상'} |"
        )
    if rq is not None:
        rq_pct_bad = rq["active_top14_ambiguity_pct"] > th["max_active_ambiguity_pct"]
        rq_unseen_bad = rq["unseen_term_candidate_count"] > th["max_unseen_terms"]
        lines.append(
            f"| 세분화 모호율 (Top 14, 보류 제외) | {rq['active_top14_ambiguity_pct']:.2f}% ({rq['active_top14_queued']:,}/{rq['active_top14_total']:,}) | `<= {th['max_active_ambiguity_pct']:.1f}%` | {'초과' if rq_pct_bad else '정상'} |"
        )
        lines.append(
            f"| 미등록 용어 후보 (`UNSEEN_TERM_CANDIDATE`) | {rq['unseen_term_candidate_count']:,}건 (보류 제외 {rq['deferred_next_phase_count']:,}건) | `<= {th['max_unseen_terms']}` | {'초과' if rq_unseen_bad else '정상'} |"
        )

    if report["reasons"]:
        lines.extend(["", "## 트리거 사유", ""])
        for r in report["reasons"]:
            lines.append(f"- **[{r['severity']}] `{r['code']}`**: {r['message']}")

    if aa["raw_api_text_hygiene_observed"]:
        detail_pairs = ", ".join(f"`{k}={v}`" for k, v in sorted(aa["raw_api_text_hygiene_observed"].items()))
        lines.extend(["", "## 원본 API 텍스트 노이즈 세부", "", f"- {detail_pairs}"])

    if m["unmapped_samples"]:
        lines.extend(["", "## 미매핑 기계·설비 샘플 (상위 10건)", ""])
        for s in m["unmapped_samples"]:
            lines.append(f"- `{s['name']}` ({s['reason_code'] or 'UNCLASSIFIED'} · {s['d1'] or '-'})")

    # Always display ambiguity review queue Top 10 (competing pairs & unseen terms)
    lines.extend(["", "## 세분화 모호 큐 Top 10 (경합 쌍 · 미등록 용어)", ""])
    if rq is not None:
        lines.append(
            f"- **큐 요약:** 전체 {rq['total_queued']:,}건 (활성 Top 14={rq['active_top14_queued']:,}건 · `DEFERRED_NEXT_PHASE`={rq['deferred_next_phase_count']:,}건 · 직전 대비 해소={rq['resolved_since_prev']:,}건)"
        )
        lines.extend(["", "### 상위 경합 쌍 (Top 10)", ""])
        pairs = rq.get("top_competing_pairs") or []
        if pairs:
            for idx, p in enumerate(pairs[:10], 1):
                lines.append(f"{idx}. `{p.get('pair', '')}` — {p.get('count', 0):,}건")
        else:
            lines.append("- 경합 쌍 없음.")
        lines.extend(["", "### 상위 미등록 용어 후보 (Top 10)", ""])
        terms = rq.get("top_unseen_terms") or []
        if terms:
            for idx, t in enumerate(terms[:10], 1):
                lines.append(f"{idx}. `{t.get('term', '')}` — {t.get('count', 0):,}건")
        else:
            lines.append("- 미등록 용어 후보 없음.")
    else:
        lines.append("- `taxonomy_review_queue.json` 미로드 (`build_ambiguity_queue.py` 실행 후 자동 반영).")

    if dr and dr.get("live_law_diffs"):
        lines.extend(["", "## MOLEG 실시간 변경 감지 조문", ""])
        for d in dr["live_law_diffs"]:
            lines.append(f"- `{d.get('law_id', '')}` ({d.get('article_no', '')}): {d.get('detail', '')}")

    if dr and dr.get("sample_findings"):
        lines.extend(["", "## MOLEG 규정 드리프트 샘플", ""])
        for f in dr["sample_findings"][:5]:
            lines.append(
                f"- `{f.get('rule_id', '')}` ({f.get('article', '')}) `{f.get('target', '')}` `{f.get('item_id', '')}`: "
                f"기대={f.get('expected', '')} vs 발견={f.get('found', '')}"
            )

    if coh and coh.get("lowest_buckets_top5"):
        lines.extend(["", "## Coherence 하위 점수 버킷 (Top 5)", ""])
        for b in coh["lowest_buckets_top5"]:
            lines.append(
                f"- {b.get('industry')} / `{b.get('eq_grp')}` / {b.get('hazard_type')} / {b.get('legal_grp')}: "
                f"평균 `{b.get('avg_score')}` (n={b.get('count')})"
            )

    lines.extend([
        "",
        "---",
        "_이 리포트는 `scripts/ci_feedback_report.py`에 의해 자동 생성되었습니다. 임계치 초과 시 `learned_taxonomy.json`/`refs_legal.json` 변경분은 `main`에 직반영하지 않고 Draft PR로 검토 대기합니다._",
    ])
    return "\n".join(lines) + "\n"


def _write_github_output(gh_out_path: str, report: Dict[str, Any]) -> None:
    p = Path(gh_out_path)
    p.parent.mkdir(parents=True, exist_ok=True)
    with p.open("a", encoding="utf-8") as f:
        f.write(f"triggered={'true' if report['triggered'] else 'false'}\n")
        f.write(f"reason_count={report['reason_count']}\n")
        f.write(f"summary={report['summary']}\n")


def run_test_threshold() -> int:
    synthetic_taxonomy: Dict[str, Any] = {
        "version": "2.0-synthetic",
        "generated_at": "2026-12-23T00:00:00+09:00",
        "learned_counts": {"unmapped_official_machinery_names": 55},
        "unmapped_official_machinery_details": [
            {"name": f"가상미매핑설비{i}", "reason_code": "SYNTHETIC_TEST", "d1": "제조업"}
            for i in range(1, 6)
        ],
        "api_alignment_audit": {
            "total_records_audited": 8056,
            "api_equip_conflicts_count": 0,
            "api_hazard_legal_conflicts_count": 0,
            "dangling_legal_group_count": 0,
            "industry_boundary_alerts_count": 0,
            "raw_api_text_hygiene_observed": {
                "raw_board_prefix": 180,
                "raw_attach_notice": 120,
            },
        },
        "legal_media_audit": {
            "legal_group_count": 27,
            "law_article_count": 48,
            "kosha_guide_count": 62,
            "i18n_group_count": 27,
            "i18n_media_total": 224,
            "missing_law_groups": [],
            "missing_guide_groups": [],
            "missing_qr_groups": [],
            "missing_i18n_groups": [],
            "invalid_url_or_empty_law_count": 0,
        },
    }
    synthetic_coherence = {
        "total_records": 8056,
        "hard_conflicts": 0,
        "score_summary": {"avg": 81.2, "median": 83.0, "p10": 68.0, "warn_count": 28},
        "lowest_buckets_top10": [
            {
                "industry": "제조업",
                "eq_grp": "mixer_machine_tool",
                "hazard_type": "끼임",
                "legal_grp": "공작기계·혼합기·절삭 가공 작업",
                "count": 12,
                "avg_score": 62.5,
            }
        ],
    }
    synthetic_drift = {
        "mode": "test-synthetic",
        "scanned_entries": 10318,
        "drift_count": 2,
        "live_law_diffs": [],
        "findings": [
            {
                "rule_id": "DRIFT-R42-LADDER",
                "article": "제42조 제4항",
                "target": "generator.ts",
                "item_id": "synthetic.ladder",
                "expected": "3.0m 이하",
                "found": "3.5m",
            }
        ],
    }

    synthetic_review_queue = {
        "schema_version": "1.0",
        "total_queued": 525,
        "active_top14_total": 100,
        "active_top14_queued": 25,
        "active_top14_ambiguity_pct": 25.0,
        "deferred_next_phase_count": 500,
        "resolved_count": 4,
        "resolved_since_prev": 1,
        "by_reason_code": {
            "AMBIGUOUS_MULTI_EQUIP": 5,
            "UNSEEN_TERM_CANDIDATE": 20,
            "DEFERRED_NEXT_PHASE": 500,
        },
        "top_competing_pairs": [
            {"pair": "ladder:A형 vs ladder:일자형", "count": 5},
        ],
        "top_unseen_terms": [
            {"term": "가상신규설비용어", "count": 20},
        ],
        "items": [],
    }

    report = evaluate_feedback(
        taxonomy_data=synthetic_taxonomy,
        coherence_data=synthetic_coherence,
        drift_data=synthetic_drift,
        review_queue_data=synthetic_review_queue,
        max_unmapped=40,
        max_hygiene_drift=250,
        min_coherence_avg=85.0,
        max_coherence_warn=20,
        max_moleg_drift=0,
        max_active_ambiguity_pct=20.0,
        max_unseen_terms=15,
    )
    md = render_markdown(report)

    expected_codes = {
        "UNMAPPED_MACHINERY_EXCEEDED",
        "RAW_HYGIENE_DRIFT_EXCEEDED",
        "COHERENCE_AVG_LOW",
        "COHERENCE_WARN_EXCEEDED",
        "MOLEG_DRIFT_DETECTED",
        "AMBIGUITY_PCT_EXCEEDED",
        "UNSEEN_TERMS_EXCEEDED",
    }
    actual_codes = {r["code"] for r in report["reasons"]}
    missing = sorted(expected_codes - actual_codes)
    rq_metrics = report["metrics"].get("review_queue") or {}
    deferred_excluded_ok = (
        rq_metrics.get("active_top14_ambiguity_pct") == 25.0
        and rq_metrics.get("deferred_next_phase_count") == 500
    )
    md_ok = (
        "# [주간 자동학습 피드백]" in md
        and "## 트리거 사유" in md
        and "## 세분화 모호 큐 Top 10" in md
        and "UNMAPPED_MACHINERY_EXCEEDED" in md
        and "MOLEG_DRIFT_DETECTED" in md
        and "AMBIGUITY_PCT_EXCEEDED" in md
        and "UNSEEN_TERMS_EXCEEDED" in md
        and "ladder:A형 vs ladder:일자형" in md
        and "가상신규설비용어" in md
    )

    if not report["triggered"] or not report["reasons"] or missing or not md_ok or not deferred_excluded_ok:
        print(
            f"[TEST-THRESHOLD FAIL] triggered={report['triggered']} reasons={len(report['reasons'])} "
            f"missing={missing} md_ok={md_ok} deferred_excluded_ok={deferred_excluded_ok}",
            file=sys.stderr,
        )
        return 1

    print(
        f"[TEST-THRESHOLD PASS] triggered={report['triggered']} | reason_count={report['reason_count']} | "
        f"codes={sorted(actual_codes)} | active_pct={rq_metrics.get('active_top14_ambiguity_pct')}% "
        f"(deferred_excluded={deferred_excluded_ok}) | md_bytes={len(md.encode('utf-8'))}"
    )
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(
        description="주간 자동 학습 피드백 리포트 생성기 (GitHub Issue / Draft PR 연동용)"
    )
    parser.add_argument(
        "--repo-root",
        default=str(DEFAULT_REPO_ROOT),
        help=f"저장소 루트 경로 (기본값: {DEFAULT_REPO_ROOT})",
    )
    parser.add_argument(
        "--taxonomy-json",
        default="",
        help="learned_taxonomy.json 경로 (기본값: <repo-root>/public/data/kosha_ref/learned_taxonomy.json)",
    )
    parser.add_argument("--coherence-json", default="", help="audit_coherence.py JSON 리포트 경로 (선택)")
    parser.add_argument("--drift-json", default="", help="audit_moleg_drift.py JSON 리포트 경로 (선택)")
    parser.add_argument(
        "--review-queue-json",
        default="",
        help="taxonomy_review_queue.json 경로 (미지정 시 <repo-root>/public/data/kosha_ref/taxonomy_review_queue.json 자동 로드)",
    )
    parser.add_argument("--max-unmapped", type=int, default=40, help="미매핑 기계·설비 최대 허용 건수 (기본: 40)")
    parser.add_argument(
        "--max-hygiene-drift",
        type=int,
        default=250,
        help="raw_api_text_hygiene_observed 합계 최대 허용 건수 (기본: 250)",
    )
    parser.add_argument(
        "--min-coherence-avg",
        type=float,
        default=85.0,
        help="Coherence 평균 점수 최소 기준 (기본: 85.0)",
    )
    parser.add_argument(
        "--max-coherence-warn",
        type=int,
        default=20,
        help="Coherence 경고 건수 최대 허용 (기본: 20)",
    )
    parser.add_argument(
        "--max-moleg-drift",
        type=int,
        default=0,
        help="MOLEG 규정 드리프트 최대 허용 건수 (기본: 0)",
    )
    parser.add_argument(
        "--max-active-ambiguity-pct",
        type=float,
        default=20.0,
        help="활성 Top 14 모호율 최대 허용 퍼센트 (기본: 20.0, DEFERRED_NEXT_PHASE 제외)",
    )
    parser.add_argument(
        "--max-unseen-terms",
        type=int,
        default=15,
        help="미등록 용어 후보(UNSEEN_TERM_CANDIDATE) 최대 허용 건수 (기본: 15)",
    )
    parser.add_argument("--out-json", default="", help="피드백 JSON 출력 경로")
    parser.add_argument("--out-md", default="", help="피드백 Markdown 출력 경로")
    parser.add_argument("--github-output", default="", help="GitHub Actions GITHUB_OUTPUT 파일 경로")
    parser.add_argument(
        "--test-threshold",
        action="store_true",
        help="가상 임계치 초과 데이터로 트리거 및 Markdown 생성 로직을 자체 검증합니다.",
    )
    args = parser.parse_args()

    if args.test_threshold:
        return run_test_threshold()

    tax_path = args.taxonomy_json or str(Path(args.repo_root) / DEFAULT_TAXONOMY_REL)
    taxonomy_data = _load_json_if_exists(tax_path)
    if taxonomy_data is None:
        print(f"ERROR: learned_taxonomy.json 파일을 읽을 수 없습니다: {tax_path}", file=sys.stderr)
        return 1

    coherence_data = _load_json_if_exists(args.coherence_json)
    drift_data = _load_json_if_exists(args.drift_json)
    rq_path = args.review_queue_json or str(Path(args.repo_root) / DEFAULT_REVIEW_QUEUE_REL)
    review_queue_data = _load_json_if_exists(rq_path)

    report = evaluate_feedback(
        taxonomy_data=taxonomy_data,
        coherence_data=coherence_data,
        drift_data=drift_data,
        review_queue_data=review_queue_data,
        max_unmapped=args.max_unmapped,
        max_hygiene_drift=args.max_hygiene_drift,
        min_coherence_avg=args.min_coherence_avg,
        max_coherence_warn=args.max_coherence_warn,
        max_moleg_drift=args.max_moleg_drift,
        max_active_ambiguity_pct=args.max_active_ambiguity_pct,
        max_unseen_terms=args.max_unseen_terms,
    )
    md = render_markdown(report)

    if args.out_json:
        out_j = Path(args.out_json)
        out_j.parent.mkdir(parents=True, exist_ok=True)
        out_j.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    if args.out_md:
        out_m = Path(args.out_md)
        out_m.parent.mkdir(parents=True, exist_ok=True)
        out_m.write_text(md, encoding="utf-8")

    if args.github_output:
        _write_github_output(args.github_output, report)

    print(
        f"[CI FEEDBACK] triggered={report['triggered']} | reason_count={report['reason_count']} | "
        f"{report['summary']}"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
