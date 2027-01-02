#!/usr/bin/env python3
"""
Front↔Back Coherence Score (0~100) & Hard-Conflict Auditor (scripts/audit_coherence.py).

Audits all decoded static DB shards (`public/data/db_*.json`) against:
  - `public/data/refs_legal.json` (legal groups, Tier 1 laws, Tier 2 notices, KOSHA GUIDEs, Korean QR media)
  - `public/data/refs_media_i18n.json` (multilingual media groups)
  - Optionally `src/data/compositeHazardMatrix.ts` (composite hazard matrix coverage if present)

Dual Verdict System:
  1. Hard Conflicts (Fail-Closed: `--strict` exits 1 when `hard_conflicts > 0`):
     - Dangling `legal_grp` not present in `refs_legal.json`
     - Tier 1 `law_ids` empty/dangling, Korean QR media < 4, or missing/empty i18n group
     - Obvious `hazard_type` ↔ `legal_grp` conflict (electrocution, asphyxiation, fire/explosion, crane sub-type confusion)
     - Obvious `eq_grp` ↔ `legal_grp` incompatibility (when not overridden by a lethal hazard)
  2. Coherence Score (0~100, default warn threshold 60, target avg 85.0):
     - Axis A (35): `eq_grp` ↔ `legal_grp` canonical alignment (incl. Wave 1 split groups)
     - Axis B (25): `hazard_type` / `rf_cat` ↔ `laws_by_id` statutory article keyword alignment
     - Axis C (20): Front equipment/measures/overview ↔ back `guides_by_no` KOSHA GUIDE topic alignment
     - Axis D (20): Back-side laws/guides/Korean QR(4+)/i18n completeness & measure linkage

Security & Guardrails:
  - Zero-External-API (reads local files only).
  - Never prints, logs, or inspects environment variables or API keys.
  - Never modifies `public/data/*` or `src/*`.
"""

import argparse
import glob
import json
import math
import re
import statistics
import sys
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any, Dict, List, Set, Tuple

SCRIPT_DIR = Path(__file__).resolve().parent
DEFAULT_REPO_ROOT = SCRIPT_DIR.parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

try:
    import update_kosha_db as _ukd  # type: ignore
except Exception:  # pragma: no cover - standalone fallback
    _ukd = None

SHARD_GLOB = "db_*.json"
DEFAULT_SHARDS = ("db_con.json", "db_con_sif.json", "db_mfg.json", "db_svc.json")

# ---------------------------------------------------------------------------
# Canonical eq_grp -> legal_grp mappings (primary 35 pts, secondary 28 pts)
# Includes Wave 1 new groups: `공작기계·혼합기·절삭 가공 작업`, `굴착기·건설기계 작업`
# ---------------------------------------------------------------------------
EQ_GRP_PRIMARY_LEGAL: Dict[str, Set[str]] = {
    "system_scaffold": {"시스템·강관·외부 비계 작업"},
    "hanging_scaffold": {"시스템·강관·외부 비계 작업"},
    "mobile_scaffold": {"이동식 비계·사다리 작업"},
    "ladder": {"이동식 비계·사다리 작업", "건물 시설관리·조명 교체"},
    "awp": {"고소작업대·설비 보수"},
    "roof_skylight": {"지붕·채광창·슬레이트 작업", "철골·지붕 고소 작업"},
    "steel_structure": {"철골·지붕 고소 작업"},
    "edge_opening": {"철골·지붕 고소 작업", "철거·해체 작업"},
    "crane_rigging": {"타워크레인·양중 작업"},
    "overhead_hoist": {"천장크레인·호이스트 작업"},
    "elevator_lift": {"승강기·리프트·주차설비 작업"},
    "forklift": {"지게차·물류 하역 작업", "물류창고 상하차·지게차 작업"},
    "cargo_vehicle": {"화물차·트레일러·운반차량 작업"},
    "motorcycle_delivery": {"배달·이륜차 운행 작업"},
    "vehicle_hydraulic_repair": {"차량·기계 정비·유압 작업"},
    "excavator": {"굴착기·건설기계 작업", "굴착·가시설 토목 작업"},
    "construction_machinery": {"굴착기·건설기계 작업", "굴착·가시설 토목 작업"},
    "excavation_shoring": {"굴착·가시설 토목 작업"},
    "formwork_shoring": {"거푸집·동바리·철근 작업"},
    "press_forming": {"프레스·절곡·전단기 작업"},
    "conveyor_rotary": {"컨베이어·회전체 점검/청소"},
    "mixer_machine_tool": {"공작기계·혼합기·절삭 가공 작업", "컨베이어·회전체 점검/청소"},
    "waste_crusher": {"폐기물 파쇄·압축기 작업"},
    "confined_space": {"밀폐공간·양생 작업", "화학물질·밀폐탱크 작업"},
    "hot_work_fire": {"화기·용접·폭발 작업"},
    "electrical": {"전기·활선·설비 작업", "건물 시설관리·조명 교체"},
    "forestry_agri": {"임업·벌목·조경 작업"},
    "kitchen_food": {"주방·조리실 화상/절단 작업"},
    "general_facility": {"건물 시설관리·조명 교체", "철골·지붕 고소 작업", "고소작업대·설비 보수"},
}

# Secondary acceptable legal groups (e.g., demolition override or process-driven routing)
EQ_GRP_SECONDARY_LEGAL: Dict[str, Set[str]] = {
    "system_scaffold": {"철거·해체 작업", "거푸집·동바리·철근 작업"},
    "hanging_scaffold": {"철거·해체 작업", "건물 시설관리·조명 교체"},
    "mobile_scaffold": {"철거·해체 작업", "고소작업대·설비 보수"},
    "ladder": {"철거·해체 작업", "고소작업대·설비 보수"},
    "awp": {"철거·해체 작업", "철골·지붕 고소 작업", "전기·활선·설비 작업"},
    "roof_skylight": {"철거·해체 작업"},
    "steel_structure": {"철거·해체 작업", "거푸집·동바리·철근 작업"},
    "edge_opening": {"시스템·강관·외부 비계 작업", "거푸집·동바리·철근 작업", "건물 시설관리·조명 교체", "고소작업대·설비 보수", "굴착·가시설 토목 작업"},
    "crane_rigging": {"철거·해체 작업", "거푸집·동바리·철근 작업"},
    "overhead_hoist": {"철거·해체 작업"},
    "forklift": {"화물차·트레일러·운반차량 작업"},
    "cargo_vehicle": {"지게차·물류 하역 작업", "물류창고 상하차·지게차 작업", "차량·기계 정비·유압 작업"},
    "vehicle_hydraulic_repair": {"화물차·트레일러·운반차량 작업"},
    "excavator": {"철거·해체 작업"},
    "construction_machinery": {"철거·해체 작업"},
    "excavation_shoring": {"철거·해체 작업", "밀폐공간·양생 작업"},
    "formwork_shoring": {"철거·해체 작업", "굴착·가시설 토목 작업"},
    "confined_space": {"굴착·가시설 토목 작업", "건물 시설관리·조명 교체"},
    "hot_work_fire": {"화학물질·밀폐탱크 작업", "철거·해체 작업"},
    "general_facility": {
        "화물차·트레일러·운반차량 작업", "굴착·가시설 토목 작업", "밀폐공간·양생 작업",
        "화학물질·밀폐탱크 작업", "철거·해체 작업", "전기·활선·설비 작업",
        "화기·용접·폭발 작업", "임업·벌목·조경 작업", "주방·조리실 화상/절단 작업",
    },
}

