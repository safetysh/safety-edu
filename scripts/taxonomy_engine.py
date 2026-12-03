#!/usr/bin/env python3
"""
5-Axis Safety Taxonomy, SSoT Legal Key & High-Confidence SIF->FATALITY Cross-Matcher.

Design guardrails (AGENTS.md):
- Never alters or summarizes verbatim KOSHA factual fields (`overview_raw`, `hazard_factor`,
  `orgtNm`, `occurred_date`, `source_ref`).
- Adds structured taxonomy metadata (`eq_grp`, `rf_cat`, `sub_process`, `legal_grp`,
  `measure_source`, `sif_match_ref`, `sif_match_score`) for precision matching.
- Enforces strict hazard/equipment conflict guards when cross-matching KOSHA SIF
  official reduction measures onto FATALITY records.
"""

import re
from collections import Counter, defaultdict

# ---------------------------------------------------------------------------
# 1. Canonical Equipment Group Taxonomy (29 granular groups)
# ---------------------------------------------------------------------------
EQUIP_GROUP_DEFS = [
    ("system_scaffold", "시스템·강관·외부 비계"),
    ("hanging_scaffold", "달비계·곤돌라·외벽 로프"),
    ("mobile_scaffold", "이동식 비계·말비계"),
    ("ladder", "이동식·A형 사다리"),
    ("awp", "고소작업대·스카이차"),
    ("roof_skylight", "지붕·채광창·패널"),
    ("steel_structure", "철골·H형강·데크플레이트"),
    ("edge_opening", "단부·개구부·작업발판"),
    ("crane_rigging", "타워·이동식 크레인·줄걸이"),
    ("overhead_hoist", "천장크레인·호이스트·윈치"),
    ("elevator_lift", "승강기·건설용·주차 리프트"),
    ("forklift", "지게차·물류 하역장비"),
    ("cargo_vehicle", "화물차·트레일러·덤프트럭"),
    ("motorcycle_delivery", "이륜차·배달·오토바이"),
    ("vehicle_hydraulic_repair", "차량·기계 유압 정비·리프트"),
    ("excavator", "굴착기·토공 장비"),
    ("construction_machinery", "도로·항타·건설기계"),
    ("excavation_shoring", "굴착사면·흙막이·관로"),
    ("formwork_shoring", "거푸집·동바리·철근"),
    ("press_forming", "프레스·사출·절곡·전단기"),
    ("conveyor_rotary", "컨베이어·이송설비"),
    ("mixer_machine_tool", "혼합기·로봇·공작·절단기"),
    ("waste_crusher", "폐기물 파쇄·압축·선별기"),
    ("confined_space", "밀폐공간·저장탱크·맨홀"),
    ("hot_work_fire", "화기·용접·가열설비·인화물"),
    ("electrical", "전기·배전반·변압기·전로"),
    ("forestry_agri", "임업·벌목·농업·축산 기계"),
    ("kitchen_food", "주방·조리·식품가공 기구"),
    ("general_facility", "일반 건물·현장 설비"),
]

EQUIP_GROUP_LABEL = dict(EQUIP_GROUP_DEFS)

# ---------------------------------------------------------------------------
# 2. Granular Risk Factor / Mechanism Categories (18 mechanisms)
# ---------------------------------------------------------------------------
RISK_FACTOR_DEFS = [
    ("RF_FALL_ROOF_SKYLIGHT", "지붕·채광창 파손 추락"),
    ("RF_FALL_SCAFFOLD", "비계·작업발판 해체·이탈 추락"),
    ("RF_FALL_LADDER_AWP", "사다리·고소작업대 전도·오사용 추락"),
    ("RF_FALL_STEEL_STRUCTURE", "철골·고소 구조물 이동 추락"),
    ("RF_FALL_EDGE_OPENING", "단부·개구부 방호 미설치 추락"),
    ("RF_PINCH_HYDRAULIC_DROP", "유압·적재함·리프트 하강 끼임"),
    ("RF_PINCH_PRESS_GUARD", "프레스·성형기 방호 미작동 끼임"),
    ("RF_PINCH_NONSTOP_LOTO", "운전 미정지·LOTO 미이행 끼임"),
    ("RF_STRUCK_RIGGING_DROP", "인양물·달기구 파단 낙하 맞음"),
    ("RF_STRUCK_VEHICLE_BLIND", "차량·건설기계 사각지대 충돌·깔림"),
    ("RF_STRUCK_OBJECT_COLLAPSE", "적재물·자재·벌도목 전도·낙하 맞음"),
    ("RF_COLLAPSE_EXCAVATION", "굴착사면·흙막이·거푸집 붕괴"),
    ("RF_FIRE_EXPLOSION_VAPOR", "유증기·잔류가스·화기 화재·폭발"),
    ("RF_ELECTRIC_ARC_SHOCK", "충전부 접촉·무전압 미확인 감전·아크"),
    ("RF_CONFINED_GAS_ASPHYX", "밀폐공간 산소결핍·유해가스 질식·중독"),
    ("RF_SLIP_TRIP_FALL", "바닥 미끄러짐·계단·전도 넘어짐"),
    ("RF_THERMAL_CHEM_BURN", "고온 유체·화학물질·열탕 화상·접촉"),
    ("RF_DROWNING_OTHER", "익사·수상·기타 중대재해"),
]

RISK_FACTOR_LABEL = dict(RISK_FACTOR_DEFS)

