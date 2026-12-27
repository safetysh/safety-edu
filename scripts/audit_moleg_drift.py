#!/usr/bin/env python3
"""
MOLEG Statutory Drift Auditor (scripts/audit_moleg_drift.py)

Detects numeric & mandatory-obligation conflicts (regulatory drift) between authoritative
산업안전보건기준에 관한 규칙 statutory text (`public/data/refs_legal.json` `laws_by_id`, or live
국가법령정보센터 `eflaw` API with `--live` + `LAW_OC`) and three downstream safety content targets:
  1. `src/engine/generator.ts` (`EQUIPMENT_PRIORITY_GUIDES` preventive_measures / tbm / ox / slogan)
  2. `src/data/compositeHazardMatrix.ts` (`right`, `note`, `question`, `answers`, `tbm_supplement`, excluding `wrong:`)
  3. `public/data/refs_legal.json` (`guides_by_no`, `notices_by_id`)
  4. `public/data/db_*.json` (`m_dict` preventive measure texts)

Security:
  - Never prints, logs, or writes raw values of `LAW_OC`, `DATA_GO_KR_API_KEY`, `KOSHA_API_KEY`, etc.
  - Zero modifications to `public/data/*` or `src/*`.
"""

import argparse
import copy
import glob
import json
import os
import re
import sys
import time
from typing import Any, Dict, List, Optional, Tuple

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
DEFAULT_REPO_ROOT = os.path.dirname(SCRIPT_DIR)
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

try:
    import update_kosha_db as kosha_db
except Exception:  # pragma: no cover - fallback when run standalone without imports
    kosha_db = None

SECRET_ENV_NAMES = (
    "LAW_OC",
    "DATA_GO_KR_API_KEY",
    "DATA_GO_KR_API_KEY2",
    "KOSHA_API_KEY",
    "KOSHA_SIF_API_KEY",
    "KOSHA_FATALITY_API_KEY",
)

# Verified statutory baselines used ONLY when an auxiliary article (e.g. 제13조, 제618조)
# is absent from local `refs_legal.json` during offline runs. Live `--live` runs always
# override these with verbatim MOLEG `eflaw` statutory text.
STATUTORY_BASELINES: Dict[str, Dict[str, str]] = {
    "R-13": {
        "article_no": "제13조",
        "title": "제13조 안전난간의 구조 및 설치요건",
        "content": (
            "1. 상부 난간대, 중간 난간대, 발끝막이판 및 난간기둥으로 구성할 것.\n"
            "2. 상부 난간대는 바닥면ㆍ발판 또는 경사로의 표면으로부터 90센티미터 이상 지점에 설치하고, "
            "상부 난간대를 120센티미터 이하에 설치하는 경우에는 중간 난간대는 상부 난간대와 바닥면등의 중간에 설치해야 하며, "
            "120센티미터 이상 지점에 설치하는 경우에는 중간 난간대를 2단 이상으로 균등하게 설치하고 난간의 상하 간격은 60센티미터 이하가 되도록 할 것.\n"
            "3. 발끝막이판은 바닥면등으로부터 10센티미터 이상의 높이를 유지할 것."
        ),
    },
    "R-43": {
        "article_no": "제43조",
        "title": "제43조 개구부 등의 방호 조치",
        "content": (
            "① 사업주는 작업발판 및 통로의 끝이나 개구부로서 근로자가 추락할 위험이 있는 장소에는 "
            "안전난간, 울타리, 수직형 추락방망 또는 덮개 등(이하 이 조에서 \"난간등\"이라 한다)의 방호 조치를 "
            "충분한 강도를 가진 구조로 튼튼하게 설치하여야 하며, 덮개를 설치하는 경우에는 뒤집히거나 떨어지지 않도록 설치하여야 한다. "
            "이 경우 어두운 장소에서도 알아볼 수 있도록 개구부임을 표시해야 하며, 수직형 추락방망은 한국산업표준에서 정하는 성능기준에 적합한 것을 사용해야 한다.\n"
            "② 사업주는 난간등을 설치하는 것이 매우 곤란하거나 작업의 필요상 임시로 난간등을 해체하여야 하는 경우 "
            "제42조제2항 각 호의 기준에 맞는 추락방호망을 설치하여야 한다."
        ),
    },
    "R-618": {
        "article_no": "제618조",
        "title": "제618조 정의",
        "content": (
            "3. \"적정공기\"란 산소농도의 범위가 18퍼센트 이상 23.5퍼센트 미만, "
            "이산화탄소의 농도가 1.5퍼센트 미만, 일산화탄소의 농도가 30피피엠 미만, "
            "황화수소의 농도가 10피피엠 미만인 수준의 공기를 말한다.\n"
            "4. \"산소결핍\"이란 공기 중의 산소농도가 18퍼센트 미만인 상태를 말한다."
        ),
    },
}

RULE_SPEC_MAP: Dict[str, Tuple[str, str]] = {
    "R-13": ("제13조", "안전난간의 구조 및 설치요건"),
    "R-42": ("제42조", "추락의 방지"),
    "R-43": ("제43조", "개구부 등의 방호 조치"),
    "R-45": ("제45조", "지붕 위에서의 위험 방지"),
    "R-186": ("제186조", "고소작업대 설치 등의 조치"),
    "R-319": ("제319조", "정전전로에서의 전기작업"),
    "R-321": ("제321조", "충전전로에서의 전기작업"),
    "R-339": ("제339조", "굴착면의 붕괴 등에 의한 위험방지"),
    "R-618": ("제618조", "정의(적정공기)"),
    "R-619-2": ("제619조의2", "산소 및 유해가스 농도의 측정 및 기록 등"),
}

HISTORICAL_CONTEXT_RE = re.compile(r"구\s*기준|구버전|개정\s*전|폐지|폐기|상충|자동\s*차단|사용\s*금지")
LADDER_HEIGHT_RE = re.compile(
    r"사다리[^\n.!?]{0,45}?(\d+(?:\.\d+)?)\s*(?:미터|m\b)",
    re.I,
)
# Also catch reverse phrasing like "3.5m 이하 ... 사다리"
LADDER_HEIGHT_REV_RE = re.compile(
    r"(\d+(?:\.\d+)?)\s*(?:미터|m\b)[^\n.!?]{0,20}?(?:이하|초과)[^\n.!?]{0,20}?사다리",
    re.I,
)
GUARDRAIL_UPPER_RANGE_RE = re.compile(
    r"상부\s*난간대(?:(?!중간|바닥면)[^\n.!?]){0,22}?(\d+(?:\.\d+)?)\s*[~∼\-–]\s*(\d+(?:\.\d+)?)\s*(?:센티미터|cm\b)",
    re.I,
)
GUARDRAIL_UPPER_SINGLE_RE = re.compile(
    r"상부\s*난간대(?:(?!중간|바닥면)[^\n.!?]){0,22}?(?:높이\s*)?(\d+(?:\.\d+)?)\s*(?:센티미터|cm\b)\s*이상",
    re.I,
)
TOEBOARD_CM_RE = re.compile(
    r"발끝막이판[^\n.!?]{0,25}?(\d+(?:\.\d+)?)\s*(?:센티미터|cm\b)",
    re.I,
)
ROOF_PLANK_CM_RE = re.compile(
    r"(?:지붕|채광창|슬레이트|선라이트|약한\s*재료)[^\n.!?]{0,45}?(?:발판|폭)[^\n.!?]{0,12}?(\d+(?:\.\d+)?)\s*(?:센티미터|cm\b)",
    re.I,
)
ROOF_PLANK_ALT_RE = re.compile(
    r"(?:지붕|채광창|슬레이트|선라이트|약한\s*재료)[^\n.!?]{0,35}?(\d+(?:\.\d+)?)\s*(?:센티미터|cm\b)\s*(?:이상)?\s*(?:의\s*)?(?:작업|안전)?발판",
    re.I,
)
OXYGEN_RANGE_RE = re.compile(
    r"산소(?:농도)?[^\n.!?]{0,20}?(\d+(?:\.\d+)?)\s*(?:%|퍼센트)?\s*[~∼\-–]\s*(\d+(?:\.\d+)?)\s*(?:%|퍼센트)",
    re.I,
)
OXYGEN_SINGLE_MIN_RE = re.compile(
    r"산소(?:농도)?[^\n.!?]{0,20}?(\d+(?:\.\d+)?)\s*(?:%|퍼센트)\s*(?:이상|미만)",
    re.I,
)
H2S_PPM_RE = re.compile(
    r"황화수소[^\n.!?]{0,20}?(\d+(?:\.\d+)?)\s*(?:ppm|피피엠)",
    re.I,
)
CO_PPM_RE = re.compile(
    r"일산화탄소[^\n.!?]{0,20}?(\d+(?:\.\d+)?)\s*(?:ppm|피피엠)",
    re.I,
)
FALL_NET_EXT_RE = re.compile(
    r"추락방호망[^\n.!?]{0,30}?내민\s*길이[^\n.!?]{0,15}?(\d+(?:\.\d+)?)\s*(?:미터|m\b)",
    re.I,
)