# Strict Hard-Conflict Incompatibility Sets (when NOT overridden by lethal hazard)
STRICT_EQ_ALLOWED_LEGAL: Dict[str, Set[str]] = {
    "elevator_lift": {"승강기·리프트·주차설비 작업", "철거·해체 작업"},
    "motorcycle_delivery": {"배달·이륜차 운행 작업"},
    "press_forming": {"프레스·절곡·전단기 작업", "철거·해체 작업"},
    "waste_crusher": {"폐기물 파쇄·압축기 작업", "철거·해체 작업"},
    "kitchen_food": {"주방·조리실 화상/절단 작업"},
    "forestry_agri": {"임업·벌목·조경 작업", "철거·해체 작업"},
    "excavator": {"굴착기·건설기계 작업", "굴착·가시설 토목 작업", "철거·해체 작업"},
    "construction_machinery": {"굴착기·건설기계 작업", "굴착·가시설 토목 작업", "철거·해체 작업"},
    "conveyor_rotary": {"컨베이어·회전체 점검/청소", "철거·해체 작업"},
    "mixer_machine_tool": {"공작기계·혼합기·절삭 가공 작업", "컨베이어·회전체 점검/청소", "철거·해체 작업"},
    "forklift": {"지게차·물류 하역 작업", "물류창고 상하차·지게차 작업", "철거·해체 작업"},
    "crane_rigging": {"타워크레인·양중 작업", "철거·해체 작업"},
    "overhead_hoist": {"천장크레인·호이스트 작업", "철거·해체 작업"},
}

LETHAL_ELEC_GROUPS = frozenset({"전기·활선·설비 작업", "건물 시설관리·조명 교체"})
LETHAL_ASPHYX_GROUPS = frozenset({"밀폐공간·양생 작업", "화학물질·밀폐탱크 작업"})
LETHAL_FIRE_GROUPS = frozenset({
    "화기·용접·폭발 작업",
    "전기·활선·설비 작업",
    "화학물질·밀폐탱크 작업",
    "주방·조리실 화상/절단 작업",
})

# Axis B: hazard_type / rf_cat -> statutory law keywords
HAZARD_LAW_KEYWORDS: Dict[str, List[str]] = {
    "떨어짐": ["추락", "떨어", "안전난간", "안전대", "개구부", "비계", "사다리", "지붕", "작업발판", "고소작업대", "승강기"],
    "감전": ["감전", "전로", "절연", "접지", "정전", "충전", "활선", "누전", "전기", "배전", "용접"],
    "질식·중독": ["질식", "밀폐공간", "산소", "환기", "유해가스", "호흡", "송기", "황화수소", "일산화탄소", "화학물질", "노출"],
    "화재·폭발": ["화재", "폭발", "인화", "가연", "용접", "불티", "환기", "증기", "소화", "점화", "위험물", "정전기", "가스"],
    "끼임": ["끼임", "협착", "방호", "덮개", "정지", "잠금", "운전", "안전장치", "인터록", "프레스", "컨베이어", "회전", "유압", "지게차", "파쇄", "승강기", "절단", "공작", "혼합"],
    "깔림·뒤집힘": ["전도", "붕괴", "깔림", "뒤집", "하역", "적재", "차량", "지게차", "굴착기", "건설기계", "화물", "유도", "제한속도", "안전벨트", "버팀", "지반", "아우트리거", "양중"],
    "부딪힘": ["충돌", "부딪", "유도", "출입금지", "운전", "지게차", "차량", "이륜차", "굴착기", "건설기계", "양중", "속도", "신호", "통로", "보호구"],
    "물체에 맞음": ["낙하", "비래", "맞음", "방지망", "출입금지", "보호구", "안전모", "인양", "양중", "크레인", "호이스트", "줄걸이", "적재", "벌목", "토석", "붕괴", "해체", "파편"],
    "붕괴·무너짐": ["붕괴", "무너", "굴착", "흙막이", "지보공", "동바리", "거푸집", "해체", "사면", "구배", "안전성", "하중", "지지", "보강", "전도", "기울기", "낙석"],
    "붕괴·도괴": ["붕괴", "도괴", "굴착", "흙막이", "지보공", "동바리", "거푸집", "해체", "사면", "구배", "안전성", "하중", "지지", "보강", "전도"],
    "익사": ["익사", "구명", "수상", "밀폐", "위험", "안전", "감시", "작업"],
    "이상온도·온열질환": ["온열", "폭염", "고열", "휴식", "음료", "보건", "작업장", "건강", "안전", "예방"],
    "찔림": ["절단", "비래", "방호", "보호구", "주방", "칼", "날", "기계", "공작", "연삭", "위험", "안전"],
    "기타": ["안전", "보건", "위험", "예방", "보호구", "점검", "작업"],
}

RF_LAW_KEYWORDS: Dict[str, List[str]] = {
    "RF_FALL_ROOF_SKYLIGHT": ["지붕", "채광창", "슬레이트", "추락", "안전대"],
    "RF_FALL_SCAFFOLD": ["비계", "발판", "난간", "추락"],
    "RF_FALL_LADDER_AWP": ["사다리", "고소작업대", "추락", "전도"],
    "RF_FALL_STEEL_STRUCTURE": ["철골", "추락", "안전대", "난간"],
    "RF_FALL_EDGE_OPENING": ["개구부", "추락", "난간", "덮개", "승강기"],
    "RF_PINCH_HYDRAULIC_DROP": ["유압", "적재함", "지지", "끼임", "안전블록", "안전지주", "리프트", "승강기"],
    "RF_PINCH_PRESS_GUARD": ["프레스", "전단", "방호장치", "끼임", "금형"],
    "RF_PINCH_NONSTOP_LOTO": ["정지", "잠금", "덮개", "방호", "회전", "컨베이어", "끼임", "혼합", "파쇄"],
    "RF_STRUCK_RIGGING_DROP": ["크레인", "호이스트", "양중", "줄걸이", "와이어로프", "낙하", "인양"],
    "RF_STRUCK_VEHICLE_BLIND": ["지게차", "차량", "운반", "건설기계", "굴착기", "이륜차", "유도", "출입금지", "충돌", "전도"],
    "RF_STRUCK_OBJECT_COLLAPSE": ["낙하", "비래", "전도", "적재", "벌목", "해체", "방지망", "출입금지"],
    "RF_COLLAPSE_EXCAVATION": ["굴착", "흙막이", "거푸집", "동바리", "지보공", "붕괴", "사면"],
    "RF_FIRE_EXPLOSION_VAPOR": ["화재", "폭발", "인화", "용접", "불티", "환기", "가스"],
    "RF_ELECTRIC_ARC_SHOCK": ["감전", "전로", "절연", "접지", "정전", "충전"],
    "RF_CONFINED_GAS_ASPHYX": ["밀폐공간", "산소", "환기", "질식", "유해가스", "화학"],
    "RF_SLIP_TRIP_FALL": ["통로", "바닥", "계단", "미끄", "전도", "조명", "안전", "넘어"],
    "RF_THERMAL_CHEM_BURN": ["화상", "고온", "화학", "유해", "보호구", "열탕", "주방"],
    "RF_DROWNING_OTHER": ["안전", "위험", "예방", "보건", "보호구"],
}