# ---------------------------------------------------------------------------
# Compiled Disambiguation Regexes (Aligned with generator.ts & legalLoader.ts)
# ---------------------------------------------------------------------------
_RE_HANGING_SCAFF = re.compile(r"달비계|달대비계|곤돌라|외벽\s*로프")
_RE_AERIAL_TRUCK = re.compile(
    r"고소작업차|고소작업대|스카이차|차량탑재형|시저형|굴절식|사다리차|사다리\s*차|이삿짐\s*사다리|운반용\s*사다리차"
)
_RE_ROAD_ROLLER = re.compile(
    r"타이어\s*롤러|진동\s*롤러|로드\s*롤러|도로\s*롤러|도로포장용?\s*롤러|로울러|(?:아스콘|도로|포장|다짐).{0,24}롤러"
)
_RE_MOBILE_SCAFF = re.compile(
    r"이동식\s*비계|이동식비계|B/?T\s*비계|B/?T\s*아시바|말비계|우마", re.I
)
_RE_SYSTEM_SCAFF = re.compile(
    r"시스템\s*비계|시스템비계|강관\s*비계|강관비계|외부\s*비계|외부비계|쌍줄\s*비계|틀비계|비계\s*파이프"
)
_RE_LADDER = re.compile(r"이동식\s*사다리|A형\s*사다리|A형사다리|일자형\s*사다리|사다리", re.I)
_RE_REPAIR_HYDRAULIC = re.compile(
    r"수리|정비|유압|안전지주|안전블록|안전지지대|하강|차량공업사|정비소|카센터"
)
_RE_ELEC_ARC = re.compile(
    r"배전반|분전반|배전실|변압기|전로|누전|합선|단락|전기\s*불꽃|아크|감전|활선|충전부|고압선|전신주|전주"
)
_RE_KITCHEN_CONTEXT = re.compile(
    r"주방|조리실|음식점|식당|급식|튀김|육절기|세절기|국솥|열탕|제빵|식품가공|반죽기|배합실"
)
_RE_FIRE_HOTWORK = re.compile(
    r"화재|폭발|유증기|잔류가스|인화성|가열로|연료통|용단|가스\s*절단|산소\s*절단|용접\s*불티|가스토치|드럼통|신너|시너|소화약제|수소배관|LPG|LNG"
)
_RE_STEEL_STRUCT = re.compile(r"철골|H형강|H빔|트러스|강구조|거더|데크플레이트|보\s*상부", re.I)
_RE_FORMWORK = re.compile(r"거푸집|동바리|알폼|갱폼|시스템\s*서포트|철근\s*(?:조립|배근|가공)")
_RE_ELEVATOR_LIFT = re.compile(
    r"승강기|엘리베이터|건설용\s*리프트|기계식\s*주차|주차설비|이삿짐\s*리프트|운반용\s*리프트|화물용\s*리프트|자재\s*리프트|리프트\(일반작업용\)"
)
_RE_OVERHEAD_HOIST = re.compile(r"천장\s*크레인|천정\s*크레인|호이스트|체인블록|윈치|겐트리|지브\s*크레인")
_RE_MOTORCYCLE = re.compile(r"이륜차|이륜자동차|오토바이|배달|라이더|퀵서비스")