def collect_secrets() -> List[str]:
    vals = []
    for k in SECRET_ENV_NAMES:
        v = os.environ.get(k, "").strip()
        if v:
            vals.append(v)
    return vals


def mask_text(text: Any, secrets: List[str]) -> str:
    s = str(text)
    if kosha_db is not None:
        s = kosha_db.mask_secrets(s, secrets)
    else:
        for sec in secrets:
            if sec:
                s = s.replace(sec, "***")
    return s


def _parse_float(raw: str) -> Optional[float]:
    try:
        return float(raw)
    except (TypeError, ValueError):
        return None


def _fmt_num(val: float) -> str:
    return f"{int(val)}" if float(val).is_integer() else f"{val:g}"


def _extract_thresholds_from_laws(laws: Dict[str, Dict[str, Any]]) -> Dict[str, Any]:
    """
    Dynamically extracts statutory numeric standards from verbatim `산업안전보건기준에 관한 규칙`
    articles (either local `refs_legal.json`, live MOLEG `eflaw`, or `--test-fixture`).
    """
    def _txt(lid: str) -> str:
        node = laws.get(lid) or {}
        return str(node.get("content") or "")

    thresholds: Dict[str, Any] = {
        "ladder_max_m": 3.5,
        "guardrail_upper_min_cm": 90.0,
        "guardrail_upper_max_cm": 120.0,
        "toeboard_min_cm": 10.0,
        "roof_plank_min_cm": 30.0,
        "oxygen_min_pct": 18.0,
        "oxygen_max_pct": 23.5,
        "h2s_max_ppm": 10.0,
        "co_max_ppm": 30.0,
        "fall_net_min_ext_m": 3.0,
        "sources": {},
    }

    r42 = _txt("R-42")
    if r42:
        m = re.search(r"이동식\s*사다리를\s*설치한\s*바닥면에서\s*높이\s*(\d+(?:\.\d+)?)\s*(?:미터|m)\s*이하", r42)
        if m:
            thresholds["ladder_max_m"] = float(m.group(1))
        m_net = re.search(r"내민\s*길이는\s*벽면으로부터\s*(\d+(?:\.\d+)?)\s*(?:미터|m)\s*이상", r42)
        if m_net:
            thresholds["fall_net_min_ext_m"] = float(m_net.group(1))
        thresholds["sources"]["R-42"] = laws["R-42"].get("_source", "refs_legal")

    r13 = _txt("R-13")
    if r13:
        m_u1 = re.search(r"상부\s*난간대는[\s\S]{0,60}?(\d+(?:\.\d+)?)\s*(?:센티미터|cm)\s*이상", r13)
        if m_u1:
            thresholds["guardrail_upper_min_cm"] = float(m_u1.group(1))
        m_u2 = re.search(r"상부\s*난간대를\s*(\d+(?:\.\d+)?)\s*(?:센티미터|cm)\s*이하", r13)
        if m_u2:
            thresholds["guardrail_upper_max_cm"] = float(m_u2.group(1))
        m_tb = re.search(r"발끝막이판은[\s\S]{0,40}?(\d+(?:\.\d+)?)\s*(?:센티미터|cm)\s*이상", r13)
        if m_tb:
            thresholds["toeboard_min_cm"] = float(m_tb.group(1))
        thresholds["sources"]["R-13"] = laws["R-13"].get("_source", "refs_legal")

    r45 = _txt("R-45")
    if r45:
        m_rp = re.search(r"폭\s*(\d+(?:\.\d+)?)\s*(?:센티미터|cm)\s*이상", r45)
        if m_rp:
            thresholds["roof_plank_min_cm"] = float(m_rp.group(1))
        thresholds["sources"]["R-45"] = laws["R-45"].get("_source", "refs_legal")

    # Oxygen / H2S / CO standards are defined in 제618조 (cross-referenced by 제619조의2).
    # Also inspect 제619조의2 directly in case a fixture or future amendment states thresholds there.
    r618_text = _txt("R-619-2") + "\n" + _txt("R-618")
    m_o2 = re.search(
        r"산소(?:농도)?[^\n]{0,25}?(\d+(?:\.\d+)?)\s*(?:퍼센트|%)\s*이상\s*(\d+(?:\.\d+)?)\s*(?:퍼센트|%)\s*미만",
        r618_text,
    )
    if m_o2:
        thresholds["oxygen_min_pct"] = float(m_o2.group(1))
        thresholds["oxygen_max_pct"] = float(m_o2.group(2))
    m_h2s = re.search(r"황화수소[^\n]{0,20}?(\d+(?:\.\d+)?)\s*(?:피피엠|ppm)\s*미만", r618_text, re.I)
    if m_h2s:
        thresholds["h2s_max_ppm"] = float(m_h2s.group(1))
    m_co = re.search(r"일산화탄소[^\n]{0,20}?(\d+(?:\.\d+)?)\s*(?:피피엠|ppm)\s*미만", r618_text, re.I)
    if m_co:
        thresholds["co_max_ppm"] = float(m_co.group(1))
    if "R-618" in laws:
        thresholds["sources"]["R-618"] = laws["R-618"].get("_source", "refs_legal")
    if "R-619-2" in laws:
        thresholds["sources"]["R-619-2"] = laws["R-619-2"].get("_source", "refs_legal")

    for lid in ("R-43", "R-319", "R-321", "R-339", "R-186"):
        if lid in laws:
            thresholds["sources"][lid] = laws[lid].get("_source", "refs_legal")

    return thresholds


def load_local_laws(refs_path: str) -> Tuple[Dict[str, Dict[str, Any]], Dict[str, Any]]:
    with open(refs_path, "r", encoding="utf-8") as f:
        refs_data = json.load(f)
    laws: Dict[str, Dict[str, Any]] = {}
    for lid, obj in (refs_data.get("laws_by_id") or {}).items():
        copied = dict(obj)
        copied["_source"] = "refs_legal"
        laws[lid] = copied
    for lid, base in STATUTORY_BASELINES.items():
        if lid not in laws:
            laws[lid] = {
                "id": lid,
                "article_no": base["article_no"],
                "title": base["title"],
                "content": base["content"],
                "latest_amended_date": "",
                "_source": "statutory_baseline",
            }
    return laws, refs_data