# Axis C: eq_grp -> guide topic keywords
EQ_GRP_GUIDE_KEYWORDS: Dict[str, List[str]] = {
    "system_scaffold": ["비계", "가설", "추락", "발판", "외벽"],
    "hanging_scaffold": ["달비계", "곤돌라", "비계", "추락", "외벽", "로프"],
    "mobile_scaffold": ["이동식", "비계", "가설", "추락", "말비계", "거푸집"],
    "ladder": ["사다리", "이동식", "추락", "시설", "관리", "고소", "조명"],
    "awp": ["고소작업대", "고소", "추락", "정비", "설비", "보수"],
    "roof_skylight": ["지붕", "채광창", "슬레이트", "추락", "철골", "태양광", "패널"],
    "steel_structure": ["철골", "강구조", "데크", "추락", "건설", "고소"],
    "edge_opening": ["개구부", "단부", "추락", "가설", "거푸집", "철골", "해체", "안전난간"],
    "crane_rigging": ["크레인", "타워크레인", "이동식", "양중", "인양", "줄걸이", "달기구", "슬링"],
    "overhead_hoist": ["천장크레인", "호이스트", "크레인", "양중", "인양", "줄걸이"],
    "elevator_lift": ["승강기", "리프트", "주차", "엘리베이터", "양중"],
    "forklift": ["지게차", "하역", "물류", "운반", "창고", "상하차"],
    "cargo_vehicle": ["화물", "트럭", "트레일러", "운반", "하역", "차량", "상하차"],
    "motorcycle_delivery": ["이륜차", "배달", "오토바이", "교통", "운행", "도로"],
    "vehicle_hydraulic_repair": ["정비", "차량", "유압", "리프트", "수리", "점검", "기계"],
    "excavator": ["굴착기", "건설기계", "굴착", "토공", "토사", "차량계"],
    "construction_machinery": ["건설기계", "차량계", "굴착", "항타", "롤러", "도로", "포장", "펌프카"],
    "excavation_shoring": ["굴착", "흙막이", "지보공", "토공", "사면", "터널", "관로"],
    "formwork_shoring": ["거푸집", "동바리", "갱폼", "철근", "콘크리트", "타설", "시스템폼"],
    "press_forming": ["프레스", "절곡", "전단", "사출", "금형", "성형", "끼임"],
    "conveyor_rotary": ["컨베이어", "회전", "이송", "끼임", "LOTO", "정비", "기계"],
    "mixer_machine_tool": ["혼합", "교반", "공작", "절삭", "선반", "밀링", "연삭", "로봇", "기계", "LOTO", "둥근톱", "끼임"],
    "waste_crusher": ["파쇄", "분쇄", "압축", "폐기물", "재활용", "선별", "끼임"],
    "confined_space": ["밀폐", "질식", "산소", "맨홀", "탱크", "환기", "가스", "양생", "화학"],
    "hot_work_fire": ["화재", "폭발", "용접", "용단", "화기", "인화", "가스", "방폭"],
    "electrical": ["전기", "감전", "활선", "정전", "충전", "배전", "분전", "접지", "누전", "시설"],
    "forestry_agri": ["벌목", "임업", "조경", "수목", "농업", "예초", "벌채", "체인톱"],
    "kitchen_food": ["주방", "조리", "식품", "음식", "화상", "절단", "서비스", "기구"],
    "general_facility": ["시설", "관리", "안전", "점검", "작업", "추락", "예방", "보건", "건설", "위험"],
}

GENERIC_GUIDE_RE = re.compile(r"안전작업|안전관리|위험성평가|보건|예방|표준|기술지원|지침|점검|기계|설비|작업")


def _fallback_decode_shard(shard: Dict[str, Any]) -> List[Dict[str, Any]]:
    """Minimal lossless kosha-shard-v4 decoder used only if update_kosha_db cannot be imported."""
    s_dict = shard.get("s_dict") or []
    f_dict = shard.get("f_dict") or []
    m_dict = shard.get("m_dict") or []
    ind = shard.get("industry", "건설현장")
    st_map = {"F": "FATALITY", "S": "SIF", "C": "CASE"}
    ms_map = {"O": "kosha_sif_official", "M": "kosha_sif_matched"}

    def get_s(val: Any) -> str:
        if isinstance(val, int) and 0 <= val < len(s_dict):
            return str(s_dict[val])
        return str(val or "")

    def get_f(val: Any) -> str:
        if isinstance(val, int) and 0 <= val < len(f_dict):
            return str(f_dict[val])
        return str(val or "")

    out = []
    for row in shard.get("cases", []):
        if not isinstance(row, dict):
            continue
        hf_val = get_f(row["hf"]) if "hf" in row else ""
        ti_val = get_f(row["ti"]) if "ti" in row else hf_val
        st = st_map.get(row.get("st", "C"), "CASE")
        w_val = get_s(row.get("w"))
        pm_raw = row.get("pm")
        pm = [m_dict[i] for i in pm_raw if isinstance(i, int) and 0 <= i < len(m_dict)] if isinstance(pm_raw, list) else []
        rec: Dict[str, Any] = {
            "id": str(row.get("id", "")),
            "source_type": st,
            "industry": ind,
            "work_type": w_val,
            "equipment": get_s(row.get("e")),
            "hazard_type": get_s(row.get("h")),
            "sub_process": get_s(row.get("sp")),
            "trade_grp": get_s(row.get("tg")),
            "eq_grp": get_s(row.get("eg")),
            "rf_cat": get_s(row.get("rf")),
            "legal_grp": get_s(row.get("lg")) or w_val,
            "hazard_factor": hf_val,
            "title": ti_val,
            "overview_raw": str(row.get("ov") or ""),
            "occurred_date": str(row.get("od") or ""),
            "high_risk_work": get_s(row.get("hw")),
            "preventive_measures": pm,
            "measure_source": ms_map.get(row.get("ms", ""), "kosha_sif_official" if st == "SIF" else "equip_standard"),
        }
        for dst_key, src_key in (
            ("eq_sub_grp", "esg"),
            ("eq_part", "ep"),
            ("sub_process_detail", "spd"),
            ("task_action", "ta"),
            ("cause_mechanism", "cm"),
            ("mapping_tier", "mt"),
            ("fallback_reason", "fr"),
        ):
            if src_key in row:
                v = get_s(row[src_key])
                if v:
                    rec[dst_key] = v
        out.append(rec)
    return out


def _load_all_records(data_dir: Path) -> List[Dict[str, Any]]:
    records: List[Dict[str, Any]] = []
    shard_paths = [data_dir / name for name in DEFAULT_SHARDS if (data_dir / name).exists()]
    if not shard_paths:
        shard_paths = sorted(Path(p) for p in glob.glob(str(data_dir / SHARD_GLOB)))
    for sp in shard_paths:
        with sp.open("r", encoding="utf-8") as f:
            shard = json.load(f)
        if _ukd is not None and hasattr(_ukd, "_decode_shard_cases"):
            records.extend(_ukd._decode_shard_cases(shard))
        else:
            records.extend(_fallback_decode_shard(shard))
    return records


def _load_composite_matrix_coverage(repo_root: Path) -> Dict[str, Any]:
    path = repo_root / "src" / "data" / "compositeHazardMatrix.ts"
    if not path.exists():
        return {"present": False, "path": "src/data/compositeHazardMatrix.ts", "entries": 0}
    try:
        txt = path.read_text(encoding="utf-8")
        # Count object entries with id/key fields heuristically
        ids = re.findall(r"\bid\s*:\s*['\"]([^'\"]+)['\"]", txt)
        return {
            "present": True,
            "path": "src/data/compositeHazardMatrix.ts",
            "entries": len(set(ids)),
            "bytes": len(txt.encode("utf-8")),
        }
    except Exception:
        return {"present": False, "path": "src/data/compositeHazardMatrix.ts", "entries": 0}