def resolve_equip_group(industry, work_type, equipment, title, overview, hazard_type):
    eq = (equipment or "").strip()
    ti = (title or "").strip()
    ov = (overview or "").strip()
    hz = (hazard_type or "").strip()
    wt = (work_type or "").strip()
    eq_ti = f"{eq} {ti}"
    full = f"{eq} {ti} {ov}"

    # Priority 0: Fire & Explosion disambiguation
    if re.search(r"화재|폭발", hz):
        if _RE_ELEC_ARC.search(full):
            return "electrical"
        if _RE_KITCHEN_CONTEXT.search(eq_ti) and not re.search(r"가열로|연료통|용단|배전실|수소|드럼통", full):
            return "kitchen_food"
        return "hot_work_fire"

    # Priority 0-heat: Heat-illness / heatstroke (avoid synthetic equipment fallback to scaffold/opening)
    if re.search(r"온열질환|열사병|일사병|열탈진|폭염", f"{hz} {ti} {ov}") and not re.search(
        r"지붕|비계|사다리|철골|개구부|단부|크레인|굴착기|지게차", f"{ti} {ov}"
    ):
        return "general_facility"

    # Priority 0a: Road-paving roller negative guard
    if _RE_ROAD_ROLLER.search(full) or (industry == "건설현장" and "롤러" in eq_ti and "컨베이어" not in full):
        return "construction_machinery"

    # Priority 0b: Hanging scaffold / gondola vs Aerial ladder truck / AWP vs ladder
    if _RE_HANGING_SCAFF.search(eq_ti) or (_RE_HANGING_SCAFF.search(ov) and "비계" in eq_ti):
        return "hanging_scaffold"
    if _RE_AERIAL_TRUCK.search(eq_ti):
        return "awp"

    # Priority 0c: Vehicle / hydraulic lift / cargo-bed repair
    if _RE_REPAIR_HYDRAULIC.search(full) and (
        re.search(r"차량공업사|정비소|카센터|자동차\s*리프트|차량\s*리프트|덤프\s*적재함", full)
        or (
            re.search(r"적재함|덤프|리프트|실린더|유압|특장차|청소차|압축진개차", eq_ti)
            and re.search(r"하부\s*(?:수리|정비|점검)|안전지주|안전블록|유압.*하강|적재함.*하강|하강.*끼", full)
        )
    ):
        return "vehicle_hydraulic_repair"

    # Priority 0d: Scaffold vs Mobile Scaffold vs Ladder
    if _RE_SYSTEM_SCAFF.search(eq_ti):
        return "system_scaffold"
    if _RE_MOBILE_SCAFF.search(eq_ti):
        return "mobile_scaffold"
    if "비계" in eq_ti:
        if _RE_MOBILE_SCAFF.search(ov):
            return "mobile_scaffold"
        return "system_scaffold"
    if _RE_LADDER.search(eq_ti) and not _RE_AERIAL_TRUCK.search(full):
        return "ladder"

    # Priority 0e: Roof / skylight
    if re.search(r"채광창|선라이트|슬레이트|지붕|샌드위치\s*패널|지붕\s*패널|태양광\s*패널", eq_ti):
        return "roof_skylight"

    # Priority 0f: Septic tank / manhole / diving asphyxiation & elevator/cargo lift before generic fall
    if re.search(r"정화조|집수정|오폐수\s*탱크|분뇨\s*저장조", eq_ti) or (
        re.search(r"정화조|집수정|맨홀", full) and re.search(r"황화수소|질식|중독|산소\s*결핍|산소\s*부족", full)
    ):
        return "confined_space"
    if re.search(r"스쿠버|잠수\s*작업|수중\s*작업|잠수부", full):
        return "confined_space"
    if _RE_ELEVATOR_LIFT.search(eq_ti):
        return "elevator_lift"

    # Priority 0g: Steel structure vs Edge / opening fall
    if re.search(r"떨어짐|추락", hz):
        if _RE_STEEL_STRUCT.search(eq_ti):
            return "steel_structure"
        if re.search(r"단부|개구부|피트|엘리베이터\s*피트", eq_ti):
            return "edge_opening"

    # Priority 1: Direct Equipment / Title matching
    if (
        re.search(r"감전|누전", hz)
        or re.search(r"배전반|분전반|배전실|변압기|전로|활선|충전부|고압선|전기(?!로|톱|자전거|차)", eq_ti)
        or (
            re.search(r"전신주|전주", eq_ti)
            and re.search(r"감전|누전|활선|충전부|고압|특고압|변압기|전선", full)
        )
    ):
        return "electrical"
    if not re.search(r"떨어짐|추락", hz) and (
        re.search(r"질식|중독|산소\s*결핍|산소\s*부족|황화수소|일산화탄소|갈탄", f"{hz} {full}")
        or (
            re.search(r"밀폐공간|저장탱크|맨홀|정화조|집수정|오폐수|양생", eq_ti)
            and not re.search(r"굴착기|굴삭기|백호우|토사|흙막이|크레인|지게차", eq_ti)
        )
    ):
        return "confined_space"
    if re.search(r"지게차|오더피커|리치스태커", eq_ti):
        return "forklift"
    if _RE_OVERHEAD_HOIST.search(eq_ti):
        return "overhead_hoist"
    if re.search(r"크레인|슬링|와이어로프|섬유로프|줄걸이|인양|달기구|타워크레인", eq_ti):
        return "crane_rigging"
    if re.search(r"굴착기|굴삭기|백호우|크램쉘", eq_ti):
        return "excavator"
    if re.search(r"항타기|불도저|스키드로더|로더|그레이더|콘크리트\s*펌프카|펌프카|천공기|아스팔트\s*피니셔|건설기계", eq_ti):
        return "construction_machinery"
    if _RE_MOTORCYCLE.search(eq_ti) or (_RE_MOTORCYCLE.search(ov) and wt == "배달·이륜차 운행 작업"):
        return "motorcycle_delivery"
    if re.search(r"화물차|트럭|트레일러|덤프트럭|카고트럭|윙바디|탱크로리|믹서트럭|레미콘|승합차|버스|승용차|택배", eq_ti):
        return "cargo_vehicle"
    if re.search(r"프레스|사출성형기|사출기|전단기|절곡기|성형기|금형|다이캐스팅", eq_ti):
        return "press_forming"
    if re.search(r"폐기물|재활용|압축진개|파쇄기|분쇄기|압축기|선별기", eq_ti) and (industry == "서비스업" or re.search(r"폐기물|재활용|쓰레기|수거|파쇄|압축", full)):
        return "waste_crusher"
    if re.search(r"컨베이어|이송장치|이송\s*벨트", eq_ti):
        return "conveyor_rotary"
    if re.search(r"배합기|혼합기|교반기|선반|밀링|연삭기|압연|롤러기|회전체|산업용\s*로봇|로봇|절단기(?!구)|보링|와인더", eq_ti):
        return "mixer_machine_tool"
    if _RE_FORMWORK.search(eq_ti):
        return "formwork_shoring"
    if re.search(r"굴착\s*사면|가시설|흙막이|석축|옹벽|터파기|토사", eq_ti):
        return "excavation_shoring"
    if re.search(r"벌목|벌도목|임업|원목|수목|굴취|전정|조경수|조경\s*작업|예초기|체인톱|기계톱|트랙터|경운기|콤바인|축사|농기계", full):
        return "forestry_agri"
    if _RE_KITCHEN_CONTEXT.search(full):
        return "kitchen_food"
    if _RE_FIRE_HOTWORK.search(eq_ti):
        return "hot_work_fire"
    if _RE_ELEVATOR_LIFT.search(ov) and not re.search(r"지게차|크레인|고소작업대", full):
        return "elevator_lift"
    if _RE_STEEL_STRUCT.search(full) and industry == "건설현장":
        return "steel_structure"
    if _RE_FORMWORK.search(ov) and wt == "굴착·가시설 토목 작업":
        return "formwork_shoring"
    if re.search(r"온열질환|열사병|일사병|열탈진|폭염", full) and not re.search(r"지붕|비계|사다리|철골|개구부|단부", eq_ti):
        return "general_facility"
    if re.search(r"단부|개구부|작업발판|비계", full):
        return "edge_opening"

    # Priority 2: Work-type fallback
    wt_fallback = {
        "시스템·강관·외부 비계 작업": "system_scaffold",
        "이동식 비계·사다리 작업": "mobile_scaffold",
        "철골·지붕 고소 작업": "steel_structure" if _RE_STEEL_STRUCT.search(full) else "edge_opening",
        "타워크레인·양중 작업": "overhead_hoist" if _RE_OVERHEAD_HOIST.search(full) else "crane_rigging",
        "굴착·가시설 토목 작업": "formwork_shoring" if _RE_FORMWORK.search(full) else "excavation_shoring",
        "밀폐공간·양생 작업": "confined_space",
        "컨베이어·회전체 점검/청소": "conveyor_rotary" if "컨베이어" in full else "mixer_machine_tool",
        "프레스·절곡·전단기 작업": "press_forming",
        "지게차·물류 하역 작업": "forklift",
        "고소작업대·설비 보수": "awp",
        "화학물질·밀폐탱크 작업": "hot_work_fire" if re.search(r"화재|폭발", hz) else "confined_space",
        "물류창고 상하차·지게차 작업": "forklift",
        "폐기물 파쇄·압축기 작업": "waste_crusher",
        "주방·조리실 화상/절단 작업": "kitchen_food",
        "배달·이륜차 운행 작업": "motorcycle_delivery" if _RE_MOTORCYCLE.search(full) else "cargo_vehicle",
        "차량·기계 정비·유압 작업": "vehicle_hydraulic_repair",
        "화물차·트레일러·운반차량 작업": "cargo_vehicle",
    }
    return wt_fallback.get(wt, "general_facility")


