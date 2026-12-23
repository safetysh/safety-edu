#!/usr/bin/env python3
"""
Periodic 9-API KOSHA & MOLEG Vocabulary Learner & 6-Axis API-Alignment Auditor (v2.0).

Learns canonical equipment, construction process, industry, SIF co-occurrence, and legal/guide/i18n
dictionaries directly from ALL 9 public Open APIs used in safety-edu:
  A. Reference Master APIs (3): industry_codes, industry_machinery, construction_processes
  B. Accident Source APIs (3): CASE (disaster_api02), SIF (sifArchive), FATALITY (news_api02)
  C. Legal/Guide/Media APIs (3): MOLEG eflaw, KOSHA GUIDE, KOSHA smartSearch (QR & i18n)

Outputs `public/data/kosha_ref/learned_taxonomy.json` v2.0 using deterministic SHA-256 diffing
(skips file overwrite when learned payload & audit metrics have not changed) so weekly GitHub
Actions workflows stay noise-free while continuously adapting to new API data.

Safe Preserve & Fail-Closed:
- Read-only against existing DB shards (never overwrites `db_*.json`, `refs_legal.json`, `refs_media_i18n.json`).
- Exits non-zero under `--strict-audit` whenever hard API-vs-DB conflicts or broken legal/i18n groups occur.

Guardrails (AGENTS.md):
- Zero external API calls, zero secret access.
- Never modifies or summarizes verbatim KOSHA factual text.
"""

import argparse
import hashlib
import json
import re
import sys
from collections import Counter, defaultdict
from datetime import datetime, timezone, timedelta
from pathlib import Path

KST = timezone(timedelta(hours=9))

ROOT_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT_DIR / "public" / "data"
REF_DIR = DATA_DIR / "kosha_ref"
OUT_PATH = REF_DIR / "learned_taxonomy.json"

SHARD_FILES = [
    ("건설현장", DATA_DIR / "db_con.json"),
    ("건설현장", DATA_DIR / "db_con_sif.json"),
    ("제조업", DATA_DIR / "db_mfg.json"),
    ("서비스업", DATA_DIR / "db_svc.json"),
]


def norm_key(text: str) -> str:
    s = re.sub(r"^\d+(?:\.\d+)*\s*", "", (text or "").strip())
    return re.sub(r"[\s·•,/()\[\]\-]+", "", s).lower()


def load_json_safe(path: Path, default):
    if not path.exists():
        return default
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return default


def load_ref_items(filename: str) -> list:
    doc = load_json_safe(REF_DIR / filename, {})
    return doc.get("items") or []