def fetch_live_moleg_laws(law_oc: str, secrets: List[str]) -> Tuple[Dict[str, Dict[str, Any]], Dict[str, str]]:
    if kosha_db is None:
        raise RuntimeError("update_kosha_db 모듈을 불러올 수 없어 --live 조회를 수행할 수 없습니다.")

    search_data = kosha_db._get_json_with_retry(
        kosha_db.DEFAULT_LAW_SEARCH_URL,
        {
            "OC": law_oc,
            "target": "eflaw",
            "type": "JSON",
            "query": kosha_db.MOLEG_OSH_RULE_NAME,
            "nw": "3",
            "display": 20,
        },
        secrets,
        "MOLEG-DRIFT-SEARCH",
    )
    candidates = kosha_db._as_list((search_data.get("LawSearch") or {}).get("law"))
    exact = [
        c for c in candidates
        if isinstance(c, dict)
        and str(c.get("법령명한글") or "").strip() == kosha_db.MOLEG_OSH_RULE_NAME
        and str(c.get("현행연혁코드") or "").strip() == "현행"
    ]
    if not exact:
        exact = [
            c for c in candidates
            if isinstance(c, dict) and str(c.get("법령명한글") or "").strip() == kosha_db.MOLEG_OSH_RULE_NAME
        ]
    if not exact:
        raise RuntimeError("국가법령정보센터에서 현행 산업안전보건기준에 관한 규칙을 찾지 못했습니다.")

    exact.sort(key=lambda c: (str(c.get("시행일자") or ""), str(c.get("공포일자") or "")), reverse=True)
    chosen = exact[0]
    mst = str(chosen.get("법령일련번호") or "").strip()
    ef_yd = str(chosen.get("시행일자") or "").strip()
    prom_yd = str(chosen.get("공포일자") or "").strip()
    law_id = str(chosen.get("법령ID") or "").strip()

    law_data = kosha_db._get_json_with_retry(
        kosha_db.DEFAULT_LAW_SERVICE_URL,
        {"OC": law_oc, "target": "eflaw", "MST": mst, "efYd": ef_yd, "type": "JSON"},
        secrets,
        "MOLEG-DRIFT-SERVICE",
    )
    jo_units = kosha_db._as_list(((law_data.get("법령") or {}).get("조문") or {}).get("조문단위"))
    jo_map = {}
    for j in jo_units:
        if not isinstance(j, dict) or j.get("조문여부") != "조문":
            continue
        num = str(j.get("조문번호") or "").strip()
        branch = str(j.get("조문가지번호") or "").strip()
        if not num:
            continue
        art_no = f"제{num}조의{branch}" if branch else f"제{num}조"
        jo_map[art_no] = j

    live_laws: Dict[str, Dict[str, Any]] = {}
    for lid, (art_no, _label) in RULE_SPEC_MAP.items():
        j = jo_map.get(art_no)
        if not j:
            continue
        content = kosha_db._render_moleg_jo_unit(j)
        jtitle = re.sub(r"\s+", " ", str(j.get("조문제목") or "")).strip()
        live_laws[lid] = {
            "id": lid,
            "article_no": art_no,
            "title": f"{art_no} {jtitle}".strip(),
            "content": content,
            "latest_amended_date": kosha_db.extract_latest_amended_date(content),
            "_source": "moleg_live_eflaw",
        }

    meta = {
        "law_id": law_id,
        "mst": mst,
        "promulgation_date": prom_yd,
        "effective_date": ef_yd,
    }
    return live_laws, meta


def apply_test_fixture(laws: Dict[str, Dict[str, Any]]) -> Tuple[Dict[str, Dict[str, Any]], List[str]]:
    """
    Injects deterministic virtual statutory amendments into an in-memory copy ONLY:
      1) 제42조 제4항: 이동식 사다리 작업높이 3.5m -> 3.0m
      2) 제13조 제2호: 안전난간 상부난간대 최소 높이 90cm -> 100cm
      3) 제618조 / 제619조의2: 밀폐공간 적정공기 산소 하한 18% -> 19.5%
    """
    patched = copy.deepcopy(laws)
    applied: List[str] = []

    if "R-42" in patched:
        old_c = patched["R-42"]["content"]
        new_c = re.sub(r"(높이\s*)3\.5(\s*(?:미터|m)\s*이하)", r"\g<1>3.0\g<2>", old_c)
        if new_c == old_c:
            new_c = old_c + "\n이동식 사다리를 설치한 바닥면에서 높이 3.0미터 이하의 장소에서만 작업할 것"
        patched["R-42"]["content"] = new_c
        patched["R-42"]["_source"] = "test_fixture"
        applied.append("제42조 제4항: 사다리 작업높이 3.5m → 3.0m")

    if "R-13" in patched:
        old_c = patched["R-13"]["content"]
        new_c = re.sub(r"90(\s*(?:센티미터|cm)\s*이상)", r"100\g<1>", old_c)
        if new_c == old_c:
            new_c = old_c + "\n상부 난간대는 바닥면등으로부터 100센티미터 이상 지점에 설치할 것"
        patched["R-13"]["content"] = new_c
        patched["R-13"]["_source"] = "test_fixture"
        applied.append("제13조 제2호: 상부난간대 높이 90cm → 100cm")

    if "R-618" in patched:
        old_c = patched["R-618"]["content"]
        new_c = re.sub(r"18(\s*(?:퍼센트|%)\s*이상\s*23\.5)", r"19.5\g<1>", old_c)
        if new_c == old_c:
            new_c = old_c + "\n산소농도의 범위가 19.5퍼센트 이상 23.5퍼센트 미만"
        patched["R-618"]["content"] = new_c
        patched["R-618"]["_source"] = "test_fixture"
        applied.append("제618조/제619조의2: 적정공기 산소 하한 18% → 19.5%")

    return patched, applied


def extract_generator_guides(generator_path: str) -> List[Dict[str, str]]:
    """
    Extracts non-wrong text segments from `EQUIPMENT_PRIORITY_GUIDES` in `src/engine/generator.ts`.
    Deliberately skips `wrong:` quotes (those are intentional negative examples in O·X comparisons).
    """
    with open(generator_path, "r", encoding="utf-8") as f:
        lines = f.readlines()

    start_idx = None
    for idx, line in enumerate(lines):
        if "export const EQUIPMENT_PRIORITY_GUIDES" in line:
            start_idx = idx
            break
    if start_idx is None:
        return []

    entries: List[Dict[str, str]] = []
    bracket_depth = 0
    started_array = False
    current_id = "unknown"
    current_section = "meta"

    for i in range(start_idx, len(lines)):
        line = lines[i]
        if not started_array:
            if "[" in line:
                started_array = True
                bracket_depth += line.count("[") - line.count("]")
            continue

        bracket_depth += line.count("[") - line.count("]")
        if bracket_depth <= 0:
            break

        m_id = re.match(r"^\s*id:\s*['\"]([^'\"]+)['\"]", line)
        if m_id:
            current_id = m_id.group(1)
            current_section = "meta"
            continue

        for sec in ("preventive_measures", "tbm_checklist", "ox_comparison", "worker_slogan"):
            if re.match(rf"^\s*{sec}\s*:", line):
                current_section = sec
                break

        stripped = line.strip()
        # Skip deliberate "wrong" O·X statements and regex definitions
        if stripped.startswith("wrong:") or stripped.startswith("equipRe:") or stripped.startswith("titleRe:") or stripped.startswith("workTypeRe:"):
            continue
        if stripped.startswith("//") or stripped.startswith("/*"):
            continue

        # Extract single/double quoted string literals
        if current_section in ("preventive_measures", "tbm_checklist", "ox_comparison", "worker_slogan"):
            for m_str in re.finditer(r"['\"]((?:\\.|[^'\"\\]){4,})['\"]", line):
                txt = m_str.group(1).strip()
                if txt:
                    entries.append({
                        "target": "generator.ts",
                        "item_id": f"EQUIPMENT_PRIORITY_GUIDES.{current_id}.{current_section}",
                        "line": str(i + 1),
                        "text": txt,
                    })
    return entries