def resolve_risk_factor(hazard_type, eq_grp, title, overview, hazard_factor=""):
    hz = (hazard_type or "").strip()
    full = f"{title or ''} {hazard_factor or ''} {overview or ''}"

    if re.search(r"감전", hz) or (re.search(r"화재|폭발", hz) and eq_grp == "electrical"):
        return "RF_ELECTRIC_ARC_SHOCK"
    if re.search(r"화재|폭발", hz):
        return "RF_FIRE_EXPLOSION_VAPOR"
    if re.search(r"질식|중독", hz) or (eq_grp == "confined_space" and re.search(r"질식|산소|가스|중독|갈탄", full)):
        return "RF_CONFINED_GAS_ASPHYX"
    if re.search(r"익사", hz):
        return "RF_DROWNING_OTHER"
    if re.search(r"화상|화학물질\s*접촉|이상온도", hz) or re.search(r"고온\s*응축수|열탕|화상|산성|염산|황산|화학물질\s*누출", full):
        if not re.search(r"화재|폭발", hz):
            return "RF_THERMAL_CHEM_BURN"

    if re.search(r"떨어짐|추락", hz):
        if eq_grp == "roof_skylight" or re.search(r"채광창|선라이트|슬레이트|지붕", full):
            return "RF_FALL_ROOF_SKYLIGHT"
        if eq_grp in ("system_scaffold", "hanging_scaffold", "mobile_scaffold"):
            return "RF_FALL_SCAFFOLD"
        if eq_grp in ("ladder", "awp"):
            return "RF_FALL_LADDER_AWP"
        if eq_grp == "steel_structure" or re.search(r"철골|트러스|빔|H빔|기둥\s*상부|구조물\s*상부", full):
            return "RF_FALL_STEEL_STRUCTURE"
        return "RF_FALL_EDGE_OPENING"

    if re.search(r"끼임|말림", hz):
        if eq_grp == "vehicle_hydraulic_repair" or re.search(r"유압|적재함.*하강|덤프.*하강|안전지주|안전블록|리프트.*하강", full):
            return "RF_PINCH_HYDRAULIC_DROP"
        if eq_grp == "press_forming":
            return "RF_PINCH_PRESS_GUARD"
        return "RF_PINCH_NONSTOP_LOTO"

    if re.search(r"붕괴|무너짐", hz):
        if eq_grp in ("excavation_shoring", "formwork_shoring") or re.search(r"토사|굴착|사면|흙막이|거푸집|동바리|석축|옹벽", full):
            return "RF_COLLAPSE_EXCAVATION"
        return "RF_STRUCK_OBJECT_COLLAPSE"

    if re.search(r"깔림|뒤집힘|부딪힘", hz):
        if eq_grp in ("forklift", "cargo_vehicle", "motorcycle_delivery", "excavator", "construction_machinery", "vehicle_hydraulic_repair"):
            return "RF_STRUCK_VEHICLE_BLIND"
        if eq_grp in ("excavation_shoring", "formwork_shoring"):
            return "RF_COLLAPSE_EXCAVATION"
        if eq_grp in ("crane_rigging", "overhead_hoist", "elevator_lift"):
            return "RF_STRUCK_RIGGING_DROP"
        return "RF_STRUCK_OBJECT_COLLAPSE"

    if re.search(r"물체에\s*맞음|맞음|찔림|절단", hz):
        if eq_grp in ("crane_rigging", "overhead_hoist", "elevator_lift") or re.search(r"인양|줄걸이|슬링|와이어로프|섬유로프|크레인|호이스트", full):
            return "RF_STRUCK_RIGGING_DROP"
        if eq_grp in ("forklift", "cargo_vehicle", "motorcycle_delivery", "excavator", "construction_machinery"):
            return "RF_STRUCK_VEHICLE_BLIND"
        return "RF_STRUCK_OBJECT_COLLAPSE"

    if re.search(r"넘어짐|전도", hz):
        return "RF_SLIP_TRIP_FALL"

    return "RF_DROWNING_OTHER"


def resolve_sub_process(rec, eq_grp, rf_cat):
    """
    Returns clean granular sub_process (`sp`) + 3-tier process path components (`p1, p2, p3`) for SIF.
    """
    st = rec.get("source_type", "CASE")
    if st == "SIF":
        meta = rec.get("sif_meta") or {}
        lclsf = (meta.get("sifLclsfNm") or "").strip()
        mclsf = (meta.get("sifMclsfNm") or "").strip()
        sclsf = (meta.get("sifSclsfNm") or "").strip()
        situation = (meta.get("situation") or "").strip()
        if not lclsf and rec.get("process") and ">" in rec["process"]:
            parts = [p.strip() for p in rec["process"].split(">")]
            lclsf = parts[0] if len(parts) > 0 else ""
            mclsf = parts[1] if len(parts) > 1 else ""
            sclsf = parts[2] if len(parts) > 2 else ""
        clean_m = re.sub(r"^[\d.]+\s*", "", mclsf).strip()
        clean_s = re.sub(r"^[\d.]+\s*", "", sclsf).strip()
        sp = situation or clean_s or clean_m or re.sub(r"^[\d.]+\s*", "", lclsf).strip() or rec.get("work_type", "")
        return sp, lclsf, mclsf, sclsf

    # Granular sub-process for FATALITY / CASE
    title = rec.get("title", "")
    ov = rec.get("overview_raw", "")
    full = f"{title} {ov}"
    mapping = {
        "system_scaffold": "시스템·외부 비계 조립·해체",
        "hanging_scaffold": "달비계·곤돌라 외벽 작업",
        "mobile_scaffold": "이동식 비계·말비계 고소작업",
        "ladder": "이동식·A형 사다리 작업",
        "awp": "고소작업대(스카이·시저) 작업",
        "roof_skylight": "지붕·채광창·패널 보수·교체",
        "steel_structure": "철골·H형강·데크플레이트 작업",
        "edge_opening": "단부·개구부·작업발판 작업",
        "crane_rigging": "타워·이동식 크레인 양중·줄걸이",
        "overhead_hoist": "천장크레인·호이스트 운반 작업",
        "elevator_lift": "승강기·리프트·주차설비 작업",
        "forklift": "지게차·물류 상하차 작업",
        "cargo_vehicle": "화물차·덤프 상하차·운반",
        "motorcycle_delivery": "이륜차·배달 운행",
        "vehicle_hydraulic_repair": "차량·유압장비 정비·수리",
        "excavator": "굴착기·토공 장비 작업",
        "construction_machinery": "도로포장·항타·건설기계 작업",
        "excavation_shoring": "굴착·흙막이·관로 토목 작업",
        "formwork_shoring": "거푸집·동바리·철근·타설 작업",
        "press_forming": "프레스·사출·절곡 가공",
        "conveyor_rotary": "컨베이어·이송설비 점검·청소",
        "mixer_machine_tool": "혼합기·로봇·공작기계 작업",
        "waste_crusher": "폐기물 파쇄·압축·선별 작업",
        "confined_space": "밀폐공간·탱크·맨홀 작업",
        "hot_work_fire": "화기·용접·가열설비 폭발위험 작업",
        "electrical": "전기·배전반·활선 보수 작업",
        "forestry_agri": "벌목·조경·임업 작업" if re.search(r"벌목|벌도목|임업|원목|조경|가지치기", full) else "농업·축산 기계 작업",
        "kitchen_food": "주방·식품 조리·가공 작업",
        "general_facility": (
            "선박·항만·수상 작업" if re.search(r"선박|어선|항만|부두|양식장|해상", full)
            else "건물 외벽·시설관리 작업"
        ),
    }
    return mapping.get(eq_grp, rec.get("work_type", "일반 현장 설비 작업")), "", "", ""