def infer_canonical_eq_grp_from_api_name(
    name: str,
    desc: str = "",
    d1: str = "",
    eng_name: str = "",
    d2: str = "",
    d3: str = "",
) -> str:
    """
    Maps an official KOSHA API machinery name (`기계설비명` or `orgtNm`) strictly to one of the
    29 canonical `eq_grp` keys. Prioritizes the official name first before description,
    English name, and industry classification fallback (3-arg compatible).
    """
    n = (name or "").strip()
    if not n or n in ("분류 불가", "분류불능", "기타", "해당없음"):
        return ""
    eng = (eng_name or "").strip()
    d1_s = (d1 or "").strip()
    d2_s = (d2 or "").strip()
    d3_s = (d3 or "").strip()
    nd = f"{n} {desc or ''} {eng}"

    if re.search(r"이륜차|이륜자동차|오토바이|전동\s*킥보드|스쿠터", n) or re.search(r"\bscooter\b", eng, re.I):
        return "motorcycle_delivery"
    if re.search(r"고소작업대|고소작업차|스카이차|시저형|굴절형\s*고소", n):
        return "awp"
    if re.search(r"엘리베이터\s*피트|승강기\s*피트", n):
        return "edge_opening"
    if re.search(
        r"승강기|엘리베이터|건설용\s*리프트|일반작업용\s*리프트|화물용\s*리프트|간이\s*리프트|운반용\s*리프트|자재\s*리프트|이삿짐\s*리프트|리프트\(일반작업용\)|기계식\s*주차|주차설비|승강로|에스컬레이터|이동식\s*리프트|테이블\s*리프트|계단형\s*리프트|휠체어\s*리프트|중환자용\s*리프트|수직갱\s*운반구축물",
        n,
    ):
        return "elevator_lift"
    if re.search(r"달비계|곤돌라|곤도라|작업용\s*로프", n):
        return "hanging_scaffold"
    if re.search(r"이동식\s*비계|말비계|B/?T\s*비계", n, re.I):
        return "mobile_scaffold"
    if re.search(r"시스템\s*비계|강관\s*비계|외부\s*비계|비계", n):
        return "system_scaffold"
    if re.search(r"사다리", n) and not re.search(r"사다리차|고소작업대", n):
        return "ladder"
    if re.search(
        r"지게차|오더\s*피커|리치\s*스[태텍]커|포크\s*리프트|톱\s*핸들러|핸드\s*리프트|이동식\s*도크",
        n,
    ) or re.search(r"\b(order\s*picker|reach\s*stacker|top\s*handler|hand\s*lift|mobile\s*dock)\b", eng, re.I):
        return "forklift"
    if re.search(r"굴착기|굴삭기|백호우|크램쉘", n):
        return "excavator"
    if re.search(
        r"천장\s*크레인|천정\s*크레인|호이스트(?!카)|겐트리|지브\s*크레인|체인블록|윈치|양망기|권양기|캡스턴|레버\s*풀러|마그포터",
        n,
    ) or re.search(r"\b(lever\s*puller|magnetic\s*porter)\b", eng, re.I):
        return "overhead_hoist"
    if re.search(r"타워\s*크레인|이동식\s*크레인|카고\s*크레인|크레인|슬링|와이어로프|줄걸이|달기구", n):
        return "crane_rigging"
    if re.search(
        r"항타기|항발기|불도저|스키드로더|로우?더|그레이더|펌프카|천공기|아스팔트|피니셔|로울러|롤러|노면\s*파쇄기|공기\s*압축기|모터그레이더|트렌처|스크레이퍼|다짐기|진동롤러|파일\s*컷팅기|쇄석기",
        n,
    ) or re.search(r"\b(pile\s*cutter|loader)\b", eng, re.I):
        return "construction_machinery"
    if re.search(
        r"프레스|사출\s*성형기|사출기|전단기|절곡기|성형기|다이캐스팅|금형|단조기|압출기|블로우\s*몰딩|스냅\s*펀칭기|카드\s*펀칭기|에어\s*펀칭\s*머신|포밍기|플랜징\s*머신|유압\s*벤딩기|벤딩기|접점\s*리벳팅기",
        n,
    ) and "중량물(" not in n:
        return "press_forming"
    if re.search(
        r"컨베이어|이송장치|이송\s*벨트|벨트\s*컨베이어|스크류\s*컨베이어|턴테이블|핀세터|송재차|드럼\s*피커|전동\s*캐디기",
        n,
    ) or re.search(r"\b(turn\s*table|pinsetter|log\s*carriage|drum\s*picker)\b", eng, re.I):
        return "conveyor_rotary"
    if re.search(
        r"파쇄기|분쇄기|선별기|압축진개|진개차|폐기물.*압축|재활용.*압축|쓰레기\s*압축기|슈레더|폐기물\s*파쇄|세단기|조쇄기|로드밀",
        n,
    ) and not re.search(r"노면\s*파쇄기|조크러셔", n):
        return "waste_crusher"
    if re.search(
        r"배합기|혼합기|교반기|선반|밀링|연삭기|연마기|압연|롤러기|로봇|절단기|커팅기|카팅기|컷팅기|보링|와인더|둥근톱|목재\s*가공|CNC|머시닝|드릴기|태핑|호빙|셰이퍼|슬로터|브로칭|원심기|원심분리기|유수분리기|탈수기|연신기|방적기|직기|편직기|제지|초지기|인쇄기|포장기|충진기|조립기|세척기|권취기|압착기|분체|체질기|흔들체|갱립기|갱쇼|관단기|띠톱|밴드쇼|밴드나이프|호닝기|오면가공기|롤교정기|루터기|모따기|샌더|샌드벨트|인발기|전조기|행거타입쇼트기|에어프런쇼트기|단자\s*삽입기|칩본딩기|코팅기|피막처리기|합포기|라미네이[터팅]|카렌더|골게타|스타칭기계|접착기|제함기|랩핑기|라벨부착기|정렬기|결속기|파속기|박리기|개포기|물레기|염색기|표백기|정경기|정방기|연사기|카드기|통경기|재봉틀|미싱기|집진기|블로어\s*모터|슈트기|스크러버|레이저\s*마킹기|못총|에어타카건|스태플\s*타카|전동\s*드릴|전동\s*드라이버|에어\s*임팩트\s*렌치|검단기|계량기",
        n,
        re.I,
    ) and n != "지폐결속기":
        return "mixer_machine_tool"
    if re.search(r"거푸집|동바리|알폼|갱폼|슬립폼|시스템\s*서포트|철근", n):
        return "formwork_shoring"
    if re.search(r"흙막이|가시설|굴착\s*사면|토사|석축|옹벽", n):
        return "excavation_shoring"
    if re.search(r"지붕|채광창|선라이트|슬레이트|샌드위치\s*패널|태양광", n):
        return "roof_skylight"
    if re.search(r"철골|H형강|H빔|트러스|거더|데크플레이트", n, re.I):
        return "steel_structure"
    if re.search(r"단부|개구부|작업발판|슬라브|핸드레일", n):
        return "edge_opening"
    if re.search(
        r"배전반|분전반|배전실|변압기|전로|활선|충전부|고압선|수배전|차단기|개폐기|케이블|전신주|전주|전기설비|발전기|무정전전원장치|가로등",
        n,
    ):
        return "electrical"
    if re.search(
        r"용접|용단|가열로|용해로|소각로|보일러|건조기|열교환기|버너|화덕|로\(|전기로|유도로|열처리로|도장부스|도장설비|압력용기|양생로|단조로|소성로|히팅기|순간온수기|전열난방기|열풍기|자숙기|실링기|초음파\s*융착기|전사기",
        n,
    ):
        return "hot_work_fire"
    if re.search(
        r"밀폐공간|저장탱크|반응기|반응조|정화조|집수정|집수조|맨홀|저수조|물탱크|오폐수|폐수처리시설|하수처리기|사일로|저장조|탱크|지하\s*피트|배수조|혼화조|정련통",
        n,
    ):
        return "confined_space"
    if re.search(
        r"화물차|화물자동차|트럭|트레일러|덤프|카고|윙바디|탱크로리|믹서트럭|레미콘|버스|승합차|승용차|철도차량|기관차|열차|견인차|트랙터\s*헤드|특장차|차량|살수차|활어차|카캐리어|트랜스포터|냉장냉동\s*탑차|콜밴|택시|구급차|자동차|작업차|전동\s*운반차|계단운반대차|시멘트\s*벌크\s*화차|광차|대차|인차|화약차|식수차",
        n,
    ) and n not in ("이동용 대차", "채반대차", "유압대차"):
        return "cargo_vehicle"
    if re.search(r"자동차\s*리프트|차량\s*리프트|유압\s*잭|정비\s*리프트|타이어\s*탈착기|휠\s*발란서|세륜장|유압대차", n):
        return "vehicle_hydraulic_repair"
    if re.search(
        r"벌목|벌도목|예초기|체인톱|기계톱|트[랙렉]터|경운기|콤바인|이앙기|방제기|농기계|수확기|사료\s*배합|타워야더|휠스키더|휠펠러번처|트랙펠러번처|포워더|자동지타기|엔진\s*고지톱|식혈기|전정기|유압도끼|관리기|동력운반차|농약살포기|탈곡기|양수기|고액분리기|갱모아|그린모아|에어레이터|엔진브로워|전지작업",
        n,
    ):
        return "forestry_agri"
    if re.search(
        r"주방|조리|육절기|세절기|국솥|튀김기|반죽기|제빵|식품\s*가공|식기세척|오븐|가스레인지|제면기|식빵\s*슬라이서|무채기|두유기|현미기|정미기|석발기|곡물\s*볶음기|중탕기|부스타|배식대|배식\s*운반카|식자재\s*운반카트|컵\s*회수카트|바구니\s*운반카|환제조기|퍼핑\s*머신|펠렛\s*가공기|로터리\s*시후더|식칼|뜨거운\s*식기",
        n,
    ):
        return "kitchen_food"

    # Industry-scoped exact name rules for specialized official machinery
    if n == "가공기" and "섬유" in f"{d1_s} {d2_s}":
        return "mixer_machine_tool"
    if n == "핸드펌프" and re.search(r"펀칭|절단", desc or ""):
        return "press_forming"
    if n == "빔캐리어" and re.search(r"운반|빔", desc or ""):
        return "cargo_vehicle"
    if n in ("지폐결속기", "수표압인기", "동전계수기"):
        return "mixer_machine_tool"
    # General building/site/warehouse non-powered utility facilities (canonical 29th key)
    if re.search(
        r"공기조화기|스탠드형\s*에어컨|이동식\s*에어컨|에어쿨러|공기정화기|대형선풍기|통기용\s*선풍기|냉장ㆍ냉동고|냉동컨테이너|옥외소화전설비|회전문|자동문|샤워시설|옥내\s*계단|옥외\s*계단|복도|빙판길|미끄러운\s*바닥|드라이브\s*인\s*랙|파렛트\s*랙|팔레트|이동용\s*대차|채반대차|쇼핑카트|세탁물운반카트|돈방청소기|청소기|정수기",
        n,
    ) or n == "카트":
        return "general_facility"

    if desc:
        if re.search(r"고소작업대|작업대를\s*상승", nd):
            return "awp"
        if re.search(r"컨베이어|벨트.*이송|이송\s*설비", nd):
            return "conveyor_rotary"
        if re.search(r"크레인|인양|하중을\s*들어\s*올", nd):
            return "overhead_hoist" if "제조" in d1_s else "crane_rigging"
        if re.search(r"금속.*절삭|선반|밀링|연삭|혼합|교반|회전.*가공", nd):
            return "mixer_machine_tool"
        if re.search(r"프레스|금형|성형|사출|전단|절곡", nd):
            return "press_forming"
        if re.search(r"보일러|가열|건조|용접|용해|연소", nd):
            return "hot_work_fire"
        if re.search(r"저장\s*탱크|반응조|밀폐|정화조", nd):
            return "confined_space"
        if re.search(r"변압|배전|전력|고압|전기", nd):
            return "electrical"

    return ""


