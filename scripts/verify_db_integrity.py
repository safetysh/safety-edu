#!/usr/bin/env python3
"""
CI & Local Integrity Gate for safetysh/safety-edu Static JSON Databases.

Validates 10 integrity axes:
  1. Drop Guard vs previous git ref (--compare-git-ref HEAD): fails on empty or >=15% record drop
  2. Cross-file exact match: 4 shards <-> meta_summary.json <-> taxonomy_index.json
  3. Global ID uniqueness: 4 shards + src/data/seedCases.ts (0 duplicates)
  4. kosha-shard-v4 dict/template integrity (0 OOB, 0 orphans, 0 empty refs)
  5. Verbatim Read-Only hygiene (AGENTS.md §4: 0 HTML tags/entities, 0 newlines, 0 missing SIF od)
  6. SIF match ref & legal ref integrity (0 dangling sif_match_ref / lg, Tier1 + 4 QR slots, stats sync)
  7. refs_media_i18n.json 25/25 legal group completeness
  8. Taxonomy code/label sync (scripts/taxonomy_engine.py <-> src/data/taxonomyDict.ts <-> taxonomy_index.json)
  9. Verbatim Read-Only SHA-256 immutability vs --compare-git-ref (9 factual fields per shared ID)
 10. public/data/kosha_ref/ master DB & learned_taxonomy.json integrity
"""

import argparse
import hashlib
import json
import os
import re
import subprocess
import sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "public" / "data"
REF_DIR = DATA_DIR / "kosha_ref"
SHARD_NAMES = ("db_con.json", "db_con_sif.json", "db_mfg.json", "db_svc.json")

HTML_TAG_RE = re.compile(r"</?(?:br|p|div|span|b|i|u|strong|em|table|tr|td|a|img|script)\b[^>]*>", re.I)
HTML_ENTITY_RE = re.compile(r"&(?:nbsp|lt|gt|amp|quot|#\d+|#x[0-9a-f]+);", re.I)
DATE_VALID_RE = re.compile(r"^(?:19|20)\d{2}(?:-(?:0[1-9]|1[0-2])(?:-(?:0[1-9]|[12]\d|3[01]))?)?$")


def load_json(path: Path):
    with open(path, "r", encoding="utf-8") as f:
        return json.load(f)


def check_drop_guard(meta: dict, compare_ref: str, min_ratio: float, errors: list):
    if not compare_ref:
        return
    try:
        raw = subprocess.check_output(
            ["git", "-C", str(ROOT), "show", f"{compare_ref}:public/data/meta_summary.json"],
            stderr=subprocess.DEVNULL,
            text=True,
        )
    except Exception:
        print(f"  [SKIP] git ref '{compare_ref}'에 이전 meta_summary.json 없음")
        return

    prev_meta = json.loads(raw)
    prev_all = int(prev_meta.get("totals", {}).get("all", 0))
    cur_all = int(meta.get("totals", {}).get("all", 0))
    if prev_all > 0 and cur_all < int(prev_all * min_ratio):
        errors.append(
            f"[1. Drop Guard] 전체 건수 급감: {cur_all:,}건 < 직전({compare_ref}) {prev_all:,}건의 {int(min_ratio*100)}%"
        )

    prev_src = prev_meta.get("totals", {}).get("by_source", {})
    cur_src = meta.get("totals", {}).get("by_source", {})
    for st in ("FATALITY", "SIF", "CASE"):
        p_cnt = int(prev_src.get(st, 0))
        c_cnt = int(cur_src.get(st, 0))
        if p_cnt >= 50 and c_cnt < int(p_cnt * min_ratio):
            errors.append(
                f"[1. Drop Guard] {st} 건수 급감: {c_cnt:,}건 < 직전 {p_cnt:,}건의 {int(min_ratio*100)}%"
            )