def extract_composite_matrix_entries(
    matrix_path: str,
    target_label: str = "compositeHazardMatrix.ts",
) -> List[Dict[str, str]]:
    """
    Extracts non-wrong text segments from `src/data/compositeHazardMatrix.ts` (or
    `src/data/fineHazardOverrides.ts`):
      - `right`, `note`, `question`, `answers`, `tbm_supplement`
      - Also extracts `EQ_PART_TBM_SUPPLEMENTS` string values while strictly excluding
        `wrong:` deliberate negative O·X examples.
    """
    with open(matrix_path, "r", encoding="utf-8") as f:
        lines = f.readlines()

    entries: List[Dict[str, str]] = []
    in_block = False
    brace_depth = 0
    current_block = ""
    current_key = "unknown"
    in_array_field: Optional[str] = None
    array_bracket_depth = 0

    block_start_re = re.compile(
        r"export\s+const\s+(RF_DYNAMIC_OVERLAYS|COMPOSITE_HAZARD_PROFILES|FINE_HAZARD_OVERRIDES|EQ_PART_TBM_SUPPLEMENTS|RF_WORKER_SLOGANS|HAZARD_CANONICAL_SLOGANS|HAZARD_CANONICAL_TBM)\b"
    )
    overlay_key_re = re.compile(r"^\s*(RF_[A-Z0-9_]+)\s*:\s*\{")
    profile_key_re = re.compile(r"^\s*['\"]([^'\"]+::[^'\"]+)['\"]\s*:\s*\{")
    flat_kv_re = re.compile(r"^\s*['\"]([^'\"]+)['\"]\s*:\s*['\"]((?:\\.|[^'\"\\]){2,})['\"]")
    unquoted_kv_re = re.compile(r"^\s*([A-Z0-9_]+)\s*:\s*['\"]((?:\\.|[^'\"\\]){2,})['\"]")
    quoted_arr_start_re = re.compile(r"^\s*['\"]([^'\"]+)['\"]\s*:\s*\[(.*)")
    single_field_re = re.compile(r"^\s*(right|note|question)\s*:\s*(.+)")
    array_field_re = re.compile(r"^\s*(answers|tbm_supplement)\s*:\s*\[(.*)")
    str_literal_re = re.compile(r"['\"]((?:\\.|[^'\"\\]){2,})['\"]")

    for i, line in enumerate(lines):
        stripped = line.strip()
        if not in_block:
            m_blk = block_start_re.search(line)
            if m_blk and "{" in line:
                # Find the opening brace of the object initializer (after `=`)
                eq_pos = line.find("=")
                if eq_pos != -1 and "{" in line[eq_pos:]:
                    in_block = True
                    current_block = m_blk.group(1)
                    current_key = current_block
                    brace_depth = line[eq_pos:].count("{") - line[eq_pos:].count("}")
                    in_array_field = None
                    array_bracket_depth = 0
            continue

        # Update brace depth before skipping comments? Only count non-comment lines safely
        if stripped.startswith("//") or stripped.startswith("/*") or stripped.startswith("*"):
            continue

        # Track closing of the exported object block
        next_brace_depth = brace_depth + line.count("{") - line.count("}")

        # Inside an object entry at depth 1 (opening new entry -> depth becomes 2)
        if brace_depth == 1:
            m_prof = profile_key_re.match(line)
            m_ov = overlay_key_re.match(line)
            if m_prof:
                current_key = m_prof.group(1)
            elif m_ov:
                current_key = m_ov.group(1)

        # Flat string-map blocks (EQ_PART_TBM_SUPPLEMENTS, RF_WORKER_SLOGANS, HAZARD_CANONICAL_SLOGANS)
        if current_block in ("EQ_PART_TBM_SUPPLEMENTS", "RF_WORKER_SLOGANS", "HAZARD_CANONICAL_SLOGANS") and brace_depth == 1:
            m_kv = flat_kv_re.match(line) or unquoted_kv_re.match(line)
            if m_kv:
                entries.append({
                    "target": target_label,
                    "item_id": f"{current_block}.{m_kv.group(1)}",
                    "line": str(i + 1),
                    "text": m_kv.group(2).strip(),
                })
        elif current_block == "HAZARD_CANONICAL_TBM" and brace_depth == 1:
            if in_array_field:
                for m_str in str_literal_re.finditer(line):
                    txt = m_str.group(1).strip()
                    if txt:
                        entries.append({
                            "target": target_label,
                            "item_id": f"{current_block}.{current_key}",
                            "line": str(i + 1),
                            "text": txt,
                        })
                array_bracket_depth += line.count("[") - line.count("]")
                if array_bracket_depth <= 0:
                    in_array_field = None
                    array_bracket_depth = 0
            else:
                m_qarr = quoted_arr_start_re.match(line)
                if m_qarr:
                    current_key = m_qarr.group(1)
                    rest = m_qarr.group(2)
                    for m_str in str_literal_re.finditer(rest):
                        txt = m_str.group(1).strip()
                        if txt:
                            entries.append({
                                "target": target_label,
                                "item_id": f"{current_block}.{current_key}",
                                "line": str(i + 1),
                                "text": txt,
                            })
                    depth_delta = 1 + rest.count("[") - rest.count("]")
                    if depth_delta > 0:
                        in_array_field = current_key
                        array_bracket_depth = depth_delta
        # Deliberately skip negative `wrong:` O·X examples
        elif not stripped.startswith("wrong:"):
            if in_array_field:
                for m_str in str_literal_re.finditer(line):
                    txt = m_str.group(1).strip()
                    if txt:
                        entries.append({
                            "target": target_label,
                            "item_id": f"{current_block}.{current_key}.{in_array_field}",
                            "line": str(i + 1),
                            "text": txt,
                        })
                array_bracket_depth += line.count("[") - line.count("]")
                if array_bracket_depth <= 0:
                    in_array_field = None
                    array_bracket_depth = 0
            else:
                m_single = single_field_re.match(line)
                if m_single:
                    field_name = m_single.group(1)
                    rest = m_single.group(2)
                    for m_str in str_literal_re.finditer(rest):
                        txt = m_str.group(1).strip()
                        if txt:
                            entries.append({
                                "target": target_label,
                                "item_id": f"{current_block}.{current_key}.{field_name}",
                                "line": str(i + 1),
                                "text": txt,
                            })
                else:
                    m_arr = array_field_re.match(line)
                    if m_arr:
                        field_name = m_arr.group(1)
                        rest = m_arr.group(2)
                        for m_str in str_literal_re.finditer(rest):
                            txt = m_str.group(1).strip()
                            if txt:
                                entries.append({
                                    "target": target_label,
                                    "item_id": f"{current_block}.{current_key}.{field_name}",
                                    "line": str(i + 1),
                                    "text": txt,
                                })
                        depth_delta = 1 + rest.count("[") - rest.count("]")
                        if depth_delta > 0:
                            in_array_field = field_name
                            array_bracket_depth = depth_delta

        brace_depth = next_brace_depth
        if brace_depth <= 0:
            in_block = False
            in_array_field = None
            array_bracket_depth = 0

    return entries


def extract_refs_entries(refs_data: Dict[str, Any]) -> List[Dict[str, str]]:
    entries: List[Dict[str, str]] = []
    for gno, g in (refs_data.get("guides_by_no") or {}).items():
        name = str(g.get("name") or "").strip()
        if name:
            entries.append({
                "target": "refs_legal.json:guides_by_no",
                "item_id": str(gno),
                "line": "",
                "text": name,
            })
    for nid, n in (refs_data.get("notices_by_id") or {}).items():
        title = str(n.get("title") or "").strip()
        content = str(n.get("content") or "").strip()
        full = f"{title} {content}".strip()
        if full:
            entries.append({
                "target": "refs_legal.json:notices_by_id",
                "item_id": str(nid),
                "line": "",
                "text": full,
            })
    return entries


def extract_db_mdict_entries(data_dir: str) -> List[Dict[str, str]]:
    entries: List[Dict[str, str]] = []
    for path in sorted(glob.glob(os.path.join(data_dir, "db_*.json"))):
        fname = os.path.basename(path)
        with open(path, "r", encoding="utf-8") as f:
            d = json.load(f)
        for idx, text in enumerate(d.get("m_dict") or []):
            s = str(text or "").strip()
            if s:
                entries.append({
                    "target": f"public/data/{fname}:m_dict",
                    "item_id": f"{fname}#m_dict[{idx}]",
                    "line": "",
                    "text": s,
                })
    return entries