def classify_unmapped_machinery_reason(
    name: str,
    desc: str = "",
    d1: str = "",
    eng_name: str = "",
    d2: str = "",
    d3: str = "",
) -> str:
    """Assigns a transparent reason code to any official KOSHA machinery row left unmapped."""
    n = (name or "").strip()
    d = (desc or "").strip()
    e = (eng_name or "").strip()
    txt = f"{n} {d} {e}"

    if not d or len(d) < 8:
        return "INSUFFICIENT_SPEC"
    if re.search(r"측정|계측|시험기|검출기|오실로스코프|온도보정|계평기|검사|판별", txt):
        return "MEASURING_INSPECTION_DEVICE"
    if re.search(
        r"청소|물건\s*운반|자전거|계단|복도|바닥|빙판|시설|선반|랙|카트|대차|냉장|에어컨|에폭시|접착제|셋트대|샴푸대|하이패스",
        n,
    ):
        return "NON_MACHINERY_FACILITY"
    if re.search(r"수공구|망치|커터칼|글루건|밴딩공구|지그|미용수공구", n) or (
        "수공구" in d and "동력" not in d and "전동" not in d
    ):
        return "GENERAL_HAND_TOOL"
    if re.search(
        r"ATM|계산대|동전|수표|지폐|통합단말기|골프채|헬스싸이클|운동기|유니트체어|의료용침대|휠체어|저주파치료|헤어\s*아이롱|펌기|손\s*소독기",
        n,
    ) or "금융" in (d1 or ""):
        return "OFFICE_NON_HAZARD"
    return "INSUFFICIENT_SPEC"