_SUBTYPE_REQUIRED_KEYWORDS: Dict[str, Tuple[str, ...]] = {
    "roof_skylight:채광창(밟음·교체)": ("채광창", "덮개", "안전발판", "선라이트"),
    "edge_opening:바닥·승강로·피트 개구부": ("개구부", "덮개", "울타리", "안전난간", "추락방호망"),
}


def _load_fine_hazard_overrides_coverage(repo_root: Path, bucket_keys: Set[str]) -> Dict[str, Any]:
    path = repo_root / "src" / "data" / "fineHazardOverrides.ts"
    total_buckets = len(bucket_keys) or 45
    if not path.exists():
        return {
            "present": False,
            "path": "src/data/fineHazardOverrides.ts",
            "covered": 0,
            "total_buckets": total_buckets,
            "coverage_pct": 0.0,
        }
    try:
        txt = path.read_text(encoding="utf-8")
        # Support canonical `eq_grp::eq_sub_grp` (FINE_HAZARD_OVERRIDES) and `eq_grp:eq_sub_grp`
        raw_pairs = re.findall(r"['\"]([a-z_]+):{1,2}([^'\"]+)['\"]", txt)
        raw_keys = {f"{eg}:{esg}" for eg, esg in raw_pairs}
        matched = raw_keys & bucket_keys if bucket_keys else raw_keys
        covered = len(matched)
        return {
            "present": True,
            "path": "src/data/fineHazardOverrides.ts",
            "covered": covered,
            "total_buckets": total_buckets,
            "coverage_pct": round((covered / total_buckets * 100), 1) if total_buckets else 0.0,
            "raw_keys": len(raw_keys),
            "bytes": len(txt.encode("utf-8")),
        }
    except Exception:
        return {
            "present": False,
            "path": "src/data/fineHazardOverrides.ts",
            "covered": 0,
            "total_buckets": total_buckets,
            "coverage_pct": 0.0,
        }


def _check_fine_measure_alignment(rec: Dict[str, Any]) -> Tuple[bool, bool, str]:
    """
    Checks subtype-level measure compatibility and keyword alignment for a fine record.
    Returns `(is_conflict_free, is_keyword_aligned, issue_code)`.
    """
    eg = (rec.get("eq_grp") or "").strip()
    esg = (rec.get("eq_sub_grp") or "").strip()
    pm = rec.get("preventive_measures") or []
    ms = (rec.get("measure_source") or "equip_standard").strip()
    if not esg or not pm:
        return True, bool(ms in ("kosha_sif_official", "kosha_sif_matched") and len(pm) >= 2), ""

    esg_key = f"{eg}:{esg}"
    pm_comp = re.sub(r"\s+", "", " ".join(pm))
    target_comp = re.sub(
        r"\s+",
        "",
        f"{rec.get('equipment', '')} {rec.get('title', '')} {rec.get('overview_raw', '')}",
    )

    if esg_key == "awp:시저형(수직/실내)":
        if ("아웃트리거" in pm_comp or "아우트리거" in pm_comp) and not any(
            k in target_comp for k in ("아웃트리거", "아우트리거")
        ):
            return False, False, "SCISSOR_OUTRIGGER_LEAK"
    elif esg_key == "crane_rigging:타워크레인":
        if ("아웃트리거" in pm_comp or "아우트리거" in pm_comp) and not any(
            k in target_comp for k in ("아웃트리거", "아우트리거")
        ):
            return False, False, "TOWER_OUTRIGGER_LEAK"
    elif esg_key == "mixer_machine_tool:산업용 로봇":
        if ("둥근톱" in pm_comp or "목재" in pm_comp) and not any(
            k in target_comp for k in ("둥근톱", "목재")
        ):
            return False, False, "ROBOT_SAW_LEAK"
    elif esg_key == "mixer_machine_tool:목재·둥근톱":
        if "로봇" in pm_comp and "로봇" not in target_comp:
            return False, False, "SAW_ROBOT_LEAK"

    req_kws = _SUBTYPE_REQUIRED_KEYWORDS.get(esg_key)
    if req_kws:
        return True, any(k in pm_comp for k in req_kws), ""
    return True, (ms in ("kosha_sif_official", "kosha_sif_matched") and len(pm) >= 2), ""


def _check_group_hard_integrity(
    refs_legal: Dict[str, Any],
    refs_i18n: Dict[str, Any],
) -> Tuple[Dict[str, List[str]], Dict[str, str], Dict[str, str], Dict[str, str]]:
    """Pre-computes group-level structural hard issues and concatenated law/guide texts."""
    groups = refs_legal.get("groups") or {}
    laws_map = refs_legal.get("laws_by_id") or {}
    notices_map = refs_legal.get("notices_by_id") or {}
    guides_map = refs_legal.get("guides_by_no") or {}
    i18n_groups = refs_i18n.get("groups") or {}

    group_issues: Dict[str, List[str]] = {}
    group_law_text: Dict[str, str] = {}
    group_guide_text: Dict[str, str] = {}
    group_flags: Dict[str, str] = {}

    for gk, gv in groups.items():
        issues: List[str] = []
        law_ids = [lid for lid in (gv.get("law_ids") or []) if lid in laws_map and (laws_map[lid].get("content") or "").strip()]
        if not law_ids:
            issues.append("NO_TIER1_LAW")
        if len(gv.get("law_ids") or []) != len(law_ids):
            issues.append("DANGLING_OR_EMPTY_LAW")

        qr_list = gv.get("qr_media") or []
        if len(qr_list) < 4:
            issues.append(f"QR_LT_4({len(qr_list)})")

        i18n_obj = i18n_groups.get(gk)
        i18n_cnt = sum(len(v) for v in (i18n_obj or {}).values() if isinstance(v, list)) if isinstance(i18n_obj, dict) else 0
        if gk not in i18n_groups or i18n_cnt == 0:
            issues.append("MISSING_I18N_GROUP")

        guide_refs = gv.get("guides") or []
        valid_guides = [guides_map[g.get("no")] for g in guide_refs if g.get("no") in guides_map]
        if len(guide_refs) != len(valid_guides):
            issues.append("DANGLING_GUIDE")

        group_issues[gk] = issues

        law_parts = []
        for lid in law_ids:
            lo = laws_map[lid]
            law_parts.append(f"{lo.get('title', '')} {lo.get('short_label', '')} {lo.get('content', '')}")
        for nid in (gv.get("notice_ids") or []):
            if nid in notices_map:
                no = notices_map[nid]
                law_parts.append(f"{no.get('title', '')} {no.get('content', '')[:300]}")
        group_law_text[gk] = " ".join(law_parts)

        guide_parts = [f"{g.get('name', '')}" for g in valid_guides]
        group_guide_text[gk] = " ".join(guide_parts)

        flags = []
        if law_ids:
            flags.append("L")
        if valid_guides:
            flags.append("G")
        if len(qr_list) >= 4:
            flags.append("Q")
        if i18n_cnt > 0:
            flags.append("I")
        group_flags[gk] = "".join(flags)

    return group_issues, group_law_text, group_guide_text, group_flags