def audit_entries_against_thresholds(
    entries: List[Dict[str, str]],
    thresholds: Dict[str, Any],
) -> Tuple[List[Dict[str, Any]], Dict[str, int]]:
    """
    Checks every entry against all 10 core statutory rules.
    Returns `(findings, rule_checked_hits)`.
    """
    findings: List[Dict[str, Any]] = []
    seen_keys = set()
    rule_hits: Dict[str, int] = {
        "DRIFT-R42-LADDER": 0,
        "DRIFT-R13-GUARDRAIL": 0,
        "DRIFT-R45-ROOF-PLANK": 0,
        "DRIFT-R619-2-CONFINED": 0,
        "DRIFT-R319-R321-ELEC": 0,
        "DRIFT-R339-EXCAVATION": 0,
        "DRIFT-R186-AWP": 0,
        "DRIFT-R42-NET": 0,
        "DRIFT-R43-OPENING": 0,
        "DRIFT-R186-CERT-OVERLOAD": 0,
    }

    def add_finding(rule_id: str, article: str, severity: str, entry: Dict[str, str], expected: str, found: str, reason: str):
        key = (rule_id, entry["target"], entry["item_id"], found)
        if key in seen_keys:
            return
        seen_keys.add(key)
        findings.append({
            "rule_id": rule_id,
            "article": article,
            "severity": severity,
            "target": entry["target"],
            "item_id": entry["item_id"],
            "line": entry.get("line", ""),
            "expected": expected,
            "found": found,
            "reason": reason,
            "excerpt": entry["text"][:160],
        })

    ladder_max = float(thresholds["ladder_max_m"])
    rail_min = float(thresholds["guardrail_upper_min_cm"])
    rail_max = float(thresholds["guardrail_upper_max_cm"])
    toe_min = float(thresholds["toeboard_min_cm"])
    roof_min = float(thresholds["roof_plank_min_cm"])
    o2_min = float(thresholds["oxygen_min_pct"])
    o2_max = float(thresholds["oxygen_max_pct"])
    h2s_max = float(thresholds["h2s_max_ppm"])
    co_max = float(thresholds["co_max_ppm"])
    net_ext_min = float(thresholds["fall_net_min_ext_m"])

    for entry in entries:
        txt = entry["text"]
        # Split historical/superseded warnings so legitimate notices don't false-positive
        is_historical_note = bool(HISTORICAL_CONTEXT_RE.search(txt))

        # 1. 제42조 제4항: 이동식 사다리 작업높이 (3.5m 이하; 구 6m/6미터 탐지)
        if "사다리" in txt or ".ladder." in entry["item_id"]:
            vals = []
            for m in LADDER_HEIGHT_RE.finditer(txt):
                vals.append(m.group(1))
            for m in LADDER_HEIGHT_REV_RE.finditer(txt):
                vals.append(m.group(1))
            if ".ladder." in entry["item_id"] and not vals:
                for m in re.finditer(
                    r"(?<![~∼\-–\d])(\d+(?:\.\d+)?)\s*(?:미터|m\b)\s*(?:이하|초과|미만|제한|경작업)",
                    txt,
                    re.I,
                ):
                    vals.append(m.group(1))
            if vals:
                rule_hits["DRIFT-R42-LADDER"] += 1
            for raw_v in vals:
                v = _parse_float(raw_v)
                if v is None:
                    continue
                # Valid statutory sub-heights inside 제42조④ (1m 최상부 예외, 2m 안전대 병행 착용)
                if v in (1.0, 2.0):
                    continue
                if abs(v - ladder_max) > 0.05 and not is_historical_note:
                    add_finding(
                        "DRIFT-R42-LADDER",
                        "제42조 제4항",
                        "CRITICAL",
                        entry,
                        f"{_fmt_num(ladder_max)}m 이하",
                        f"{_fmt_num(v)}m",
                        f"이동식 사다리 작업높이 기준 불일치 (현행/기준 {_fmt_num(ladder_max)}m 이하 대비 {_fmt_num(v)}m 표기)",
                    )

        # 2. 제13조: 안전난간 상부난간대 높이 (90~120cm), 발끝막이판 (10cm 이상)
        if "난간" in txt or "발끝막이판" in txt:
            for m in GUARDRAIL_UPPER_RANGE_RE.finditer(txt):
                rule_hits["DRIFT-R13-GUARDRAIL"] += 1
                lo, hi = _parse_float(m.group(1)), _parse_float(m.group(2))
                if lo is not None and hi is not None and not is_historical_note:
                    if abs(lo - rail_min) > 0.1 or abs(hi - rail_max) > 0.1:
                        add_finding(
                            "DRIFT-R13-GUARDRAIL",
                            "제13조 제2호",
                            "CRITICAL",
                            entry,
                            f"{_fmt_num(rail_min)}~{_fmt_num(rail_max)}cm",
                            f"{_fmt_num(lo)}~{_fmt_num(hi)}cm",
                            f"상부 난간대 높이 범위 불일치 (기준 {_fmt_num(rail_min)}~{_fmt_num(rail_max)}cm 대비 {_fmt_num(lo)}~{_fmt_num(hi)}cm)",
                        )
            # Single value check only if range regex didn't match this line
            if not GUARDRAIL_UPPER_RANGE_RE.search(txt):
                for m in GUARDRAIL_UPPER_SINGLE_RE.finditer(txt):
                    rule_hits["DRIFT-R13-GUARDRAIL"] += 1
                    lo = _parse_float(m.group(1))
                    if lo is not None and not is_historical_note and abs(lo - rail_min) > 0.1:
                        add_finding(
                            "DRIFT-R13-GUARDRAIL",
                            "제13조 제2호",
                            "CRITICAL",
                            entry,
                            f"{_fmt_num(rail_min)}cm 이상",
                            f"{_fmt_num(lo)}cm",
                            f"상부 난간대 최소 높이 기준 불일치 (기준 {_fmt_num(rail_min)}cm 이상 대비 {_fmt_num(lo)}cm)",
                        )
            for m in TOEBOARD_CM_RE.finditer(txt):
                rule_hits["DRIFT-R13-GUARDRAIL"] += 1
                tb = _parse_float(m.group(1))
                if tb is not None and not is_historical_note and tb < toe_min - 0.1:
                    add_finding(
                        "DRIFT-R13-GUARDRAIL",
                        "제13조 제3호",
                        "CRITICAL",
                        entry,
                        f"{_fmt_num(toe_min)}cm 이상",
                        f"{_fmt_num(tb)}cm",
                        f"발끝막이판 최소 높이 미달 (기준 {_fmt_num(toe_min)}cm 이상 대비 {_fmt_num(tb)}cm)",
                    )

        # 3. 제45조: 채광창·지붕 슬레이트 작업발판 폭 (30cm 이상)
        if any(k in txt for k in ("지붕", "채광창", "슬레이트", "선라이트")):
            roof_matches = [m.group(1) for m in ROOF_PLANK_CM_RE.finditer(txt)]
            roof_matches += [m.group(1) for m in ROOF_PLANK_ALT_RE.finditer(txt)]
            if roof_matches:
                rule_hits["DRIFT-R45-ROOF-PLANK"] += 1
            for raw_w in roof_matches:
                w = _parse_float(raw_w)
                if w is not None and not is_historical_note and abs(w - roof_min) > 0.1:
                    # Wider scaffold planks (>=40cm) are stricter than 30cm unless statute raised above it
                    if w > roof_min:
                        continue
                    add_finding(
                        "DRIFT-R45-ROOF-PLANK",
                        "제45조 제1항 제3호",
                        "CRITICAL",
                        entry,
                        f"폭 {_fmt_num(roof_min)}cm 이상",
                        f"폭 {_fmt_num(w)}cm",
                        f"지붕·채광창·슬레이트 작업발판 폭 기준 미달 (기준 {_fmt_num(roof_min)}cm 이상 대비 {_fmt_num(w)}cm)",
                    )

        # 4. 제619조의2 / 제618조: 밀폐공간 적정공기 (산소 18~23.5%, H2S 10ppm 미만, CO 30ppm 미만)
        if any(k in txt for k in ("산소", "황화수소", "일산화탄소", "적정공기")):
            matched_o2_range = False
            for m in OXYGEN_RANGE_RE.finditer(txt):
                matched_o2_range = True
                rule_hits["DRIFT-R619-2-CONFINED"] += 1
                lo, hi = _parse_float(m.group(1)), _parse_float(m.group(2))
                if lo is not None and hi is not None and not is_historical_note:
                    if abs(lo - o2_min) > 0.05 or abs(hi - o2_max) > 0.05:
                        add_finding(
                            "DRIFT-R619-2-CONFINED",
                            "제619조의2 / 제618조",
                            "CRITICAL",
                            entry,
                            f"산소 {_fmt_num(o2_min)}~{_fmt_num(o2_max)}%",
                            f"산소 {_fmt_num(lo)}~{_fmt_num(hi)}%",
                            f"밀폐공간 적정공기 산소 농도 기준 불일치 (기준 {_fmt_num(o2_min)}~{_fmt_num(o2_max)}% 대비 {_fmt_num(lo)}~{_fmt_num(hi)}%)",
                        )
            if not matched_o2_range:
                for m in OXYGEN_SINGLE_MIN_RE.finditer(txt):
                    rule_hits["DRIFT-R619-2-CONFINED"] += 1
                    lo = _parse_float(m.group(1))
                    if lo is not None and not is_historical_note and abs(lo - o2_min) > 0.05 and abs(lo - o2_max) > 0.05:
                        add_finding(
                            "DRIFT-R619-2-CONFINED",
                            "제619조의2 / 제618조",
                            "CRITICAL",
                            entry,
                            f"산소 {_fmt_num(o2_min)}% 이상",
                            f"산소 {_fmt_num(lo)}%",
                            f"밀폐공간 산소 농도 기준 불일치 (기준 {_fmt_num(o2_min)}% 이상 대비 {_fmt_num(lo)}%)",
                        )
            for m in H2S_PPM_RE.finditer(txt):
                rule_hits["DRIFT-R619-2-CONFINED"] += 1
                v = _parse_float(m.group(1))
                if v is not None and not is_historical_note and v > h2s_max + 0.05:
                    add_finding(
                        "DRIFT-R619-2-CONFINED",
                        "제619조의2 / 제618조",
                        "CRITICAL",
                        entry,
                        f"황화수소 {_fmt_num(h2s_max)}ppm 미만",
                        f"황화수소 {_fmt_num(v)}ppm",
                        f"황화수소 허용 기준 초과 (기준 {_fmt_num(h2s_max)}ppm 미만 대비 {_fmt_num(v)}ppm)",
                    )
            for m in CO_PPM_RE.finditer(txt):
                rule_hits["DRIFT-R619-2-CONFINED"] += 1
                v = _parse_float(m.group(1))
                if v is not None and not is_historical_note and v > co_max + 0.05:
                    add_finding(
                        "DRIFT-R619-2-CONFINED",
                        "제619조의2 / 제618조",
                        "CRITICAL",
                        entry,
                        f"일산화탄소 {_fmt_num(co_max)}ppm 미만",
                        f"일산화탄소 {_fmt_num(v)}ppm",
                        f"일산화탄소 허용 기준 초과 (기준 {_fmt_num(co_max)}ppm 미만 대비 {_fmt_num(v)}ppm)",
                    )

        # 5. 제319조 / 제321조: 정전전로 작업·충전전로 절연용 보호구 의무
        if any(k in txt for k in ("충전전로", "정전전로", "충전부", "절연장갑", "절연용 보호구")):
            rule_hits["DRIFT-R319-R321-ELEC"] += 1
            if not is_historical_note and re.search(
                r"(?:면장갑|맨손)[^\n.!?]{0,15}?(?:충전부|충전전로)[^\n.!?]{0,10}?(?:작업|허용|가능)|"
                r"(?:절연(?:용)?\s*(?:보호구|장갑))[^\n.!?]{0,10}?(?:미착용|생략)[^\n.!?]{0,10}?(?:허용|가능)",
                txt,
            ):
                add_finding(
                    "DRIFT-R319-R321-ELEC",
                    "제319조 / 제321조",
                    "CRITICAL",
                    entry,
                    "정전 조치·검전 및 절연용 보호구 의무 착용",
                    "절연용 보호구 미착용/생략 허용 문구",
                    "충전전로·정전작업 의무 위반 표현 탐지",
                )

        # 6. 제339조: 굴착면 기울기 기준 준수 및 붕괴 방지
        if "굴착면" in txt and ("기울기" in txt or "붕괴" in txt):
            rule_hits["DRIFT-R339-EXCAVATION"] += 1
            if not is_historical_note and re.search(
                r"굴착면[^\n.!?]{0,20}?(?:기울기|흙막이)[^\n.!?]{0,12}?(?:생략|불필요|없이)[^\n.!?]{0,10}?(?:허용|가능)",
                txt,
            ):
                add_finding(
                    "DRIFT-R339-EXCAVATION",
                    "제339조",
                    "CRITICAL",
                    entry,
                    "별표 11 굴착면 기울기 준수 또는 흙막이 설치",
                    "기울기/흙막이 생략 허용 문구",
                    "굴착면 붕괴 방지 의무 위반 표현 탐지",
                )

        # 7. 제186조: 고소작업대 과상승방지장치·안전대·유도자
        if "고소작업대" in txt and any(k in txt for k in ("과상승", "안전대", "유도자")):
            rule_hits["DRIFT-R186-AWP"] += 1
            if not is_historical_note and re.search(
                r"(?:과상승방지장치|안전대)[^\n.!?]{0,12}?(?:해제|제거|미착용|생략)[^\n.!?]{0,10}?(?:허용|가능)",
                txt,
            ):
                add_finding(
                    "DRIFT-R186-AWP",
                    "제186조",
                    "CRITICAL",
                    entry,
                    "과상승방지장치 정상 유지 및 안전대 착용 의무",
                    "과상승방지장치 해제/안전대 미착용 허용 문구",
                    "고소작업대 안전조치 의무 위반 표현 탐지",
                )

        # 8. 제42조 제2항 제3호: 추락방호망 내민 길이 (3m 이상)
        if "추락방호망" in txt and "내민" in txt:
            for m in FALL_NET_EXT_RE.finditer(txt):
                rule_hits["DRIFT-R42-NET"] += 1
                v = _parse_float(m.group(1))
                if v is not None and not is_historical_note and v < net_ext_min - 0.05:
                    add_finding(
                        "DRIFT-R42-NET",
                        "제42조 제2항 제3호",
                        "CRITICAL",
                        entry,
                        f"내민 길이 {_fmt_num(net_ext_min)}m 이상",
                        f"내민 길이 {_fmt_num(v)}m",
                        f"추락방호망 내민 길이 기준 미달 (기준 {_fmt_num(net_ext_min)}m 이상 대비 {_fmt_num(v)}m)",
                    )

        # 9. 제43조: 개구부 덮개·울타리/안전난간·추락방호망 의무
        if "개구부" in txt:
            rule_hits["DRIFT-R43-OPENING"] += 1
            if not is_historical_note and re.search(
                r"(?:덮개|울타리|안전난간|난간등|추락방호망|개구부\s*표시)[^\n.!?]{0,16}?(?:미설치|생략|제거|없이|불필요)[^\n.!?]{0,12}?(?:허용|가능|작업\s*가능)|"
                r"개구부[^\n.!?]{0,20}?(?:덮개|안전난간|울타리|방호\s*조치|추락방호망)[^\n.!?]{0,12}?(?:미설치|생략|제거|불필요|없이)[^\n.!?]{0,10}?(?:허용|가능)|"
                r"덮개[^\n.!?]{0,12}?(?:고정\s*없이|미고정)[^\n.!?]{0,10}?(?:허용|가능)",
                txt,
            ):
                add_finding(
                    "DRIFT-R43-OPENING",
                    "제43조",
                    "CRITICAL",
                    entry,
                    "개구부 덮개(고정)·울타리/안전난간·추락방호망 설치 및 표시 의무",
                    "개구부 방호조치 미설치/생략/미고정 허용 문구",
                    "제43조 개구부 방호조치 의무 위반 표현 탐지",
                )

        # 10. 제186조 + 「위험기계·기구 안전인증 고시」(별표 7): 시저형 과상승방지장치·정격하중 기준
        if any(k in txt for k in ("고소작업대", "시저형", "과상승방지장치")) and any(
            k in txt for k in ("정격하중", "과상승방지장치", "안전율", "시저형", "과상승")
        ):
            rule_hits["DRIFT-R186-CERT-OVERLOAD"] += 1
            if not is_historical_note:
                if re.search(
                    r"정격하중[^\n.!?]{0,16}?(?:초과|넘겨|넘게)[^\n.!?]{0,12}?(?:적재|탑승|운전|작업)?[^\n.!?]{0,8}?(?:허용|가능)|"
                    r"시저형[^\n.!?]{0,24}?(?:과상승방지장치|가드|정격하중)[^\n.!?]{0,12}?(?:생략|제외|불필요|미적용|해제|임의\s*해체)[^\n.!?]{0,10}?(?:허용|가능)|"
                    r"과상승방지장치[^\n.!?]{0,20}?(?:임의\s*)?(?:해체|제거|해제|철거|미설치|우회)[^\n.!?]{0,10}?(?:허용|가능)",
                    txt,
                ):
                    add_finding(
                        "DRIFT-R186-CERT-OVERLOAD",
                        "제186조 / 안전인증 고시 별표 7",
                        "CRITICAL",
                        entry,
                        "시저형 과상승방지장치(수평·수직 가드) 유지 및 정격하중 이내 사용 의무",
                        "과상승방지장치 해제·생략 또는 정격하중 초과 허용 문구",
                        "고소작업대(시저형) 안전인증 고시·제186조 과상승·정격하중 기준 위반 표현 탐지",
                    )
                if "고소작업대" in txt:
                    for m_sf in re.finditer(r"안전율[^\n.!?]{0,10}?(\d+(?:\.\d+)?)\s*(?:이상)?", txt):
                        sf = _parse_float(m_sf.group(1))
                        if sf is not None and sf < 5.0 - 0.05:
                            add_finding(
                                "DRIFT-R186-CERT-OVERLOAD",
                                "제186조 제1항 제1·5호",
                                "CRITICAL",
                                entry,
                                "안전율 5 이상",
                                f"안전율 {_fmt_num(sf)}",
                                f"고소작업대 안전율 기준 미달 (법정 안전율 5 이상 대비 {_fmt_num(sf)})",
                            )

    return findings, rule_hits