def infer_con_work_type(trade: str, sub: str) -> str:
    txt = f"{trade} {sub}"
    if re.search(r"달비계|곤돌라|곤도라", txt):
        return "달비계·곤돌라 외벽 작업"
    if re.search(r"비계|가설통로|가설계단", txt):
        return "시스템·강관·외부 비계 작업"
    if re.search(r"지붕|채광창|판넬|외부마감|창호|유리|수장|석재|타일|조적|미장|도장", txt):
        return "지붕·채광창·외부마감 작업"
    if re.search(r"철골|강교|PSC|교량|거더|데크", txt, re.I):
        return "철골·고소 구조물 작업"
    if re.search(r"거푸집|동바리|갱폼|슬립폼|철근|콘크리트", txt):
        return "거푸집·동바리·철근 콘크리트 작업"
    if re.search(r"굴착|흙막이|기초\s*파일|터널|맨홀|관부설|포장|그라우팅|조경|부지|토공", txt):
        return "굴착·흙막이·토공 장비 작업"
    if re.search(r"철거|해체", txt):
        return "철거·해체 작업"
    if re.search(r"양중|크레인|리프트|엘리베이터|승강기", txt):
        return "타워크레인·이동식크레인 양중 작업"
    if re.search(r"전기|기계설비|배관|가설전기", txt):
        return "전기·기계설비·배관 작업"
    if re.search(r"방수|양생|밀폐", txt):
        return "밀폐공간·양생·방수 작업"
    return "시스템·강관·외부 비계 작업"


def decode_shards() -> list:
    recs = []
    for ind, path in SHARD_FILES:
        if not path.exists():
            continue
        doc = load_json_safe(path, {})
        sd = doc.get("s_dict", [])

        def dec(v):
            if isinstance(v, int) and 0 <= v < len(sd):
                return str(sd[v])
            return str(v or "")

        for r in doc.get("cases", []):
            w_val = dec(r.get("w"))
            lg_val = dec(r.get("lg")) if "lg" in r else w_val
            recs.append({
                "id": r.get("id", ""),
                "st": r.get("st", ""),
                "ind": ind,
                "w": w_val,
                "e": dec(r.get("e")),
                "h": dec(r.get("h")),
                "ov": dec(r.get("ov")),
                "ti": dec(r.get("ti")),
                "eg": dec(r.get("eg")),
                "rf": dec(r.get("rf")),
                "lg": lg_val,
                "sp": dec(r.get("sp")),
                "oc": dec(r.get("oc")),
                "hw": dec(r.get("hw")),
            })
    return recs