def _score_record(
    rec: Dict[str, Any],
    legal_groups: Dict[str, Any],
    group_issues: Dict[str, List[str]],
    group_law_text: Dict[str, str],
    group_guide_text: Dict[str, str],
    group_flags: Dict[str, str],
) -> Tuple[float, Dict[str, float], List[str]]:
    """Returns `(total_score_0_100, axis_scores, hard_conflicts_for_record)`."""
    lg = (rec.get("legal_grp") or rec.get("work_type") or "").strip()
    eg = (rec.get("eq_grp") or "general_facility").strip()
    hz = (rec.get("hazard_type") or "").strip()
    rf = (rec.get("rf_cat") or "").strip()
    wt = (rec.get("work_type") or "").strip()
    eq = (rec.get("equipment") or "").strip()
    sp = (rec.get("sub_process") or "").strip()
    ti = (rec.get("title") or "").strip()
    ov = (rec.get("overview_raw") or "").strip()
    ms = (rec.get("measure_source") or "equip_standard").strip()
    pm = rec.get("preventive_measures") or []

    conflicts: List[str] = []

    # ---- Hard Conflict Checks ----
    if not lg or lg not in legal_groups:
        conflicts.append(f"DANGLING_LEGAL_GRP:{lg or '<empty>'}")
        return 0.0, {"A": 0.0, "B": 0.0, "C": 0.0, "D": 0.0}, conflicts

    for gi in group_issues.get(lg, []):
        if gi in ("NO_TIER1_LAW", "MISSING_I18N_GROUP", "DANGLING_OR_EMPTY_LAW", "DANGLING_GUIDE") or gi.startswith("QR_LT_4"):
            conflicts.append(f"GROUP_{gi}:{lg}")

    is_elec = "감전" in hz or rf == "RF_ELECTRIC_ARC_SHOCK"
    is_asphyx = "질식" in hz or "산소결핍" in hz or rf == "RF_CONFINED_GAS_ASPHYX"
    is_fire = "화재" in hz or "폭발" in hz or rf == "RF_FIRE_EXPLOSION_VAPOR"
    is_lethal_override = is_elec or is_asphyx or is_fire

    if is_elec and lg not in LETHAL_ELEC_GROUPS:
        conflicts.append(f"HZ_LG_ELEC:{hz}->{lg}")
    elif is_asphyx and lg not in LETHAL_ASPHYX_GROUPS:
        conflicts.append(f"HZ_LG_ASPHYX:{hz}->{lg}")
    elif is_fire and lg not in LETHAL_FIRE_GROUPS:
        conflicts.append(f"HZ_LG_FIRE:{hz}->{lg}")

    # Explicit crane sub-type confusion guard
    if not is_lethal_override:
        if eg == "crane_rigging" and lg == "천장크레인·호이스트 작업":
            conflicts.append(f"CRANE_CONFUSION:crane_rigging->{lg}")
        elif eg == "overhead_hoist" and lg == "타워크레인·양중 작업":
            conflicts.append(f"CRANE_CONFUSION:overhead_hoist->{lg}")
        else:
            allowed = STRICT_EQ_ALLOWED_LEGAL.get(eg)
            if allowed and lg not in allowed:
                conflicts.append(f"EQ_LG_INCOMPAT:{eg}->{lg}")

    # ---- Axis A (35 pts): eq_grp <-> legal_grp canonical alignment ----
    score_a = 0.0
    if is_lethal_override:
        if (is_elec and lg in LETHAL_ELEC_GROUPS) or (is_asphyx and lg in LETHAL_ASPHYX_GROUPS) or (is_fire and lg in LETHAL_FIRE_GROUPS):
            score_a = 35.0
        else:
            score_a = 0.0
    elif eg == "electrical":
        score_a = 35.0 if lg in LETHAL_ELEC_GROUPS else 10.0
    elif lg in EQ_GRP_PRIMARY_LEGAL.get(eg, set()):
        score_a = 35.0
    elif wt == "철거·해체 작업" and lg == "철거·해체 작업":
        score_a = 33.0
    elif lg in EQ_GRP_SECONDARY_LEGAL.get(eg, set()):
        score_a = 28.0
    elif eg == "general_facility":
        score_a = 24.0
    else:
        score_a = 10.0

    # ---- Axis B (25 pts): hazard_type / rf_cat <-> laws_by_id keyword alignment ----
    law_txt = group_law_text.get(lg, "")
    hz_kws = HAZARD_LAW_KEYWORDS.get(hz, HAZARD_LAW_KEYWORDS["기타"])
    rf_kws = RF_LAW_KEYWORDS.get(rf, [])
    hz_hits = sum(1 for k in hz_kws if k in law_txt)
    rf_hits = sum(1 for k in rf_kws if k in law_txt) if rf_kws else 0

    if not law_txt:
        score_b = 0.0
    else:
        # Generous but discriminating curve
        b_hz = min(17.0, 7.0 + hz_hits * 3.5) if hz_hits > 0 else 4.0
        b_rf = min(8.0, 3.0 + rf_hits * 2.5) if rf_hits > 0 else (4.0 if hz_hits >= 2 else 2.0)
        score_b = min(25.0, b_hz + b_rf)

    # ---- Axis C (20 pts): Front eq/measures/overview <-> guides_by_no topic alignment ----
    guide_txt = group_guide_text.get(lg, "")
    if not guide_txt:
        score_c = 0.0
    else:
        eg_g_kws = EQ_GRP_GUIDE_KEYWORDS.get(eg, ["안전", "작업"])
        g_hits = sum(1 for k in eg_g_kws if k in guide_txt)
        front_txt = f"{eq} {wt} {sp} {ti} {' '.join(pm[:3])} {ov[:180]}"
        # Extract meaningful 2+ char Korean nouns/tokens from guide names
        guide_tokens = {
            tok for tok in re.findall(r"[가-힣]{2,}", guide_txt)
            if tok not in ("관한", "위한", "대한", "기술", "지원", "규정", "작업", "안전", "표준", "지침", "보건", "예방", "설치", "사용", "및", "등")
        }
        front_hits = sum(1 for tok in guide_tokens if tok in front_txt)
        if g_hits >= 2 or (g_hits >= 1 and front_hits >= 1):
            score_c = min(20.0, 15.0 + min(5.0, g_hits * 1.5 + front_hits * 1.0))
        elif g_hits == 1 or front_hits >= 1:
            score_c = min(16.0, 12.0 + front_hits * 1.5)
        elif GENERIC_GUIDE_RE.search(guide_txt):
            score_c = 11.0
        else:
            score_c = 8.0

    # ---- Axis D (20 pts): Back completeness (law, guide, QR4+, i18n) & measure linkage ----
    flags = group_flags.get(lg, "")
    score_d = 0.0
    if "L" in flags:
        score_d += 5.0
    if "G" in flags:
        score_d += 4.0
    if "Q" in flags:
        score_d += 5.0
    if "I" in flags:
        score_d += 3.0
    if ms in ("kosha_sif_official", "kosha_sif_matched") and len(pm) >= 2:
        score_d += 3.0
    elif ms in ("kosha_sif_official", "kosha_sif_matched") and len(pm) >= 1:
        score_d += 2.0
    else:
        score_d += 1.0

    total = round(min(100.0, score_a + score_b + score_c + score_d), 1)
    return total, {"A": round(score_a, 1), "B": round(score_b, 1), "C": round(score_c, 1), "D": round(score_d, 1)}, conflicts


def _percentile(sorted_vals: List[float], pct: float) -> float:
    if not sorted_vals:
        return 0.0
    idx = (len(sorted_vals) - 1) * pct
    lo = int(math.floor(idx))
    hi = int(math.ceil(idx))
    if lo == hi:
        return sorted_vals[lo]
    return sorted_vals[lo] + (sorted_vals[hi] - sorted_vals[lo]) * (idx - lo)