def _extract_verbatim_hashes_from_shard(shard: dict) -> dict:
    """Compute SHA-256 over the 9 Read-Only factual fields (identical to update_kosha_db._compute_verbatim_fact_hash)."""
    s_dict = shard.get("s_dict", [])
    f_dict = shard.get("f_dict", [])
    st_map = {"F": "FATALITY", "S": "SIF", "C": "CASE"}

    def get_s(val):
        if isinstance(val, int) and 0 <= val < len(s_dict):
            return s_dict[val]
        return str(val or "")

    def get_f(val):
        if isinstance(val, int) and 0 <= val < len(f_dict):
            return f_dict[val]
        return str(val or "")

    hashes = {}
    for row in shard.get("cases", []):
        if not isinstance(row, dict):
            continue
        rid = str(row.get("id", ""))
        if not rid:
            continue
        st_raw = row.get("st", "C")
        st = st_map.get(st_raw, st_raw if st_raw in ("FATALITY", "SIF", "CASE") else "CASE")
        bn = row.get("bn")
        if "sr" in row and row["sr"]:
            source_ref = row["sr"]
        elif st == "SIF":
            source_ref = "한국산업안전보건공단 사망사고 고위험요인(SIF) 아카이브"
        elif st == "FATALITY":
            source_ref = f"한국산업안전보건공단 사고사망 속보 ({rid.replace('FATAL-', '')})"
        elif bn:
            source_ref = f"한국산업안전보건공단 국내재해사례 ({bn})"
        else:
            source_ref = ""

        hf_val = get_f(row["hf"]) if "hf" in row else ""
        ti_val = get_f(row["ti"]) if "ti" in row else hf_val
        eq_val = get_s(row.get("e"))
        hw_val = get_s(row["hw"]) if "hw" in row else ""

        sif_meta = None
        if st == "SIF":
            if "pt" in row and isinstance(row["pt"], list):
                p1 = get_s(row["pt"][0]) if len(row["pt"]) > 0 else ""
                p2 = get_s(row["pt"][1]) if len(row["pt"]) > 1 else ""
                p3 = get_s(row["pt"][2]) if len(row["pt"]) > 2 else ""
                sif_meta = {
                    "sifLclsfNm": p1,
                    "sifMclsfNm": p2,
                    "sifSclsfNm": p3,
                    "orgtNm": eq_val,
                    "situation": hw_val or None,
                }
            elif "p1" in row or "p2" in row or "p3" in row:
                sif_meta = {
                    "sifLclsfNm": get_s(row.get("p1")),
                    "sifMclsfNm": get_s(row.get("p2")),
                    "sifSclsfNm": get_s(row.get("p3")),
                    "orgtNm": eq_val,
                    "situation": hw_val or None,
                }

        payload = {
            "id": rid,
            "source_type": st,
            "overview_raw": row.get("ov", ""),
            "hazard_factor": hf_val,
            "high_risk_work": hw_val,
            "occurred_date": row.get("od", ""),
            "source_ref": source_ref,
            "sif_meta": sif_meta,
            "title": ti_val,
        }
        hashes[rid] = hashlib.sha256(
            json.dumps(payload, ensure_ascii=False, sort_keys=True).encode("utf-8")
        ).hexdigest()
    return hashes


def check_verbatim_hashes_vs_git(shards: dict, compare_ref: str, errors: list) -> int:
    if not compare_ref:
        return 0
    prev_hashes = {}
    for fname in SHARD_NAMES:
        try:
            raw = subprocess.check_output(
                ["git", "-C", str(ROOT), "show", f"{compare_ref}:public/data/{fname}"],
                stderr=subprocess.DEVNULL,
                text=True,
            )
            prev_hashes.update(_extract_verbatim_hashes_from_shard(json.loads(raw)))
        except Exception:
            print(f"  [SKIP] git ref '{compare_ref}'에 이전 {fname} 없음 (원문 해시 대조 건너뜀)")
            return 0

    cur_hashes = {}
    for shard in shards.values():
        cur_hashes.update(_extract_verbatim_hashes_from_shard(shard))

    shared_ids = set(prev_hashes.keys()) & set(cur_hashes.keys())
    mismatches = sorted(cid for cid in shared_ids if prev_hashes[cid] != cur_hashes[cid])
    if mismatches:
        errors.append(
            f"[9. VerbatimSHA256] 직전({compare_ref}) 대비 원문 Read-Only 해시 불일치 {len(mismatches)}건 (예: {mismatches[:5]})"
        )
    return len(shared_ids)