def audit_legal_and_media() -> dict:
    """Audits API 7 (MOLEG eflaw), API 8 (KOSHA GUIDE), and API 9 (KOSHA smartSearch QR & i18n)."""
    leg = load_json_safe(DATA_DIR / "refs_legal.json", {})
    i18 = load_json_safe(DATA_DIR / "refs_media_i18n.json", {})
    laws = leg.get("laws_by_id") or {}
    guides = leg.get("guides_by_no") or {}
    groups = leg.get("groups") or {}
    i18_groups = i18.get("groups") or {}

    missing_law_groups = []
    missing_guide_groups = []
    missing_qr_groups = []
    missing_i18n_groups = []
    bad_url_entries = []
    law_amend_years = {}

    for lid, lobj in laws.items():
        if not (lobj.get("content") or "").strip():
            bad_url_entries.append({"type": "empty_law", "id": lid})
        yr = (lobj.get("latest_amended_date") or "")[:4]
        if yr.isdigit():
            law_amend_years[lid] = int(yr)

    for gk, gobj in groups.items():
        lids = [lid for lid in (gobj.get("law_ids") or []) if lid in laws]
        if not lids:
            missing_law_groups.append(gk)
        if not (gobj.get("guides") or []):
            missing_guide_groups.append(gk)
        qrs = gobj.get("qr_media") or []
        if not qrs:
            missing_qr_groups.append(gk)
        for m in qrs:
            u = m.get("url") or ""
            if u and not u.startswith("https://portal.kosha.or.kr/"):
                bad_url_entries.append({"type": "non_kosha_qr_url", "group": gk, "url": u[:80]})
        if gk not in i18_groups or not i18_groups.get(gk):
            missing_i18n_groups.append(gk)
        else:
            for lc, items in (i18_groups.get(gk) or {}).items():
                for it in items:
                    u = it.get("url") or ""
                    if u and not u.startswith("https://portal.kosha.or.kr/"):
                        bad_url_entries.append({"type": "non_kosha_i18n_url", "group": gk, "lang": lc, "url": u[:80]})

    return {
        "legal_group_count": len(groups),
        "law_article_count": len(laws),
        "kosha_guide_count": len(guides),
        "i18n_group_count": len(i18_groups),
        "i18n_media_total": sum(len(v) for lm in i18_groups.values() for v in lm.values()),
        "latest_law_amend_year": max(law_amend_years.values(), default=0),
        "missing_law_groups": missing_law_groups,
        "missing_guide_groups": missing_guide_groups,
        "missing_qr_groups": missing_qr_groups,
        "missing_i18n_groups": missing_i18n_groups,
        "invalid_url_or_empty_law_count": len(bad_url_entries),
        "sample_invalid": bad_url_entries[:10],
    }


def audit_api_alignment(recs: list, legal_groups: set) -> dict:
    """
    6-Axis API-vs-DB Alignment Audit across all 8,049 records + 25 legal groups:
    1. API equipment (`e`/`orgtNm`) vs derived `eq_grp`
    2. API hazard (`h`) vs derived `legal_grp` (+ dangling legal_grp check)
    3. API text vs derived `industry` boundary check
    4. Text hygiene drift (new attachment notices / board header prefixes in raw API exports)
    """
    equip_conflicts = []
    hazard_legal_conflicts = []
    dangling_legal_grps = []
    industry_boundary_alerts = []
    text_hygiene_drift = Counter()

    eq_checks = [
        ("awp", r"고소작업대|고소작업차|스카이차", r"감전|화재|폭발|질식"),
        (
            "elevator_lift",
            r"승강기|엘리베이터(?!\s*피트)|일반작업용\s*리프트|화물용\s*리프트|간이\s*리프트|건설용\s*리프트",
            r"고소작업대|차량\s*리프트|자동차\s*리프트|감전|화재|폭발|질식",
        ),
        ("forklift", r"^지게차$|^지게차\(", r"크레인|화물차|감전|화재|폭발|질식"),
        ("excavator", r"굴착기|굴삭기", r"감전|화재|폭발|질식"),
        ("crane_rigging", r"타워\s*크레인|이동식\s*크레인", r"감전|화재|폭발|질식"),
        ("overhead_hoist", r"천장\s*크레인|천정\s*크레인|호이스트(?!카)", r"감전|화재|폭발|질식"),
        ("mobile_scaffold", r"이동식\s*비계|말비계", r"감전|화재|폭발|질식"),
        ("hanging_scaffold", r"달비계|곤돌라", r"감전|화재|폭발|질식"),
        ("ladder", r"사다리", r"고소작업대|사다리차|감전|화재|폭발|질식"),
        ("conveyor_rotary", r"컨베이어", r"감전|화재|폭발|질식|떨어짐|추락"),
    ]

    for r in recs:
        e = r["e"]
        h = r["h"]
        eg = r["eg"]
        lg = r["lg"]
        ov = r["ov"]

        for expected_eg, eq_pat, skip_pat in eq_checks:
            if e and re.search(eq_pat, e) and not re.search(skip_pat, f"{e} {h}"):
                if eg != expected_eg:
                    equip_conflicts.append({
                        "id": r["id"],
                        "api_e": e,
                        "api_h": h,
                        "expected_eg": expected_eg,
                        "actual_eg": eg,
                    })
                break

        if lg and legal_groups and lg not in legal_groups:
            dangling_legal_grps.append({"id": r["id"], "lg": lg})

        if lg:
            if "감전" in h and lg not in ("전기·활선·설비 작업", "건물 시설관리·조명 교체"):
                hazard_legal_conflicts.append({"id": r["id"], "api_h": h, "actual_lg": lg})
            elif ("질식" in h or "산소결핍" in h) and lg not in ("밀폐공간·양생 작업", "화학물질·밀폐탱크 작업"):
                hazard_legal_conflicts.append({"id": r["id"], "api_h": h, "actual_lg": lg})
            elif ("화재" in h or "폭발" in h) and lg not in (
                "화기·용접·폭발 작업",
                "전기·활선·설비 작업",
                "화학물질·밀폐탱크 작업",
                "주방·조리실 화상/절단 작업",
            ):
                hazard_legal_conflicts.append({"id": r["id"], "api_h": h, "actual_lg": lg})
            elif eg == "elevator_lift" and not re.search(r"감전|화재|폭발|질식|산소결핍", h) and lg != "승강기·리프트·주차설비 작업":
                hazard_legal_conflicts.append({"id": r["id"], "api_h": h, "eq_grp": eg, "actual_lg": lg})

        # Unmistakable industry boundary check
        if (
            r["ind"] == "제조업"
            and re.search(r"신축\s*공사\s*현장|건설\s*현장", ov)
            and re.search(r"데크\s*플레이트|철골\s*구조|건설기계\(로더\)|타워\s*크레인|거푸집|흙막이", f"{e} {ov}")
            and not re.search(r"공장\s*내|공장동|제조\s*공장|생산\s*라인|선박\s*생산|납품|출하", ov)
        ):
            industry_boundary_alerts.append({"id": r["id"], "ind": r["ind"], "ov": ov[:90]})

        # Non-blocking raw API text hygiene drift tracker (informational for frontend sanitizer)
        if re.search(r"첨부\s*(?:파일|자료|문서|화일).*(?:참조|참고|확인)", ov):
            text_hygiene_drift["raw_attach_notice"] += 1
        if re.search(r"^(?:재해개요|재해내용|ㅁ\s*사고일시|◎)\s", ov):
            text_hygiene_drift["raw_board_prefix"] += 1

    return {
        "total_records_audited": len(recs),
        "api_equip_conflicts_count": len(equip_conflicts),
        "api_hazard_legal_conflicts_count": len(hazard_legal_conflicts),
        "dangling_legal_group_count": len(dangling_legal_grps),
        "industry_boundary_alerts_count": len(industry_boundary_alerts),
        "raw_api_text_hygiene_observed": dict(text_hygiene_drift),
        "sample_equip_conflicts": equip_conflicts[:15],
        "sample_hazard_legal_conflicts": hazard_legal_conflicts[:15],
        "sample_industry_boundary_alerts": industry_boundary_alerts[:10],
    }