def run_audit(
    repo_root: Path,
    warn_threshold: float = 60.0,
    target_avg: float = 85.0,
) -> Dict[str, Any]:
    data_dir = repo_root / "public" / "data"
    with (data_dir / "refs_legal.json").open("r", encoding="utf-8") as f:
        refs_legal = json.load(f)
    with (data_dir / "refs_media_i18n.json").open("r", encoding="utf-8") as f:
        refs_i18n = json.load(f)

    records = _load_all_records(data_dir)
    comp_matrix = _load_composite_matrix_coverage(repo_root)
    legal_groups = refs_legal.get("groups") or {}

    group_issues, group_law_text, group_guide_text, group_flags = _check_group_hard_integrity(refs_legal, refs_i18n)

    # Also verify global group-level structural issues independent of whether a record hits them
    global_group_issues = {gk: issues for gk, issues in group_issues.items() if issues}

    all_scores: List[float] = []
    axis_totals = {"A": 0.0, "B": 0.0, "C": 0.0, "D": 0.0}
    by_industry: Dict[str, List[float]] = defaultdict(list)
    by_legal_grp: Dict[str, List[float]] = defaultdict(list)
    by_bucket: Dict[Tuple[str, str, str, str], List[float]] = defaultdict(list)
    by_mapping_tier: Dict[str, List[float]] = defaultdict(list)
    by_eq_sub_grp: Dict[str, Dict[str, Any]] = defaultdict(
        lambda: {
            "scores": [],
            "measure_linked": 0,
            "conflict_free": 0,
            "aligned": 0,
            "incompatible": 0,
            "issue_types": Counter(),
        }
    )
    subtype_incompatible_total = 0
    reverse_mismatch_counts: Counter = Counter()
    reverse_mismatch_samples: List[Dict[str, Any]] = []

    hard_conflict_records: List[Dict[str, Any]] = []
    hard_conflict_types: Counter = Counter()
    warn_records: List[Dict[str, Any]] = []

    for rec in records:
        score, axes, conflicts = _score_record(
            rec, legal_groups, group_issues, group_law_text, group_guide_text, group_flags
        )
        all_scores.append(score)
        for ax in ("A", "B", "C", "D"):
            axis_totals[ax] += axes[ax]

        ind = rec.get("industry", "unknown")
        lg = rec.get("legal_grp") or rec.get("work_type") or "<empty>"
        eg = rec.get("eq_grp") or "unknown"
        hz = rec.get("hazard_type") or "unknown"
        mt = (rec.get("mapping_tier") or "parent_fallback").strip() or "parent_fallback"
        esg = (rec.get("eq_sub_grp") or "").strip()

        txt_all = f"{rec.get('title', '')} {rec.get('overview_raw', '')} {rec.get('hazard_factor', '')}"
        rev_code = ""
        if lg == "전기·활선·설비 작업" and hz not in ("감전", "화재·폭발") and not re.search(
            r"감전(?!\s*방지)|누전(?!\s*방지)|아크|단락|합선|(?<!미)(?<!비)통전|활선\s*접촉|활선\s*상태|활선\s*단자|충전부\s*접촉|전기\s*화상", txt_all
        ):
            rev_code = "REV_ELEC_NON_SHOCK"
        elif lg in ("밀폐공간·양생 작업", "화학물질·밀폐탱크 작업") and hz not in (
            "질식·중독", "화재·폭발", "익사", "이상온도·온열질환"
        ) and not re.search(
            r"질식(?!\s*방지)|산소\s*결핍|산소\s*부족|황화수소|일산화탄소|갈탄|유해가스(?!\s*감지기)|퍼지\s*가스|가스\s*중독|세척제.*노출|TMAH|세척조\s*내부|쓰러", txt_all
        ):
            rev_code = "REV_CONFINED_NON_GAS"
        elif lg == "화기·용접·폭발 작업" and hz not in (
            "화재·폭발", "이상온도·온열질환", "질식·중독"
        ) and not re.search(
            r"화재(?!\s*(?:감지기|방지|경보기))|폭발(?!\s*방지)|화상(?!\s*방지)|불티|유증기|점화|인화성|연소|용탕|고온\s*수증기|고온.*스팀|기밀\s*시험.*파열|압력\s*용기.*파열|열교환기.*파열|커버.*파열|스팀.*누설", txt_all
        ):
            rev_code = "REV_HOTWORK_NON_FIRE"
        if rev_code:
            reverse_mismatch_counts[rev_code] += 1
            if len(reverse_mismatch_samples) < 15:
                reverse_mismatch_samples.append({
                    "id": rec.get("id", ""),
                    "code": rev_code,
                    "industry": ind,
                    "eq_grp": eg,
                    "hazard_type": hz,
                    "legal_grp": lg,
                })

        by_industry[ind].append(score)
        by_legal_grp[lg].append(score)
        by_bucket[(ind, eg, hz, lg)].append(score)
        by_mapping_tier[mt].append(score)

        if esg:
            esg_key = f"{eg}:{esg}"
            slot = by_eq_sub_grp[esg_key]
            slot["scores"].append(score)
            pm = rec.get("preventive_measures") or []
            ms = (rec.get("measure_source") or "equip_standard").strip()
            if ms in ("kosha_sif_official", "kosha_sif_matched") and len(pm) >= 2:
                slot["measure_linked"] += 1
            is_cf, is_aligned, issue_code = _check_fine_measure_alignment(rec)
            if is_cf:
                slot["conflict_free"] += 1
            else:
                slot["incompatible"] += 1
                slot["issue_types"][issue_code] += 1
                subtype_incompatible_total += 1
            if is_aligned:
                slot["aligned"] += 1

        if conflicts:
            for c in conflicts:
                hard_conflict_types[c.split(":")[0]] += 1
            if len(hard_conflict_records) < 30:
                hard_conflict_records.append({
                    "id": rec.get("id", ""),
                    "industry": ind,
                    "eq_grp": eg,
                    "hazard_type": hz,
                    "legal_grp": lg,
                    "score": score,
                    "conflicts": conflicts,
                })

        if score < warn_threshold:
            warn_records.append({
                "id": rec.get("id", ""),
                "industry": ind,
                "eq_grp": eg,
                "hazard_type": hz,
                "legal_grp": lg,
                "score": score,
                "axes": axes,
            })

    total_n = len(records)
    sorted_scores = sorted(all_scores)
    avg_score = round(sum(all_scores) / total_n, 2) if total_n else 0.0
    median_score = round(statistics.median(sorted_scores), 2) if sorted_scores else 0.0
    p10_score = round(_percentile(sorted_scores, 0.10), 2) if sorted_scores else 0.0

    # Total hard conflicts = record-level conflict instances (plus global unused group structural issues if any)
    hard_conflicts_count = sum(hard_conflict_types.values())
    for gk, issues in global_group_issues.items():
        if gk not in by_legal_grp:
            for gi in issues:
                hard_conflict_types[f"UNUSED_GROUP_{gi}"] += 1
                hard_conflicts_count += 1

    ind_summary = {
        k: {
            "count": len(vals),
            "avg_score": round(sum(vals) / len(vals), 2),
            "warn_count": sum(1 for v in vals if v < warn_threshold),
        }
        for k, vals in sorted(by_industry.items(), key=lambda kv: -len(kv[1]))
    }
    lg_summary = {
        k: {
            "count": len(vals),
            "avg_score": round(sum(vals) / len(vals), 2),
            "warn_count": sum(1 for v in vals if v < warn_threshold),
        }
        for k, vals in sorted(by_legal_grp.items(), key=lambda kv: sum(kv[1]) / len(kv[1]))
    }

    tier_summary = {
        t: {
            "count": len(by_mapping_tier.get(t, [])),
            "avg_score": round(sum(by_mapping_tier[t]) / len(by_mapping_tier[t]), 2) if by_mapping_tier.get(t) else 0.0,
            "warn_count": sum(1 for v in by_mapping_tier.get(t, []) if v < warn_threshold),
        }
        for t in ("fine", "parent_fallback", "ambiguous_deferred")
    }
    fine_bucket_summary = {
        esg_key: {
            "count": len(slot["scores"]),
            "avg_score": round(sum(slot["scores"]) / len(slot["scores"]), 2) if slot["scores"] else 0.0,
            "measure_linked_count": slot["measure_linked"],
            "measure_linked_pct": round(slot["measure_linked"] / len(slot["scores"]) * 100, 1) if slot["scores"] else 0.0,
            "conflict_free_pct": round(slot["conflict_free"] / len(slot["scores"]) * 100, 1) if slot["scores"] else 0.0,
            "alignment_rate_pct": round(slot["aligned"] / len(slot["scores"]) * 100, 1) if slot["scores"] else 0.0,
            "incompatible_count": slot["incompatible"],
            "issue_types": dict(slot["issue_types"]),
        }
        for esg_key, slot in sorted(
            by_eq_sub_grp.items(),
            key=lambda kv: (kv[1]["aligned"] / len(kv[1]["scores"]) if kv[1]["scores"] else 0.0, -len(kv[1]["scores"])),
        )
    }
    fine_overrides_cov = _load_fine_hazard_overrides_coverage(repo_root, set(by_eq_sub_grp.keys()))

    lowest_buckets = [
        {
            "industry": bk[0],
            "eq_grp": bk[1],
            "hazard_type": bk[2],
            "legal_grp": bk[3],
            "count": len(vals),
            "avg_score": round(sum(vals) / len(vals), 2),
            "min_score": round(min(vals), 1),
        }
        for bk, vals in sorted(by_bucket.items(), key=lambda kv: (sum(kv[1]) / len(kv[1]), -len(kv[1])))[:10]
    ]

    axis_avgs = {
        ax: round(axis_totals[ax] / total_n, 2) if total_n else 0.0
        for ax in ("A", "B", "C", "D")
    }

    return {
        "total_records": total_n,
        "refs_summary": {
            "legal_groups": len(legal_groups),
            "laws_by_id": len(refs_legal.get("laws_by_id") or {}),
            "notices_by_id": len(refs_legal.get("notices_by_id") or {}),
            "guides_by_no": len(refs_legal.get("guides_by_no") or {}),
            "i18n_groups": len(refs_i18n.get("groups") or {}),
            "i18n_media_total": sum(
                len(v) for lm in (refs_i18n.get("groups") or {}).values() for v in lm.values() if isinstance(v, list)
            ),
        },
        "composite_hazard_matrix": comp_matrix,
        "thresholds": {
            "warn_threshold": warn_threshold,
            "target_avg": target_avg,
        },
        "hard_conflicts": hard_conflicts_count,
        "hard_conflict_types": dict(hard_conflict_types),
        "hard_conflict_samples": hard_conflict_records[:20],
        "global_group_issues": global_group_issues,
        "score_summary": {
            "avg": avg_score,
            "median": median_score,
            "p10": p10_score,
            "min": round(sorted_scores[0], 1) if sorted_scores else 0.0,
            "max": round(sorted_scores[-1], 1) if sorted_scores else 0.0,
            "meets_target_avg": avg_score >= target_avg,
            "warn_count": len(warn_records),
            "warn_pct": round(len(warn_records) / total_n * 100, 2) if total_n else 0.0,
            "axis_avgs": axis_avgs,
        },
        "fine_coherence_summary": {
            "by_mapping_tier": tier_summary,
            "eq_sub_grp_bucket_count": len(fine_bucket_summary),
            "subtype_incompatible_total": subtype_incompatible_total,
            "fine_hazard_overrides": fine_overrides_cov,
            "by_eq_sub_grp": fine_bucket_summary,
        },
        "reverse_hazard_legal_mismatches": {
            "total": sum(reverse_mismatch_counts.values()),
            "by_code": dict(reverse_mismatch_counts),
            "samples": reverse_mismatch_samples,
        },
        "by_industry": ind_summary,
        "by_legal_grp": lg_summary,
        "lowest_buckets_top10": lowest_buckets,
        "warn_samples": sorted(warn_records, key=lambda x: x["score"])[:15],
    }