def diff_laws_with_live(local_laws: Dict[str, Dict[str, Any]], live_laws: Dict[str, Dict[str, Any]]) -> List[Dict[str, str]]:
    diffs: List[Dict[str, str]] = []
    for lid in sorted(RULE_SPEC_MAP.keys()):
        old = local_laws.get(lid) or {}
        new = live_laws.get(lid)
        if not new or old.get("_source") == "statutory_baseline":
            continue
        reasons = []
        if old.get("latest_amended_date", "") != new.get("latest_amended_date", ""):
            reasons.append(f"개정일 {old.get('latest_amended_date') or '-'} → {new.get('latest_amended_date') or '-'}")
        if old.get("content", "") != new.get("content", ""):
            reasons.append(f"본문 길이 {len(old.get('content', ''))}자 → {len(new.get('content', ''))}자")
        if reasons:
            diffs.append({
                "law_id": lid,
                "article_no": new.get("article_no", ""),
                "detail": " | ".join(reasons),
            })
    return diffs


def render_markdown_report(report: Dict[str, Any]) -> str:
    lines = [
        "# MOLEG 규정 드리프트 감사 리포트",
        "",
        f"- **실행 시각:** {report['generated_at']}",
        f"- **모드:** `{report['mode']}`",
        f"- **스캔 대상 건수:** {report['scanned_entries']:,}건 (generator={report['target_counts']['generator']}, composite_matrix={report['target_counts'].get('composite_matrix', 0)}, fine_overrides={report['target_counts'].get('fine_overrides', 0)}, refs_legal={report['target_counts']['refs_legal']}, db_mdict={report['target_counts']['db_mdict']})",
        f"- **탐지된 드리프트(상충):** **{report['drift_count']}건**",
    ]
    if report.get("moleg_meta"):
        mm = report["moleg_meta"]
        lines.append(
            f"- **MOLEG 실시간 기준:** MST=`{mm['mst']}` · 공포=`{mm['promulgation_date']}` · 시행=`{mm['effective_date']}`"
        )
    if report.get("live_skipped_reason"):
        lines.append(f"- **Live 조회 상태:** 스킵 ({report['live_skipped_reason']})")
    if report.get("fixture_changes"):
        lines.append(f"- **가상 개정 픽스처:** {', '.join(report['fixture_changes'])}")

    lines.extend(["", "## 핵심 법정 기준 적용값", ""])
    th = report["thresholds"]
    lines.append("| 규칙 | 기준값 | 출처 |")
    lines.append("|---|---|---|")
    lines.append(f"| 제42조 제4항 이동식 사다리 | `{_fmt_num(th['ladder_max_m'])}m` 이하 | `{th['sources'].get('R-42', 'default')}` |")
    lines.append(f"| 제13조 안전난간 상부/발끝막이판 | `{_fmt_num(th['guardrail_upper_min_cm'])}~{_fmt_num(th['guardrail_upper_max_cm'])}cm` / `{_fmt_num(th['toeboard_min_cm'])}cm` 이상 | `{th['sources'].get('R-13', 'default')}` |")
    lines.append(f"| 제45조 지붕·채광창 발판 폭 | `{_fmt_num(th['roof_plank_min_cm'])}cm` 이상 | `{th['sources'].get('R-45', 'default')}` |")
    lines.append(f"| 제619조의2/제618조 적정공기 | 산소 `{_fmt_num(th['oxygen_min_pct'])}~{_fmt_num(th['oxygen_max_pct'])}%`, H2S `<{_fmt_num(th['h2s_max_ppm'])}ppm`, CO `<{_fmt_num(th['co_max_ppm'])}ppm` | `{th['sources'].get('R-618', th['sources'].get('R-619-2', 'default'))}` |")
    lines.append(f"| 제319조/제321조 정전·충전전로 | 절연용 보호구·검전·차단 의무 | `{th['sources'].get('R-319', 'default')}` |")
    lines.append(f"| 제339조 굴착면 기울기 | 별표 11 기준 준수 / 붕괴 방지 | `{th['sources'].get('R-339', 'default')}` |")
    lines.append(f"| 제186조 고소작업대 | 과상승방지장치·안전대·유도자 | `{th['sources'].get('R-186', 'default')}` |")
    lines.append(f"| 제42조 제2항 추락방호망 | 내민 길이 `{_fmt_num(th['fall_net_min_ext_m'])}m` 이상 | `{th['sources'].get('R-42', 'default')}` |")
    lines.append(f"| 제43조 개구부 방호조치 | 덮개(고정)·울타리/안전난간·추락방호망·표시 의무 | `{th['sources'].get('R-43', 'default')}` |")
    lines.append(f"| 제186조/안전인증 고시 별표 7 | 시저형 과상승방지장치(수평·수직 가드)·정격하중·안전율 `5` 이상 | `{th['sources'].get('R-186', 'default')}` |")

    if report.get("live_law_diffs"):
        lines.extend(["", "## MOLEG 실시간 vs 로컬 refs_legal.json 변경 조문", ""])
        for d in report["live_law_diffs"]:
            lines.append(f"- `{d['law_id']}` ({d['article_no']}): {d['detail']}")

    lines.extend(["", "## 탐지된 규정 드리프트 상세", ""])
    if not report["findings"]:
        lines.append("상충 없음 (0건).")
    else:
        lines.append("| 규칙 | 조문 | 대상 | ID | 기준 | 탐지 | 사유 |")
        lines.append("|---|---|---|---|---|---|---|")
        for f in report["findings"]:
            lines.append(
                f"| `{f['rule_id']}` | {f['article']} | `{f['target']}` | `{f['item_id']}` | {f['expected']} | {f['found']} | {f['reason']} |"
            )
    return "\n".join(lines) + "\n"