def resolve_trade_group(rec, eq_grp, p1="", p2=""):
    """
    Canonical Major Trade / Sector Category (`trade_group` / `tg`) unifying official KOSHA SIF
    3-tier classification (`sifLclsfNm`/`sifMclsfNm`) with FATALITY & CASE records across all 3 industries.
    """
    ind = rec.get("industry", "건설현장")
    full = f"{rec.get('equipment', '')} {rec.get('title', '')} {rec.get('overview_raw', '')} {p1} {p2}"

    if ind == "건설현장":
        if p1:
            if "마감" in p1:
                return "마감공사 (판넬·도장·방수·미장)"
            if "전기" in p1 or "설비" in p1:
                return "전기·기계 설비공사"
            if "철근콘크리트" in p1:
                return "철근콘크리트 공사"
            if "철골" in p1:
                return "철골공사"
            if "토공사" in p1:
                return "토공사·지반굴착"
            if "철거" in p1 or "해체" in p1:
                return "철거 및 해체공사"
            if any(k in p1 for k in ("도로", "교량", "터널", "하천", "항만", "토목", "광업")):
                return "도로·교량·터널·항만 토목"
            if "조경" in p1:
                return "조경·부대토목 공사"
            return "일반·가설·기타 건설공사"

        # Infer same canonical construction trade for FATALITY / CASE
        if re.search(r"철거|해체|발파|철거\s*공사|해체\s*공사", full):
            return "철거 및 해체공사"
        if eq_grp == "formwork_shoring" or re.search(r"거푸집|동바리|알폼|갱폼|철근|콘크리트\s*타설|타설|양생|슬래브\s*타설", full):
            return "철근콘크리트 공사"
        if eq_grp == "steel_structure" or re.search(r"철골|H형강|H빔|트러스|데크플레이트|강구조", full):
            return "철골공사"
        if eq_grp in ("electrical", "elevator_lift") or re.search(r"전기\s*공사|전선|배전|분전반|배관|덕트|소방|승강기|기계설비|공조|냉난방|통신", full):
            return "전기·기계 설비공사"
        if eq_grp in ("roof_skylight", "hanging_scaffold") or re.search(r"판넬|패널|도장|페인트|방수|미장|조적|타일|석재|창호|유리|실리콘|외벽\s*청소|지붕|채광창|내장|인테리어", full):
            return "마감공사 (판넬·도장·방수·미장)"
        if eq_grp in ("excavation_shoring", "excavator") or re.search(r"굴착|흙막이|터파기|토사|관로|우수관|오수관|상수도|하수도", full):
            return "토공사·지반굴착"
        if eq_grp == "construction_machinery" or re.search(r"도로|아스콘|포장|교량|터널|항만|부두|하천|제방|옹벽|석축|토목", full):
            return "도로·교량·터널·항만 토목"
        if eq_grp == "forestry_agri" or re.search(r"조경|수목|벌목|가지치기", full):
            return "조경·부대토목 공사"
        return "일반·가설·기타 건설공사"

    if ind == "제조업":
        if p2:
            if "기계기구" in p2 or "금속" in p2:
                return "기계·금속·비금속 제조"
            if "화학" in p2 or "고무" in p2 or "의약품" in p2 or "석유" in p2:
                return "화학·고무·석유·의약 제조"
            if "선박" in p2:
                return "조선·선박 건조·수리"
            if "식료품" in p2:
                return "식료품·음료 제조"
            if "목재" in p2 or "종이" in p2 or "출판" in p2 or "인쇄" in p2:
                return "목재·제지·인쇄 제조"
            if "전기" in p2 or "전자" in p2 or "정밀" in p2:
                return "전기·전자·정밀기계 제조"
            if "섬유" in p2:
                return "섬유·의복 제조"
            return "기타·공통 제조·물류"

        if re.search(r"조선|선박|블록|도크|선체", full):
            return "조선·선박 건조·수리"
        if re.search(r"화학|고무|플라스틱|사출|석유|정유|의약|화장품|신너|시너|유기용제|탱크|반응기", full):
            return "화학·고무·석유·의약 제조"
        if re.search(r"식료품|식품|도축|제빵|제과|사료|음료|육가공|양조", full):
            return "식료품·음료 제조"
        if re.search(r"목재|제재|합판|제지|종이|골판지|펄프|인쇄|출판", full):
            return "목재·제지·인쇄 제조"
        if re.search(r"반도체|전자|전기|배터리|이차전지|전선|변압기|디스플레이", full):
            return "전기·전자·정밀기계 제조"
        if re.search(r"섬유|염색|방직|직물|의류|봉제", full):
            return "섬유·의복 제조"
        if eq_grp in ("press_forming", "mixer_machine_tool", "conveyor_rotary", "overhead_hoist", "crane_rigging") or re.search(r"철강|금속|주물|제련|기계|프레스|용접|절단|연삭|레미콘|시멘트|콘크리트\s*제품", full):
            return "기계·금속·비금속 제조"
        return "기타·공통 제조·물류"

    # 서비스업
    if p1 or p2:
        p12 = f"{p1} {p2}"
        if any(k in p12 for k in ("임업", "농업", "어업", "어 업")):
            return "임업·농업·어업·조경"
        if any(k in p12 for k in ("운수", "창고", "통신", "철도", "항공")):
            return "운수·창고·물류·항만"
        if any(k in p12 for k in ("시설관리", "부동산", "임대", "위생")):
            return "시설관리·위생·건물유지"
        if any(k in p12 for k in ("도소매", "음식", "숙박")):
            return "도소매·정비·음식·숙박"
        if any(k in p12 for k in ("전기가스", "수도")):
            return "전기·가스·수도·에너지"
        return "공공·교육·보건·기타 서비스"

    if eq_grp == "forestry_agri" or re.search(r"벌목|임업|농업|축사|양식|어선|어업|조경|예초기", full):
        return "임업·농업·어업·조경"
    if eq_grp in ("forklift", "cargo_vehicle") or re.search(r"물류|창고|상하차|운수|항만|부두|택배|화물|트레일러", full):
        return "운수·창고·물류·항만"
    if eq_grp in ("kitchen_food", "motorcycle_delivery", "vehicle_hydraulic_repair") or re.search(r"음식점|식당|주방|조리|호텔|숙박|마트|도소매|정비소|카센터|공업사|배달|이륜차", full):
        return "도소매·정비·음식·숙박"
    if eq_grp in ("waste_crusher", "elevator_lift", "hanging_scaffold", "ladder") or re.search(r"시설관리|건물관리|아파트|빌딩|청소|미화|폐기물|재활용|쓰레기|주차설비|조명", full):
        return "시설관리·위생·건물유지"
    if eq_grp == "electrical" or re.search(r"발전소|변전소|전력|가스|상수도|하수도", full):
        return "전기·가스·수도·에너지"
    return "공공·교육·보건·기타 서비스"