def _render_markdown(report: Dict[str, Any]) -> str:
    ss = report["score_summary"]
    rs = report["refs_summary"]
    th = report["thresholds"]
    ax = ss["axis_avgs"]
    lines = [
        "# 1면↔2면 Coherence Score & Hard-Conflict 감사 리포트",
        "",
        f"- **전체 감사 건수:** {report['total_records']:,}건",
        f"- **참조 자산:** 법령 {rs['legal_groups']}그룹 · 법령조문 {rs['laws_by_id']}건 · 고시 {rs['notices_by_id']}건 · KOSHA GUIDE {rs['guides_by_no']}건 · 다국어 {rs['i18n_groups']}그룹({rs['i18n_media_total']}건)",
        f"- **Hard Conflicts:** **{report['hard_conflicts']}건**",
        f"- **Coherence Score:** 평균 **{ss['avg']}점** (목표 {th['target_avg']}점 {'달성' if ss['meets_target_avg'] else '미달'}) / 중앙값 **{ss['median']}점** / p10 **{ss['p10']}점** (최저 {ss['min']} · 최고 {ss['max']})",
        f"- **축별 평균:** A(설비↔법령 35) `{ax['A']}` · B(재해↔조문 25) `{ax['B']}` · C(1면↔지침 20) `{ax['C']}` · D(완전성·대책연계 20) `{ax['D']}`",
        f"- **경고 건수(`< {th['warn_threshold']}점`):** {ss['warn_count']:,}건 ({ss['warn_pct']}%)",
        "",
    ]
    cm = report.get("composite_hazard_matrix") or {}
    if cm.get("present"):
        lines.append(f"- **복합위험 매트릭스(`{cm['path']}`):** 존재 (항목 {cm['entries']}개)")
        lines.append("")

    if report["hard_conflict_types"]:
        lines.append("## Hard Conflict 유형")
        for k, v in sorted(report["hard_conflict_types"].items(), key=lambda kv: -kv[1]):
            lines.append(f"- `{k}`: {v}건")
        lines.append("")

    lines.append("## 업종별 평균 점수")
    lines.append("| 업종 | 건수 | 평균 점수 | 경고 건수 |")
    lines.append("|---|---:|---:|---:|")
    for ind, st in report["by_industry"].items():
        lines.append(f"| {ind} | {st['count']:,} | {st['avg_score']} | {st['warn_count']:,} |")
    lines.append("")

    lines.append("## 법령그룹별 평균 점수")
    lines.append("| 법령그룹 | 건수 | 평균 점수 | 경고 건수 |")
    lines.append("|---|---:|---:|---:|")
    for lg, st in report["by_legal_grp"].items():
        lines.append(f"| {lg} | {st['count']:,} | {st['avg_score']} | {st['warn_count']:,} |")
    lines.append("")

    lines.append("## 하위 점수 버킷 Top 10")
    lines.append("| 업종 | 설비그룹 | 재해유형 | 법령그룹 | 건수 | 평균 | 최저 |")
    lines.append("|---|---|---|---|---:|---:|---:|")
    for b in report["lowest_buckets_top10"]:
        lines.append(f"| {b['industry']} | `{b['eq_grp']}` | {b['hazard_type']} | {b['legal_grp']} | {b['count']} | {b['avg_score']} | {b['min_score']} |")
    lines.append("")

    fcs = report.get("fine_coherence_summary") or {}
    if fcs:
        fho = fcs.get("fine_hazard_overrides") or {}
        lines.append("## 세분 계층 Coherence & 대책 정합성 요약 (`fine_coherence_summary`)")
        lines.append(f"- **세분 `eq_sub_grp` 버킷:** {fcs.get('eq_sub_grp_bucket_count', 0)}개")
        lines.append(f"- **세분 아형 비호환 대책 건수:** {fcs.get('subtype_incompatible_total', 0)}건")
        lines.append(
            f"- **세분 오버라이드(`{fho.get('path', 'src/data/fineHazardOverrides.ts')}`):** "
            + (
                f"존재 (**{fho.get('covered', 0)} / {fho.get('total_buckets', 45)}**, {fho.get('coverage_pct', 0.0)}%)"
                if fho.get("present")
                else f"미존재 (0 / {fho.get('total_buckets', 45)})"
            )
        )
        lines.append("")
        lines.append("### `mapping_tier`별 평균 점수")
        lines.append("| mapping_tier | 건수 | 평균 점수 | 경고 건수 |")
        lines.append("|---|---:|---:|---:|")
        for tier, st in (fcs.get("by_mapping_tier") or {}).items():
            lines.append(f"| `{tier}` | {st['count']:,} | {st['avg_score']} | {st['warn_count']:,} |")
        lines.append("")
        lines.append("### `eq_sub_grp` 대책 정합률 (하위 10개 버킷)")
        lines.append("| 세분 버킷 | 건수 | 평균 점수 | SIF연계율 | 비호환0% | 정합률 | 비호환 건수 |")
        lines.append("|---|---:|---:|---:|---:|---:|---:|")
        for esg_k, st in list((fcs.get("by_eq_sub_grp") or {}).items())[:10]:
            lines.append(
                f"| `{esg_k}` | {st['count']:,} | {st['avg_score']} | {st['measure_linked_pct']}% | "
                f"{st['conflict_free_pct']}% | {st['alignment_rate_pct']}% | {st['incompatible_count']} |"
            )
        lines.append("")
    return "\n".join(lines)