def check_kosha_ref_integrity(errors: list):
    sync_meta_path = REF_DIR / "sync_meta.json"
    if not sync_meta_path.exists():
        errors.append("[10. KoshaRef] public/data/kosha_ref/sync_meta.json 미존재")
        return
    sync_meta = load_json(sync_meta_path)
    datasets = sync_meta.get("datasets", {})
    for ds_name in ("industry_codes", "industry_machinery", "construction_processes"):
        ds_path = REF_DIR / f"{ds_name}.json"
        if not ds_path.exists():
            errors.append(f"[10. KoshaRef] {ds_name}.json 미존재")
            continue
        ds_doc = load_json(ds_path)
        items = ds_doc.get("items")
        if not isinstance(items, list) or len(items) == 0:
            errors.append(f"[10. KoshaRef] {ds_name}.json items 비어 있음")
            continue
        expected_cnt = datasets.get(ds_name, {}).get("total_count")
        if expected_cnt is not None and int(expected_cnt) != len(items):
            errors.append(
                f"[10. KoshaRef] {ds_name}.json 건수 불일치: items={len(items)} vs sync_meta={expected_cnt}"
            )

    learned_path = REF_DIR / "learned_taxonomy.json"
    if not learned_path.exists():
        errors.append("[10. KoshaRef] learned_taxonomy.json 미존재")
    else:
        learned = load_json(learned_path)
        if not learned.get("version") or not learned.get("sha256"):
            errors.append("[10. KoshaRef] learned_taxonomy.json version/sha256 누락")
        if not learned.get("machinery_to_eq_grp"):
            errors.append("[10. KoshaRef] learned_taxonomy.json machinery_to_eq_grp 비어 있음")