def resolve_legal_group(rec, eq_grp, rf_cat):
    """
    Canonical 18-group Legal SSoT Key matching `public/data/refs_legal.json` keys 1:1.
    """
    ind = rec.get("industry", "건설현장")
    wt = rec.get("work_type", "")
    full = f"{rec.get('equipment', '')} {rec.get('title', '')} {rec.get('overview_raw', '')}"

    if rf_cat == "RF_ELECTRIC_ARC_SHOCK" or eq_grp == "electrical":
        return "건물 시설관리·조명 교체"
    if rf_cat == "RF_FIRE_EXPLOSION_VAPOR" or eq_grp == "hot_work_fire":
        return "화학물질·밀폐탱크 작업"
    if eq_grp in ("system_scaffold", "hanging_scaffold"):
        return "시스템·강관·외부 비계 작업"
    if eq_grp == "mobile_scaffold":
        return "이동식 비계·사다리 작업"
    if eq_grp == "ladder":
        if ind == "서비스업" and re.search(r"조명|전등|형광등|led|시설관리|건물관리|분전반|전기", full, re.I):
            return "건물 시설관리·조명 교체"
        return "이동식 비계·사다리 작업"
    if eq_grp == "awp":
        return "고소작업대·설비 보수"
    if eq_grp in ("roof_skylight", "steel_structure", "edge_opening"):
        return "철골·지붕 고소 작업"
    if eq_grp == "vehicle_hydraulic_repair":
        return "차량·기계 정비·유압 작업"
    if eq_grp in ("crane_rigging", "overhead_hoist", "elevator_lift"):
        return "타워크레인·양중 작업"
    if eq_grp == "forklift":
        return "물류창고 상하차·지게차 작업" if ind == "서비스업" else "지게차·물류 하역 작업"
    if eq_grp == "motorcycle_delivery":
        return "배달·이륜차 운행 작업"
    if eq_grp == "cargo_vehicle":
        if re.search(r"이륜차|오토바이|배달", full):
            return "배달·이륜차 운행 작업"
        return "화물차·트레일러·운반차량 작업"
    if eq_grp in ("excavator", "construction_machinery", "excavation_shoring", "formwork_shoring"):
        return "굴착·가시설 토목 작업"
    if eq_grp == "press_forming":
        return "프레스·절곡·전단기 작업"
    if eq_grp == "waste_crusher":
        return "폐기물 파쇄·압축기 작업"
    if eq_grp in ("conveyor_rotary", "mixer_machine_tool"):
        return "컨베이어·회전체 점검/청소"
    if eq_grp == "confined_space":
        if ind == "제조업" or re.search(r"화학|탱크|반응기|신너|배관|플랜지", full):
            return "화학물질·밀폐탱크 작업"
        return "밀폐공간·양생 작업"
    if eq_grp == "kitchen_food":
        return "주방·조리실 화상/절단 작업"

    # Safe fallback to existing valid legal group
    valid_legal_groups = {
        "이동식 비계·사다리 작업", "시스템·강관·외부 비계 작업", "굴착·가시설 토목 작업",
        "철골·지붕 고소 작업", "타워크레인·양중 작업", "밀폐공간·양생 작업",
        "컨베이어·회전체 점검/청소", "프레스·절곡·전단기 작업", "지게차·물류 하역 작업",
        "고소작업대·설비 보수", "화학물질·밀폐탱크 작업", "물류창고 상하차·지게차 작업",
        "건물 시설관리·조명 교체", "폐기물 파쇄·압축기 작업", "주방·조리실 화상/절단 작업",
        "배달·이륜차 운행 작업", "화물차·트레일러·운반차량 작업", "차량·기계 정비·유압 작업",
    }
    if wt in valid_legal_groups:
        return wt
    return "건물 시설관리·조명 교체"


# ---------------------------------------------------------------------------
# 3. Clean Measure Sentence Normalization (Word-preserving spacing/bullet dedup)
# ---------------------------------------------------------------------------
def canonicalize_measure_text(text):
    s = str(text or "").strip()
    s = re.sub(r"^\s*[▶▷►•·\-*①-⑮]+\s*", "", s)
    s = re.sub(r"[ \t]+", " ", s).strip()
    # Unify trailing redundant period/spaces only when safe (keeps Korean wording 100% intact)
    s = re.sub(r"\s*\.$", "", s).strip()
    return s


# ---------------------------------------------------------------------------
# 4. High-Confidence SIF -> FATALITY Official Measure Cross-Matcher
# ---------------------------------------------------------------------------
# Conflicting equipment keywords that must NOT appear in matched SIF measures
# unless the target FATALITY itself mentions that equipment.
_CONFLICT_EQUIP_TOKENS = [
    "굴착기", "굴삭기", "지게차", "타워크레인", "천장크레인", "이동식크레인", "크레인",
    "호이스트", "컨베이어", "프레스", "사출", "분쇄기", "파쇄기", "혼합기", "교반기",
    "시스템비계", "강관비계", "이동식비계", "달비계", "곤돌라", "사다리", "고소작업대",
    "채광창", "슬레이트", "지붕", "거푸집", "동바리", "흙막이", "항타기", "펌프카",
    "벌목", "벌도목", "예초기", "트랙터", "선박", "어선", "승강기", "엘리베이터",
    "이륜차", "오토바이", "믹서트럭", "덤프트럭", "트레일러", "롤러",
]

# Hyper-specific outlier phrases that should NOT leak from a niche SIF record into general FATALITY cases
_OUTLIER_MEASURE_TOKENS = [
    "설계도서", "설계상", "국가설계기준", "고압산소", "충전량", "충전작업",
    "지중케이블", "폐박스", "상품박스", "사일로", "가설사무실", "양어장",
    "용광로", "전기로", "보일러", "도장실", "분체도장", "탱크로리", "유조선",
    "터널", "발파", "갱내", "채석", "선박블록", "도크", "철도", "선로",
    "크램쉘", "타설", "레미콘", "아스콘", "포장", "조경수", "양식장",
    "카운터지브", "텔레스코픽케이지", "턴테이블", "마스트", "카리프트", "차량용리프트",
]

_ACTIONABLE_MEASURE_RE = re.compile(
    r"설치|착용|차단|금지|확보|배치|점검|측정|환기|고정|체결|정지|잠금|유도|통제|격리|제거|비치|지지|부착"
)

_DOMAIN_EQUIP_TOKENS = [
    "비계", "사다리", "고소작업대", "고소작업차", "스카이차", "곤돌라", "달비계",
    "지붕", "채광창", "슬레이트", "패널", "철골", "개구부", "단부", "작업발판",
    "크레인", "호이스트", "윈치", "슬링", "와이어로프", "섬유로프", "인양",
    "지게차", "화물차", "트럭", "트레일러", "덤프", "적재함", "리프트", "유압", "이륜차",
    "굴착기", "로더", "롤러", "항타기", "펌프카", "흙막이", "거푸집", "동바리", "굴착", "토사",
    "프레스", "사출", "절곡", "전단", "컨베이어", "혼합기", "교반기", "파쇄기", "분쇄기", "압축기", "선반", "로봇",
    "밀폐", "탱크", "맨홀", "정화조", "집수정", "양생", "갈탄", "배관", "플랜지",
    "용접", "용단", "가열로", "연료통", "드럼통", "유증기", "인화성", "신너", "가스", "화기", "폭발",
    "배전반", "분전반", "배전실", "변압기", "전로", "전신주", "충전부", "활선",
    "벌목", "벌도목", "원목", "트랙터", "승강기", "엘리베이터", "주방", "조리", "선박",
]