def build_learned_taxonomy(ref_only: bool = False) -> dict:
    ind_items = load_ref_items("industry_codes.json")
    mach_items = load_ref_items("industry_machinery.json")
    con_items = load_ref_items("construction_processes.json")
    ref_sync_meta = load_json_safe(REF_DIR / "sync_meta.json", {})
    prev_doc = load_json_safe(OUT_PATH, {}) if (ref_only and OUT_PATH.exists()) else {}

    # 1. Learn from official 730 KOSHA industry_machinery items (API 2)
    mach_to_eq = {}
    unmapped_mach = []
    unmapped_details_by_name = {}
    for row in mach_items:
        name = (row.get("기계설비명") or "").strip()
        desc = (row.get("기계설비설명") or "").strip()
        d1 = (row.get("업종대분류") or "").strip()
        d2 = (row.get("업종중분류") or "").strip()
        d3 = (row.get("업종소분류") or "").strip()
        eng_name = (row.get("기계설비영문명") or "").strip()
        nk = norm_key(name)
        if not nk:
            continue
        eq = infer_canonical_eq_grp_from_api_name(
            name, desc, d1, eng_name=eng_name, d2=d2, d3=d3
        )
        if eq:
            mach_to_eq[nk] = eq
        else:
            unmapped_mach.append(name)
            if name not in unmapped_details_by_name:
                unmapped_details_by_name[name] = {
                    "name": name,
                    "eng_name": eng_name,
                    "d1": d1,
                    "d2": d2,
                    "reason_code": classify_unmapped_machinery_reason(
                        name, desc, d1, eng_name=eng_name, d2=d2, d3=d3
                    ),
                    "desc_preview": re.sub(r"\s+", " ", desc)[:100],
                }

    unmapped_official_machinery_details = [
        unmapped_details_by_name[k]
        for k in sorted(
            unmapped_details_by_name.keys(),
            key=lambda x: (unmapped_details_by_name[x]["reason_code"], x),
        )
    ]

    # 2. Learn from official 626 KOSHA construction_processes rows (API 3)
    con_sub_to_wt = {}
    con_trade_to_wt = {}
    for row in con_items:
        tr = (row.get("공종명") or "").strip()
        sb = (row.get("세부공정명") or "").strip()
        if tr:
            con_trade_to_wt[norm_key(tr)] = infer_con_work_type(tr, "")
        if sb:
            con_sub_to_wt[norm_key(sb)] = infer_con_work_type(tr, sb)

    # 3. Learn from official 232 KOSHA industry_codes rows (API 1)
    ind_code_to_ind = {}
    for row in ind_items:
        d1 = (row.get("업종대분류코드명") or "").strip()
        c_nm = (row.get("업종코드명") or "").strip()
        if not c_nm:
            continue
        mapped = "건설현장" if "건설" in d1 else ("제조업" if "제조" in d1 else "서비스업")
        ind_code_to_ind[norm_key(c_nm)] = mapped

    # 4. Learn from API 4~6 (CASE, SIF, FATALITY) — observed orgtNm & SIF co-occurrence consensus
    #    Under --ref-only, preserve previously observed accident/audit artifacts from existing OUT_PATH.
    if ref_only:
        prev_mach_map = prev_doc.get("machinery_to_eq_grp") or {}
        sif_eq_learned = 0
        for pk, pv in prev_mach_map.items():
            if pk and pk not in mach_to_eq and pv:
                mach_to_eq[pk] = pv
                sif_eq_learned += 1
        sif_cooccur_eq_grp = dict(prev_doc.get("sif_cooccur_eq_grp") or {})
        accident_records_observed = int(
            (prev_doc.get("source_counts") or {}).get("accident_records_observed", 0)
        )
        prev_h = prev_doc.get("api_9_health") or {}
        by_source = {
            "C": int((prev_h.get("acc_4_disaster_case") or {}).get("count", 0)),
            "S": int((prev_h.get("acc_5_sif_archive") or {}).get("count", 0)),
            "F": int((prev_h.get("acc_6_fatality_news") or {}).get("count", 0)),
        }
        legal_media_audit = dict(prev_doc.get("legal_media_audit") or {})
        audit = dict(
            prev_doc.get("api_alignment_audit")
            or {
                "total_records_audited": 0,
                "api_equip_conflicts_count": 0,
                "api_hazard_legal_conflicts_count": 0,
                "dangling_legal_group_count": 0,
                "industry_boundary_alerts_count": 0,
                "raw_api_text_hygiene_observed": {},
                "sample_equip_conflicts": [],
                "sample_hazard_legal_conflicts": [],
                "sample_industry_boundary_alerts": [],
            }
        )
    else:
        recs = decode_shards()
        sif_eq_learned = 0
        sif_cooccur_votes = defaultdict(Counter)
        by_source = Counter()
        for r in recs:
            by_source[r["st"]] += 1
            e = r["e"].strip()
            if e:
                nk = norm_key(e)
                if nk and nk not in mach_to_eq:
                    eq = infer_canonical_eq_grp_from_api_name(e, "", r["ind"])
                    if eq:
                        mach_to_eq[nk] = eq
                        sif_eq_learned += 1
                if r["st"] == "S" and r["eg"] and r["eg"] != "general_facility":
                    ck = f"{norm_key(e)}|{norm_key(r['h'])}"
                    sif_cooccur_votes[ck][r["eg"]] += 1

        # Retain high-confidence SIF co-occurrence consensus mappings (>= 2 occurrences, >= 80% agreement)
        sif_cooccur_eq_grp = {}
        for ck, vote_cnt in sif_cooccur_votes.items():
            total_v = sum(vote_cnt.values())
            top_eg, top_n = vote_cnt.most_common(1)[0]
            if total_v >= 2 and (top_n / total_v) >= 0.80:
                sif_cooccur_eq_grp[ck] = top_eg

        accident_records_observed = len(recs)

        # 5. Audit API 7~9 (MOLEG eflaw, KOSHA GUIDE, KOSHA smartSearch QR & i18n)
        legal_doc = load_json_safe(DATA_DIR / "refs_legal.json", {})
        legal_groups = set((legal_doc.get("groups") or {}).keys())
        legal_media_audit = audit_legal_and_media()

        audit = (
            audit_api_alignment(recs, legal_groups)
            if recs
            else {
                "total_records_audited": 0,
                "api_equip_conflicts_count": 0,
                "api_hazard_legal_conflicts_count": 0,
                "dangling_legal_group_count": 0,
                "industry_boundary_alerts_count": 0,
                "raw_api_text_hygiene_observed": {},
                "sample_equip_conflicts": [],
                "sample_hazard_legal_conflicts": [],
                "sample_industry_boundary_alerts": [],
            }
        )

    api_9_health = {
        "ref_1_industry_codes": {"count": len(ind_items), "status": (ref_sync_meta.get("datasets") or {}).get("industry_codes", {}).get("status", "local")},
        "ref_2_industry_machinery": {"count": len(mach_items), "status": (ref_sync_meta.get("datasets") or {}).get("industry_machinery", {}).get("status", "local")},
        "ref_3_construction_processes": {"count": len(con_items), "status": (ref_sync_meta.get("datasets") or {}).get("construction_processes", {}).get("status", "local")},
        "acc_4_disaster_case": {"count": by_source.get("C", 0)},
        "acc_5_sif_archive": {"count": by_source.get("S", 0)},
        "acc_6_fatality_news": {"count": by_source.get("F", 0)},
        "ref_7_moleg_laws": {"count": legal_media_audit.get("law_article_count", 0), "latest_amend_year": legal_media_audit.get("latest_law_amend_year", 0)},
        "ref_8_kosha_guides": {"count": legal_media_audit.get("kosha_guide_count", 0)},
        "ref_9_smartsearch_media": {
            "legal_groups": legal_media_audit.get("legal_group_count", 0),
            "i18n_groups": legal_media_audit.get("i18n_group_count", 0),
            "i18n_media_total": legal_media_audit.get("i18n_media_total", 0),
        },
    }

    payload = {
        "api_9_health": api_9_health,
        "source_counts": {
            "industry_codes": len(ind_items),
            "industry_machinery": len(mach_items),
            "construction_processes": len(con_items),
            "accident_records_observed": accident_records_observed,
        },
        "learned_counts": {
            "machinery_to_eq_grp": len(mach_to_eq),
            "sif_observed_added": sif_eq_learned,
            "sif_cooccur_eq_grp": len(sif_cooccur_eq_grp),
            "con_trade_to_work_type": len(con_trade_to_wt),
            "con_sub_to_work_type": len(con_sub_to_wt),
            "industry_code_to_industry": len(ind_code_to_ind),
            "unmapped_official_machinery_names": len(set(unmapped_mach)),
        },
        "machinery_to_eq_grp": dict(sorted(mach_to_eq.items())),
        "sif_cooccur_eq_grp": dict(sorted(sif_cooccur_eq_grp.items())),
        "con_trade_to_work_type": dict(sorted(con_trade_to_wt.items())),
        "con_sub_to_work_type": dict(sorted(con_sub_to_wt.items())),
        "industry_code_to_industry": dict(sorted(ind_code_to_ind.items())),
        "unmapped_official_machinery_details": unmapped_official_machinery_details,
        "api_alignment_audit": audit,
        "legal_media_audit": legal_media_audit,
    }
    return payload