def run_audit(
    repo_root: str,
    live: bool = False,
    require_live: bool = False,
    test_fixture: bool = False,
    strict: bool = False,
    report_json: Optional[str] = None,
    report_md: Optional[str] = None,
) -> Tuple[int, Dict[str, Any]]:
    if kosha_db is not None:
        kosha_db.load_dotenv_file(os.path.join(repo_root, ".env"))
    secrets = collect_secrets()

    data_dir = os.path.join(repo_root, "public", "data")
    refs_path = os.path.join(data_dir, "refs_legal.json")
    generator_path = os.path.join(repo_root, "src", "engine", "generator.ts")
    composite_path = os.path.join(repo_root, "src", "data", "compositeHazardMatrix.ts")
    fine_overrides_path = os.path.join(repo_root, "src", "data", "fineHazardOverrides.ts")

    if not os.path.exists(refs_path):
        print(f"ERROR: 법령 참조 파일을 찾을 수 없습니다: {refs_path}", file=sys.stderr)
        return 1, {}

    local_laws, refs_data = load_local_laws(refs_path)
    laws_for_audit = local_laws
    moleg_meta = None
    live_law_diffs: List[Dict[str, str]] = []
    live_skipped_reason = ""
    fixture_changes: List[str] = []

    if live:
        law_oc = os.environ.get("LAW_OC", "").strip()
        if not law_oc:
            live_skipped_reason = "LAW_OC 환경변수 미설정 (외부 HTTP 호출 없이 스킵)"
            print(f"[SKIP] --live: {live_skipped_reason}")
            if require_live:
                print("ERROR: --require-live 옵션이 활성화되어 비정상 종료합니다.", file=sys.stderr)
                return 1, {}
        else:
            try:
                live_laws, moleg_meta = fetch_live_moleg_laws(law_oc, secrets)
                live_law_diffs = diff_laws_with_live(local_laws, live_laws)
                laws_for_audit = dict(local_laws)
                laws_for_audit.update(live_laws)
                print(
                    f"[MOLEG LIVE] MST={moleg_meta['mst']} 공포={moleg_meta['promulgation_date']} "
                    f"시행={moleg_meta['effective_date']} | 조회={len(live_laws)}조 · 로컬변경={len(live_law_diffs)}조"
                )
            except Exception as e:
                err_msg = mask_text(e, secrets)
                print(f"ERROR: MOLEG 실시간 조회 실패: {err_msg}", file=sys.stderr)
                return 1, {}

    if test_fixture:
        laws_for_audit, fixture_changes = apply_test_fixture(laws_for_audit)

    thresholds = _extract_thresholds_from_laws(laws_for_audit)

    gen_entries = extract_generator_guides(generator_path) if os.path.exists(generator_path) else []
    composite_entries = extract_composite_matrix_entries(composite_path) if os.path.exists(composite_path) else []
    fine_entries = (
        extract_composite_matrix_entries(fine_overrides_path, target_label="fineHazardOverrides.ts")
        if os.path.exists(fine_overrides_path)
        else []
    )
    refs_entries = extract_refs_entries(refs_data)
    db_entries = extract_db_mdict_entries(data_dir)
    all_entries = gen_entries + composite_entries + fine_entries + refs_entries + db_entries

    findings, rule_hits = audit_entries_against_thresholds(all_entries, thresholds)

    mode = "test-fixture" if test_fixture else ("live" if live and moleg_meta else "offline")
    report = {
        "generated_at": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
        "mode": mode,
        "moleg_meta": moleg_meta,
        "live_skipped_reason": live_skipped_reason,
        "live_law_diffs": live_law_diffs,
        "fixture_changes": fixture_changes,
        "target_counts": {
            "generator": len(gen_entries),
            "composite_matrix": len(composite_entries),
            "fine_overrides": len(fine_entries),
            "refs_legal": len(refs_entries),
            "db_mdict": len(db_entries),
        },
        "scanned_entries": len(all_entries),
        "thresholds": thresholds,
        "rule_hits": rule_hits,
        "drift_count": len(findings),
        "findings": findings,
    }

    if report_json:
        os.makedirs(os.path.dirname(os.path.abspath(report_json)), exist_ok=True)
        with open(report_json, "w", encoding="utf-8") as f:
            json.dump(report, f, ensure_ascii=False, indent=2)

    if report_md:
        os.makedirs(os.path.dirname(os.path.abspath(report_md)), exist_ok=True)
        with open(report_md, "w", encoding="utf-8") as f:
            f.write(render_markdown_report(report))

    if test_fixture:
        detected_rules = {f["rule_id"] for f in findings}
        required_fixture_rules = {"DRIFT-R42-LADDER", "DRIFT-R13-GUARDRAIL", "DRIFT-R619-2-CONFINED"}
        missing_rules = sorted(required_fixture_rules - detected_rules)
        print(
            f"[TEST-FIXTURE] 가상 개정={len(fixture_changes)}건 | 스캔={len(all_entries):,}건 "
            f"(generator={len(gen_entries)}, composite_matrix={len(composite_entries)}, fine_overrides={len(fine_entries)}, refs={len(refs_entries)}, m_dict={len(db_entries)}) | "
            f"탐지 드리프트={len(findings)}건 | 탐지 규칙={sorted(detected_rules)} | 누락 규칙={missing_rules}"
        )
        for ch in fixture_changes:
            print(f"  * {ch}")
        for r_id in sorted(required_fixture_rules):
            sample = next((f for f in findings if f["rule_id"] == r_id), None)
            if sample:
                print(
                    f"  [DETECTED] {r_id}: {sample['target']} ({sample['item_id']}) "
                    f"expected={sample['expected']} found={sample['found']}"
                )
        if missing_rules or len(findings) == 0:
            print("ERROR: 가상 개정 픽스처 탐지 검증 실패!", file=sys.stderr)
            return 1, report
        # Explicitly verify strict-mode exit code contract internally
        if strict:
            print("[STRICT] 가상 개정 드리프트 탐지로 exit 1 반환 (정상 계약)")
            return 1, report
        print("[TEST-FIXTURE PASS] 3개 가상 개정 상충 및 대상 ID 탐지 검증 통과 (strict=exit 1 계약 확인)")
        return 0, report

    print(
        f"[MOLEG DRIFT AUDIT] mode={mode} | scanned={len(all_entries):,} "
        f"(generator={len(gen_entries)}, composite_matrix={len(composite_entries)}, fine_overrides={len(fine_entries)}, refs={len(refs_entries)}, m_dict={len(db_entries)}) | "
        f"rules={len(rule_hits)} | drift_count={len(findings)}"
    )
    if live_law_diffs:
        print(f"[MOLEG DIFF] 로컬 refs_legal.json 대비 변경 조문 {len(live_law_diffs)}건:")
        for d in live_law_diffs:
            print(f"  - {d['law_id']} ({d['article_no']}): {d['detail']}")
    for f in findings[:25]:
        print(
            f"  [DRIFT] {f['rule_id']} ({f['article']}) | {f['target']} :: {f['item_id']} | "
            f"기대={f['expected']} vs 발견={f['found']} — {f['reason']}"
        )
    if len(findings) > 25:
        print(f"  ... 외 {len(findings) - 25}건 생략 (--report-json/--report-md 참조)")

    if strict and findings:
        return 1, report
    return 0, report