def _extract_tokens(text):
    compact = re.sub(r"\s+", "", (text or "").lower())
    return {tok for tok in _DOMAIN_EQUIP_TOKENS if tok in compact}


def _clean_candidate_measures_for_target(raw_measures, target_full_compact):
    cleaned = []
    seen = set()
    for m in raw_measures:
        c = canonicalize_measure_text(m)
        if len(c) < 12 or len(c) > 120:
            continue
        # Reject boilerplate non-actionable lines
        if re.fullmatch(r"(?:안전교육\s*실시|안전수칙\s*준수|작업절차\s*준수|보호구\s*착용)", c):
            continue
        c_comp = re.sub(r"\s+", "", c)
        # Reject niche outlier terms absent from target
        if any(out_tok in c_comp and out_tok not in target_full_compact for out_tok in _OUTLIER_MEASURE_TOKENS):
            continue
        # Conflict guard: reject measure if it names a specific machine absent from target
        conflict = False
        for bad_tok in _CONFLICT_EQUIP_TOKENS:
            if bad_tok in c_comp and bad_tok not in target_full_compact:
                if bad_tok in ("굴착기", "굴삭기") and ("굴착기" in target_full_compact or "굴삭기" in target_full_compact):
                    continue
                if bad_tok == "이동식비계" and "비계" in target_full_compact and "시스템" not in target_full_compact:
                    continue
                if bad_tok in ("타워크레인", "천장크레인", "이동식크레인") and "크레인" in target_full_compact:
                    continue
                conflict = True
                break
        if conflict:
            continue
        norm_key = re.sub(r"[\s·•\-.,()]+", "", c)
        if norm_key in seen:
            continue
        seen.add(norm_key)
        cleaned.append(c)
    return cleaned


def enrich_records_with_taxonomy_and_sif_matching(records):
    """
    1) Attaches 5-axis taxonomy (`eq_grp`, `rf_cat`, `sub_process`, `p1..p3`, `legal_grp`)
       to EVERY record (SIF, FATALITY, CASE) without modifying verbatim facts.
    2) Builds an in-memory SIF Official Measure Knowledge Base from all SIF records.
    3) Uses multi-record consensus frequency ranking + strict equipment/token grounding
       to attach high-confidence KOSHA SIF official measures onto FATALITY records.
    """
    sif_by_rf = defaultdict(list)

    for rec in records:
        st = rec.get("source_type", "CASE")
        ind = rec.get("industry", "건설현장")
        wt = rec.get("work_type", "")
        eq = rec.get("equipment", "")
        hz = rec.get("hazard_type", "")
        ti = rec.get("title", "")
        ov = rec.get("overview_raw", "")
        hf = rec.get("hazard_factor", "")

        eq_grp = resolve_equip_group(ind, wt, eq, ti, ov, hz)
        rf_cat = resolve_risk_factor(hz, eq_grp, ti, ov, hf)
        sp, p1, p2, p3 = resolve_sub_process(rec, eq_grp, rf_cat)
        tg = resolve_trade_group(rec, eq_grp, p1, p2)
        lg = resolve_legal_group(rec, eq_grp, rf_cat)

        rec["eq_grp"] = eq_grp
        rec["rf_cat"] = rf_cat
        rec["sub_process"] = sp
        rec["trade_grp"] = tg
        rec["legal_grp"] = lg
        if p1:
            rec["p1"] = p1
        if p2:
            rec["p2"] = p2
        if p3:
            rec["p3"] = p3

        if st == "SIF":
            rec["measure_source"] = "kosha_sif_official"
            raw_pm = rec.get("preventive_measures") or []
            norm_pm = [canonicalize_measure_text(x) for x in raw_pm if canonicalize_measure_text(x)]
            dedup_pm = []
            seen_pm = set()
            for m in norm_pm:
                k = re.sub(r"[\s·•\-.,()]+", "", m)
                if k not in seen_pm:
                    seen_pm.add(k)
                    dedup_pm.append(m)
            if dedup_pm:
                rec["preventive_measures"] = dedup_pm
                sif_by_rf[rf_cat].append({
                    "id": rec["id"],
                    "industry": ind,
                    "eq_grp": eq_grp,
                    "rf_cat": rf_cat,
                    "sub_process": sp,
                    "eq_norm": re.sub(r"\s+", "", eq.lower()),
                    "tokens": _extract_tokens(f"{eq} {sp} {hf} {ti}"),
                    "measures": dedup_pm,
                })
        else:
            rec["measure_source"] = "equip_standard"
            if st == "FATALITY":
                rec.pop("preventive_measures", None)
                rec.pop("sif_match_ref", None)
                rec.pop("sif_match_score", None)

    # Pass 2: Consensus Multi-Record SIF -> FATALITY High-Confidence Cross-Matching
    fat_total = 0
    fat_matched = 0
    fat_scores = []

    for rec in records:
        if rec.get("source_type") != "FATALITY":
            continue
        fat_total += 1
        rf_cat = rec["rf_cat"]
        eq_grp = rec["eq_grp"]
        ind = rec["industry"]
        sp = rec["sub_process"]
        eq_norm = re.sub(r"\s+", "", (rec.get("equipment") or "").lower())
        target_text = f"{rec.get('equipment', '')} {rec.get('title', '')} {rec.get('overview_raw', '')}"
        target_compact = re.sub(r"\s+", "", target_text)
        target_tokens = _extract_tokens(target_text)

        # Skip vague catch-all buckets unless strongly grounded by >= 2 specific tokens
        if eq_grp == "general_facility" and len(target_tokens) < 2:
            continue
        if rf_cat == "RF_DROWNING_OTHER" and len(target_tokens) < 2:
            continue

        _SIBLING_FAMILIES = (
            {"crane_rigging", "overhead_hoist"},
            {"edge_opening", "steel_structure"},
            {"excavation_shoring", "formwork_shoring"},
            {"conveyor_rotary", "mixer_machine_tool"},
        )

        candidates = sif_by_rf.get(rf_cat, [])
        scored_cands = []

        for cand in candidates:
            same_eq_grp = cand["eq_grp"] == eq_grp
            sibling_eq_grp = (
                not same_eq_grp
                and any(eq_grp in fam and cand["eq_grp"] in fam for fam in _SIBLING_FAMILIES)
            )
            shared_toks = target_tokens & cand["tokens"]
            eq_direct = bool(
                eq_norm and len(eq_norm) >= 2 and cand["eq_norm"]
                and (eq_norm in cand["eq_norm"] or cand["eq_norm"] in eq_norm)
            )

            # Strict grounding gate: exact eq_grp (+1 token/direct) OR verified same-family sibling (+2 tokens or direct)
            if not same_eq_grp and not sibling_eq_grp:
                continue
            if same_eq_grp and not eq_direct and len(shared_toks) == 0:
                continue
            if sibling_eq_grp and not eq_direct and len(shared_toks) < 2:
                continue

            score = 75 if same_eq_grp else 68  # exact eq_grp always ranks above sibling family
            if cand["industry"] == ind:
                score += 8
            if eq_direct:
                score += 12
            score += min(18, len(shared_toks) * 9)
            if sp and cand["sub_process"] and (sp == cand["sub_process"] or sp.split("·")[0] in cand["sub_process"]):
                score += 6

            if score >= 90:
                scored_cands.append((min(100, score), cand))

        if not scored_cands:
            continue

        scored_cands.sort(key=lambda x: x[0], reverse=True)
        top_pool = scored_cands[:30]
        top_score = top_pool[0][0]
        top_ref_id = top_pool[0][1]["id"]

        # Aggregate & consensus-rank official KOSHA SIF measures across top matching SIF pool
        measure_freq = Counter()
        measure_best_text = {}
        measure_weight = defaultdict(float)

        for c_score, cand in top_pool:
            clean_list = _clean_candidate_measures_for_target(cand["measures"], target_compact)
            for m_text in clean_list:
                m_key = re.sub(r"[\s·•\-.,()]+", "", m_text)
                measure_freq[m_key] += 1
                if m_key not in measure_best_text or len(m_text) < len(measure_best_text[m_key]):
                    measure_best_text[m_key] = m_text
                measure_weight[m_key] += (c_score / 100.0)

        if not measure_freq:
            continue

        ranked_measures = []
        for m_key, freq in measure_freq.items():
            text = measure_best_text[m_key]
            text_comp = re.sub(r"\s+", "", text)
            tok_hits = sum(1 for t in target_tokens if t in text_comp)
            action_bonus = 10.0 if _ACTIONABLE_MEASURE_RE.search(text) else 0.0
            concise_bonus = 6.0 if 18 <= len(text) <= 85 else 0.0
            # Strongly reward measures appearing in multiple independent KOSHA SIF cases
            rank_score = (freq * 28.0) + (measure_weight[m_key] * 10.0) + (tok_hits * 16.0) + action_bonus + concise_bonus
            ranked_measures.append((rank_score, freq, tok_hits, text))

        ranked_measures.sort(key=lambda x: x[0], reverse=True)

        # Require genuine consensus (at least one measure with freq>=2, OR at least 2 measures with direct token grounding)
        has_consensus = any(x[1] >= 2 for x in ranked_measures[:4])
        token_grounded_cnt = sum(1 for x in ranked_measures[:4] if x[2] >= 1)
        if not has_consensus and token_grounded_cnt < 2:
            continue

        # Pick top 3~4 distinct non-overlapping measures (avoid prefix-near-duplicates)
        chosen = []
        chosen_prefixes = set()
        for _, _, _, text in ranked_measures:
            prefix = re.sub(r"\s+", "", text)[:16]
            if prefix in chosen_prefixes:
                continue
            chosen_prefixes.add(prefix)
            chosen.append(text)
            if len(chosen) >= 4:
                break

        if len(chosen) >= 2:
            rec["preventive_measures"] = chosen
            rec["measure_source"] = "kosha_sif_matched"
            rec["sif_match_ref"] = top_ref_id
            rec["sif_match_score"] = top_score
            fat_matched += 1
            fat_scores.append(top_score)

    return {
        "total_records": len(records),
        "sif_indexed": sum(len(v) for v in sif_by_rf.values()),
        "fatality_total": fat_total,
        "fatality_sif_matched": fat_matched,
        "fatality_sif_match_pct": round((fat_matched / fat_total * 100), 1) if fat_total else 0.0,
        "fatality_avg_score": round(sum(fat_scores) / len(fat_scores), 1) if fat_scores else 0.0,
    }