def main() -> int:
    parser = argparse.ArgumentParser(description="Learn canonical taxonomy dictionaries from all 9 KOSHA/MOLEG APIs.")
    parser.add_argument("--ref-only", action="store_true", help="Only learn from public/data/kosha_ref/*.json")
    parser.add_argument("--strict-audit", action="store_true", help="Fail-Closed: exit 1 if any hard API-vs-DB conflict is detected")
    args = parser.parse_args()

    payload = build_learned_taxonomy(ref_only=args.ref_only)
    canonical_bytes = json.dumps(payload, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode("utf-8")
    new_sha = hashlib.sha256(canonical_bytes).hexdigest()

    prev_sha = None
    if OUT_PATH.exists():
        try:
            prev_doc = json.loads(OUT_PATH.read_text(encoding="utf-8"))
            prev_sha = prev_doc.get("sha256")
        except Exception:
            prev_sha = None

    audit = payload["api_alignment_audit"]
    lm = payload["legal_media_audit"]
    lc = payload["learned_counts"]
    print(
        f"[9종 API 통합 학습 완료] 기계설비={lc['machinery_to_eq_grp']}건 "
        f"(API관측 +{lc['sif_observed_added']} · SIF공출현 {lc['sif_cooccur_eq_grp']}) · "
        f"건설공종={lc['con_trade_to_work_type']} · 세부공정={lc['con_sub_to_work_type']} · 업종코드={lc['industry_code_to_industry']}"
    )
    print(
        f"[6축 API 정합성 감사] 대상={audit['total_records_audited']}건 | "
        f"기인물충돌={audit['api_equip_conflicts_count']}건 · "
        f"재해유형-법령충돌={audit['api_hazard_legal_conflicts_count']}건 · "
        f"미존재법령키={audit['dangling_legal_group_count']}건 · "
        f"업종경계오류={audit['industry_boundary_alerts_count']}건"
    )
    if lm:
        print(
            f"[법령·지침·다국어 3종 감사] 법령그룹={lm['legal_group_count']} · 조문={lm['law_article_count']} · "
            f"지침={lm['kosha_guide_count']} · 다국어={lm['i18n_group_count']}그룹({lm['i18n_media_total']}건) | "
            f"누락(법령={len(lm['missing_law_groups'])}/지침={len(lm['missing_guide_groups'])}/QR={len(lm['missing_qr_groups'])}/다국어={len(lm['missing_i18n_groups'])}) · "
            f"비정상URL={lm['invalid_url_or_empty_law_count']}건"
        )

    if prev_sha == new_sha and OUT_PATH.exists():
        print(f"[SKIP] learned_taxonomy.json 변경 없음 (sha256={new_sha[:12]}...)")
    else:
        doc = {
            "version": "2.0",
            "generated_at": datetime.now(KST).isoformat(timespec="seconds"),
            "sha256": new_sha,
            **payload,
        }
        REF_DIR.mkdir(parents=True, exist_ok=True)
        OUT_PATH.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"[UPDATED] {OUT_PATH.relative_to(ROOT_DIR)} v2.0 저장 완료 (sha256={new_sha[:12]}...)")

    if args.strict_audit:
        hard_errors = (
            audit["api_equip_conflicts_count"]
            + audit["api_hazard_legal_conflicts_count"]
            + audit["dangling_legal_group_count"]
            + audit["industry_boundary_alerts_count"]
        )
        if lm:
            hard_errors += (
                len(lm["missing_law_groups"])
                + len(lm["missing_guide_groups"])
                + len(lm["missing_qr_groups"])
                + len(lm["missing_i18n_groups"])
                + lm["invalid_url_or_empty_law_count"]
            )
        if hard_errors > 0:
            print(f"ERROR: Fail-Closed strict audit detected {hard_errors} hard API-vs-DB conflict(s)!")
            return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