def run_checks(compare_ref: str = "", min_ratio: float = 0.85) -> int:
    errors = []
    warnings = []

    meta = load_json(DATA_DIR / "meta_summary.json")
    tax_idx = load_json(DATA_DIR / "taxonomy_index.json")
    legal = load_json(DATA_DIR / "refs_legal.json")
    i18n = load_json(DATA_DIR / "refs_media_i18n.json")

    shards = {name: load_json(DATA_DIR / name) for name in SHARD_NAMES}

    # 1. Drop Guard
    check_drop_guard(meta, compare_ref, min_ratio, errors)

    # 2, 3, 4, 5, 6: Scan all 4 shards
    all_ids = {}
    sif_ids = set()
    sif_industry_by_id = {}
    by_industry = Counter()
    by_source = Counter()
    by_measure_source = Counter()
    by_eg = Counter()
    by_rf = Counter()
    by_lg = Counter()
    legal_group_keys = set(legal.get("groups", {}).keys())

    fatality_refs = []
    missing_sif_od = 0
    bad_od = 0
    dirty_html = 0
    dirty_nl = 0
    short_ov = 0

    src_code_map = {"F": "FATALITY", "S": "SIF", "C": "CASE"}

    for fname, shard in shards.items():
        if shard.get("format") != "kosha-shard-v4":
            errors.append(f"[2. Format] {fname} format != kosha-shard-v4 ({shard.get('format')})")
        cases = shard.get("cases", [])
        if not cases:
            errors.append(f"[2. Empty] {fname} cases 비어 있음")
            continue

        s_dict = shard.get("s_dict", [])
        f_dict = shard.get("f_dict", [])
        m_dict = shard.get("m_dict", [])
        templates = shard.get("templates", {})

        used_s, used_f, used_m = set(), set(), set()

        def check_idx(val, arr, used_set, field_name, cid):
            if val is None:
                return ""
            if isinstance(val, int):
                if val < 0 or val >= len(arr):
                    errors.append(f"[4. OOB] {fname}:{cid}.{field_name}={val} (len={len(arr)})")
                    return ""
                used_set.add(val)
                sval = arr[val]
                if not isinstance(sval, str) or not sval.strip():
                    errors.append(f"[4. EmptyDict] {fname}:{cid}.{field_name} -> empty")
                return sval
            return str(val)

        ind = shard.get("industry", "")
        for c in cases:
            cid = c.get("id", "")
            if not cid:
                errors.append(f"[3. ID] {fname} 빈 ID 레코드 존재")
                continue
            if cid in all_ids:
                errors.append(f"[3. DupID] 중복 ID {cid} ({all_ids[cid]} & {fname})")
            else:
                all_ids[cid] = fname

            st = src_code_map.get(c.get("st", "C"), "CASE")
            by_industry[ind] += 1
            by_source[st] += 1
            if st == "SIF":
                sif_ids.add(cid)
                sif_industry_by_id[cid] = ind

            w_val = check_idx(c.get("w"), s_dict, used_s, "w", cid)
            check_idx(c.get("e"), s_dict, used_s, "e", cid)
            check_idx(c.get("h"), s_dict, used_s, "h", cid)
            check_idx(c.get("rg"), s_dict, used_s, "rg", cid)
            check_idx(c.get("sp"), s_dict, used_s, "sp", cid)
            tg_val = check_idx(c.get("tg"), s_dict, used_s, "tg", cid)
            if not tg_val:
                errors.append(f"[4. MissingTG] {fname}:{cid}.tg 누락")
            eg_val = check_idx(c.get("eg"), s_dict, used_s, "eg", cid)
            rf_val = check_idx(c.get("rf"), s_dict, used_s, "rf", cid)
            lg_val = check_idx(c.get("lg"), s_dict, used_s, "lg", cid) or w_val
            check_idx(c.get("oc"), s_dict, used_s, "oc", cid)
            check_idx(c.get("hw"), s_dict, used_s, "hw", cid)
            check_idx(c.get("pr"), s_dict, used_s, "pr", cid)
            hf_val = check_idx(c.get("hf"), f_dict, used_f, "hf", cid)
            ti_val = check_idx(c.get("ti"), f_dict, used_f, "ti", cid)

            if isinstance(c.get("pt"), list):
                for p_idx in c["pt"]:
                    check_idx(p_idx, s_dict, used_s, "pt", cid)

            pm = c.get("pm")
            if isinstance(pm, list) and pm:
                for m_idx in pm:
                    check_idx(m_idx, m_dict, used_m, "pm", cid)
                if c.get("ms") == "M" or (st == "FATALITY" and c.get("ms") != "O"):
                    by_measure_source["kosha_sif_matched"] += 1
                else:
                    by_measure_source["kosha_sif_official"] += 1
            else:
                by_measure_source["equip_standard"] += 1

            t_ref = c.get("t")
            if t_ref is not None and str(t_ref) not in templates:
                errors.append(f"[4. Template] {fname}:{cid}.t={t_ref} 미존재")

            if eg_val:
                by_eg[eg_val] += 1
            if rf_val:
                by_rf[rf_val] += 1
            if lg_val:
                by_lg[lg_val] += 1
                if lg_val not in legal_group_keys:
                    errors.append(f"[6. DanglingLG] {fname}:{cid}.lg='{lg_val}' refs_legal 미존재")

            if c.get("sr_id"):
                fatality_refs.append((cid, ind, c["sr_id"]))

            # 5. Verbatim Read-Only hygiene
            ov = str(c.get("ov") or "")
            if len(ov) < 15:
                short_ov += 1
            for txt in (ov, ti_val, hf_val):
                if not txt:
                    continue
                if HTML_TAG_RE.search(txt) or HTML_ENTITY_RE.search(txt):
                    dirty_html += 1
                if "\n" in txt or "\r" in txt:
                    dirty_nl += 1

            od = c.get("od", "")
            if st == "SIF" and not od:
                missing_sif_od += 1
            elif od and not DATE_VALID_RE.match(od):
                bad_od += 1

        # Orphan dict checks
        if len(used_s) != len(s_dict):
            errors.append(f"[4. OrphanDict] {fname} s_dict orphan {len(s_dict) - len(used_s)}개")
        if len(used_f) != len(f_dict):
            errors.append(f"[4. OrphanDict] {fname} f_dict orphan {len(f_dict) - len(used_f)}개")
        if len(used_m) != len(m_dict):
            errors.append(f"[4. OrphanDict] {fname} m_dict orphan {len(m_dict) - len(used_m)}개")

    if short_ov:
        errors.append(f"[5. ShortOV] 15자 미만 ov {short_ov}건")
    if dirty_html:
        errors.append(f"[5. DirtyHTML] HTML 태그/엔티티 잔존 {dirty_html}건")
    if dirty_nl:
        errors.append(f"[5. DirtyNewline] 개행문자(\\n/\\r) 잔존 {dirty_nl}건")
    if bad_od:
        errors.append(f"[5. BadDate] 형식 오류 occurred_date {bad_od}건")
    if missing_sif_od:
        errors.append(f"[5. MissingSifDate] SIF occurred_date 누락 {missing_sif_od}건")

    # 2. Cross-file exact match
    total_all = len(all_ids)
    if meta.get("totals", {}).get("all") != total_all:
        errors.append(f"[2. MetaTotal] meta={meta.get('totals', {}).get('all')} vs shards={total_all}")
    if tax_idx.get("totals", {}).get("all") != total_all:
        errors.append(f"[2. TaxTotal] tax={tax_idx.get('totals', {}).get('all')} vs shards={total_all}")
    for ind, cnt in by_industry.items():
        if meta.get("totals", {}).get("by_industry", {}).get(ind) != cnt:
            errors.append(f"[2. MetaInd] {ind} 불일치")
    for st, cnt in by_source.items():
        if meta.get("totals", {}).get("by_source", {}).get(st) != cnt:
            errors.append(f"[2. MetaSrc] {st} 불일치")
    for ms, cnt in by_measure_source.items():
        if tax_idx.get("totals", {}).get("by_measure_source", {}).get(ms) != cnt:
            errors.append(f"[2. TaxMeasureSrc] {ms} 불일치")

    # recent_fatalities 30 check
    recents = meta.get("recent_fatalities", [])
    if len(recents) != 30:
        errors.append(f"[2. RecentFatalities] 길이 {len(recents)} != 30")
    for rf_item in recents:
        if rf_item.get("id") not in all_ids:
            errors.append(f"[2. RecentFatalities] 미존재 ID {rf_item.get('id')}")

    # 3. Seed cases uniqueness
    seed_txt = (ROOT / "src" / "data" / "seedCases.ts").read_text(encoding="utf-8")
    seed_ids = re.findall(r"^\s*id:\s*'([^']+)'", seed_txt, re.M)
    if len(seed_ids) != len(set(seed_ids)):
        errors.append("[3. SeedDup] seedCases.ts 내부 중복 ID 존재")
    overlap = set(seed_ids) & set(all_ids.keys())
    if overlap:
        errors.append(f"[3. SeedOverlap] seedCases.ts ↔ 샤드 ID 충돌: {sorted(overlap)}")

    # 6. SIF match refs (existence + strict 0 cross-industry match guard) & refs_legal integrity
    dangling_sif = [f"{cid}->{ref}" for cid, _, ref in fatality_refs if ref not in sif_ids]
    if dangling_sif:
        errors.append(f"[6. DanglingSifRef] {len(dangling_sif)}건 (예: {dangling_sif[:3]})")
    cross_ind_sif = [
        f"{cid}({ind})->{ref}({sif_industry_by_id[ref]})"
        for cid, ind, ref in fatality_refs
        if ref in sif_industry_by_id and sif_industry_by_id[ref] != ind
    ]
    if cross_ind_sif:
        errors.append(f"[6. CrossIndSifMatch] 업종 교차 SIF 매칭 {len(cross_ind_sif)}건 (예: {cross_ind_sif[:3]})")

    laws_map = legal.get("laws_by_id", {})
    notices_map = legal.get("notices_by_id", {})
    guides_map = legal.get("guides_by_no", {})
    used_laws, used_notices, used_guides = set(), set(), set()
    for gk, gv in legal.get("groups", {}).items():
        if not gv.get("law_ids"):
            errors.append(f"[6. NoTier1Law] refs_legal 그룹 '{gk}' 법령 0건")
        for lid in gv.get("law_ids", []):
            if lid not in laws_map:
                errors.append(f"[6. DanglingLaw] {gk} -> {lid}")
            used_laws.add(lid)
        for nid in gv.get("notice_ids", []):
            if nid not in notices_map:
                errors.append(f"[6. DanglingNotice] {gk} -> {nid}")
            used_notices.add(nid)
        for gref in gv.get("guides", []):
            gno = gref.get("no")
            if gno not in guides_map:
                errors.append(f"[6. DanglingGuide] {gk} -> {gno}")
            used_guides.add(gno)
        if len(gv.get("qr_media", [])) < 4:
            errors.append(f"[6. QrSlots] {gk} 국문 QR {len(gv.get('qr_media', []))}건 < 4")

    if len(used_laws) != len(laws_map):
        errors.append(f"[6. OrphanLaw] {len(laws_map) - len(used_laws)}건")
    if len(used_notices) != len(notices_map):
        errors.append(f"[6. OrphanNotice] {len(notices_map) - len(used_notices)}건")
    if len(used_guides) != len(guides_map):
        errors.append(f"[6. OrphanGuide] {len(guides_map) - len(used_guides)}건")

    dirty_legal = []
    for bucket_name, bucket in (("laws_by_id", laws_map), ("notices_by_id", notices_map)):
        for lid, lobj in bucket.items():
            content = str(lobj.get("content") or "")
            if HTML_TAG_RE.search(content) or HTML_ENTITY_RE.search(content):
                dirty_legal.append(f"{bucket_name}:{lid}")
    if dirty_legal:
        errors.append(f"[6. LegalHtmlHygiene] refs_legal 본문 HTML/엔티티 잔존 {len(dirty_legal)}건 (예: {dirty_legal[:3]})")

    leg_stats = legal.get("stats", {})
    n_groups = len(legal_group_keys)
    n_laws = len(laws_map)
    n_guides = len(guides_map)
    for k in ("groups_count", "group_count"):
        if k in leg_stats and leg_stats[k] != n_groups:
            errors.append(f"[6. LegalStats] refs_legal.stats.{k}={leg_stats[k]} != {n_groups}")
    for k in ("laws_count", "law_count"):
        if k in leg_stats and leg_stats[k] != n_laws:
            errors.append(f"[6. LegalStats] refs_legal.stats.{k}={leg_stats[k]} != {n_laws}")
    for k in ("guides_mapped_count", "guide_count"):
        if k in leg_stats and leg_stats[k] != n_guides:
            errors.append(f"[6. LegalStats] refs_legal.stats.{k}={leg_stats[k]} != {n_guides}")

    # 7. refs_media_i18n 25/25 completeness
    i18n_groups = i18n.get("groups", {})
    missing_i18n = sorted(legal_group_keys - set(i18n_groups.keys()))
    if missing_i18n:
        errors.append(f"[7. MissingI18nGroups] refs_media_i18n 누락 그룹 {len(missing_i18n)}개: {missing_i18n}")
    for gk, lm in i18n_groups.items():
        if gk not in legal_group_keys:
            errors.append(f"[7. UnknownI18nGroup] {gk}")
        cnt = sum(len(v) for v in lm.values() if isinstance(v, list))
        if cnt == 0:
            errors.append(f"[7. EmptyI18nGroup] {gk} 매체 0건")

    # 8. Taxonomy sync: taxonomy_engine.py <-> taxonomyDict.ts <-> taxonomy_index.json
    sys.path.insert(0, str(ROOT / "scripts"))
    import taxonomy_engine  # noqa: E402

    py_eg = dict(taxonomy_engine.EQUIP_GROUP_LABEL)
    py_rf = dict(taxonomy_engine.RISK_FACTOR_LABEL)

    ts_dict_txt = (ROOT / "src" / "data" / "taxonomyDict.ts").read_text(encoding="utf-8")
    m_eg = re.search(r"EQUIP_GROUP_LABELS[^{]*\{([^}]*)\}", ts_dict_txt, re.S)
    m_rf = re.search(r"RISK_FACTOR_LABELS[^{]*\{([^}]*)\}", ts_dict_txt, re.S)
    ts_eg = dict(re.findall(r"^\s*([a-z_]+):\s*'([^']+)'", m_eg.group(1), re.M)) if m_eg else {}
    ts_rf = dict(re.findall(r"^\s*(RF_[A-Z_]+):\s*'([^']+)'", m_rf.group(1), re.M)) if m_rf else {}

    if py_eg != ts_eg:
        errors.append(f"[8. TaxSyncEG] Python({len(py_eg)}) != TS({len(ts_eg)})")
    if py_rf != ts_rf:
        errors.append(f"[8. TaxSyncRF] Python({len(py_rf)}) != TS({len(ts_rf)})")

    idx_eg = {x["id"]: x["label"] for x in tax_idx.get("equipment_groups", [])}
    idx_rf = {x["id"]: x["label"] for x in tax_idx.get("risk_factors", [])}
    if idx_eg != py_eg:
        errors.append(f"[8. TaxIdxEG] taxonomy_index({len(idx_eg)}) != Python({len(py_eg)})")
    if idx_rf != py_rf:
        errors.append(f"[8. TaxIdxRF] taxonomy_index({len(idx_rf)}) != Python({len(py_rf)})")

    # 9. Verbatim Read-Only SHA-256 immutability vs --compare-git-ref
    sha_checked = check_verbatim_hashes_vs_git(shards, compare_ref, errors)

    # 10. public/data/kosha_ref/ integrity
    check_kosha_ref_integrity(errors)

    # Report summary
    sha_label = f" | 원문SHA대조={sha_checked:,}건" if compare_ref else ""
    print(
        f"[DB Integrity Gate] 총={total_all:,}건 | "
        f"FATALITY={by_source['FATALITY']:,} · SIF={by_source['SIF']:,} · CASE={by_source['CASE']:,} | "
        f"SIF매칭={len(fatality_refs):,}건 | 법령={len(legal_group_keys)}그룹 | "
        f"다국어={len(i18n_groups)}/{len(legal_group_keys)}그룹{sha_label}"
    )
    if warnings:
        for w in warnings:
            print(f"  [WARN] {w}")
    if errors:
        print(f"[FAIL] 무결성 오류 {len(errors)}건 발견:")
        for e in errors[:30]:
            print(f"  - {e}")
        return 1
    print("[PASS] 10대 정적 DB 무결성 게이트 전항목 통과 (0 errors)")
    return 0


def main():
    parser = argparse.ArgumentParser(description="safety-edu 정적 JSON DB 8대 무결성 검증 게이트")
    parser.add_argument(
        "--compare-git-ref",
        default="",
        help="건수 급감 방지를 위해 비교할 git ref (예: HEAD)",
    )
    parser.add_argument(
        "--min-ratio",
        type=float,
        default=0.85,
        help="직전 커밋 대비 허용 최소 유지 비율 (기본값: 0.85)",
    )
    args = parser.parse_args()
    sys.exit(run_checks(compare_ref=args.compare_git_ref, min_ratio=args.min_ratio))


if __name__ == "__main__":
    main()