def build_taxonomy_index_payload(records, updated_at, match_stats, shard_stats):
    """
    Produces compact `public/data/taxonomy_index.json` catalog ready for Phase 2 UI filtering
    and transparent data quality reporting.
    """
    by_ind_wt_sp = defaultdict(lambda: defaultdict(Counter))
    by_ind_tg = defaultdict(Counter)
    eq_counts = Counter()
    rf_counts = Counter()
    lg_counts = Counter()
    ms_counts = Counter()
    source_counts = Counter()

    for r in records:
        ind = r.get("industry", "건설현장")
        wt = r.get("work_type", "")
        sp = r.get("sub_process", wt)
        tg = r.get("trade_grp", "")
        by_ind_wt_sp[ind][wt][sp] += 1
        if tg:
            by_ind_tg[ind][tg] += 1
        eq_counts[r.get("eq_grp", "general_facility")] += 1
        rf_counts[r.get("rf_cat", "RF_DROWNING_OTHER")] += 1
        lg_counts[r.get("legal_grp", "")] += 1
        ms_counts[r.get("measure_source", "equip_standard")] += 1
        source_counts[r.get("source_type", "CASE")] += 1

    process_tree = {}
    for ind, wt_map in by_ind_wt_sp.items():
        process_tree[ind] = {}
        for wt, sp_counter in sorted(wt_map.items(), key=lambda kv: -sum(kv[1].values())):
            process_tree[ind][wt] = {
                "total": sum(sp_counter.values()),
                "sub_processes": [
                    {"name": sp, "count": cnt}
                    for sp, cnt in sp_counter.most_common(25)
                ],
            }

    trade_groups = {
        ind: [{"name": name, "count": cnt} for name, cnt in cnts.most_common()]
        for ind, cnts in by_ind_tg.items()
    }

    return {
        "format": "kosha-taxonomy-v1",
        "updated_at": updated_at,
        "totals": {
            "all": len(records),
            "by_source": dict(source_counts),
            "by_measure_source": dict(ms_counts),
        },
        "sif_fatality_matching": match_stats,
        "equipment_groups": [
            {"id": gid, "label": glabel, "count": eq_counts.get(gid, 0)}
            for gid, glabel in EQUIP_GROUP_DEFS
        ],
        "trade_groups": trade_groups,
        "risk_factors": [
            {"id": rid, "label": rlabel, "count": rf_counts.get(rid, 0)}
            for rid, rlabel in RISK_FACTOR_DEFS
        ],
        "legal_groups": [
            {"key": k, "count": cnt}
            for k, cnt in lg_counts.most_common()
            if k
        ],
        "process_tree": process_tree,
        "shards": shard_stats,
    }