def _print_console(report: Dict[str, Any]) -> None:
    ss = report["score_summary"]
    rs = report["refs_summary"]
    th = report["thresholds"]
    ax = ss["axis_avgs"]
    print(
        f"[Coherence Audit] 총={report['total_records']:,}건 | "
        f"법령={rs['legal_groups']}그룹({rs['laws_by_id']}조문·{rs['guides_by_no']}지침) | "
        f"다국어={rs['i18n_groups']}그룹({rs['i18n_media_total']}건)"
    )
    print(
        f"  Hard Conflicts: {report['hard_conflicts']}건"
        + (f" ({report['hard_conflict_types']})" if report["hard_conflict_types"] else "")
    )
    print(
        f"  Coherence Score: 평균={ss['avg']} (목표 {th['target_avg']}) | "
        f"중앙값={ss['median']} | p10={ss['p10']} | 최저={ss['min']} | 최고={ss['max']} | "
        f"경고(<{th['warn_threshold']})={ss['warn_count']}건 ({ss['warn_pct']}%)"
    )
    print(f"  축별 평균: A={ax['A']}/35 · B={ax['B']}/25 · C={ax['C']}/20 · D={ax['D']}/20")
    print("  업종별 평균:", {k: v["avg_score"] for k, v in report["by_industry"].items()})
    rm = report.get("reverse_hazard_legal_mismatches") or {}
    print(f"  [Reverse Cross-Domain Mismatch] total={rm.get('total', 0)}건 {rm.get('by_code', {})}")
    fcs = report.get("fine_coherence_summary") or {}
    if fcs:
        fho = fcs.get("fine_hazard_overrides") or {}
        print(
            "  [Fine Coherence] "
            + f"tiers={ {k: (v['count'], v['avg_score']) for k, v in (fcs.get('by_mapping_tier') or {}).items()} } | "
            + f"buckets={fcs.get('eq_sub_grp_bucket_count', 0)} | "
            + f"subtype_incompat={fcs.get('subtype_incompatible_total', 0)} | "
            + f"fineHazardOverrides={fho.get('covered', 0)}/{fho.get('total_buckets', 45)}"
            + (" (present)" if fho.get("present") else " (absent)")
        )
        low_esg = list((fcs.get("by_eq_sub_grp") or {}).items())[:5]
        if low_esg:
            print("  세분 버킷 대책 정합률 (하위 5개):")
            for esg_k, st in low_esg:
                print(
                    f"    - {esg_k}: n={st['count']}, avg={st['avg_score']}, "
                    f"align={st['alignment_rate_pct']}%, cf={st['conflict_free_pct']}%, incompat={st['incompatible_count']}"
                )
    print("  법령그룹별 평균 (하위 5개):")
    for lg, st in list(report["by_legal_grp"].items())[:5]:
        print(f"    - {lg}: avg={st['avg_score']} (n={st['count']}, warn={st['warn_count']})")
    print("  하위 점수 버킷 Top 10:")
    for b in report["lowest_buckets_top10"]:
        print(
            f"    - ({b['industry']}, {b['eq_grp']}, {b['hazard_type']}, {b['legal_grp']}): "
            f"n={b['count']}, avg={b['avg_score']}, min={b['min_score']}"
        )
    if report["hard_conflict_samples"]:
        print("  Hard Conflict 샘플:")
        for s in report["hard_conflict_samples"][:5]:
            print(f"    - {s['id']} ({s['industry']}|{s['eq_grp']}|{s['hazard_type']}->{s['legal_grp']}): {s['conflicts']}")


def main() -> int:
    parser = argparse.ArgumentParser(description="safety-edu 1면↔2면 Coherence Score & Hard-Conflict 자동 감사기")
    parser.add_argument("--strict", action="store_true", help="hard_conflicts > 0 일 때 exit 1")
    parser.add_argument("--warn-threshold", type=float, default=60.0, help="경고 점수 임계치 (기본: 60)")
    parser.add_argument("--target-avg", type=float, default=85.0, help="목표 평균 점수 (기본: 85.0)")
    parser.add_argument("--report-json", default="", help="JSON 리포트 저장 경로")
    parser.add_argument("--report-md", default="", help="Markdown 리포트 저장 경로")
    parser.add_argument("--repo-root", default=str(DEFAULT_REPO_ROOT), help="저장소 루트 경로")
    args = parser.parse_args()

    report = run_audit(
        repo_root=Path(args.repo_root),
        warn_threshold=args.warn_threshold,
        target_avg=args.target_avg,
    )
    _print_console(report)

    if args.report_json:
        out_j = Path(args.report_json)
        out_j.parent.mkdir(parents=True, exist_ok=True)
        out_j.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"  [SAVED] JSON 리포트: {out_j}")
    if args.report_md:
        out_m = Path(args.report_md)
        out_m.parent.mkdir(parents=True, exist_ok=True)
        out_m.write_text(_render_markdown(report), encoding="utf-8")
        print(f"  [SAVED] MD 리포트: {out_m}")

    if args.strict and report["hard_conflicts"] > 0:
        print(f"[FAIL] --strict 모드: Hard Conflict {report['hard_conflicts']}건 발견")
        return 1
    print("[PASS] Coherence 감사 완료" + (" (0 hard conflicts)" if report["hard_conflicts"] == 0 else ""))
    return 0


if __name__ == "__main__":
    sys.exit(main())