def main() -> None:
    parser = argparse.ArgumentParser(
        description="MOLEG 규정 드리프트 감사기 (generator.ts / refs_legal.json / db_*.json m_dict)"
    )
    parser.add_argument(
        "--live",
        action="store_true",
        help="LAW_OC 설정 시 국가법령정보센터(eflaw) 실시간 조문과 대조합니다 (미설정 시 HTTP 호출 없이 스킵).",
    )
    parser.add_argument(
        "--require-live",
        action="store_true",
        help="--live 실행 시 LAW_OC가 없거나 조회 실패하면 비정상 종료(exit 1)합니다.",
    )
    parser.add_argument(
        "--test-fixture",
        action="store_true",
        help="결정적 가상 개정 픽스처(사다리 3.5m→3.0m, 난간 90cm→100cm, 산소 18%→19.5%)로 탐지 로직을 자체 검증합니다.",
    )
    parser.add_argument(
        "--strict",
        action="store_true",
        help="규정 드리프트 상충이 1건 이상 탐지되면 비정상 종료(exit 1)합니다.",
    )
    parser.add_argument(
        "--report-json",
        default=None,
        help="구조화 JSON 리포트 출력 경로",
    )
    parser.add_argument(
        "--report-md",
        default=None,
        help="Markdown 리포트 출력 경로",
    )
    parser.add_argument(
        "--repo-root",
        default=DEFAULT_REPO_ROOT,
        help=f"저장소 루트 경로 (기본값: {DEFAULT_REPO_ROOT})",
    )
    args = parser.parse_args()

    rc, _ = run_audit(
        repo_root=args.repo_root,
        live=args.live,
        require_live=args.require_live,
        test_fixture=args.test_fixture,
        strict=args.strict,
        report_json=args.report_json,
        report_md=args.report_md,
    )
    sys.exit(rc)


if __name__ == "__main__":
    main()
