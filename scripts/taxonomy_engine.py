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

import json
import re as _re_stdlib
from collections import Counter, defaultdict
from functools import lru_cache
from pathlib import Path


class _CachedRegexProxy:
    """Module-local proxy around `re` with an unbounded pattern cache (avoids re._MAXCACHE=512 thrashing)."""

    __slots__ = ("_cache",)
    I = _re_stdlib.I
    IGNORECASE = _re_stdlib.IGNORECASE
    M = _re_stdlib.M
    MULTILINE = _re_stdlib.MULTILINE
    S = _re_stdlib.S
    DOTALL = _re_stdlib.DOTALL
    Pattern = _re_stdlib.Pattern
    escape = staticmethod(_re_stdlib.escape)

    def __init__(self):
        self._cache = {}

    def compile(self, pat, flags=0):
        if isinstance(pat, _re_stdlib.Pattern):
            return pat
        key = (pat, flags)
        compiled = self._cache.get(key)
        if compiled is None:
            compiled = _re_stdlib.compile(pat, flags)
            self._cache[key] = compiled
        return compiled

    def search(self, pat, string, flags=0):
        return self.compile(pat, flags).search(string)

    def match(self, pat, string, flags=0):
        return self.compile(pat, flags).match(string)

    def fullmatch(self, pat, string, flags=0):
        return self.compile(pat, flags).fullmatch(string)

    def sub(self, pat, repl, string, count=0, flags=0):
        return self.compile(pat, flags).sub(repl, string, count)

    def finditer(self, pat, string, flags=0):
        return self.compile(pat, flags).finditer(string)

    def findall(self, pat, string, flags=0):
        return self.compile(pat, flags).findall(string)

    def split(self, pat, string, maxsplit=0, flags=0):
        return self.compile(pat, flags).split(string, maxsplit)


re = _CachedRegexProxy()

# ---------------------------------------------------------------------------
# 0. Official KOSHA Reference Master DB Loader (`public/data/kosha_ref/*.json`)
#    - industry_codes.json (232 official KSIC/KOSHA industry codes)
#    - industry_machinery.json (730 official machinery items with industry classification)
#    - construction_processes.json (626 official rows: 6 project types, 51 trades, 169 sub-processes)
# ---------------------------------------------------------------------------
_KOSHA_REF_CACHE = None
_ACTIVE_LEGAL_GROUPS_CACHE = None
_ADMIN_DECISIONS_CACHE = None

# Pre-compiled high-frequency regexes
_RE_WS = re.compile(r"\s+")
_RE_NORM_PREFIX = re.compile(r"^\d+(?:\.\d+)*\s*")
_RE_NORM_CHARS = re.compile(r"[\s·•,/()\[\]\-]+")
_RE_MEASURE_BULLET = re.compile(r"^\s*[▶▷►•·\-*①-⑮]+\s*")
_RE_MEASURE_SPACES = re.compile(r"[ \t]+")
_RE_MEASURE_TRAIL_DOT = re.compile(r"\s*\.$")
_RE_MEASURE_NORM = re.compile(r"[\s·•\-.,()]+")
_RE_BOILERPLATE_MEASURE = re.compile(
    r"(?:안전교육\s*실시|안전수칙\s*준수|작업절차\s*준수|보호구\s*착용)"
)
_RE_PART_SPLIT = re.compile(r"[·,/()\s]+")
_RE_SAFE_HF_CITY = re.compile(r"^[가-힣]{2}\s+[가-힣]{2,4}시$")
_RE_PAREN_STRIP = re.compile(r"\([^)]*\)")

# CE-3: Negation & prevention-device guarded mechanism regexes (shared SSoT)
_RE_ELEC_MECH = re.compile(
    r"감전(?!\s*방지)|누전(?!\s*방지)|아크|단락|합선|전기\s*화상|(?<!미)(?<!비)통전|활선\s*접촉|활선\s*상태|활선\s*단자|충전부\s*접촉"
)
_RE_CONF_MECH = re.compile(
    r"질식(?!\s*방지)|산소\s*결핍|산소\s*부족|황화수소|일산화탄소|갈탄|유해가스(?!\s*감지기)|퍼지\s*가스|가스\s*중독|세척제.*노출|TMAH|세척조\s*내부"
)
_RE_CONF_COLLAPSE_MECH = re.compile(
    r"쓰러.*의식|의식.*잃.*맨홀|정화조.*쓰러|밀폐.*쓰러"
)
_RE_HOTWORK_MECH = re.compile(
    r"화재(?!\s*(?:감지기|방지|경보기))|폭발(?!\s*방지)|화상(?!\s*방지)|불티|유증기|점화|인화성|연소|용탕|고온\s*수증기|고온.*스팀|기밀\s*시험.*파열|압력\s*용기.*파열|열교환기.*파열|커버.*파열|스팀.*누설"
)
_RE_HZ_ELEC = re.compile(r"감전|누전")
_RE_HZ_FIRE = re.compile(r"화재|폭발")


def _compile_cached(pat, flags=0):
    return re.compile(pat, flags)


@lru_cache(maxsize=8192)
def _norm_ref_key(text):
    s = _RE_NORM_PREFIX.sub("", (text or "").strip())
    return _RE_NORM_CHARS.sub("", s).lower()


def _get_active_legal_groups(data_dir=None):
    """Loads and caches exact legal group keys present in `public/data/refs_legal.json`."""
    global _ACTIVE_LEGAL_GROUPS_CACHE
    if _ACTIVE_LEGAL_GROUPS_CACHE is not None and data_dir is None:
        return _ACTIVE_LEGAL_GROUPS_CACHE

    candidates = []
    if data_dir:
        candidates.append(Path(data_dir) / "refs_legal.json")
    here = Path(__file__).resolve().parent
    candidates.append(here.parent / "public" / "data" / "refs_legal.json")
    candidates.append(Path.cwd() / "public" / "data" / "refs_legal.json")

    groups = frozenset()
    for p in candidates:
        if p.exists():
            try:
                doc = json.loads(p.read_text(encoding="utf-8"))
                groups = frozenset((doc.get("groups") or {}).keys())
                break
            except Exception:
                continue

    if data_dir is None:
        _ACTIVE_LEGAL_GROUPS_CACHE = groups
    return groups


def load_kosha_ref_master(ref_dir=None):
    global _KOSHA_REF_CACHE
    if _KOSHA_REF_CACHE is not None and ref_dir is None:
        return _KOSHA_REF_CACHE

    candidates = []
    if ref_dir:
        candidates.append(Path(ref_dir))
    here = Path(__file__).resolve().parent
    candidates.append(here.parent / "public" / "data" / "kosha_ref")
    candidates.append(Path.cwd() / "public" / "data" / "kosha_ref")

    chosen_dir = None
    for cand in candidates:
        if (cand / "construction_processes.json").exists():
            chosen_dir = cand
            break

    data = {
        "loaded": False,
        "dir": str(chosen_dir) if chosen_dir else "",
        "industry_codes_count": 0,
        "machinery_count": 0,
        "construction_processes_count": 0,
        "con_trades_norm": {},
        "con_subs_norm": {},
        "con_sub_to_trade": {},
        "ind_codes_by_norm": {},
        "ind_d2_by_norm": {},
        "ind_d2_list": [],
        "mach_by_name": {},
        "mach_by_norm": {},
        "mfg_only_mach_terms": set(),
        "con_only_mach_terms": set(),
        "svc_only_mach_terms": set(),
        "learned_mach_to_eq": {},
        "learned_con_sub_to_wt": {},
        "learned_con_trade_to_wt": {},
        "learned_sif_cooccur": {},
    }

    if not chosen_dir:
        if ref_dir is None:
            _KOSHA_REF_CACHE = data
        return data

    def _load_items(fname):
        p = chosen_dir / fname
        if not p.exists():
            return []
        try:
            doc = json.loads(p.read_text(encoding="utf-8"))
            return doc.get("items") or []
        except Exception:
            return []

    ind_items = _load_items("industry_codes.json")
    mach_items = _load_items("industry_machinery.json")
    con_items = _load_items("construction_processes.json")

    learned_path = chosen_dir / "learned_taxonomy.json"
    if learned_path.exists():
        try:
            learned_doc = json.loads(learned_path.read_text(encoding="utf-8"))
            data["learned_mach_to_eq"] = learned_doc.get("machinery_to_eq_grp") or {}
            data["learned_con_sub_to_wt"] = learned_doc.get("con_sub_to_work_type") or {}
            data["learned_con_trade_to_wt"] = learned_doc.get("con_trade_to_work_type") or {}
            data["learned_sif_cooccur"] = learned_doc.get("sif_cooccur_eq_grp") or {}
        except Exception:
            data["learned_mach_to_eq"] = {}

    data["loaded"] = bool(ind_items or mach_items or con_items)
    data["industry_codes_count"] = len(ind_items)
    data["machinery_count"] = len(mach_items)
    data["construction_processes_count"] = len(con_items)

    # Index official KSIC/KOSHA industry_codes (232 rows)
    seen_d2 = set()
    for row in ind_items:
        d1 = (row.get("업종대분류코드명") or "").strip()
        d2 = (row.get("업종중분류코드명") or "").strip()
        c_nm = (row.get("업종코드명") or "").strip()
        if c_nm:
            data["ind_codes_by_norm"][_norm_ref_key(c_nm)] = {
                "d1": d1,
                "d2": d2,
                "name": c_nm,
            }
        if d2:
            nk_d2 = _norm_ref_key(d2)
            if nk_d2 not in data["ind_d2_by_norm"]:
                data["ind_d2_by_norm"][nk_d2] = {"d1": d1, "d2": d2}
            if (d1, d2) not in seen_d2:
                seen_d2.add((d1, d2))
                data["ind_d2_list"].append((d1, d2))

    # Index official KOSHA construction_processes (626 rows)
    for row in con_items:
        tr = (row.get("공종명") or "").strip()
        sb = (row.get("세부공정명") or "").strip()
        if tr:
            data["con_trades_norm"][_norm_ref_key(tr)] = tr
        if sb:
            nk = _norm_ref_key(sb)
            data["con_subs_norm"][nk] = sb
            if tr:
                data["con_sub_to_trade"][nk] = tr

    # Index official KOSHA industry_machinery (730 rows)
    mach_inds = defaultdict(set)
    for row in mach_items:
        name = (row.get("기계설비명") or "").strip()
        d1 = (row.get("업종대분류") or "").strip()
        d2 = (row.get("업종중분류") or "").strip()
        d3 = (row.get("업종소분류") or "").strip()
        eng_name = (row.get("기계설비영문명") or "").strip()
        if not name:
            continue
        mapped_ind = "건설현장" if "건설" in d1 else ("제조업" if "제조" in d1 else "서비스업")
        entry = {
            "name": name,
            "eng_name": eng_name,
            "industry": mapped_ind,
            "d1": d1,
            "d2": d2,
            "d3": d3,
        }
        mach_inds[name].add(mapped_ind)
        data["mach_by_name"].setdefault(name, []).append(entry)
        nk_m = _norm_ref_key(name)
        if nk_m:
            data["mach_by_norm"].setdefault(nk_m, []).append(entry)

    for name, inds in mach_inds.items():
        if len(name) < 3:
            continue
        if inds == {"제조업"}:
            data["mfg_only_mach_terms"].add(name)
        elif inds == {"건설현장"}:
            data["con_only_mach_terms"].add(name)
        elif inds == {"서비스업"}:
            data["svc_only_mach_terms"].add(name)

    if ref_dir is None:
        _KOSHA_REF_CACHE = data
    return data


def _map_official_machinery_to_equip_group(eq_text, full_text, industry):
    """Uses KOSHA official 730-item industry_machinery master + learned API dictionary to upgrade vague/general_facility equipment."""
    ref = load_kosha_ref_master()
    if not ref["loaded"]:
        return None
    # 0) Exact normalized match from periodically learned KOSHA API vocabulary
    nk_eq = _norm_ref_key(eq_text)
    if nk_eq and nk_eq in ref.get("learned_mach_to_eq", {}):
        mapped = ref["learned_mach_to_eq"][nk_eq]
        if (
            nk_eq == "롤러"
            and mapped == "construction_machinery"
            and industry != "건설현장"
            and not re.search(r"도로|포장|아스콘|다짐|진동\s*롤러|타이어\s*롤러|로드\s*롤러", full_text)
        ):
            return "mixer_machine_tool"
        return mapped
    target = f"{eq_text} {full_text}"
    # Curated official KOSHA machinery names -> canonical 29 equip_group mapping
    if re.search(r"양망기|어선\s*양망|권양기|캡스턴|윈치", target):
        return "overhead_hoist"
    if re.search(r"소각로|보일러|건조기|열교환기|용해로|가열로|버너", target):
        return "hot_work_fire"
    if re.search(r"에어컨\s*실외기|실외기|냉동기|공조기|환풍기|배관|구동\s*밸브|밸브|흡입장치|집진기", eq_text):
        if re.search(r"감전|누전|절연|배전", full_text):
            return "electrical"
        if re.search(r"옥상|외벽|사다리|단부|떨어짐|추락", full_text):
            return "edge_opening"
        if re.search(r"질식|가스|밀폐|탱크|저수조|피트", full_text):
            return "confined_space"
    if re.search(r"금속가공설비|선반|밀링|CNC|둥근톱|목재가공|절단기|연삭기|벤딩머신|조립기", eq_text):
        return "mixer_machine_tool"
    if re.search(r"열차|기차|철도차량|레일|기관차|트랙터|화물|차량|밀리는\s*차량", eq_text):
        return "cargo_vehicle"
    if re.search(r"상하차\s*설비|적재화물|파렛트|팔레트", eq_text):
        return "forklift" if "지게차" in full_text else "cargo_vehicle"
    if re.search(r"저수조|물탱크|반응조|정화조|집수정|지하\s*피트", eq_text):
        return "confined_space"
    if re.search(r"통신케이블|절연구조물|전신주|전주|고압선", eq_text):
        return "electrical"
    return None


def match_official_construction_process(rec, eq_grp):
    """Maps a construction record to KOSHA official 626-row construction_processes (공종명, 세부공정명)."""
    ref = load_kosha_ref_master()
    if not ref["loaded"] or rec.get("industry") != "건설현장":
        return "", ""

    p2 = (rec.get("p2") or (rec.get("sif_meta") or {}).get("sifMclsfNm") or "").strip()
    p3 = (rec.get("p3") or (rec.get("sif_meta") or {}).get("sifSclsfNm") or "").strip()

    # 1) Direct normalized exact match against official 169 세부공정명
    for cand in (p3, p2):
        nk = _norm_ref_key(cand)
        if nk and nk in ref["con_subs_norm"]:
            sb = ref["con_subs_norm"][nk]
            tr = ref["con_sub_to_trade"].get(nk, "")
            return tr, sb

    # 2) Direct normalized exact match against official 51 공종명
    nk_p2 = _norm_ref_key(p2)
    if nk_p2 and nk_p2 in ref["con_trades_norm"]:
        return ref["con_trades_norm"][nk_p2], ""

    # 3) High-precision bridge from SIF labels / text / eq_grp to official KOSHA 51 공종명 & 169 세부공정명
    txt = f"{p2} {p3} {rec.get('equipment', '')} {rec.get('title', '')} {rec.get('overview_raw', '')}"
    bridge_rules = [
        (r"갱폼", ("갱폼작업", "갱폼 조립")),
        (r"슬립폼|슬라이딩\s*폼", ("슬립폼작업", "슬립 폼(슬라이딩 폼) 인양")),
        (r"라이닝\s*거푸집", ("라이닝거푸집작업", "라이닝거푸집 설치")),
        (r"거푸집.*해체|동바리.*해체", ("거푸집작업", "거푸집 동바리 해체")),
        (r"거푸집.*인양", ("거푸집작업", "거푸집 동바리 인양")),
        (r"거푸집|동바리|알폼|시스템\s*서포트", ("거푸집작업", "거푸집 동바리 조립")),
        (r"철근.*가공|철근.*운반", ("철근작업", "철근가공 및 운반")),
        (r"철근", ("철근작업", "철근조립")),
        (r"콘크리트.*양생|양생.*갈탄", ("콘크리트작업", "콘크리트양생")),
        (r"콘크리트.*타설|레미콘|펌프카", ("콘크리트작업", "콘크리트타설")),
        (r"흙막이.*해체", ("흙막이지보공작업", "흙막이지보공 해체")),
        (r"흙막이|지보공|가시설", ("흙막이지보공작업", "흙막이지보공 설치")),
        (r"기초\s*파일|항타|파일\s*천공|두부정리", ("기초파일작업", "기초 파일항타")),
        (r"터널.*발파|발파\s*천공|발파", ("터널굴착작업", "터널 발파")),
        (r"터널.*보강|숏크리트|락볼트|강지보", ("터널보강작업", "터널 강지보")),
        (r"터널|TBM|쉴드|Shield", ("특수터널작업", "특수터널 (TBM공법)")),
        (r"PSC|교량\s*거더|거더", ("PSC교량작업", "PSC 교량 거더 인양 및 거치")),
        (r"강교|교량|FCM|ILM|MSS|사장교|현수교", ("강교설치작업", "강교 부재 조립")),
        (r"맨홀|관부설|상수도|하수도|우수관|오수관|관로", ("맨홀 및 관부설작업", "맨홀 및 관부설")),
        (r"되메움|토사\s*반출", ("굴착작업", "굴착 토사반출")),
        (r"굴착|터파기|절토|사면|옹벽", ("굴착작업", "굴착")),
        (r"포장|아스콘|피니셔|롤러|다짐", ("포장작업", "포장시공")),
        (r"데크\s*플레이트|Deck\s*Plate", ("철골작업", "철골 Deck Plate 설치")),
        (r"철골|H형강|H빔|트러스", ("철골작업", "철골 인양")),
        (r"판넬|샌드위치\s*패널|외부마감", ("판넬 등 외부마감작업", "판넬 등 외부마감 시공")),
        (r"창호|유리|커튼월", ("창호 및 유리작업", "창호 및 유리 설치")),
        (r"수장|석고보드|도배|천장\s*마감|인테리어", ("수장작업", "수장시공(석고보드")),
        (r"석재|타일|줄눈|코킹", ("석재 및 타일작업", "석재 및 타일 붙임")),
        (r"조적|미장|견출|벽돌", ("조적", "미장 및 견출작업")),
        (r"방수|우레탄\s*방수|보호몰탈", ("방수작업", "방수 면처리")),
        (r"실내\s*도장", ("도장작업", "실내도장")),
        (r"도장|페인트", ("도장작업", "실외도장")),
        (r"엘리베이터|승강기", ("엘리베이터 설치작업", "엘리베이터 기계설치")),
        (r"특고압|활선|전주|전신주", ("전기설비작업", "전기 특고압선로")),
        (r"전기.*배선", ("전기설비작업", "전기설비 배선")),
        (r"전기설비|분전반|배전반", ("전기설비작업", "전기설비 설치")),
        (r"기계설비|배관|덕트|공조|소방설비", ("기계설비작업", "기계설비 설치")),
        (r"타워\s*크레인", ("양중기작업", "타워크레인")),
        (r"이동식\s*크레인|카고\s*크레인|크레인", ("양중기작업", "이동식 크레인")),
        (r"곤돌라|달비계", ("양중기작업", "곤도라")),
        (r"건설용\s*리프트|호이스트카|리프트", ("양중기작업", "리프트")),
        (r"지붕|채광창|슬레이트", ("안전가시설작업", "경사지붕")),
        (r"개구부|단부|작업발판", ("안전가시설작업", "개구부")),
        (r"비계|사다리|고소작업대", ("안전가시설작업", "가설통로 또는 가설계단")),
        (r"조경|수목|벌목", ("조경작업", "조경시공 및 설치")),
        (r"그라우팅", ("그라우팅작업", "그라우팅 천공 및 시공")),
        (r"잡철물|금속\s*시공", ("금속 및 잡철물작업", "금속 및 잡철물 시공")),
        (r"용접|분전반|가설전기", ("가설전기작업", "교류아크 용접기")),
    ]
    for pat, (tr, sb) in bridge_rules:
        if re.search(pat, txt, re.I):
            return tr, sb

    return ("작업환경", "작업환경 (조명)") if eq_grp == "general_facility" else ("안전가시설작업", "개구부")


_SIF_MFG_SVC_TO_KSIC = {
    "기계기구·금속·비금속광물제품제조업": ("제조업", "금속 가공제품 제조업; 기계 및 가구 제외"),
    "금속제련업": ("제조업", "1차 금속 제조업"),
    "화학및고무제품제조업": ("제조업", "화학물질 및 화학제품 제조업; 의약품 제외"),
    "의약품·화장품·연탄·석유제품제조업": ("제조업", "의료용 물질 및 의약품 제조업"),
    "선박건조및수리업": ("제조업", "기타 운송장비 제조업"),
    "식료품제조업": ("제조업", "식료품 제조업"),
    "목재및종이제품제조업": ("제조업", "목재 및 나무제품 제조업; 가구 제외"),
    "출판·인쇄·제본업": ("제조업", "인쇄 및 기록매체 복제업"),
    "섬유및섬유제품제조업": ("제조업", "섬유제품 제조업; 의복 제외"),
    "전기기계기구·정밀기구·전자제품제조업": ("제조업", "전기장비 제조업"),
    "수제품및기타제품제조업": ("제조업", "기타 제품 제조업"),
    "시설관리및사업지원서비스업": ("사업시설 관리, 사업 지원 및 임대 서비스업(74~76)", "사업시설 관리 및 조경 서비스업"),
    "도소매·음식·숙박업": ("도매 및 소매업", "소매업; 자동차 제외"),
    "철도·항공·창고·운수관련서비스업": ("운수 및 창고업", "창고 및 운송관련 서비스업"),
    "육상및수상운수업": ("운수 및 창고업", "육상 운송 및 파이프라인 운송업"),
    "통신업": ("정보통신업", "우편 및 통신업"),
    "임업": ("농업, 임업 및 어업", "임업"),
    "농업": ("농업, 임업 및 어업", "농업"),
    "어업": ("농업, 임업 및 어업", "어업"),
    "부동산업및임대업": ("부동산업", "부동산업"),
    "전문·보건·교육·여가관련서비스업": ("보건업 및 사회복지 서비스업", "보건업"),
    "전기가스증기수도사업": ("전기, 가스, 증기 및 공기 조절 공급업", "전기, 가스, 증기 및 공기 조절 공급업"),
    "국가및지방자치단체의사업": ("공공 행정, 국방 및 사회보장 행정(84)", "공공 행정, 국방 및 사회보장 행정"),
    "금융및보험업": ("금융 및 보험업", "금융업"),
    "기타의각종사업": ("협회 및 단체, 수리 및 기타 개인 서비스업", "기타 개인 서비스업"),
    "석회석·금속·비금속광업및기타광업": ("광업", "비금속광물 광업; 연료용 제외"),
}


def _match_official_mfg_svc_process_with_source(rec, eq_grp, rf_cat):
    """
    Maps a manufacturing or service record to official KSIC/KOSHA `(p1, p2, sub_process, source)`
    combining `industry_codes.json`, `industry_machinery.json`, SIF `p1/p2/p3`, and `eq_grp`/`rf_cat`.
    Always returns non-empty `(p1, p2, sub_process, source)`.
    """
    ref = load_kosha_ref_master()
    ind = rec.get("industry", "제조업")
    eq = ((rec.get("sif_meta") or {}).get("orgtNm") or rec.get("equipment") or "").strip()
    wt = (rec.get("work_type") or "").strip()
    sp = (rec.get("sub_process") or "").strip()
    ti = (rec.get("title") or "").strip()
    ov = (rec.get("overview_raw") or "").strip()
    full = f"{eq} {ti} {ov}"

    meta = rec.get("sif_meta") or {}
    raw_p1 = (meta.get("sifLclsfNm") or rec.get("p1") or "").strip()
    raw_p2 = (meta.get("sifMclsfNm") or rec.get("p2") or "").strip()
    raw_p3 = (meta.get("sifSclsfNm") or rec.get("p3") or "").strip()

    # 1) Match official `industry_machinery.json` entry (exact normalized name or parenthesized token)
    mach_entry = None
    mach_cands = []
    if eq and eq not in ("분류 불가", "분류불능", "기타", "해당없음"):
        mach_cands.append(eq)
        for m in re.finditer(r"\(([^()]{2,20})\)", eq):
            mach_cands.append(m.group(1).strip())
    for cand in mach_cands:
        nk = _norm_ref_key(cand)
        if not nk:
            continue
        entries = ref.get("mach_by_norm", {}).get(nk) or []
        if entries:
            preferred = [e for e in entries if e.get("industry") == ind]
            mach_entry = preferred[0] if preferred else entries[0]
            break

    def _verify_ksic(d1_cand, d2_cand):
        nk_d2 = _norm_ref_key(d2_cand)
        if nk_d2 and nk_d2 in ref.get("ind_d2_by_norm", {}):
            found = ref["ind_d2_by_norm"][nk_d2]
            return found["d1"], found["d2"], True
        return d1_cand, d2_cand, False

    p1_std, p2_std = "", ""
    used_sources = []

    # 2) Prefer SIF official p2 mapped cleanly to KSIC industry_codes
    if raw_p2:
        p2_clean = re.sub(r"\s+", "", raw_p2)
        if p2_clean in _SIF_MFG_SVC_TO_KSIC:
            d1_k, d2_k = _SIF_MFG_SVC_TO_KSIC[p2_clean]
            p1_std, p2_std, ok = _verify_ksic(d1_k, d2_k)
            used_sources.append("industry_codes+sif_official" if ok else "sif_official")
        elif raw_p2 in _SIF_MFG_SVC_TO_KSIC:
            d1_k, d2_k = _SIF_MFG_SVC_TO_KSIC[raw_p2]
            p1_std, p2_std, ok = _verify_ksic(d1_k, d2_k)
            used_sources.append("industry_codes+sif_official" if ok else "sif_official")
        else:
            p1_std, p2_std = raw_p1 or ind, raw_p2
            used_sources.append("sif_official")

    # 3) Refine/fill using matched official industry_machinery entry
    if mach_entry:
        used_sources.append("industry_machinery")
        if not p2_std:
            m_d2_clean = re.sub(r"\s+", "", mach_entry.get("d2") or "")
            if m_d2_clean in _SIF_MFG_SVC_TO_KSIC:
                d1_k, d2_k = _SIF_MFG_SVC_TO_KSIC[m_d2_clean]
                p1_std, p2_std, ok = _verify_ksic(d1_k, d2_k)
                if ok:
                    used_sources.append("industry_codes")
            else:
                p1_std = mach_entry.get("d1") or ind
                p2_std = mach_entry.get("d2") or ""

    # 4) Fallback KSIC classification from record context (`eq_grp`, `rf_cat`, `overview_raw`)
    if not p2_std:
        if ind == "제조업":
            if re.search(r"조선|선박|블록|도크|선체", full):
                d1_k, d2_k = ("제조업", "기타 운송장비 제조업")
            elif re.search(r"화학|고무|플라스틱|사출|석유|정유|의약|화장품|신너|시너|유기용제|반응기", full):
                d1_k, d2_k = ("제조업", "화학물질 및 화학제품 제조업; 의약품 제외")
            elif re.search(r"식료품|식품|도축|제빵|제과|사료|음료|육가공|양조", full):
                d1_k, d2_k = ("제조업", "식료품 제조업")
            elif re.search(r"목재|제재|합판|제지|종이|골판지|펄프", full):
                d1_k, d2_k = ("제조업", "목재 및 나무제품 제조업; 가구 제외")
            elif re.search(r"인쇄|출판|제본", full):
                d1_k, d2_k = ("제조업", "인쇄 및 기록매체 복제업")
            elif re.search(r"반도체|전자|전기|배터리|이차전지|전선|변압기|디스플레이", full):
                d1_k, d2_k = ("제조업", "전기장비 제조업")
            elif re.search(r"섬유|염색|방직|직물|의류|봉제", full):
                d1_k, d2_k = ("제조업", "섬유제품 제조업; 의복 제외")
            elif re.search(r"제철|제강|주물|제련|용광로|철강", full):
                d1_k, d2_k = ("제조업", "1차 금속 제조업")
            elif re.search(r"시멘트|레미콘|콘크리트\s*제품|석재|유리|요업", full):
                d1_k, d2_k = ("제조업", "비금속 광물제품 제조업")
            elif eq_grp in ("press_forming", "mixer_machine_tool", "conveyor_rotary", "overhead_hoist", "crane_rigging"):
                d1_k, d2_k = ("제조업", "금속 가공제품 제조업; 기계 및 가구 제외")
            else:
                d1_k, d2_k = ("제조업", "기타 제품 제조업")
        else:
            if eq_grp == "forestry_agri" or re.search(r"벌목|임업|수목|조경|예초", full):
                if re.search(r"농장|축사|트랙터|경운기|콤바인|양돈|농업|비닐하우스", full):
                    d1_k, d2_k = ("농업, 임업 및 어업", "농업")
                elif re.search(r"어선|양식|어업|수산", full):
                    d1_k, d2_k = ("농업, 임업 및 어업", "어업")
                else:
                    d1_k, d2_k = ("농업, 임업 및 어업", "임업")
            elif eq_grp == "waste_crusher" or re.search(r"폐기물|재활용|환경미화|쓰레기|하수|분뇨|정화조", full):
                d1_k, d2_k = ("수도, 하수 및 폐기물 처리, 원료 재생업", "폐기물 수집, 운반, 처리 및 원료 재생업")
            elif eq_grp == "kitchen_food" or re.search(r"음식점|식당|주방|조리|급식|호텔|숙박", full):
                d1_k, d2_k = ("숙박 및 음식점업", "음식점 및 주점업")
            elif eq_grp == "motorcycle_delivery" or re.search(r"배달|퀵서비스|택배|물류|창고|상하차|화물|운수|항만|부두|버스|트레일러", full):
                d1_k, d2_k = ("운수 및 창고업", "창고 및 운송관련 서비스업")
            elif eq_grp == "vehicle_hydraulic_repair" or re.search(r"정비소|카센터|공업사|자동차\s*정비|타이어", full):
                d1_k, d2_k = ("협회 및 단체, 수리 및 기타 개인 서비스업", "자동차 및 모터사이클 수리업")
            elif eq_grp in ("elevator_lift", "hanging_scaffold", "ladder") or re.search(r"아파트|빌딩|건물관리|시설관리|경비|청소|미화|주차설비", full):
                d1_k, d2_k = ("사업시설 관리, 사업 지원 및 임대 서비스업(74~76)", "사업시설 관리 및 조경 서비스업")
            elif eq_grp == "electrical" or re.search(r"발전소|변전소|전력|가스|상수도", full):
                d1_k, d2_k = ("전기, 가스, 증기 및 공기 조절 공급업", "전기, 가스, 증기 및 공기 조절 공급업")
            elif re.search(r"마트|도소매|판매|백화점|편의점|상가", full):
                d1_k, d2_k = ("도매 및 소매업", "소매업; 자동차 제외")
            elif re.search(r"병원|요양|의료|보건|복지", full):
                d1_k, d2_k = ("보건업 및 사회복지 서비스업", "보건업")
            else:
                d1_k, d2_k = ("협회 및 단체, 수리 및 기타 개인 서비스업", "기타 개인 서비스업")
        p1_std, p2_std, ok = _verify_ksic(d1_k, d2_k)
        used_sources.append("industry_codes" if ok else "taxonomy_canonical")

    # 5) Determine non-empty standardized sub_process
    sp_std = sp or raw_p3 or wt
    if not sp_std:
        sp_std = "제조 공정 설비 작업" if ind == "제조업" else "서비스 시설 유지·현장 지원"

    # Deduplicate source provenance label
    ordered_srcs = []
    for s in used_sources:
        for part in s.split("+"):
            if part and part not in ordered_srcs:
                ordered_srcs.append(part)
    src_label = "+".join(ordered_srcs) if ordered_srcs else "taxonomy_canonical"
    return p1_std or ind, p2_std or wt or ind, sp_std, src_label


def match_official_mfg_svc_process(rec, eq_grp, rf_cat):
    """Returns standardized `(p1, p2, sub_process)` for 제조업 / 서비스업 records."""
    p1_std, p2_std, sp_std, _ = _match_official_mfg_svc_process_with_source(rec, eq_grp, rf_cat)
    return p1_std, p2_std, sp_std


_VAGUE_EQUIP_LABELS = frozenset({"", "분류 불가", "분류불능", "기타", "해당없음"})


def _adm_obj_domain_allowed(target_eg, hz, full):
    """ADM-OBJ-01 guard (CE-3 negation/prevention safe): allow electrical/confined_space/hot_work_fire ONLY with matching hazard/mechanism."""
    if target_eg == "electrical":
        return bool(
            _RE_HZ_ELEC.search(hz)
            or (_RE_HZ_FIRE.search(hz) and _RE_ELEC_ARC.search(full))
            or _RE_ELEC_MECH.search(full)
        )
    if target_eg == "confined_space":
        return bool(
            hz in ("질식·중독", "익사", "이상온도·온열질환")
            or _RE_HZ_FIRE.search(hz)
            or _RE_CONF_MECH.search(f"{hz} {full}")
            or _RE_CONF_COLLAPSE_MECH.search(full)
        )
    if target_eg == "hot_work_fire":
        return bool(
            hz in ("화재·폭발", "이상온도·온열질환", "질식·중독")
            or _RE_HOTWORK_MECH.search(full)
        )
    return True


def infer_auxiliary_equip_group(rec, primary_eq_grp):
    """
    Precision auxiliary equipment-group inference for `general_facility` or vague raw `equipment`
    ("분류 불가" / "분류불능" / "기타") WITHOUT modifying any Read-Only verbatim fact field.

    Returns `(eq_grp, evidence_or_reason)`:
    - When safely upgraded to a specific canonical eq_grp (!= "general_facility"):
      returns `(inferred_eq_grp, "<source>:<matched_token>")`.
    - When safely uninferrable (stays "general_facility"):
      returns `("general_facility", reason_code)` where reason_code is one of
      `NO_MACHINERY_MENTION`, `VAGUE_RAW_OVERVIEW`, `NON_STANDARD_OBJECT`.
    """
    ref = load_kosha_ref_master()
    raw_eq = ((rec.get("sif_meta") or {}).get("orgtNm") or rec.get("equipment") or "").strip()
    ti = (rec.get("title") or "").strip()
    ov = (rec.get("overview_raw") or "").strip()
    hw = (rec.get("high_risk_work") or "").strip()
    hf = (rec.get("hazard_factor") or "").strip()
    hz = (rec.get("hazard_type") or "").strip()

    # Guard: Pure heat-illness / heatstroke collapses without equipment failure stay general_facility
    if (
        hz == "이상온도·온열질환"
        or (
            re.search(r"온열질환|열사병|일사병|열탈진|폭염|혹서기", f"{hz} {ti} {ov}")
            and not re.search(r"떨어|추락|끼임|깔림|감전|화재|폭발|질식|붕괴", hz)
        )
    ):
        return "general_facility", "NO_MACHINERY_MENTION"

    # Guard: Boilerplate notice or empty/ultra-short overview cannot support reliable inference
    if len(ov) < 20 or re.search(r"중대[해재]재사례입니다|안전보건활동에\s*참고하시기", ov):
        return "general_facility", "VAGUE_RAW_OVERVIEW"

    guard_full = f"{raw_eq} {ti} {ov} {hw} {hf}"

    # 1) Learned SIF co-occurrence consensus (strictly for non-vague equipment labels, ADM-OBJ-01 guarded)
    if raw_eq and raw_eq not in _VAGUE_EQUIP_LABELS:
        ck = f"{_norm_ref_key(raw_eq)}|{_norm_ref_key(hz)}"
        co_eq = ref.get("learned_sif_cooccur", {}).get(ck)
        if co_eq and co_eq != "general_facility" and _adm_obj_domain_allowed(co_eq, hz, guard_full):
            return co_eq, f"sif_cooccur:{raw_eq}|{hz}"

    # 2) Learned official machinery dictionary lookup on exact raw_eq or parenthesized sub-label
    if raw_eq and raw_eq not in _VAGUE_EQUIP_LABELS:
        m_cands = [raw_eq]
        for m in re.finditer(r"\(([^()]{2,20})\)", raw_eq):
            inner = m.group(1).strip()
            if inner not in ("기타", "해당없음", "분류 불가", "분류불능", "탄산가스통", "윤활액"):
                m_cands.append(inner)
        learned_mach = ref.get("learned_mach_to_eq") or {}
        for cand in m_cands:
            nk = _norm_ref_key(cand)
            if (
                nk
                and nk in learned_mach
                and learned_mach[nk] != "general_facility"
                and _adm_obj_domain_allowed(learned_mach[nk], hz, guard_full)
            ):
                return learned_mach[nk], f"learned_mach:{cand}"

    # 3) Traceable token rules grounded on overview_raw + title + equipment (+ non-corrupted hf/hw)
    #    Note: skip short 1-token `hf` strings that are known column-shift artifacts (require len >= 14).
    safe_hf = hf if (len(hf) >= 14 and not re.search(r"^[가-힣]{2}\s+[가-힣]{2,4}시$", hf)) else ""
    base_txt = f"{raw_eq} {ti} {ov}"
    aux_txt = f"{base_txt} {hw} {safe_hf}"

    aux_rules = [
        ("electrical", r"감전|누전|활선|충전부|아크\s*화상|단락\s*화상|전로.*감전", base_txt, "overview"),
        ("hanging_scaffold", r"달비계|달대비계|곤돌라|외벽에?\s*로프를?\s*타고|로프를\s*타고\s*내려", base_txt, "overview"),
        ("awp", r"고소작업대|고소작업차|스카이차|시저형", base_txt, "overview"),
        ("ladder", r"사다리(?!차)", base_txt, "overview"),
        ("elevator_lift", r"승강기|엘리베이터(?!\s*피트)|무빙워크|에스컬레이터|기계식\s*주차|주차설비", base_txt, "overview"),
        ("vehicle_hydraulic_repair", r"자동차\s*리프트|차량\s*리프트|유압\s*잭|정비\s*리프트|하부\s*(?:수리|정비)", base_txt, "overview"),
        ("forklift", r"지게차|오더\s*피커|리치\s*스[태텍]커", base_txt, "overview"),
        ("overhead_hoist", r"천장\s*크레인|천정\s*크레인|호이스트(?!카)|체인블록|체인블럭|윈치", base_txt, "overview"),
        ("crane_rigging", r"타워\s*크레인|이동식\s*크레인|카고\s*크레인|크레인|줄걸이|슬링", base_txt, "overview"),
        ("excavator", r"굴착기|굴삭기|백호우", base_txt, "overview"),
        ("construction_machinery", r"항타기|불도저|로더|로우더|펌프카|천공기|착암기|아스팔트\s*피니셔|진동롤러", base_txt, "overview"),
        ("excavation_shoring", r"흙막이|굴착\s*사면|토사\s*붕괴|석축|옹벽\s*붕괴|채석장.{0,24}원석|원석.{0,12}넘어", base_txt, "overview"),
        ("press_forming", r"프레스|사출\s*성형기|사출기|절곡기|전단기|단조기|다이캐스팅", base_txt, "overview"),
        ("conveyor_rotary", r"컨베이어|동력\s*롤러|이송\s*벨트", base_txt, "overview"),
        ("waste_crusher", r"파쇄기|분쇄기|선별기|압축진개|진개차|폐기물\s*압축", base_txt, "overview"),
        (
            "mixer_machine_tool",
            r"드릴링\s*기계|(?<!철재\s)(?<!보관\s)(?<!적재\s)(?<!창고\s)선반(?!\s*(?:상단|위|에\s*올라|에서))|밀링|연삭기|둥근톱|자동포장기|원심기|압착식?\s*탈수기|연신기|핀세터기|스크류\s*펌프|오버레이머신|산업용\s*드럼\s*세탁|스위퍼기계|혼합기|교반기|회전하는\s*롤러",
            base_txt,
            "overview",
        ),
        ("cargo_vehicle", r"화물차|덤프트럭|트레일러|골프장용\s*카트|택시|차량.{0,12}사이|후진하는\s*.{0,10}차|버스\s*유리", base_txt, "overview"),
        ("forestry_agri", r"벌목|벌도목|예초작업|예초기|풀베기|나무에\s*올라|가지치기|전지작업|수목\s*정리|가로수|모래살포기|트랙터|경운기|콤바인", base_txt, "overview"),
        ("steel_structure", r"철골\s*구조물|철구조물|H형강|H빔|트러스|데크플레이트", base_txt, "overview"),
        ("roof_skylight", r"채광창|선라이트|슬레이트|지붕\s*(?:위|패널|보수|교체|철거|공사)", base_txt, "overview"),
        ("confined_space", r"밀폐공간|질식|산소\s*결핍|황화수소|일산화탄소|가스\s*중독", base_txt, "overview"),
        ("hot_work_fire", r"화재|폭발|유증기|잔류가스|인화성.*점화|화상|용탕|고온\s*수증기|고온.*스팀|스팀.*누설", base_txt, "overview"),
        ("kitchen_food", r"주방|조리실|육절기|세절기|국솥|튀김기|반죽기", base_txt, "overview"),
        ("edge_opening", r"환기구.{0,15}(?:덮개|아래)|그레이팅|천장\s*(?:상부|위|석고보드)|옥상.{0,48}(?:추락|떨어|난간)|발코니.{0,20}(?:떨어|추락)|캐노피\s*상부", base_txt, "overview"),
        ("system_scaffold", r"시스템\s*비계|강관\s*비계|외부\s*비계", aux_txt, "situation_aux"),
        ("mobile_scaffold", r"이동식\s*비계|말비계", aux_txt, "situation_aux"),
    ]
    for target_eg, pat, hay, src_tag in aux_rules:
        m = re.search(pat, hay)
        if m:
            if not _adm_obj_domain_allowed(target_eg, hz, guard_full):
                continue
            tok = re.sub(r"\s+", " ", m.group(0)).strip()[:24]
            # Avoid wrongly turning a pure multi-case summary line into one narrow machine
            if re.search(r"^\s*1\.\s+.+\s+2\.\s+", ov) and target_eg not in ("electrical",):
                continue
            return target_eg, f"{src_tag}:{tok}"

    # 4) Residual classification when safely NOT inferrable
    if re.search(r"^\s*1\.\s+.+\s+2\.\s+", ov):
        return "general_facility", "VAGUE_RAW_OVERVIEW"
    if re.search(
        r"계단|바닥|복도|화장실|침대|연석|주차방지턱|수조|물탱크|배수탱크|저수지|연못|하천|수문|어선|관리선|배를\s*타|안벽|옹벽|방호벽|화단|목재|동력문|셔터문|표지석|탄산가스통|PET병|윤활조|방음벽|번지점프|락카|의자|덕트|리어카|마대자루|현수막|실외기|냉각탑|배관|호스|암석|암반|구덩이|공연장|동바리|벽체|유리|선반",
        ov,
    ):
        return "general_facility", "NON_STANDARD_OBJECT"
    return "general_facility", "NO_MACHINERY_MENTION"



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
    r"고소작업차|고소작업대|스카이차|차량탑재형(?!\s*(?:크레인|카고))|시저형|굴절식|사다리차|사다리\s*차|이삿짐\s*사다리|운반용\s*사다리차"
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
    r"승강기|엘리베이터(?!\s*피트)|건설용\s*리프트|일반작업용\s*리프트|간이\s*리프트|기계식\s*주차|주차설비|이삿짐\s*리프트|운반용\s*리프트|화물용\s*리프트|자재\s*리프트|리프트\(일반작업용\)|승강로"
)
_RE_OVERHEAD_HOIST = re.compile(r"천장\s*크레인|천정\s*크레인|호이스트|체인블[록럭]|윈치|겐트리|지브\s*크레인")
_RE_MOTORCYCLE = re.compile(r"이륜차|이륜자동차|오토바이|배달|라이더|퀵서비스")


# ---------------------------------------------------------------------------
# 2b. Granular Work-Type Taxonomy (26 total: 건설 11 초세분화 · 제조 7 · 서비스 8)
# ---------------------------------------------------------------------------
INDUSTRY_WORK_TYPES_V2 = {
    "건설현장": [
        "시스템·강관·외부 비계 작업",
        "달비계·곤돌라 외벽 작업",
        "이동식 비계·사다리 작업",
        "지붕·채광창·외부마감 작업",
        "철골·고소 구조물 작업",
        "거푸집·동바리·철근 콘크리트 작업",
        "굴착·흙막이·토공 장비 작업",
        "철거·해체 작업",
        "타워크레인·이동식크레인 양중 작업",
        "전기·기계설비·배관 작업",
        "밀폐공간·양생·방수 작업",
    ],
    "제조업": [
        "컨베이어·회전체 점검/청소",
        "프레스·절곡·전단기 작업",
        "지게차·물류 하역 작업",
        "천장크레인·호이스트 양중 작업",
        "고소작업대·설비 보수",
        "화기·용접·가열설비 작업",
        "화학물질·밀폐탱크 작업",
    ],
    "서비스업": [
        "물류창고 상하차·지게차 작업",
        "화물차·운수·항만 하역 작업",
        "배달·이륜차 운행 작업",
        "건물 시설관리·조명 교체",
        "임업·벌목·조경·농축산 작업",
        "차량·기계 정비·주차·승강기 작업",
        "폐기물 파쇄·압축기 작업",
        "주방·조리실 화상/절단 작업",
    ],
}

_RE_STRONG_CON_IND = re.compile(
    r"신축\s*공사|증축\s*공사|재건축|아파트\s*(?:신축|외벽\s*도장|건설)|건설\s*현장|토목\s*공사|교량\s*공사|터널\s*(?:굴착|공사)"
    r"|흙막이|거푸집|동바리|알폼|갱폼|시스템\s*비계|강관\s*비계|외부\s*비계|타워\s*크레인|항타기|콘크리트\s*타설|철근\s*배근|도로\s*포장\s*공사"
)
_RE_STRONG_MFG_IND = re.compile(
    r"프레스|사출\s*성형기|사출기|다이캐스팅|압연기|제철소|주물\s*공장|조선소|선박\s*블록|도크|선반\s*가공|밀링\s*머신|CNC|금형\s*교체"
)
_RE_STRONG_SVC_FOREST_AGRI = re.compile(
    r"벌목|벌도목|조재\s*작업|임업|간벌|예초기|수목\s*굴취|조경수\s*식재|축사\s*지붕|돈사|우사|양식장|어선|어업|트랙터|경운기|콤바인"
)
_RE_STRONG_SVC_OTHER = re.compile(
    r"음식점|식당\s*주방|급식실|배달\s*대행|오토바이\s*배달|이륜차\s*배달|아파트\s*경비|폐기물\s*선별장|재활용\s*선별|환경미화|청소차|압축진개차|카센터|자동차\s*정비소|차량공업사|기계식\s*주차"
)
_RE_CON_CONTEXT_GUARD = re.compile(
    r"신축|증축|개축|리모델링|철거|해체|건설\s*현장|공사\s*현장|건축\s*공사|토목|설치\s*공사|보수\s*공사"
)
_RE_ROOF_CONSTR = re.compile(
    r"지붕\s*(?:철거|교체|보수|설치|공사)|태양광\s*설치|지붕\s*단부|지붕\s*위\s*태양광"
)


def resolve_industry_conservative(rec):
    """
    Honors official KOSHA SIF industry (`cateSeNm`, 0 cross-industry SIF moves) while
    cleanly re-homing unmistakable cross-industry misclassifications in FATALITY / CASE.
    """
    orig_ind = rec.get("industry", "건설현장")
    st = rec.get("source_type", "CASE")
    if st == "SIF":
        # Ultra-high-precision guard for unmistakable KOSHA SIF cross-industry misallocations
        # (preserves 100% of verbatim factual fields & original `orig_cls` provenance).
        eq_s = (rec.get("sif_meta") or {}).get("orgtNm") or rec.get("equipment") or ""
        ov_s = rec.get("overview_raw", "")
        hf_s = rec.get("hazard_factor", "")
        hw_s = rec.get("high_risk_work", "")
        full_s = f"{eq_s} {ov_s} {hf_s} {hw_s}"
        if orig_ind == "서비스업":
            if (
                re.search(r"신축\s*공사|증축\s*공사|정비사업\s*현장|재건축\s*현장|교량\s*공사|터널\s*공사|타워\s*크레인\s*캣헤드", full_s)
                or (re.search(r"항타기|강재\s*거푸집|시스템\s*비계", full_s) and re.search(r"공사|현장|거푸집", full_s))
            ) and not re.search(r"배송|배달|택배|청소|미화|관리사무소|경비|임업|벌목|폐기물\s*수거", full_s):
                return "건설현장"
            if (
                re.search(r"사출\s*성형기|블로우\s*몰딩|조선소\s*내?\s*도크|제철소|용광로|주조\s*공장", full_s)
                and not re.search(r"이전\s*공사|신축|증축|철거|폐기물|창고|화물\s*자동차|적재함.*상차", full_s)
            ):
                return "제조업"
        elif orig_ind == "건설현장":
            if (
                re.search(r"OO공장|공장\s*내|제조\s*공장|생산\s*라인", full_s)
                and re.search(r"컨베이어|사출\s*성형기|프레스|선반|밀링|압연기", full_s)
                and not re.search(r"신축|증축|철거|해체|설치\s*공사|건설\s*현장|공사\s*현장", full_s)
            ):
                return "제조업"
        elif orig_ind == "제조업":
            if (
                re.search(r"벌목\s*작업.*벌도목|양돈\s*축사|축사.*사료\s*탱크|OO농장", full_s)
                and not re.search(r"목재\s*공장|목재\s*가공|제재소|합판|사료\s*제조\s*공장", full_s)
            ):
                return "서비스업"
            if (
                re.search(r"신축\s*공사\s*현장|건설\s*현장", ov_s)
                and re.search(r"데크\s*플레이트|철골\s*구조|건설기계\(로더\)|타워\s*크레인|거푸집|흙막이", full_s)
                and not re.search(r"공장\s*내|공장동|제조\s*공장|생산\s*라인|선박\s*생산|납품|출하", full_s)
            ):
                return "건설현장"
        return orig_ind

    eq = rec.get("equipment", "")
    ti = rec.get("title", "")
    ov = rec.get("overview_raw", "")
    full = f"{eq} {ti} {ov}"

    if orig_ind == "서비스업":
        if _RE_ROOF_CONSTR.search(f"{ti} {ov}"):
            return "건설현장"
        if (
            _RE_STRONG_CON_IND.search(full)
            or (
                re.search(r"굴착기|굴삭기|백호우", full)
                and re.search(r"터파기|관로|공사|굴착|사면|토사|현장", full)
                and not re.search(r"폐기물|재활용|고철|벌목|원목|농장|축사", full)
            )
            or (re.search(r"달비계", full) and re.search(r"외벽\s*도장|균열\s*보수|방수\s*공사|신축", full))
        ) and not _RE_STRONG_SVC_FOREST_AGRI.search(full):
            return "건설현장"
        if _RE_STRONG_MFG_IND.search(full) and not _RE_CON_CONTEXT_GUARD.search(full):
            return "제조업"

    elif orig_ind == "제조업":
        if _RE_ROOF_CONSTR.search(f"{ti} {ov}") and not re.search(r"공장\s*내|제조\s*공장|공장동", full):
            return "건설현장"
        if re.search(r"채석\s*(?:장|작업)", full) and re.search(r"굴착기|굴삭기|낙석|토사", full):
            return "건설현장"
        if (
            re.search(
                r"신축\s*공사|건설\s*현장|아파트\s*신축|교량\s*공사|터널\s*굴착|흙막이\s*공사|비계\s*해체|거푸집\s*해체",
                full,
            )
            and not re.search(r"공장\s*내|공장동|제조|생산라인|공정|용광로|선박|조선", full)
        ):
            return "건설현장"
        if (
            _RE_STRONG_SVC_FOREST_AGRI.search(full)
            or re.search(r"음식점|식당|배달\s*이륜차|오토바이\s*배달|아파트\s*경비", full)
        ) and not re.search(r"공장|제조|제재소|목재\s*가공|합판|식품\s*공장|가공\s*공장|지붕\s*(?:철거|교체)|태양광\s*설치", full):
            return "서비스업"

    elif orig_ind == "건설현장":
        if (
            _RE_STRONG_MFG_IND.search(full)
            or (re.search(r"컨베이어", full) and re.search(r"공장|생산|제조|라인|시멘트\s*공장|레미콘\s*공장|파쇄\s*플랜트", full))
        ) and not _RE_CON_CONTEXT_GUARD.search(full):
            return "제조업"
        if (
            _RE_STRONG_SVC_OTHER.search(full)
            and not _RE_CON_CONTEXT_GUARD.search(full)
            and not re.search(r"비계|거푸집|철골|굴착|지붕\s*공사|신축|철거", full)
        ):
            return "서비스업"

    return orig_ind


def _resolve_physical_cause_equipment(industry, full, eq_ti, hz):
    """
    ADM-OBJ-01: When an object noun (e.g., 변압기, 배전반, 정화조, 맨홀, 보일러, 열교환기)
    appears in a physical accident (물체에 맞음, 떨어짐, 깔림·뒤집힘, 끼임, 부딪힘, 붕괴·무너짐)
    with NO electrocution/asphyxiation/fire mechanism, resolve by the actual causal equipment.
    """
    if re.search(r"체인블[록럭]|달기체인|천장\s*주행\s*크레인|거더|호이스트(?!카)|천장\s*크레인|천정\s*크레인|윈치|양망기|권양기|겐트리|지브\s*크레인", full):
        return "overhead_hoist"
    if re.search(r"타워\s*크레인|이동식\s*크레인|카고\s*크레인|크레인|줄걸이|슬링|와이어로프|인양\s*중", full):
        return "crane_rigging"
    if re.search(r"지게차|오더피커|리치스태커", full):
        return "forklift"
    if re.search(r"고소작업대|고소작업차|스카이차|시저형|모터카\s*작업대", full):
        return "awp"
    if re.search(r"특장차\s*수리|차량\s*브레이크", full):
        return "vehicle_hydraulic_repair"
    if re.search(r"달비계|달대비계|곤돌라", full):
        return "hanging_scaffold"
    if re.search(r"이동식\s*비계|말비계", full):
        return "mobile_scaffold"
    if re.search(r"시스템\s*비계|강관\s*비계|외부\s*비계|비계", full):
        return "system_scaffold"
    if re.search(r"사다리(?!차)", full):
        return "ladder"
    if re.search(r"굴착기|굴삭기|백호우|백호(?!우)", full):
        return "excavator"
    if re.search(r"항타기|불도저|로더|펌프카|천공기|진동롤러", full):
        return "construction_machinery"
    if re.search(r"경운기", full):
        return "forestry_agri"
    if re.search(r"화물차|트럭|트레일러|덤프|카고|적재함", full) or (
        re.search(r"운반차", full) and not re.search(r"크레인|호이스트", full)
    ):
        return "cargo_vehicle"
    if re.search(r"지붕|채광창|슬레이트|선라이트", full):
        return "roof_skylight"
    if re.search(r"철골|H형강|H빔|데크플레이트", full, re.I):
        return "steel_structure"
    if re.search(r"전주|전신주|철주|철탑|통신주", full) and re.search(r"떨어짐|추락|깔림|뒤집힘", hz):
        return "steel_structure" if industry == "건설현장" else "edge_opening"
    if re.search(r"컨베이어|터닝\s*롤러|송급장치|이송설비|푸셔|램\s*피더|스토커|스크레퍼|체인\s*스프라켓|동력\s*개폐기", full) and (
        hz not in ("떨어짐", "추락")
    ):
        return "conveyor_rotary"
    if re.search(r"회전체|회전날|임펠러|로터|감속기|선반(?!\s*상단)|밀링|연삭|혼합기|교반기|둥근톱|로봇", full):
        return "mixer_machine_tool"
    if re.search(r"프레스|사출기|절곡기|전단기", full):
        return "press_forming"
    if re.search(r"붕괴|무너짐|깔림|뒤집힘", hz) and re.search(r"흙막이|굴착\s*사면|토사|관로", full):
        return "excavation_shoring"
    if re.search(r"떨어짐|추락", hz) and re.search(
        r"단부|개구부|피트|발판|가설통로|옥상|천장|전신주|전주|정화조|맨홀|저수조|저장탱크|전기로|닥트|덕트|물탱크|철주|철탑|통신주", full
    ):
        return "edge_opening"
    if re.search(r"거푸집|동바리|알폼|갱폼|철근", full):
        return "formwork_shoring"
    return ""


def resolve_equip_group(industry, work_type, equipment, title, overview, hazard_type, high_risk_work="", process=""):
    eq = (equipment or "").strip()
    ti = (title or "").strip()
    ov = (overview or "").strip()
    hz = (hazard_type or "").strip()
    wt = (work_type or "").strip()
    hw = (high_risk_work or "").strip()
    pr = (process or "").strip()
    eq_ti = f"{eq} {ti} {hw}".strip()
    full = f"{eq} {ti} {ov} {hw} {pr}".strip()

    # Priority 0-API: Honor explicit KOSHA API `equipment` (`orgtNm`) field BEFORE secondary process/overview
    # heuristics (prevents work-process terms like '거푸집·철근' or nearby '천장크레인' from hijacking
    # explicit API machinery such as 고소작업대, 지게차, 이동식크레인, 사다리, 이동식비계, 일반작업용리프트).
    _is_lethal_hz_override = bool(re.search(r"감전|누전|화재|폭발|질식|산소\s*결핍", hz))
    if eq and not _is_lethal_hz_override:
        if re.search(r"이륜차|이륜자동차|오토바이|전동\s*킥보드", eq) and not re.search(r"화물차|트럭|버스|굴착기|지게차", eq):
            return "motorcycle_delivery"
        if _RE_AERIAL_TRUCK.search(eq):
            return "awp"
        if re.search(r"엘리베이터\s*피트|승강기\s*피트", eq):
            return "edge_opening"
        if _RE_ELEVATOR_LIFT.search(eq) and not re.search(r"고소작업대|차량\s*리프트|자동차\s*리프트", eq):
            return "elevator_lift"
        if _RE_HANGING_SCAFF.search(eq):
            return "hanging_scaffold"
        if _RE_MOBILE_SCAFF.search(eq):
            return "mobile_scaffold"
        if _RE_SYSTEM_SCAFF.search(eq):
            return "system_scaffold"
        if _RE_LADDER.search(eq) and not re.search(r"고소작업대|사다리차", eq):
            return "ladder"
        if re.search(r"지게차|오더피커|리치스태커", eq) and not re.search(r"크레인|화물차", eq):
            return "forklift"
        if re.search(r"굴착기|굴삭기|백호우", eq):
            return "excavator"
        if _RE_OVERHEAD_HOIST.search(eq) and not re.search(r"호이스트\s*카", eq):
            return "overhead_hoist"
        if re.search(r"타워\s*크레인|이동식\s*크레인|카고\s*크레인", eq):
            return "crane_rigging"
        if re.search(r"컨베이어", eq) and not re.search(r"떨어짐|추락", hz):
            return "conveyor_rotary"
        if re.search(r"프레스|사출\s*성형기|사출기|전단기|절곡기|다이캐스팅", eq) and "중량물(" not in eq:
            return "press_forming"

    # Pre-guard: true motorcycle vs truck/bus disambiguation
    if re.search(r"이륜차|이륜자동차|오토바이|전동\s*킥보드|배달\s*라이더|배달원", eq_ti) and not re.search(
        r"화물차|트럭|버스|트레일러|덤프|굴착기|지게차", eq
    ):
        return "motorcycle_delivery"

    # Pre-guard: overhead crane/hoist vs tower/mobile crane
    if _RE_OVERHEAD_HOIST.search(eq_ti) or (
        industry == "제조업" and re.search(r"천장\s*크레인|천정\s*크레인|호이스트|갠트리|지브\s*크레인", full)
    ):
        return "overhead_hoist"

    # Pre-guard: hanging scaffold & aerial work platform before generic scaffold/ladder
    if _RE_HANGING_SCAFF.search(eq_ti) or (
        _RE_HANGING_SCAFF.search(ov) and re.search(r"외벽|도장|청소|실리콘|로프|비계", full)
    ):
        return "hanging_scaffold"
    if _RE_AERIAL_TRUCK.search(eq_ti):
        return "awp"

    # Pre-guard: elevator / lift in title/overview before formwork
    if _RE_ELEVATOR_LIFT.search(eq_ti) and not re.search(r"고소작업대|차량\s*리프트|자동차\s*리프트", eq_ti):
        return "elevator_lift"

    # Pre-guard: formwork / gangform before generic fall or crane
    if _RE_FORMWORK.search(eq_ti) and not re.search(r"타워\s*크레인.*붕괴|크레인.*전도|줄걸이.*파단", full):
        return "formwork_shoring"

    # Pre-guard: explicit excavator in equipment ALWAYS beats secondary forestry/logging text
    if re.search(r"굴착기|굴삭기|백호우", eq):
        return "excavator"

    # Pre-guard: aggregate/earth collapse burial -> excavation_shoring (not confined_space)
    if re.search(r"골재\s*붕괴|토사\s*절취|토사\s*붕괴|낙석(?!\s*제외)", f"{eq} {ti}"):
        return "excavation_shoring"

    # Pre-guard: backing vehicle collision during tunnel/road maintenance -> cargo_vehicle
    if re.search(r"후진하는\s*차량|후진\s*차량", f"{eq} {ti}"):
        return "cargo_vehicle"

    # Pre-guard: woodworking factory circular saw (둥근톱/목재가공기계) -> mixer_machine_tool, NOT forestry_agri
    if re.search(r"목재\s*가공용?\s*기계|둥근톱|합판\s*재단|목재\s*포장\s*공장", full) and not re.search(r"벌목|벌도목|임업|벌채", full):
        return "mixer_machine_tool"

    # Pre-guard: carried/lifted load disambiguation (중량물(절곡기 측판), 운반물(H빔), 폐전신주 적재함)
    if re.search(r"운반물\(|화물운반트럭|적재함.*파손|결박용\s*레버", full) and re.search(r"화물|트럭|적재함|하차|상차|운반", full) and not re.search(r"크레인|호이스트", eq_ti):
        return "cargo_vehicle"
    if re.search(r"중량물\((?:절곡기|프레스|기계)", eq) and re.search(r"크레인|인양|줄걸이|설치\s*작업", full):
        return "crane_rigging"

    # Pre-guard: air compressor / PBD drill / asphalt paver in construction -> construction_machinery, NOT waste_crusher
    # Pre-guard: road milling machine (노면파쇄기) -> construction_machinery, NOT waste_crusher
    if re.search(r"노면\s*파쇄기|아스팔트\s*절삭기", full):
        return "construction_machinery"
    # Pre-guard: industrial engine-block washer mentioning (농기계 등) -> mixer_machine_tool, NOT forestry_agri
    if re.search(r"세척기|에어\s*실린더|실린더\s*블럭|조크러셔", full) and not re.search(r"벌목|벌도목|트랙터\s*운전|경운기", full):
        return "mixer_machine_tool"

    if re.search(r"공기\s*압축기|에어\s*콤프레셔|천공기|PBD|아스콘\s*절삭|폐아스콘", full):
        if re.search(r"덤프|트럭|후진", full) and re.search(r"트럭|덤프", eq_ti):
            return "cargo_vehicle"
        if not re.search(r"폐기물\s*선별|재활용\s*파쇄|진개차", full):
            return "construction_machinery"

    # Pre-guard: forestry/logging & waste crusher & elevator/parking lift
    if re.search(r"벌목|벌도목|조재|예초기|수목\s*굴취|조경수|체인톱|기계톱|트랙터|경운기|콤바인|임업", eq_ti) or (
        re.search(r"나무\(벌도목\)|벌도목|벌목\s*작업", eq_ti)
    ):
        return "forestry_agri"
    if re.search(r"파쇄기|분쇄기|선별기|압축진개|진개차|폐기물\s*수거|재활용\s*압축|(?:폐기물|재활용|고철)\s*압축기", eq_ti) and not (
        industry == "건설현장" and re.search(r"조적\s*벽체|벽체|바닥\s*붕괴|라바콘|도로\s*보수|트럭류", full)
    ):
        return "waste_crusher"
    if _RE_ELEVATOR_LIFT.search(eq_ti):
        return "elevator_lift"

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

    # Priority 0f: Septic tank / manhole / diving asphyxiation
    if (
        re.search(r"정화조|집수정|오폐수\s*탱크|분뇨\s*저장조", eq_ti)
        and (
            re.search(r"질식|중독|산소\s*결핍|산소\s*부족|황화수소|가스|쓰러", full)
            or hz in ("질식·중독", "화재·폭발", "익사", "이상온도·온열질환")
        )
    ) or (
        re.search(r"정화조|집수정|맨홀", full) and re.search(r"황화수소|질식|중독|산소\s*결핍|산소\s*부족", full)
    ):
        return "confined_space"
    if re.search(r"스쿠버|잠수\s*작업|수중\s*작업|잠수부", full):
        return "confined_space"

    # Priority 0g: Steel structure vs Edge / opening fall
    if re.search(r"떨어짐|추락", hz):
        if _RE_STEEL_STRUCT.search(eq_ti):
            return "steel_structure"
        if re.search(r"단부|개구부|피트|엘리베이터\s*피트", eq_ti):
            return "edge_opening"

    # Priority 1: Direct Equipment / Title matching (ADM-OBJ-01 + CE-3 negation/prevention safe)
    has_elec_mechanism = _adm_obj_domain_allowed("electrical", hz, full)
    has_conf_mechanism = bool(
        hz in ("질식·중독", "익사", "이상온도·온열질환")
        or _RE_CONF_MECH.search(f"{hz} {full}")
        or _RE_CONF_COLLAPSE_MECH.search(full)
    )
    has_hotwork_mechanism = _adm_obj_domain_allowed("hot_work_fire", hz, full)

    if (
        has_elec_mechanism
        or re.search(r"배전반|분전반|배전실|변압기|전로|활선|충전부|고압선|전기(?!로|톱|자전거|차)", eq_ti)
        or (
            re.search(r"전신주|전주", eq_ti)
            and re.search(r"감전|누전|활선|충전부|고압|특고압|변압기|전선", full)
        )
    ):
        if has_elec_mechanism:
            return "electrical"
        phys_eq = _resolve_physical_cause_equipment(industry, full, eq_ti, hz)
        return phys_eq or ("edge_opening" if hz == "떨어짐" else "general_facility")

    if not re.search(r"떨어짐|추락", hz) and (
        has_conf_mechanism
        or (
            re.search(r"밀폐공간|저장탱크|맨홀|정화조|집수정|오폐수|양생", eq_ti)
            and not re.search(r"굴착기|굴삭기|백호우|토사|흙막이|크레인|지게차", eq_ti)
        )
    ):
        if has_conf_mechanism or re.search(r"화재|폭발", hz):
            return "confined_space"
        phys_eq = _resolve_physical_cause_equipment(industry, full, eq_ti, hz)
        return phys_eq or ("edge_opening" if hz == "떨어짐" else "general_facility")
    if re.search(r"지게차|오더피커|리치스태커", eq_ti):
        return "forklift"
    if re.search(r"크레인|슬링|와이어로프|섬유로프|줄걸이|인양|달기구|타워크레인", eq_ti):
        return "crane_rigging"
    if re.search(r"굴착기|굴삭기|백호우|크램쉘", eq_ti):
        return "excavator"
    if re.search(r"항타기|불도저|스키드로더|로더|그레이더|콘크리트\s*펌프카|펌프카|천공기|아스팔트\s*피니셔|건설기계", eq_ti):
        return "construction_machinery"
    if re.search(r"화물차|트럭|트레일러|덤프트럭|카고트럭|윙바디|탱크로리|믹서트럭|레미콘|승합차|버스|승용차|택배", eq_ti):
        return "cargo_vehicle"
    if re.search(r"프레스|사출성형기|사출기|전단기|절곡기|성형기|금형|다이캐스팅", eq_ti):
        return "press_forming"
    if re.search(r"압축진개|파쇄기|분쇄기|선별기|진개차|(?:폐기물|재활용|쓰레기)\s*(?:압축|파쇄|수거|선별)", eq_ti) or (
        industry == "서비스업" and re.search(r"폐기물|재활용|쓰레기", eq_ti) and re.search(r"파쇄|압축|선별|수거|진개차|투하", full)
    ):
        return "waste_crusher"
    if re.search(r"컨베이어|이송장치|이송\s*벨트", eq_ti):
        return "conveyor_rotary"
    if re.search(r"배합기|혼합기|교반기|선반|밀링|연삭기|압연|롤러기|회전체|산업용\s*로봇|로봇|절단기(?!구)|보링|와인더|둥근톱", eq_ti):
        return "mixer_machine_tool"
    if re.search(r"반응조\s*내부|스케일\s*제거|가스\s*배출용\s*배관", full) and not re.search(r"굴착|토사|흙막이", full):
        if has_conf_mechanism or re.search(r"화재|폭발", hz):
            return "confined_space"
        phys_eq = _resolve_physical_cause_equipment(industry, full, eq_ti, hz)
        if phys_eq:
            return phys_eq
    if re.search(r"굴착\s*사면|가시설|흙막이|석축|옹벽|터파기|토사", eq_ti) and not re.search(r"벌도목|나무|차량\s*적재함|반응조", full):
        return "excavation_shoring"
    if re.search(r"벌목|벌도목|임업|수목\s*굴취|전정|조경수|조경\s*작업|예초기|체인톱|기계톱|트랙터|경운기|콤바인|축사|농기계", full) and not (
        industry == "제조업" and re.search(r"목재\s*공장|목재\s*가공|목재\s*포장|제재소|합판|원목\s*야적", full)
    ):
        return "forestry_agri"
    if _RE_KITCHEN_CONTEXT.search(full) and industry != "건설현장" and not re.search(r"식사\s*및\s*음주|흙막이|물웅덩이", full):
        return "kitchen_food"
    if _RE_FIRE_HOTWORK.search(eq_ti):
        if has_hotwork_mechanism:
            return "hot_work_fire"
        phys_eq = _resolve_physical_cause_equipment(industry, full, eq_ti, hz)
        return phys_eq or ("edge_opening" if hz == "떨어짐" else "general_facility")
    if _RE_ELEVATOR_LIFT.search(ov) and not re.search(r"지게차|크레인|고소작업대", full):
        return "elevator_lift"
    if _RE_STEEL_STRUCT.search(full) and industry == "건설현장":
        return "steel_structure"
    if _RE_FORMWORK.search(ov) and wt in ("굴착·가시설 토목 작업", "거푸집·동바리·철근 콘크리트 작업", "굴착·흙막이·토공 장비 작업"):
        return "formwork_shoring"
    if re.search(r"온열질환|열사병|일사병|열탈진|폭염", full) and not re.search(r"지붕|비계|사다리|철골|개구부|단부", eq_ti):
        return "general_facility"
    if re.search(r"단부|개구부|작업발판|비계", full):
        return "edge_opening"

    # Priority 1.5: Official KOSHA 730-item industry_machinery master fallback (with ADM-OBJ-01 guard)
    ref_eq = _map_official_machinery_to_equip_group(eq, full, industry)
    if ref_eq:
        if ref_eq == "electrical" and not has_elec_mechanism:
            phys_eq = _resolve_physical_cause_equipment(industry, full, eq_ti, hz)
            return phys_eq or ("edge_opening" if hz == "떨어짐" else "general_facility")
        if ref_eq == "confined_space" and not has_conf_mechanism and not re.search(r"화재|폭발", hz):
            phys_eq = _resolve_physical_cause_equipment(industry, full, eq_ti, hz)
            return phys_eq or ("edge_opening" if hz == "떨어짐" else "general_facility")
        if ref_eq == "hot_work_fire" and not has_hotwork_mechanism:
            phys_eq = _resolve_physical_cause_equipment(industry, full, eq_ti, hz)
            return phys_eq or ("edge_opening" if hz == "떨어짐" else "general_facility")
        return ref_eq

    # Priority 2: Work-type fallback
    wt_fallback = {
        "시스템·강관·외부 비계 작업": "system_scaffold",
        "달비계·곤돌라 외벽 작업": "hanging_scaffold",
        "이동식 비계·사다리 작업": "mobile_scaffold",
        "지붕·채광창·외부마감 작업": "roof_skylight",
        "철골·고소 구조물 작업": "steel_structure" if _RE_STEEL_STRUCT.search(full) else "edge_opening",
        "철골·지붕 고소 작업": "steel_structure" if _RE_STEEL_STRUCT.search(full) else "edge_opening",
        "거푸집·동바리·철근 콘크리트 작업": "formwork_shoring",
        "굴착·흙막이·토공 장비 작업": "excavation_shoring",
        "굴착·가시설 토목 작업": "formwork_shoring" if _RE_FORMWORK.search(full) else "excavation_shoring",
        "철거·해체 작업": "edge_opening",
        "타워크레인·이동식크레인 양중 작업": "crane_rigging",
        "타워크레인·양중 작업": "overhead_hoist" if _RE_OVERHEAD_HOIST.search(full) else "crane_rigging",
        "전기·기계설비·배관 작업": "electrical",
        "밀폐공간·양생·방수 작업": "confined_space",
        "밀폐공간·양생 작업": "confined_space",
        "컨베이어·회전체 점검/청소": "conveyor_rotary" if "컨베이어" in full else "mixer_machine_tool",
        "프레스·절곡·전단기 작업": "press_forming",
        "지게차·물류 하역 작업": "forklift",
        "천장크레인·호이스트 양중 작업": "overhead_hoist",
        "고소작업대·설비 보수": "awp",
        "화기·용접·가열설비 작업": "hot_work_fire",
        "화학물질·밀폐탱크 작업": "hot_work_fire" if re.search(r"화재|폭발", hz) else "confined_space",
        "물류창고 상하차·지게차 작업": "forklift",
        "화물차·운수·항만 하역 작업": "cargo_vehicle",
        "임업·벌목·조경·농축산 작업": "forestry_agri",
        "차량·기계 정비·주차·승강기 작업": "vehicle_hydraulic_repair",
        "폐기물 파쇄·압축기 작업": "waste_crusher",
        "주방·조리실 화상/절단 작업": "kitchen_food",
        "배달·이륜차 운행 작업": "motorcycle_delivery" if _RE_MOTORCYCLE.search(full) else "cargo_vehicle",
        "차량·기계 정비·유압 작업": "vehicle_hydraulic_repair",
        "화물차·트레일러·운반차량 작업": "cargo_vehicle",
    }
    res = wt_fallback.get(wt, "general_facility")
    # ADM-OBJ-01 guard on work_type fallback as well
    if res == "electrical" and not has_elec_mechanism:
        phys_eq = _resolve_physical_cause_equipment(industry, full, eq_ti, hz)
        return phys_eq or ("edge_opening" if hz == "떨어짐" else "general_facility")
    if res == "confined_space" and not has_conf_mechanism and not re.search(r"화재|폭발", hz):
        phys_eq = _resolve_physical_cause_equipment(industry, full, eq_ti, hz)
        return phys_eq or ("edge_opening" if hz == "떨어짐" else "general_facility")
    if res == "hot_work_fire" and not has_hotwork_mechanism:
        phys_eq = _resolve_physical_cause_equipment(industry, full, eq_ti, hz)
        return phys_eq or ("edge_opening" if hz == "떨어짐" else "general_facility")
    if res == "motorcycle_delivery" and not re.search(r"이륜차|이륜자동차|오토바이|배달|라이더|퀵서비스|스쿠터", full):
        return "cargo_vehicle"
    return res


def resolve_risk_factor(hazard_type, eq_grp, title, overview, hazard_factor="", equipment=""):
    hz = (hazard_type or "").strip()
    eq = (equipment or "").strip()
    ti = (title or "").strip()
    full = f"{eq} {ti} {hazard_factor or ''} {overview or ''}"

    if re.search(r"감전", hz) or (re.search(r"화재|폭발", hz) and eq_grp == "electrical"):
        return "RF_ELECTRIC_ARC_SHOCK"
    if re.search(r"화재|폭발", hz):
        return "RF_FIRE_EXPLOSION_VAPOR"
    if re.search(r"질식|중독", hz) or (
        eq_grp == "confined_space"
        and not re.search(r"떨어짐|추락", hz)
        and re.search(r"질식|산소|가스|중독|갈탄|황화수소|일산화탄소", full)
    ):
        return "RF_CONFINED_GAS_ASPHYX"
    if re.search(r"익사", hz):
        return "RF_DROWNING_OTHER"

    if re.search(r"화상|화학물질\s*접촉|이상온도", hz):
        if not re.search(r"화재|폭발", hz):
            return "RF_THERMAL_CHEM_BURN"
    if not re.search(r"떨어짐|추락|끼임|깔림|맞음|부딪힘|붕괴", hz) and re.search(
        r"고온\s*응축수|열탕|화상|산성|염산|황산|화학물질\s*누출|고온\s*유체|스팀|증기\s*화상", full
    ):
        return "RF_THERMAL_CHEM_BURN"
    if re.search(r"열탕조|용융|고온\s*액체|화학\s*용액조", full) and re.search(r"빠져|빠짐|화상", full):
        return "RF_THERMAL_CHEM_BURN"

    # Slip / Trip / Stair Fall (eliminates RF_SLIP_TRIP_FALL blindspot)
    if re.search(r"넘어짐|미끄러짐", hz):
        return "RF_SLIP_TRIP_FALL"
    if re.search(r"떨어짐|추락|기타|부딪힘", hz) and (
        (
            re.search(r"계단|경사로|바닥|통로|보행", full)
            and re.search(r"미끄러|헛디|넘어져|넘어짐|굴러|전도|발을\s*헛", full)
            and not re.search(r"지붕|채광창|슬레이트|비계|사다리|고소작업대|철골|크레인|개구부|단부|옥상|난간\s*밖", full)
        )
        or (
            eq_grp == "general_facility"
            and re.search(r"미끄러져\s*넘어|넘어지면서\s*머리|바닥에\s*넘어|계단에서\s*(?:미끄러|굴러|넘어)", full)
        )
    ):
        return "RF_SLIP_TRIP_FALL"

    if re.search(r"떨어짐|추락", hz):
        if eq_grp == "roof_skylight" or re.search(r"채광창|선라이트|슬레이트|지붕", f"{eq} {ti}"):
            return "RF_FALL_ROOF_SKYLIGHT"
        if eq_grp in ("system_scaffold", "hanging_scaffold", "mobile_scaffold"):
            return "RF_FALL_SCAFFOLD"
        if eq_grp in ("ladder", "awp"):
            return "RF_FALL_LADDER_AWP"
        if eq_grp == "steel_structure" or re.search(r"철골|트러스|H빔|H형강|데크플레이트|기둥\s*상부", f"{eq} {ti}"):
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
        if eq_grp in ("crane_rigging", "overhead_hoist", "elevator_lift") or re.search(r"인양|줄걸이|슬링|와이어로프|섬유로프|크레인|호이스트", f"{eq} {ti}"):
            return "RF_STRUCK_RIGGING_DROP"
        if eq_grp in ("forklift", "cargo_vehicle", "motorcycle_delivery", "excavator", "construction_machinery"):
            return "RF_STRUCK_VEHICLE_BLIND"
        return "RF_STRUCK_OBJECT_COLLAPSE"

    if re.search(r"미끄러|넘어짐|넘어져|전도|계단", full) and not re.search(r"익사|온열|열사병|폭염", full):
        return "RF_SLIP_TRIP_FALL"

    return "RF_DROWNING_OTHER"


def resolve_work_type_granular(ind, eq_grp, rf_cat, rec):
    """
    Assigns one of the 26 industry-isolated granular work types
    (건설 11 초세분화 · 제조 7 · 서비스 8).
    """
    eq = rec.get("equipment", "")
    ti = rec.get("title", "")
    ov = rec.get("overview_raw", "")
    hw = rec.get("high_risk_work", "")
    pr = rec.get("process", "")
    hz = (rec.get("hazard_type") or "").strip()
    full = f"{eq} {ti} {ov} {hw} {pr}"
    head = f"{eq} {ti} {hw} {pr}"

    if ind == "건설현장":
        if eq_grp == "hanging_scaffold" or re.search(r"달비계|달대비계|곤돌라|외벽\s*로프", head):
            return "달비계·곤돌라 외벽 작업"
        if eq_grp == "system_scaffold":
            return "시스템·강관·외부 비계 작업"
        if eq_grp in ("mobile_scaffold", "ladder"):
            return "이동식 비계·사다리 작업"
        if eq_grp == "excavator":
            if re.search(r"철거|해체", f"{ti} {ov}") and not re.search(r"터널|굴착|토사|관로|사면|석축|옹벽", f"{ti} {ov}"):
                return "철거·해체 작업"
            return "굴착·흙막이·토공 장비 작업"
        if eq_grp == "electrical" or rf_cat == "RF_ELECTRIC_ARC_SHOCK":
            return "전기·기계설비·배관 작업"
        if eq_grp == "forestry_agri":
            return "굴착·흙막이·토공 장비 작업"
        if re.search(r"철거|해체|발파|석면\s*해체", head) and eq_grp not in ("crane_rigging", "excavator", "confined_space"):
            return "철거·해체 작업"
        if eq_grp == "roof_skylight" or re.search(r"지붕|채광창|선라이트|슬레이트|판넬|샌드위치\s*패널|외부마감|창호|커튼월|유리\s*시공", head):
            return "지붕·채광창·외부마감 작업"
        if eq_grp == "formwork_shoring" or re.search(r"거푸집|동바리|알폼|갱폼|철근|콘크리트\s*타설|슬래브\s*타설|철근콘크리트", head):
            return "거푸집·동바리·철근 콘크리트 작업"
        if eq_grp in ("construction_machinery", "excavation_shoring") or re.search(r"굴착|흙막이|터파기|관로|도로\s*포장|교량|터널|항타|토공사", head):
            return "굴착·흙막이·토공 장비 작업"
        if eq_grp in ("crane_rigging", "overhead_hoist", "forklift", "cargo_vehicle") or (
            eq_grp != "awp" and re.search(r"타워\s*크레인|이동식\s*크레인|카고\s*크레인|양중|줄걸이|인양|자재\s*하역", head)
        ):
            return "타워크레인·이동식크레인 양중 작업"
        if eq_grp == "confined_space" or rf_cat == "RF_CONFINED_GAS_ASPHYX" or re.search(r"밀폐|양생|갈탄|맨홀|정화조|방수\s*작업|방수면|실내\s*도장|우레탄\s*방수", head):
            return "밀폐공간·양생·방수 작업"
        if eq_grp in ("elevator_lift", "hot_work_fire", "conveyor_rotary", "mixer_machine_tool") or rf_cat == "RF_FIRE_EXPLOSION_VAPOR" or re.search(r"전기\s*설비|배전|분전반|기계\s*설비|배관|덕트|소방\s*설비|승강기\s*설치|용접|화기|컨베이어", head):
            return "전기·기계설비·배관 작업"
        if eq_grp == "edge_opening" and re.search(r"도장|미장|견출|조적|타일|석재|창호|유리|수장|석고보드|내장|인테리어", full) and not re.search(r"철골|H형강|H빔|트러스|데크플레이트", full):
            return "지붕·채광창·외부마감 작업"
        if eq_grp == "edge_opening" and re.search(r"방수\s*작업|방수면|우레탄\s*방수|보호몰탈", full) and not re.search(r"철골|H형강|H빔", full):
            return "밀폐공간·양생·방수 작업"
        if eq_grp in ("steel_structure", "edge_opening", "awp"):
            return "철골·고소 구조물 작업"
        if re.search(r"철거|해체", full):
            return "철거·해체 작업"
        if re.search(r"도장|방수|미장|조적|타일|석재|내장|인테리어", full):
            return "지붕·채광창·외부마감 작업"
        return "철골·고소 구조물 작업"

    if ind == "제조업":
        if eq_grp in ("overhead_hoist", "crane_rigging") or re.search(r"천장\s*크레인|천정\s*크레인|호이스트|갠트리|지브\s*크레인|크레인|인양|줄걸이", head):
            return "천장크레인·호이스트 양중 작업"
        if eq_grp == "press_forming":
            return "프레스·절곡·전단기 작업"
        if eq_grp in ("conveyor_rotary", "mixer_machine_tool", "waste_crusher"):
            return "컨베이어·회전체 점검/청소"
        if eq_grp in ("forklift", "cargo_vehicle", "excavator", "construction_machinery") and rf_cat not in ("RF_FIRE_EXPLOSION_VAPOR", "RF_CONFINED_GAS_ASPHYX", "RF_THERMAL_CHEM_BURN"):
            return "지게차·물류 하역 작업"
        has_mfg_fire_mech = _adm_obj_domain_allowed("hot_work_fire", hz, full)
        if eq_grp == "hot_work_fire" or rf_cat == "RF_FIRE_EXPLOSION_VAPOR" or (
            has_mfg_fire_mech and re.search(r"용접|용단|가열로|용광로|분진\s*폭발|화재|폭발|화기", head)
        ):
            return "화기·용접·가열설비 작업"
        if eq_grp == "confined_space" or rf_cat in ("RF_CONFINED_GAS_ASPHYX", "RF_THERMAL_CHEM_BURN") or re.search(r"화학|유해물질|밀폐|탱크|반응기|질식|중독|산성|유기용제", head):
            return "화학물질·밀폐탱크 작업"
        if re.search(r"지게차|상하차|하역|물류|화물차|트레일러|적재", head):
            return "지게차·물류 하역 작업"
        if eq_grp in ("awp", "ladder", "roof_skylight", "system_scaffold", "mobile_scaffold", "hanging_scaffold", "edge_opening", "steel_structure", "electrical", "elevator_lift", "vehicle_hydraulic_repair"):
            return "고소작업대·설비 보수"
        if re.search(r"비정형|정비|수리|보수|점검|교체", full):
            return "고소작업대·설비 보수"
        return "컨베이어·회전체 점검/청소"

    if eq_grp == "forestry_agri" or re.search(r"벌목|벌도목|조재|임업|원목|예초기|수목|조경|가지치기|농업|축산|트랙터|경운기|어선|양식장", head):
        return "임업·벌목·조경·농축산 작업"
    if eq_grp == "motorcycle_delivery":
        return "배달·이륜차 운행 작업"
    if eq_grp == "waste_crusher" or re.search(r"폐기물|재활용|파쇄기|압축기|선별기|진개차|환경미화|쓰레기", head):
        return "폐기물 파쇄·압축기 작업"
    if eq_grp == "kitchen_food":
        return "주방·조리실 화상/절단 작업"
    if eq_grp in ("vehicle_hydraulic_repair", "elevator_lift") or re.search(r"정비소|카센터|공업사|기계식\s*주차|주차설비|승강기|엘리베이터|자동차\s*리프트", head):
        return "차량·기계 정비·주차·승강기 작업"
    if eq_grp == "forklift" or re.search(r"물류\s*창고|물류\s*센터|지게차|도크|파렛트|팔레트", head):
        return "물류창고 상하차·지게차 작업"
    if eq_grp in ("cargo_vehicle", "crane_rigging", "overhead_hoist", "excavator", "construction_machinery") or re.search(r"화물차|트럭|트레일러|덤프|버스|승합차|항만|부두|운수|상하차|택배|선박", head):
        return "화물차·운수·항만 하역 작업"
    return "건물 시설관리·조명 교체"


def resolve_sub_process(rec, eq_grp, rf_cat):
    """
    Returns unified canonical `sub_process` (~65 labels across SIF, FATALITY, CASE)
    while preserving raw SIF 3-tier classification path (`p1, p2, p3`) intact.
    """
    lclsf, mclsf, sclsf = "", "", ""
    if rec.get("source_type") == "SIF":
        meta = rec.get("sif_meta") or {}
        lclsf = (meta.get("sifLclsfNm") or rec.get("p1") or "").strip()
        mclsf = (meta.get("sifMclsfNm") or rec.get("p2") or "").strip()
        sclsf = (meta.get("sifSclsfNm") or rec.get("p3") or "").strip()
        if not lclsf and rec.get("process") and ">" in rec["process"]:
            parts = [p.strip() for p in rec["process"].split(">")]
            lclsf = parts[0] if len(parts) > 0 else ""
            mclsf = parts[1] if len(parts) > 1 else ""
            sclsf = parts[2] if len(parts) > 2 else ""

    ind = rec.get("industry", "건설현장")
    wt = rec.get("work_type", "")
    eq = rec.get("equipment", "")
    ti = rec.get("title", "")
    ov = rec.get("overview_raw", "")
    hw = rec.get("high_risk_work", "")
    pr = rec.get("process", "")
    full = f"{eq} {ti} {ov} {hw} {pr}"

    if eq_grp == "hanging_scaffold":
        sp = "달비계·곤돌라 외벽 작업"
    elif eq_grp == "system_scaffold":
        sp = "시스템·강관 비계 조립·해체"
    elif eq_grp == "mobile_scaffold":
        sp = "이동식 비계·말비계 고소작업"
    elif eq_grp == "ladder":
        sp = "건물 조명·간판·사다리 보수" if (ind == "서비스업" and re.search(r"조명|전등|형광등|LED|간판|청소", full, re.I)) else "이동식·A형 사다리 작업"
    elif eq_grp == "awp":
        sp = "고소작업대·스카이차 고소작업"
    elif eq_grp == "roof_skylight":
        if re.search(r"태양광", full):
            sp = "지붕 태양광 설비 설치·보수"
        elif re.search(r"채광창|선라이트|슬레이트", full):
            sp = "지붕 채광창·슬레이트 보수·교체"
        else:
            sp = "지붕·외벽 판넬 마감 시공"
    elif eq_grp == "steel_structure":
        sp = "철골·H형강·데크플레이트 조립"
    elif eq_grp == "formwork_shoring":
        if re.search(r"갱폼|슬립폼|슬라이딩\s*폼|라이닝\s*거푸집", full):
            sp = "갱폼·슬립폼 인양·조립·해체"
        elif re.search(r"철근", f"{eq} {ti} {hw}"):
            sp = "철근 가공·배근 작업"
        elif re.search(r"타설|레미콘|펌프카", f"{eq} {ti} {hw}"):
            sp = "콘크리트 타설·양생 작업"
        else:
            sp = "거푸집·동바리 조립·해체"
    elif eq_grp == "excavation_shoring":
        if re.search(r"터널|발파|숏크리트|락볼트|교량|PSC|강교|케이슨", full):
            sp = "터널·발파·교량 특수토목 작업"
        elif re.search(r"맨홀|관로|관부설|상수도|하수도|우수관|오수관", full):
            sp = "맨홀·지하 관로 부설·정비"
        elif re.search(r"흙막이|지보공|가시설|토류판", full):
            sp = "흙막이 지보공 설치·해체"
        else:
            sp = "굴착사면·토사반출 토목 작업"
    elif eq_grp == "excavator":
        sp = "굴착기·토공 장비 작업"
    elif eq_grp == "construction_machinery":
        if re.search(r"롤러|로울러|아스콘|포장|피니셔", full):
            sp = "도로 포장·롤러 다짐 작업"
        elif re.search(r"항타|천공|파일", full):
            sp = "항타기·천공기 기초 작업"
        else:
            sp = "건설기계(로더·펌프카 등) 작업"
    elif eq_grp == "crane_rigging":
        sp = "타워크레인 양중·설치·해체" if re.search(r"타워\s*크레인", full) else "이동식·카고크레인 양중·줄걸이"
    elif eq_grp == "overhead_hoist":
        sp = "천장크레인·호이스트 인양·운반"
    elif eq_grp == "elevator_lift":
        if re.search(r"기계식\s*주차|주차설비|주차기", full):
            sp = "기계식 주차설비 점검·정비"
        elif re.search(r"건설용\s*리프트|호이스트카|자재\s*리프트", full):
            sp = "건설용·화물용 리프트 작업"
        else:
            sp = "승강기 설치·점검·보수"
    elif eq_grp == "forklift":
        sp = "지게차 상하차·운반 작업"
    elif eq_grp == "cargo_vehicle":
        if re.search(r"덤프|레미콘|믹서|탱크로리", full):
            sp = "덤프·특수화물차 운반·하역"
        elif re.search(r"버스|승합|승용|차량\s*운전|교통", full):
            sp = "사업용 차량 운행·통행 작업"
        else:
            sp = "화물차·트레일러 상하차·적재"
    elif eq_grp == "motorcycle_delivery":
        sp = "이륜차·오토바이 배달 운행"
    elif eq_grp == "vehicle_hydraulic_repair":
        sp = "차량·유압장비 하부 정비·수리"
    elif eq_grp == "press_forming":
        sp = "사출성형기·금형 교체·점검" if re.search(r"사출|성형기|금형", full) else "프레스·절곡·전단 가공 작업"
    elif eq_grp == "conveyor_rotary":
        sp = "컨베이어 이물질 제거·정비·청소" if re.search(r"청소|이물질|끼임\s*제거|보수|점검", full) else "컨베이어·이송설비 운전 작업"
    elif eq_grp == "mixer_machine_tool":
        if re.search(r"로봇|자동화", full):
            sp = "산업용 로봇·자동화설비 점검"
        elif re.search(r"둥근톱|목재\s*가공|합판|제재", full):
            sp = "목재가공·둥근톱·제재 가공"
        elif re.search(r"혼합기|배합기|교반기|분쇄기", full):
            sp = "혼합기·교반기 원료투입·청소"
        else:
            sp = "공작기계(선반·절단·연삭) 가공"
    elif eq_grp == "waste_crusher":
        sp = "폐기물 수거·진개차 상차 작업" if re.search(r"진개차|수거|환경미화|청소차", full) else "폐기물 파쇄·압축·선별 작업"
    elif eq_grp == "confined_space":
        if re.search(r"양생|갈탄|열풍기", full):
            sp = "콘크리트 양생·갈탄 질식위험 작업"
        elif re.search(r"정화조|맨홀|집수정|오폐수|하수", full):
            sp = "맨홀·정화조·오폐수 밀폐 작업"
        elif re.search(r"잠수|스쿠버|수중", full):
            sp = "수중·잠수 설비 점검 작업"
        else:
            sp = "저장탱크·배관 밀폐공간 작업"
    elif eq_grp == "hot_work_fire":
        if re.search(r"용접|용단|절단|그라인더|가스토치", full):
            sp = "용접·용단·화기 절단 작업"
        elif re.search(r"도장|페인트|신너|시너|방수|우레탄", full):
            sp = "도장·방수 유기용제 화재위험 작업"
        else:
            sp = "가열설비·인화성물질 화재·폭발 작업"
    elif eq_grp == "electrical":
        sp = "고압선·전주·배전선로 활선 작업" if re.search(r"전신주|전주|송전|활선|특고압|고압선", full) else "배전반·분전반·전기설비 점검·배선"
    elif eq_grp == "forestry_agri":
        if re.search(r"벌목|벌도목|조재|임업|원목|간벌", full):
            sp = "벌목·조재·임업 수목 작업"
        elif re.search(r"조경|가지치기|전정|예초기|수목\s*굴취", full):
            sp = "조경·수목 전정·예초 작업"
        else:
            sp = "농업·축산 기계·시설 작업"
    elif eq_grp == "kitchen_food":
        sp = "주방 조리·식품가공 기구 작업"
    elif eq_grp == "edge_opening":
        if wt == "철거·해체 작업" or re.search(r"철거|해체", full):
            sp = "구조물 철거·해체 고소작업"
        elif re.search(r"방수|우레탄|보호몰탈", full):
            sp = "방수면처리·방수 시공"
        elif re.search(r"도장|페인트|면처리", full):
            sp = "도장 면처리·실내외 도장"
        elif re.search(r"창호|유리|커튼월|수장|석고보드|도배|인테리어", full):
            sp = "창호·유리·수장 마감 시공"
        elif re.search(r"조적|미장|견출|타일|석재|벽돌", full):
            sp = "조적·미장·견출·타일 시공"
        elif re.search(r"배관|덕트|기계설비|공조|소방", full):
            sp = "기계·배관·덕트 설비 설치"
        else:
            sp = "단부·개구부·작업발판 고소작업"
    elif rf_cat == "RF_SLIP_TRIP_FALL":
        sp = "계단·바닥 통행 미끄러짐·전도"
    elif re.search(r"온열|열사병|폭염|일사병|열탈진", full):
        sp = "옥외 폭염·온열질환 취약 작업"
    elif re.search(r"선박|어선|항만|부두|양식장|해상|잠수", full):
        sp = "선박·항만·수상 시설 작업"
    elif wt == "철거·해체 작업" or re.search(r"철거|해체", full):
        sp = "구조물 철거·해체 작업"
    elif re.search(r"도장|페인트|미장|방수|타일|조적|석재|창호", full):
        sp = "내·외부 마감(도장·미장·방수) 작업"
    elif re.search(r"기계설비|배관|덕트|공조|소방|냉난방", full):
        sp = "기계·배관·덕트 설비 설치"
    elif ind == "제조업":
        sp = "제조 설비 비정형 정비·점검" if re.search(r"정비|수리|점검|청소|교체", full) else "제조 공정 자재 취급·운반"
    elif ind == "서비스업":
        if re.search(r"청소|미화|경비|시설관리|건물관리", full):
            sp = "건물 시설관리·청소·유지보수"
        elif re.search(r"상하차|적재|운반|하역|창고", full):
            sp = "물류 자재 취급·인력 운반"
        else:
            sp = "서비스 시설 유지·현장 지원"
    else:
        sp = "건설 현장 자재 정리·부대 작업"

    return sp, lclsf, mclsf, sclsf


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
    Canonical Legal SSoT Key matching `public/data/refs_legal.json` keys 1:1.
    Safely routes optional split groups ONLY when the exact key exists in
    `_get_active_legal_groups()`; otherwise falls back to existing canonical groups.
    API-First Priority: Primary lethal hazards (electrocution, asphyxiation/toxic gas,
    fire/explosion) always take precedence over secondary process/equipment labels.
    """
    ind = rec.get("industry", "건설현장")
    wt = rec.get("work_type", "")
    hz = (rec.get("hazard_type") or "").strip()
    full = f"{rec.get('equipment', '')} {rec.get('title', '')} {rec.get('overview_raw', '')}"
    active_groups = _get_active_legal_groups()

    def _safe_group(preferred, fallback):
        if active_groups:
            if preferred in active_groups:
                return preferred
            if fallback in active_groups:
                return fallback
        return fallback

    def _ensure_active(candidate):
        if active_groups and candidate not in active_groups:
            if ind == "건설현장" and "철골·지붕 고소 작업" in active_groups:
                return "철골·지붕 고소 작업"
            if ind == "제조업" and "고소작업대·설비 보수" in active_groups:
                return "고소작업대·설비 보수"
            if "건물 시설관리·조명 교체" in active_groups:
                return "건물 시설관리·조명 교체"
            return next(iter(sorted(active_groups)))
        return candidate

    # Priority 0 (API Lethal Hazards): Electrocution > Asphyxiation > Fire/Explosion
    if rf_cat == "RF_ELECTRIC_ARC_SHOCK" or "감전" in hz:
        if ind == "서비스업" and re.search(r"조명|전등|형광등|시설관리|건물관리", full):
            return _ensure_active("건물 시설관리·조명 교체")
        return _ensure_active("전기·활선·설비 작업")
    if rf_cat == "RF_CONFINED_GAS_ASPHYX" or re.search(r"질식|산소\s*결핍", hz):
        return _ensure_active("화학물질·밀폐탱크 작업" if ind == "제조업" else "밀폐공간·양생 작업")
    if rf_cat == "RF_FIRE_EXPLOSION_VAPOR" or re.search(r"화재|폭발", hz):
        if eq_grp == "electrical":
            return _ensure_active("전기·활선·설비 작업")
        if eq_grp == "kitchen_food":
            return _ensure_active("주방·조리실 화상/절단 작업")
        return _ensure_active("화기·용접·폭발 작업")
    if eq_grp == "electrical":
        if ind == "서비스업" and re.search(r"조명|전등|형광등|시설관리|건물관리", full):
            return _ensure_active("건물 시설관리·조명 교체")
        return _ensure_active("전기·활선·설비 작업")

    # Priority 1: Explicit equipment-group legal mappings (prevents work_type fallback collisions)
    if eq_grp == "elevator_lift":
        return _ensure_active("승강기·리프트·주차설비 작업")
    if eq_grp == "forestry_agri":
        return _ensure_active("임업·벌목·조경 작업")
    if eq_grp == "overhead_hoist":
        return _ensure_active("천장크레인·호이스트 작업")
    if eq_grp == "formwork_shoring":
        return _ensure_active("거푸집·동바리·철근 작업")
    if eq_grp == "hot_work_fire":
        return _ensure_active("화기·용접·폭발 작업")
    if eq_grp in ("system_scaffold", "hanging_scaffold"):
        return _ensure_active("시스템·강관·외부 비계 작업")
    if eq_grp == "mobile_scaffold":
        return _ensure_active("이동식 비계·사다리 작업")
    if eq_grp == "ladder":
        if ind == "서비스업" and re.search(r"조명|전등|형광등|led|시설관리|건물관리", full, re.I):
            return _ensure_active("건물 시설관리·조명 교체")
        return _ensure_active("이동식 비계·사다리 작업")
    if eq_grp == "awp":
        return _ensure_active("고소작업대·설비 보수")
    if eq_grp == "roof_skylight":
        return _ensure_active(_safe_group("지붕·채광창·슬레이트 작업", "철골·지붕 고소 작업"))
    if eq_grp in ("steel_structure", "edge_opening"):
        if wt == "철거·해체 작업":
            return _ensure_active("철거·해체 작업")
        return _ensure_active("철골·지붕 고소 작업")
    if eq_grp == "vehicle_hydraulic_repair":
        return _ensure_active("차량·기계 정비·유압 작업")
    if eq_grp == "crane_rigging":
        return _ensure_active("타워크레인·양중 작업")
    if eq_grp == "forklift":
        return _ensure_active("물류창고 상하차·지게차 작업" if ind == "서비스업" else "지게차·물류 하역 작업")
    if eq_grp == "motorcycle_delivery":
        return _ensure_active("배달·이륜차 운행 작업")
    if eq_grp == "cargo_vehicle":
        return _ensure_active("화물차·트레일러·운반차량 작업")
    if eq_grp in ("excavator", "construction_machinery"):
        return _ensure_active(_safe_group("굴착기·건설기계 작업", "굴착·가시설 토목 작업"))
    if eq_grp == "excavation_shoring":
        return _ensure_active("굴착·가시설 토목 작업")
    if eq_grp == "press_forming":
        return _ensure_active("프레스·절곡·전단기 작업")
    if eq_grp == "waste_crusher":
        return _ensure_active("폐기물 파쇄·압축기 작업")
    if eq_grp == "mixer_machine_tool":
        return _ensure_active(_safe_group("공작기계·혼합기·절삭 가공 작업", "컨베이어·회전체 점검/청소"))
    if eq_grp == "conveyor_rotary":
        return _ensure_active("컨베이어·회전체 점검/청소")
    if eq_grp == "confined_space":
        return _ensure_active("화학물질·밀폐탱크 작업" if ind == "제조업" else "밀폐공간·양생 작업")
    if eq_grp == "kitchen_food":
        return _ensure_active("주방·조리실 화상/절단 작업")

    # Priority 2: Work-type routing (only reached when eq_grp is general_facility / unspecific)
    if wt == "임업·벌목·조경·농축산 작업":
        return _ensure_active("임업·벌목·조경 작업")
    if wt == "천장크레인·호이스트 양중 작업":
        return _ensure_active("천장크레인·호이스트 작업")
    if wt == "철거·해체 작업":
        return _ensure_active("철거·해체 작업")
    if wt == "거푸집·동바리·철근 콘크리트 작업":
        return _ensure_active("거푸집·동바리·철근 작업")
    if wt == "화기·용접·가열설비 작업" and _adm_obj_domain_allowed("hot_work_fire", hz, full):
        return _ensure_active("화기·용접·폭발 작업")

    # Clean fallback by industry
    if ind == "건설현장":
        return _ensure_active("철골·지붕 고소 작업")
    if ind == "제조업":
        return _ensure_active("고소작업대·설비 보수")
    return _ensure_active("건물 시설관리·조명 교체")


# ---------------------------------------------------------------------------
# 3. Clean Measure Sentence Normalization (Word-preserving spacing/bullet dedup)
# ---------------------------------------------------------------------------
@lru_cache(maxsize=16384)
def canonicalize_measure_text(text):
    s = str(text or "").strip()
    s = _RE_MEASURE_BULLET.sub("", s)
    s = _RE_MEASURE_SPACES.sub(" ", s).strip()
    # Unify trailing redundant period/spaces only when safe (keeps Korean wording 100% intact)
    s = _RE_MEASURE_TRAIL_DOT.sub("", s).strip()
    return s


# ---------------------------------------------------------------------------
# 4. High-Confidence Triple-Guard SIF -> FATALITY / CASE Official Measure Cross-Matcher
# ---------------------------------------------------------------------------
# Conflicting equipment keywords that must NOT appear in matched SIF measures
# unless the target record itself mentions that equipment.
_CONFLICT_EQUIP_TOKENS = [
    "굴착기", "굴삭기", "지게차", "타워크레인", "천장크레인", "이동식크레인", "크레인",
    "호이스트", "컨베이어", "프레스", "사출", "분쇄기", "파쇄기", "혼합기", "교반기",
    "시스템비계", "강관비계", "이동식비계", "달비계", "곤돌라", "사다리", "고소작업대",
    "채광창", "슬레이트", "지붕", "거푸집", "동바리", "흙막이", "항타기", "펌프카",
    "벌목", "벌도목", "예초기", "트랙터", "선박", "어선", "승강기", "엘리베이터",
    "이륜차", "오토바이", "믹서트럭", "덤프트럭", "트레일러", "롤러",
    "리프트", "운반구", "호이스트카", "카리프트", "기계식주차",
]

# Hyper-specific outlier phrases that should NOT leak from a niche SIF record into general cases
_OUTLIER_MEASURE_TOKENS = [
    "설계도서", "설계상", "국가설계기준", "고압산소", "충전량", "충전작업",
    "지중케이블", "폐박스", "상품박스", "사일로", "가설사무실", "양어장",
    "용광로", "전기로", "보일러", "도장실", "분체도장", "탱크로리", "유조선",
    "터널", "발파", "갱내", "채석", "선박블록", "도크", "철도", "선로",
    "크램쉘", "타설", "레미콘", "아스콘", "포장", "조경수", "양식장",
    "카운터지브", "텔레스코픽케이지", "턴테이블", "마스트", "카리프트", "차량용리프트",
    "갑문", "잭서포트", "조적구조물", "조적벽체", "벽체상부", "카운터웨이트", "메인지브",
]

_ACTIONABLE_MEASURE_RE = re.compile(
    r"설치|착용|차단|금지|확보|배치|점검|측정|환기|고정|체결|정지|잠금|유도|통제|격리|제거|비치|지지|부착"
)

_DOMAIN_EQUIP_TOKENS = [
    "비계", "사다리", "고소작업대", "고소작업차", "스카이차", "곤돌라", "달비계",
    "지붕", "채광창", "슬레이트", "패널", "철골", "개구부", "단부", "작업발판",
    "크레인", "타워크레인", "천장크레인", "천정크레인", "이동식크레인", "카고크레인",
    "호이스트", "윈치", "슬링", "와이어로프", "섬유로프", "인양",
    "지게차", "화물차", "트럭", "트레일러", "덤프", "적재함", "리프트", "유압", "이륜차", "오토바이",
    "굴착기", "굴삭기", "백호우", "로더", "롤러", "항타기", "펌프카", "흙막이", "거푸집", "동바리", "굴착", "토사",
    "프레스", "사출", "절곡", "전단", "컨베이어", "혼합기", "배합기", "교반기",
    "파쇄기", "분쇄기", "압축기", "진개차", "선반", "밀링", "연삭", "둥근톱", "로봇",
    "밀폐", "탱크", "맨홀", "정화조", "집수정", "양생", "갈탄", "배관", "플랜지",
    "용접", "용단", "가열로", "연료통", "드럼통", "유증기", "인화성", "신너", "가스", "화기", "폭발",
    "배전반", "분전반", "배전실", "제어판넬", "변압기", "전로", "전신주", "충전부", "활선",
    "벌목", "벌도목", "원목", "트랙터", "승강기", "엘리베이터", "주방", "조리", "선박",
]

_EQUIP_SYNONYM_CLUSTERS = [
    ("지게차", "카운터밸런스형지게차", "전동지게차", "입승식지게차", "오더피커", "리치스태커", "좌식지게차"),
    ("굴착기", "굴삭기", "백호우", "포크레인"),
    ("혼합기", "배합기", "교반기", "반죽기", "믹서"),
    ("천장크레인", "천정크레인", "호이스트", "갠트리크레인", "지브크레인"),
    ("이동식크레인", "카고크레인", "하이드로크레인", "크레인"),
    ("파쇄기", "분쇄기", "압축진개", "진개차", "폐기물압축기"),
    ("이륜차", "이륜자동차", "오토바이", "스쿠터", "전동킥보드"),
    ("고소작업대", "고소작업차", "스카이차", "시저형고소작업대", "굴절식고소작업대"),
    ("이동식사다리", "a형사다리", "일자형사다리", "사다리"),
    ("시스템비계", "강관비계", "외부비계", "쌍줄비계", "틀비계"),
    ("이동식비계", "말비계", "우마", "bt비계"),
    ("배전반", "분전반", "제어반", "제어판넬", "전기충전부", "전로", "배전실"),
    ("프레스", "사출성형기", "사출기", "절곡기", "전단기", "다이캐스팅"),
    ("화물차", "화물자동차", "카고트럭", "덤프트럭", "윙바디", "트레일러", "트럭"),
    ("승강기", "엘리베이터", "건설용리프트", "화물용리프트", "간이리프트", "일반작업용리프트"),
]

_HAZARD_COMPAT_GROUPS = (
    frozenset({"붕괴·무너짐", "붕괴·도괴"}),
    frozenset({"물체에 맞음", "찔림"}),
    frozenset({"끼임", "말림"}),
)

_HAZARD_MEASURE_GUARDS = (
    (
        ("떨어짐", "추락"),
        re.compile(
            r"추락|떨어|안전대|안전난간|발판|비계|사다리|개구부|덮개|방호망|고소|구명줄|채광창|안전모|탑승|단부|안전벨트|전도"
        ),
    ),
    (
        ("감전", "누전"),
        re.compile(
            r"감전|절연|전원|차단|접지|검전|무전압|활선|충전부|누전|전기|정전|배전|분전"
        ),
    ),
    (
        ("끼임", "말림"),
        re.compile(
            r"끼임|운전\s*정지|정지|LOTO|잠금|방호|덮개|인터록|협착|유압|안전지주|안전블록|지지대|출입금지|신호수|유도|전원|차단|협소|접근금지|센서"
        ),
    ),
    (
        ("화재·폭발",),
        re.compile(
            r"화재|폭발|인화|가연|불티|소화|환기|유증기|점화원|화기|가스|방폭|접지|정전기|퍼지|누출|농도|온도|격리|용접|용단"
        ),
    ),
    (
        ("질식·중독",),
        re.compile(
            r"질식|중독|환기|산소|가스|농도|측정|송기|호흡|밀폐|감시인|출입금지|경보|구조|방독|공기|누출|퍼지|유해"
        ),
    ),
    (
        ("부딪힘",),
        re.compile(
            r"부딪|충돌|신호수|유도|출입금지|통제|경보|후진|시야|속도|브레이크|제동|안전거리|반사|감시|정지|차단|전조등|후사경|카메라|접근금지|구역"
        ),
    ),
    (
        ("물체에 맞음", "찔림"),
        re.compile(
            r"맞음|낙하|비래|전도|붕괴|출입금지|하부|인양|줄걸이|고정|결속|적재|방호|보호망|방지망|안전모|안전장치|덮개|파단|점검|통제|신호수|유도|격리|낙석|파편"
        ),
    ),
    (
        ("깔림·뒤집힘",),
        re.compile(
            r"깔림|뒤집|전도|낙하|붕괴|고정|결속|적재|지지|버팀|아웃트리거|아우트리거|지반|경사|속도|신호수|유도|출입금지|통제|운전|안전벨트|브레이크|제동|고임목|유압|하강|밸런스|균형|무게|하부"
        ),
    ),
    (
        ("붕괴·무너짐", "붕괴·도괴"),
        re.compile(
            r"붕괴|무너|도괴|지보공|흙막이|동바리|거푸집|지지|버팀|굴착|사면|구배|기울기|균열|계측|점검|보강|하중|적재|해체|순서|안전성|출입금지|감시|결속|고정|낙석|배수|전도|넘어"
        ),
    ),
)

_CONCISE_ACTIONABLE_RE = re.compile(
    r"설치|착용|차단|금지|확보|배치|점검|측정|환기|고정|체결|정지|잠금|유도|통제|격리|제거|비치|지지|부착|준수|실시|확인|사용|유지|구축|설정|부여"
)

_SYNONYM_PAIR_GROUPS = [
    ("굴착기", "굴삭기", "백호우"),
    ("혼합기", "배합기", "교반기"),
    ("파쇄기", "분쇄기"),
    ("이륜차", "오토바이"),
]


_DOMAIN_TOK_BITS = tuple((tok, 1 << i) for i, tok in enumerate(_DOMAIN_EQUIP_TOKENS))

_ALL_SPECIAL_TOKENS = tuple(sorted(
    set(_OUTLIER_MEASURE_TOKENS)
    | set(_CONFLICT_EQUIP_TOKENS)
    | {s for g in _SYNONYM_PAIR_GROUPS for s in g}
    | {
        "비계", "시스템", "천정크레인", "호이스트", "카고크레인", "크레인",
        "아웃트리거", "아우트리거", "둥근톱", "목재", "로봇",
    }
))
_SPECIAL_TOK_TO_BIT = {tok: (1 << i) for i, tok in enumerate(_ALL_SPECIAL_TOKENS)}
_SPECIAL_TOK_BITS = tuple(_SPECIAL_TOK_TO_BIT.items())

_BIT_BIGE = _SPECIAL_TOK_TO_BIT["비계"]
_BIT_SYS = _SPECIAL_TOK_TO_BIT["시스템"]
_BIT_TOWER = _SPECIAL_TOK_TO_BIT["타워크레인"]
_BIT_OVERHEAD = _SPECIAL_TOK_TO_BIT["천장크레인"]
_BIT_OUTRIGGER_ANY = _SPECIAL_TOK_TO_BIT["아웃트리거"] | _SPECIAL_TOK_TO_BIT["아우트리거"]
_BIT_SAW_WOOD_ANY = _SPECIAL_TOK_TO_BIT["둥근톱"] | _SPECIAL_TOK_TO_BIT["목재"]
_BIT_ROBOT = _SPECIAL_TOK_TO_BIT["로봇"]

_CONF_TOKEN_REQS = []
for _bt in _CONFLICT_EQUIP_TOKENS:
    _sat = _SPECIAL_TOK_TO_BIT[_bt]
    for _grp in _SYNONYM_PAIR_GROUPS:
        if _bt in _grp:
            for _syn in _grp:
                _sat |= _SPECIAL_TOK_TO_BIT[_syn]
    if _bt == "천장크레인":
        _sat |= _SPECIAL_TOK_TO_BIT["천정크레인"] | _SPECIAL_TOK_TO_BIT["호이스트"]
    elif _bt == "이동식크레인":
        _sat |= _SPECIAL_TOK_TO_BIT["카고크레인"] | _SPECIAL_TOK_TO_BIT["크레인"]
    _CONF_TOKEN_REQS.append((_bt, _sat))
_CONF_TOKEN_REQS = tuple(_CONF_TOKEN_REQS)


def _extract_tokens(text):
    compact = _RE_WS.sub("", (text or "").lower())
    return {tok for tok in _DOMAIN_EQUIP_TOKENS if tok in compact}


def _extract_token_mask(text_compact_lower):
    mask = 0
    for tok, bit in _DOMAIN_TOK_BITS:
        if tok in text_compact_lower:
            mask |= bit
    return mask


@lru_cache(maxsize=4096)
def _compute_cluster_mask(eq_norm_key):
    if not eq_norm_key:
        return 0
    mask = 0
    for bit, cluster in enumerate(_EQUIP_SYNONYM_CLUSTERS):
        for tok in cluster:
            if tok in eq_norm_key:
                mask |= (1 << bit)
                break
    return mask


def _compute_target_special_mask(target_compact):
    mask = 0
    for tok, bit in _SPECIAL_TOK_BITS:
        if tok in target_compact:
            mask |= bit
    return mask


@lru_cache(maxsize=16384)
def _precompute_single_measure(m):
    c = canonicalize_measure_text(m)
    clen = len(c)
    if clen < 12 or clen > 120:
        return None
    if _RE_BOILERPLATE_MEASURE.fullmatch(c):
        return None
    c_comp = _RE_WS.sub("", c)
    m_key = _RE_MEASURE_NORM.sub("", c)

    out_mask = 0
    for ot in _OUTLIER_MEASURE_TOKENS:
        if ot in c_comp:
            out_mask |= _SPECIAL_TOK_TO_BIT[ot]

    reqs = []
    for bt, sat in _CONF_TOKEN_REQS:
        if bt in c_comp:
            reqs.append((bt == "이동식비계", sat))

    has_tower = "타워크레인" in c_comp
    has_overhead = "천장크레인" in c_comp
    has_outrigger = ("아웃트리거" in c_comp) or ("아우트리거" in c_comp)
    has_saw_wood = ("둥근톱" in c_comp) or ("목재" in c_comp)
    has_robot = "로봇" in c_comp
    has_skylight_kw = any(k in c_comp for k in ("채광창", "덮개", "안전발판", "선라이트"))
    has_opening_kw = any(k in c_comp for k in ("개구부", "덮개", "울타리", "안전난간", "추락방호망"))
    action_bonus = 10.0 if _ACTIONABLE_MEASURE_RE.search(c) else 0.0
    concise_bonus = 6.0 if 18 <= clen <= 85 else 0.0
    is_concise_actionable = (15 <= clen <= 95) and bool(_CONCISE_ACTIONABLE_RE.search(c))
    prefix16 = c_comp[:16]
    dom_mask = _extract_token_mask(c_comp)

    return (
        c,
        m_key,
        out_mask,
        tuple(reqs),
        has_tower,
        has_overhead,
        has_outrigger,
        has_saw_wood,
        has_robot,
        has_skylight_kw,
        has_opening_kw,
        action_bonus,
        concise_bonus,
        is_concise_actionable,
        prefix16,
        dom_mask,
    )


def _precompute_sif_measures(raw_measures):
    """
    Pre-cleans a SIF candidate's official measures ONCE into bitmask-tagged tuples
    so Pass 2 checks run in O(1) bitwise ops with exact equivalence to
    `_clean_candidate_measures_for_target` + `_filter_measure_by_subtype`.
    """
    items = []
    seen = set()
    for m in raw_measures:
        pm = _precompute_single_measure(m)
        if pm is None:
            continue
        m_key = pm[1]
        if m_key in seen:
            continue
        seen.add(m_key)
        items.append(pm)
    return tuple(items)


def _are_equip_synonyms(eq_norm_a, eq_norm_b, eq_grp, learned_mach, learned_cooccur, hz_a="", hz_b=""):
    """Checks synonym-cluster or learned KOSHA API co-occurrence confirmation for two equipment labels."""
    if not eq_norm_a or not eq_norm_b:
        return False
    na = _norm_ref_key(eq_norm_a)
    nb = _norm_ref_key(eq_norm_b)
    if not na or not nb:
        return False

    # 1) Curated synonym cluster match (O(1) bitmask)
    if _compute_cluster_mask(na) & _compute_cluster_mask(nb):
        return True

    # 2) Learned KOSHA `machinery_to_eq_grp` confirmation for the exact canonical eq_grp
    if eq_grp and eq_grp != "general_facility" and learned_mach:
        a_eq = learned_mach.get(na)
        b_eq = learned_mach.get(nb)
        if a_eq == eq_grp and b_eq == eq_grp:
            return True

    # 3) Learned KOSHA `sif_cooccur_eq_grp` confirmation
    if eq_grp and eq_grp != "general_facility" and learned_cooccur:
        ka = f"{na}|{_norm_ref_key(hz_a)}"
        kb = f"{nb}|{_norm_ref_key(hz_b)}"
        if learned_cooccur.get(ka) == eq_grp and learned_cooccur.get(kb) == eq_grp:
            return True
        if learned_cooccur.get(ka) == eq_grp and (learned_mach.get(nb) == eq_grp):
            return True
        if learned_cooccur.get(kb) == eq_grp and (learned_mach.get(na) == eq_grp):
            return True

    return False


def _hazards_compatible(target_hz, cand_hz):
    """Strict hazard compatibility check for Stage 1C fallback within exact (industry, eq_grp)."""
    th = (target_hz or "").strip()
    ch = (cand_hz or "").strip()
    if not th or not ch:
        return False
    if th == ch:
        return True
    for grp in _HAZARD_COMPAT_GROUPS:
        if th in grp and ch in grp:
            return True
    return False


def _measures_consistent_with_hazard(hz_t, measures):
    """Extended hazard-mechanism consistency guard covering all core KOSHA hazard types."""
    if not measures:
        return False
    hz = (hz_t or "").strip()
    joined = " ".join(measures)
    for hz_keys, pat in _HAZARD_MEASURE_GUARDS:
        if hz in hz_keys:
            return bool(pat.search(joined))
    return True


def _clean_candidate_measures_for_target(raw_measures, target_full_compact):
    cleaned = []
    seen = set()
    for m in raw_measures:
        c = canonicalize_measure_text(m)
        if len(c) < 12 or len(c) > 120:
            continue
        # Reject boilerplate non-actionable lines
        if _RE_BOILERPLATE_MEASURE.fullmatch(c):
            continue
        c_comp = _RE_WS.sub("", c)
        # Reject niche outlier terms absent from target
        if any(out_tok in c_comp and out_tok not in target_full_compact for out_tok in _OUTLIER_MEASURE_TOKENS):
            continue
        # Conflict guard: reject measure if it names a specific machine absent from target
        conflict = False
        for bad_tok in _CONFLICT_EQUIP_TOKENS:
            if bad_tok in c_comp and bad_tok not in target_full_compact:
                if any(bad_tok in grp and any(syn in target_full_compact for syn in grp) for grp in _SYNONYM_PAIR_GROUPS):
                    continue
                if bad_tok == "이동식비계" and "비계" in target_full_compact and "시스템" not in target_full_compact:
                    continue
                # Strict crane sub-type separation: never leak tower-crane install/dismantle measures into mobile/overhead cranes
                if bad_tok == "타워크레인" and "타워크레인" not in target_full_compact:
                    conflict = True
                    break
                if bad_tok == "천장크레인" and not any(k in target_full_compact for k in ("천장크레인", "천정크레인", "호이스트")):
                    conflict = True
                    break
                if bad_tok == "이동식크레인" and not any(k in target_full_compact for k in ("이동식크레인", "카고크레인", "크레인")):
                    conflict = True
                    break
                if bad_tok in ("타워크레인", "천장크레인", "이동식크레인"):
                    continue
                conflict = True
                break
        if conflict:
            continue
        norm_key = _RE_MEASURE_NORM.sub("", c)
        if norm_key in seen:
            continue
        seen.add(norm_key)
        cleaned.append(c)
    return cleaned


@lru_cache(maxsize=1024)
def _part_tokens(part):
    s = (part or "").strip()
    if not s:
        return frozenset()
    return frozenset(t for t in _RE_PART_SPLIT.split(s) if len(t) >= 2)


def _eq_parts_overlap(part_a, part_b):
    """Checks exact match or meaningful token overlap between two fine `eq_part` strings."""
    a = (part_a or "").strip()
    b = (part_b or "").strip()
    if not a or not b:
        return False
    if a == b:
        return True
    return bool(_part_tokens(a) & _part_tokens(b))


def _filter_measure_by_subtype(m_comp, eq_grp, eq_sub_grp, target_compact):
    """
    Fine subtype measure compatibility guard & keyword bonus.
    Returns `(allowed: bool, subtype_bonus: float)`.
    """
    if not eq_sub_grp:
        return True, 0.0

    esg_key = f"{eq_grp}:{eq_sub_grp}"
    bonus = 0.0

    if esg_key == "awp:시저형(수직/실내)":
        if ("아웃트리거" in m_comp or "아우트리거" in m_comp) and not any(
            k in target_compact for k in ("아웃트리거", "아우트리거")
        ):
            return False, 0.0
    elif esg_key == "crane_rigging:타워크레인":
        if ("아웃트리거" in m_comp or "아우트리거" in m_comp) and not any(
            k in target_compact for k in ("아웃트리거", "아우트리거")
        ):
            return False, 0.0
    elif esg_key == "mixer_machine_tool:산업용 로봇":
        if ("둥근톱" in m_comp or "목재" in m_comp) and not any(
            k in target_compact for k in ("둥근톱", "목재")
        ):
            return False, 0.0
    elif esg_key == "mixer_machine_tool:목재·둥근톱":
        if "로봇" in m_comp and "로봇" not in target_compact:
            return False, 0.0
    elif esg_key == "roof_skylight:채광창(밟음·교체)":
        if any(k in m_comp for k in ("채광창", "덮개", "안전발판", "선라이트")):
            bonus = 24.0
    elif esg_key == "edge_opening:바닥·승강로·피트 개구부":
        if any(k in m_comp for k in ("개구부", "덮개", "울타리", "안전난간", "추락방호망")):
            bonus = 22.0

    return True, bonus


def _select_consensus_measures(
    top_pool,
    eq_grp,
    target_compact,
    target_tokens,
    hz_t,
    allow_concise_actionable=False,
    target_eq_sub_grp="",
):
    """Consensus-ranks cleaned SIF official measures and enforces crane, subtype & hazard consistency guards."""
    measure_freq = Counter()
    measure_best_text = {}
    measure_weight = defaultdict(float)
    measure_subtype_bonus = defaultdict(float)

    for c_score, cand in top_pool:
        clean_list = _clean_candidate_measures_for_target(cand["measures"], target_compact)
        for m_text in clean_list:
            m_comp = _RE_WS.sub("", m_text)
            if "타워크레인" in m_comp and eq_grp != "crane_rigging" and "타워크레인" not in target_compact:
                continue
            if "천장크레인" in m_comp and eq_grp != "overhead_hoist" and "천장크레인" not in target_compact:
                continue
            allowed, st_bonus = _filter_measure_by_subtype(m_comp, eq_grp, target_eq_sub_grp, target_compact)
            if not allowed:
                continue
            m_key = _RE_MEASURE_NORM.sub("", m_text)
            measure_freq[m_key] += 1
            prev_text = measure_best_text.get(m_key)
            if prev_text is None or (len(m_text), m_text) < (len(prev_text), prev_text):
                measure_best_text[m_key] = m_text
            measure_weight[m_key] += (c_score / 100.0)
            if st_bonus > measure_subtype_bonus[m_key]:
                measure_subtype_bonus[m_key] = st_bonus

    if not measure_freq:
        return []

    ranked_measures = []
    for m_key, freq in measure_freq.items():
        text = measure_best_text[m_key]
        text_comp = _RE_WS.sub("", text)
        tok_hits = sum(1 for t in target_tokens if t in text_comp)
        action_bonus = 10.0 if _ACTIONABLE_MEASURE_RE.search(text) else 0.0
        concise_bonus = 6.0 if 18 <= len(text) <= 85 else 0.0
        rank_score = (
            (freq * 28.0)
            + (measure_weight[m_key] * 10.0)
            + (tok_hits * 16.0)
            + action_bonus
            + concise_bonus
            + measure_subtype_bonus[m_key]
        )
        ranked_measures.append((rank_score, freq, tok_hits, text))

    # CE-2: Strict total-order tie-breaking guarantees permutation equivariance
    ranked_measures.sort(key=lambda x: (-x[0], -x[1], -x[2], x[3]))

    has_consensus = any(x[1] >= 2 for x in ranked_measures[:6])
    token_grounded_cnt = sum(1 for x in ranked_measures[:4] if x[2] >= 1)
    concise_actionable_cnt = sum(
        1 for x in ranked_measures[:8]
        if 15 <= len(x[3]) <= 95 and _CONCISE_ACTIONABLE_RE.search(x[3])
    )
    if allow_concise_actionable:
        if not has_consensus and concise_actionable_cnt < 2:
            return []
    else:
        if not has_consensus and token_grounded_cnt < 2:
            return []

    chosen = []
    chosen_prefixes = set()
    for _, _, _, text in ranked_measures:
        prefix = _RE_WS.sub("", text)[:16]
        if prefix in chosen_prefixes:
            continue
        chosen_prefixes.add(prefix)
        chosen.append(text)
        if len(chosen) >= 4:
            break

    if len(chosen) < 2:
        return []
    if not _measures_consistent_with_hazard(hz_t, chosen):
        for _, _, _, text in ranked_measures:
            prefix = _RE_WS.sub("", text)[:16]
            if prefix in chosen_prefixes:
                continue
            if _measures_consistent_with_hazard(hz_t, [text]):
                if len(chosen) >= 4:
                    chosen[-1] = text
                else:
                    chosen.append(text)
                break
        if not _measures_consistent_with_hazard(hz_t, chosen):
            return []
    return chosen


def _select_consensus_measures_fast(
    top_pool,
    eq_grp,
    target_special_mask,
    target_tok_mask,
    hz_t,
    allow_concise_actionable=False,
    target_eq_sub_grp="",
):
    """
    O(1)-bitmask equivalent of `_select_consensus_measures` operating on
    `_precompute_sif_measures` tuples with strict total-order tie-breaking (CE-2).
    """
    tm = target_special_mask
    allow_mob_scaff = bool((tm & _BIT_BIGE) and not (tm & _BIT_SYS))
    allow_tower_crane = (eq_grp == "crane_rigging") or bool(tm & _BIT_TOWER)
    allow_overhead_crane = (eq_grp == "overhead_hoist") or bool(tm & _BIT_OVERHEAD)

    esg_key = f"{eq_grp}:{target_eq_sub_grp}" if target_eq_sub_grp else ""
    chk_no_outrigger = (esg_key in ("awp:시저형(수직/실내)", "crane_rigging:타워크레인")) and not (tm & _BIT_OUTRIGGER_ANY)
    chk_no_saw_wood = (esg_key == "mixer_machine_tool:산업용 로봇") and not (tm & _BIT_SAW_WOOD_ANY)
    chk_no_robot = (esg_key == "mixer_machine_tool:목재·둥근톱") and not (tm & _BIT_ROBOT)
    want_skylight_bonus = (esg_key == "roof_skylight:채광창(밟음·교체)")
    want_opening_bonus = (esg_key == "edge_opening:바닥·승강로·피트 개구부")

    measure_freq = {}
    measure_best = {}  # m_key -> pre_measure tuple
    measure_weight = {}
    measure_subtype_bonus = {}

    for c_score, cand in top_pool:
        w_add = c_score / 100.0
        for pm in cand["pre_measures"]:
            (
                c_text, m_key, out_mask, reqs,
                has_tower, has_overhead, has_outrigger, has_saw_wood, has_robot,
                has_skylight_kw, has_opening_kw,
                _ab, _cb, _ica, _p16, _dm,
            ) = pm
            if out_mask and (out_mask & ~tm):
                continue
            if reqs:
                conflict = False
                for is_mob, sat in reqs:
                    if not (tm & sat):
                        if is_mob and allow_mob_scaff:
                            continue
                        conflict = True
                        break
                if conflict:
                    continue
            if has_tower and not allow_tower_crane:
                continue
            if has_overhead and not allow_overhead_crane:
                continue
            if chk_no_outrigger and has_outrigger:
                continue
            if chk_no_saw_wood and has_saw_wood:
                continue
            if chk_no_robot and has_robot:
                continue

            st_bonus = 24.0 if (want_skylight_bonus and has_skylight_kw) else (
                22.0 if (want_opening_bonus and has_opening_kw) else 0.0
            )
            if m_key in measure_freq:
                measure_freq[m_key] += 1
                measure_weight[m_key] += w_add
                prev_text = measure_best[m_key][0]
                if (len(c_text), c_text) < (len(prev_text), prev_text):
                    measure_best[m_key] = pm
                if st_bonus > measure_subtype_bonus[m_key]:
                    measure_subtype_bonus[m_key] = st_bonus
            else:
                measure_freq[m_key] = 1
                measure_weight[m_key] = w_add
                measure_best[m_key] = pm
                measure_subtype_bonus[m_key] = st_bonus

    if not measure_freq:
        return []

    ranked_measures = []
    for m_key, freq in measure_freq.items():
        pm = measure_best[m_key]
        text = pm[0]
        tok_hits = (target_tok_mask & pm[15]).bit_count()
        rank_score = (
            (freq * 28.0)
            + (measure_weight[m_key] * 10.0)
            + (tok_hits * 16.0)
            + pm[11]  # action_bonus
            + pm[12]  # concise_bonus
            + measure_subtype_bonus[m_key]
        )
        ranked_measures.append((rank_score, freq, tok_hits, text, pm[13], pm[14]))

    ranked_measures.sort(key=lambda x: (-x[0], -x[1], -x[2], x[3]))

    has_consensus = any(x[1] >= 2 for x in ranked_measures[:6])
    if allow_concise_actionable:
        if not has_consensus and sum(1 for x in ranked_measures[:8] if x[4]) < 2:
            return []
    else:
        if not has_consensus and sum(1 for x in ranked_measures[:4] if x[2] >= 1) < 2:
            return []

    chosen = []
    chosen_prefixes = set()
    for _, _, _, text, _, prefix16 in ranked_measures:
        if prefix16 in chosen_prefixes:
            continue
        chosen_prefixes.add(prefix16)
        chosen.append(text)
        if len(chosen) >= 4:
            break

    if len(chosen) < 2:
        return []
    if not _measures_consistent_with_hazard(hz_t, chosen):
        for _, _, _, text, _, prefix16 in ranked_measures:
            if prefix16 in chosen_prefixes:
                continue
            if _measures_consistent_with_hazard(hz_t, [text]):
                if len(chosen) >= 4:
                    chosen[-1] = text
                else:
                    chosen.append(text)
                break
        if not _measures_consistent_with_hazard(hz_t, chosen):
            return []
    return chosen


# ---------------------------------------------------------------------------
# 5. Top 14 Fine Taxonomy Parser, Admin Decisions & 3-Tier Fallback Gate
#    - Strictly preserves all Read-Only verbatim factual fields.
#    - Uses `public/data/kosha_ref/taxonomy_admin_decisions.json` (seed rules
#      + case_overrides) without altering parent `eq_grp`/`legal_grp`/Pass 2 SIF.
# ---------------------------------------------------------------------------
ACTIVE_TOP14_EQ_GROUPS = (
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
_ACTIVE_TOP14_SET = frozenset(ACTIVE_TOP14_EQ_GROUPS)

_FINE_BOILERPLATE_RE = re.compile(
    r"중대[해재]재사례입니다|안전보건활동에\s*참고하시기|추후\s*상세\s*내용\s*보완"
)
_FINE_GENERIC_EQ_SET = frozenset({
    "", "분류 불가", "분류불능", "기타", "해당없음",
    "기타 구조물", "기타 건설장비", "기타 개구부", "기계설비",
    "고소 구조물 및 개구부", "건물 설비 및 점검 작업대", "점검 설비 및 작업발판",
    "하역·운반 설비 및 적재물", "밀폐공간 및 환기설비", "회전 설비 및 구동부",
    "화학설비 및 저장탱크", "굴착 사면 및 가시설", "기타 자재(내부마감재,시멘트,마대)",
})


def load_admin_decisions(ref_dir=None):
    """Loads and caches `taxonomy_admin_decisions.json` with safe empty defaults."""
    global _ADMIN_DECISIONS_CACHE
    if _ADMIN_DECISIONS_CACHE is not None and ref_dir is None:
        return _ADMIN_DECISIONS_CACHE

    candidates = []
    if ref_dir:
        candidates.append(Path(ref_dir) / "taxonomy_admin_decisions.json")
    here = Path(__file__).resolve().parent
    candidates.append(here.parent / "public" / "data" / "kosha_ref" / "taxonomy_admin_decisions.json")
    candidates.append(Path.cwd() / "public" / "data" / "kosha_ref" / "taxonomy_admin_decisions.json")

    raw_doc = {}
    loaded_from = ""
    for p in candidates:
        if p.exists():
            try:
                raw_doc = json.loads(p.read_text(encoding="utf-8"))
                loaded_from = str(p)
                break
            except Exception:
                raw_doc = {}
                continue

    pattern_rules = []
    rules_by_id = {}
    rules_by_eq = defaultdict(list)
    for rule in (raw_doc.get("pattern_rules") or []):
        if not isinstance(rule, dict) or not rule.get("id"):
            continue
        pattern_rules.append(rule)
        rules_by_id[rule["id"]] = rule
        eq_field = str(rule.get("eq_grp") or "")
        for eg in re.split(r"[,|]", eq_field):
            eg_clean = eg.strip()
            if eg_clean:
                rules_by_eq[eg_clean].append(rule)

    for eg_key in list(rules_by_eq.keys()):
        rules_by_eq[eg_key].sort(key=lambda r: -int(r.get("priority") or 0))

    case_overrides = raw_doc.get("case_overrides")
    if not isinstance(case_overrides, dict):
        case_overrides = {}

    data = {
        "loaded": bool(loaded_from),
        "path": loaded_from,
        "format": str(raw_doc.get("format") or "kosha-admin-decisions-v1"),
        "updated_at": str(raw_doc.get("updated_at") or ""),
        "description": str(raw_doc.get("description") or ""),
        "pattern_rules": pattern_rules,
        "case_overrides": case_overrides,
        "_rules_by_id": rules_by_id,
        "_rules_by_eq_grp": dict(rules_by_eq),
    }

    if ref_dir is None:
        _ADMIN_DECISIONS_CACHE = data
    return data


def _extract_core_and_body_fields(rec):
    """Returns read-only field slices without mutating the source record."""
    meta = rec.get("sif_meta") or {}
    raw_eq = (meta.get("orgtNm") or rec.get("equipment") or "").strip()
    hf = (rec.get("hazard_factor") or "").strip()
    hw = (rec.get("high_risk_work") or "").strip()
    ti = (rec.get("title") or "").strip()
    ov = (rec.get("overview_raw") or "").strip()
    hz = (rec.get("hazard_type") or "").strip()
    sp = (rec.get("sub_process") or "").strip()
    p2 = (rec.get("p2") or meta.get("sifMclsfNm") or "").strip()
    p3 = (rec.get("p3") or meta.get("sifSclsfNm") or "").strip()
    safe_hf = hf if not _RE_SAFE_HF_CITY.search(hf) else ""
    core_eq_txt = raw_eq
    core_aux_txt = f"{ti} {safe_hf} {hw} {p2} {p3}".strip()
    body_txt = ov
    return {
        "raw_eq": raw_eq,
        "hf": safe_hf,
        "hw": hw,
        "ti": ti,
        "ov": ov,
        "hz": hz,
        "sp": sp,
        "core_eq_txt": core_eq_txt,
        "core_aux_txt": core_aux_txt,
        "core_txt": f"{core_eq_txt} {core_aux_txt}".strip(),
        "body_txt": body_txt,
        "all_txt": f"{core_eq_txt} {core_aux_txt} {body_txt}".strip(),
    }


def _score_fine_buckets(rules, f, eq_weight=0.58, aux_weight=0.38, body_weight=0.30, skip_eq_for_combined=False):
    """
    Scores candidate `eq_sub_grp` buckets using separated core vs body weights.
    Returns list of dicts sorted descending by score: `[{eq_sub_grp, score, core_hit, eq_hit, tokens}]`.
    """
    scored = []
    core_eq_txt = f["core_eq_txt"]
    core_aux_txt = f["core_aux_txt"]
    body_txt = f["body_txt"]
    for sub_grp, eq_pat, aux_pat, body_pat in rules:
        tokens = []
        score = 0.0
        eq_hit = False
        aux_hit = False
        body_hit = False

        if eq_pat and core_eq_txt and not skip_eq_for_combined:
            m_eq = _compile_cached(eq_pat, re.I).search(core_eq_txt)
            if m_eq:
                eq_hit = True
                score += eq_weight
                tokens.append(f"eq:{m_eq.group(0).strip()[:18]}")

        if aux_pat and core_aux_txt:
            hits_aux = list(_compile_cached(aux_pat, re.I).finditer(core_aux_txt))
            if hits_aux:
                aux_hit = True
                score += aux_weight + min(0.14, (len(hits_aux) - 1) * 0.05)
                tokens.append(f"core:{hits_aux[0].group(0).strip()[:18]}")

        if body_pat and body_txt:
            uniq_body = []
            seen_b = set()
            for m_b in _compile_cached(body_pat, re.I).finditer(body_txt):
                tok = _RE_WS.sub("", m_b.group(0).lower())
                if tok not in seen_b:
                    seen_b.add(tok)
                    uniq_body.append(m_b.group(0).strip()[:18])
            if uniq_body:
                body_hit = True
                score += body_weight + min(0.18, (len(uniq_body) - 1) * 0.07)
                tokens.extend(f"ov:{t}" for t in uniq_body[:3])

        if score > 0:
            # Synergy boost when core field and body agree
            if (eq_hit or aux_hit) and body_hit:
                score += 0.14
            if eq_hit and aux_hit:
                score += 0.06
            # Penalize multi-case noisy overviews slightly
            scored.append({
                "eq_sub_grp": sub_grp,
                "score": round(min(0.99, score), 3),
                "core_hit": bool(eq_hit or aux_hit),
                "eq_hit": eq_hit,
                "tokens": tokens[:5],
            })

    scored.sort(key=lambda x: (-x["score"], 0 if x["eq_hit"] else 1, 0 if x["core_hit"] else 1, x["eq_sub_grp"]))
    return scored


_RE_FL_SIT = re.compile(r"좌식|카운터\s*밸런스|디젤|엔진식|LPG")
_RE_FL_STAND = re.compile(r"입승식|리치형|리치\s*스[태텍]커|오더\s*피커")
_RE_FL_ELEC = re.compile(r"전동|배터리|축전지")
_RE_FL_FORK = re.compile(r"포크|팔레트|파렛트|운반구|발판")
_RE_FL_REAR = re.compile(r"후진|후방|사각\s*지대|후사경|백미러")
_RE_FL_MAST = re.compile(r"마스트|헤드가드|백레스트|타이어|바퀴|차체")


def _extract_forklift_part(txt):
    vtypes = []
    if _RE_FL_SIT.search(txt):
        vtypes.append("좌식")
    if _RE_FL_STAND.search(txt):
        vtypes.append("입승식")
    if _RE_FL_ELEC.search(txt):
        vtypes.append("전동")
    parts = []
    if _RE_FL_FORK.search(txt):
        parts.append("포크·팔레트")
    elif _RE_FL_REAR.search(txt):
        parts.append("후방 사각지대")
    elif _RE_FL_MAST.search(txt):
        parts.append("마스트·차체")
    if vtypes and parts:
        return f"{parts[0]}({'·'.join(dict.fromkeys(vtypes))})"
    if vtypes:
        return "·".join(dict.fromkeys(vtypes))
    return parts[0] if parts else ""


_RE_CV_DUMP = re.compile(r"덤프")
_RE_CV_MIXER = re.compile(r"레미콘|믹서\s*트럭|콘크리트\s*믹서")
_RE_CV_CARGO = re.compile(r"카고")
_RE_CV_TANK = re.compile(r"탱크로리|벌크|유조차")
_RE_CV_WING = re.compile(r"윙바디|탑차|컨테이너|트레일러")
_RE_CV_CLEAN = re.compile(r"압착식?\s*진개차|청소차량|청소차|특장차")
_RE_CV_BUS = re.compile(r"버스|승합|승용|택시")
_RE_CV_GATE = re.compile(r"적재함|게이트|뒷문|안전지주|안전블록|유압|실린더|윙|문짝|방수포|천막")
_RE_CV_REAR = re.compile(r"후진|후방|사각지대|바퀴|타이어|차체")


def _extract_cargo_vehicle_part(txt):
    vtypes = []
    if _RE_CV_DUMP.search(txt):
        vtypes.append("덤프")
    if _RE_CV_MIXER.search(txt):
        vtypes.append("레미콘")
    if _RE_CV_CARGO.search(txt):
        vtypes.append("카고")
    if _RE_CV_TANK.search(txt):
        vtypes.append("탱크로리")
    if _RE_CV_WING.search(txt):
        vtypes.append("윙바디")
    if not vtypes and _RE_CV_CLEAN.search(txt):
        vtypes.append("청소·특장차")
    if not vtypes and _RE_CV_BUS.search(txt):
        vtypes.append("버스·승합")

    parts = []
    if _RE_CV_GATE.search(txt):
        parts.append("적재함·게이트·안전지주")
    elif _RE_CV_REAR.search(txt):
        parts.append("후방 사각지대·차체")

    if vtypes and parts:
        return f"{'·'.join(dict.fromkeys(vtypes))}({parts[0]})"
    if vtypes:
        return "·".join(dict.fromkeys(vtypes))
    return parts[0] if parts else ""


_RE_CR_RIG = re.compile(r"줄걸이|와이어\s*로프|슬링|섬유\s*로프|샤클|훅|해지장치|달기구|인양물|결속|낙하|파단|이탈")
_RE_CR_OUT = re.compile(r"아웃트리거|아우트리거|받침목|지반\s*침하|전도|뒤집")
_RE_CR_BOOM = re.compile(r"선회|붐대|붐(?!\s*펌프)|지브|마스트|캣헤드|카운터\s*지브|트로리")


def _extract_crane_part(txt):
    parts = []
    if _RE_CR_RIG.search(txt):
        parts.append("줄걸이·와이어로프·인양물")
    if _RE_CR_OUT.search(txt):
        parts.append("아웃트리거")
    if _RE_CR_BOOM.search(txt):
        parts.append("선회부·붐대")
    return " / ".join(parts[:2]) if parts else ""


def _check_official_master_exact(raw_eq):
    """Checks exact normalized presence in official KOSHA 730-item machinery master or learned dict."""
    if not raw_eq or raw_eq in _FINE_GENERIC_EQ_SET:
        return False
    ref = load_kosha_ref_master()
    nk = _norm_ref_key(raw_eq)
    if not nk:
        return False
    if nk in (ref.get("mach_by_norm") or {}):
        return True
    if nk in (ref.get("learned_mach_to_eq") or {}):
        return True
    return False


_FINE_BUCKET_RULES = {
    "edge_opening": [
        (
            "바닥·승강로·피트 개구부",
            r"바닥\s*개구부|엘리베이터\s*피트|승강기\s*피트|승강로|자재\s*인양구|환기구|그레이팅|피트|개구부(?!.*단부)",
            r"바닥\s*개구부|엘리베이터\s*피트|승강기\s*피트|승강로|자재\s*인양구|환기구|그레이팅|피트|개구부|DA|샤프트|수직구|트렌치|집수정",
            r"바닥\s*개구부|개구부\s*(?:덮개|주변|사이|아래|로\s*떨어|으로\s*떨어|추락|방호)|엘리베이터\s*피트|승강기\s*피트|승강로|자재\s*인양구|인양구|환기구|그레이팅|집수정|수직구|샤프트|덕트\s*개구|천장\s*개구|구멍|개구부",
        ),
        (
            "옥상·슬라브 단부",
            r"슬라브\s*단부|슬래브\s*단부|옥상|발코니|단부|처마|난간|벽체\s*상부",
            r"슬라브\s*단부|슬래브\s*단부|옥상|발코니|단부|외벽\s*단부|지붕\s*단부|난간|처마",
            r"슬라브\s*(?:단부|가장자리|끝)|슬래브\s*(?:단부|가장자리|끝)|옥상|발코니|베란다|테라스|난간|단부|가장자리|벽체\s*(?:상부|단부)|옹벽\s*(?:상부|위)|외벽\s*(?:작업|마감)|캐노피",
        ),
        (
            "작업발판·가설통로",
            r"작업\s*발판|가설\s*계단|가설\s*통로|계단|점검\s*발판|천장\(판넬|석고보드|텍스",
            r"작업\s*발판|가설\s*계단|가설\s*통로|가설\s*구조물|발판|계단|통로|천장재|석고보드|수장",
            r"작업\s*발판|발판\s*(?:위|이탈|붕괴|파손|사이|설치|해체)|가설\s*계단|가설\s*통로|통로|계단|데크|점검대|트러스|석고보드|천장\s*(?:상부|위|판넬|마감|텍스|보수)|천막|보\s*위|배관\s*위|덕트\s*상부|판넬\s*(?:위|파손|이탈|밟)",
        ),
    ],
    "hot_work_fire": [
        (
            "용접·용단 불티",
            r"용접|용단|절단|그라인더|가스토치|토치|아크",
            r"용접|용단|절단|화기|불티|그라인더|산소\s*절단|가스\s*절단|토치",
            r"용접|용단|산소\s*절단|가스\s*절단|절단\s*(?:작업|중)|그라인더|불티|가스토치|토치|화기\s*작업|아크\s*용접|CO2\s*용접|TIG|해체\s*절단",
        ),
        (
            "탱크·드럼 잔류가스 폭발",
            r"드럼통|저장\s*탱크|반응기|탱크|용기|가스|수소|LPG|LNG|아세틸렌",
            r"탱크|드럼|반응기|잔류\s*가스|유증기|가스\s*누출|LPG|LNG|수소|폭발|분진",
            r"드럼통|저장\s*탱크|탱크\s*(?:내부|상부|절단|폭발|용접)|반응기|잔류\s*가스|유증기|LP\s*가스|LPG|LNG|수소|메탄|아세틸렌|가스\s*(?:누출|폭발|배관|통|실린더)|압력\s*용기|배관\s*(?:퍼지|내부|폭발)|분진\s*폭발|화학\s*설비",
        ),
        (
            "도장·방수 유기용제",
            r"신너|시너|페인트|유기\s*용제|인화성\s*물질|접착제|점착제|에폭시|우레탄",
            r"도장|방수|페인트|신너|시너|유기\s*용제|우레탄|에폭시|접착제|세척제|인화성",
            r"도장|페인트|신너|시너|방수|우레탄|에폭시|유기\s*용제|접착제|점착제|본드|세척제|솔벤트|인화성\s*(?:액체|물질|증기)|휘발유|경유|유류|윤활유|알코올|아세톤|톨루엔|희석제|도료",
        ),
        (
            "보일러·가열로·건조기",
            r"보일러|가열로|용해로|전기로|건조기|소각로|열교환기|버너|히터|오븐|난로",
            r"보일러|가열로|용해로|전기로|건조기|소각로|열매체|버너|고온",
            r"보일러|가열로|용해로|전기로|건조기|소각로|열교환기|열매체|버너|스팀|오븐|히터|난로|화덕|열풍기|건조로|로\s*내부|용광로|열처리|연료통|연소",
        ),
    ],
    "formwork_shoring": [
        (
            "동바리·서포트 붕괴/설치",
            r"동바리|서포트|시스템\s*동바리|잭서포트|멍에|장선",
            r"동바리|서포트|지지대|붕괴|무너",
            r"동바리|파이프\s*서포트|시스템\s*동바리|서포트|잭서포트|멍에|장선|지지대|보\s*하부\s*지지|하중|좌굴|붕괴",
        ),
        (
            "거푸집·알폼·갱폼 조립/해체",
            r"거푸집|알폼|갱폼|유로폼|슬립폼|라이닝|작업발판\s*일체형",
            r"거푸집|알폼|갱폼|유로폼|슬립폼|폼|거푸집\s*조립|거푸집\s*해체",
            r"거푸집|알폼|갱폼|유로폼|슬립폼|라이닝\s*거푸집|합판\s*거푸집|폼\s*(?:조립|해체|설치|인양)|타이|핀|웨지핀|벽체\s*거푸집|기둥\s*거푸집|거푸집\s*인양|슬라브\s*거푸집",
        ),
        (
            "철근·콘크리트 타설",
            r"철근|콘크리트|PC|레미콘|펌프카",
            r"철근|배근|콘크리트|타설|양생|레미콘|펌프카|PC",
            r"철근|배근|콘크리트\s*(?:타설|양생|펌프카|배관|면처리|타설기)|타설\s*(?:작업|중)|레미콘|펌프카|슬라브\s*타설|기둥\s*철근|보\s*철근|프리캐스트|PC\s*부재|PC\s*기둥|PC\s*보|데크\s*플레이트\s*타설",
        ),
    ],
    "excavation_shoring": [
        (
            "관로·트렌치 굴착",
            r"관로|맨홀|우수관|오수관|상수도|하수도|배관",
            r"관로|관부설|맨홀|상수도|하수도|우수관|오수관|트렌치|배관",
            r"관로|관\s*부설|상수도|하수도|우수관|오수관|배수관|도시가스관|통신관|배관\s*(?:매설|연결|설치|공사|굴착)|맨홀|트렌치|도랑|배수로|되메움|터파기|구덩이|집수정",
        ),
        (
            "흙막이·지보공 설치·해체",
            r"흙막이|지보공|가시설|토류판|엄지말뚝|H파일|버팀보|띠장|스트럿|어스앵커",
            r"흙막이|지보공|가시설|토류판|버팀보|띠장|어스앵커|쉬트파일|CIP|SCW",
            r"흙막이|지보공|가시설|토류판|엄지말뚝|H\s*파일|버팀보|띠장|스트럿|어스앵커|쉬트파일|시트파일|CIP|SCW|강널말뚝|지하연속벽|굴착\s*가시설|앵커|해체\s*중.{0,12}흙막이",
        ),
        (
            "절토사면·옹벽·석축",
            r"토사|암석|암반|사면|절토|옹벽|석축|비탈면|낙석",
            r"사면|절토|성토|옹벽|석축|낙석|채석|토사|터널|교량",
            r"절토|성토|사면|비탈면|법면|옹벽|석축|낙석|암석|암반|채석|토사\s*(?:붕괴|무너|매몰|유실|반출|굴착)|산사태|절벽|굴착면|터널|교량|하천|호안|제방|수문|보강토",
        ),
    ],
    "mixer_machine_tool": [
        (
            "산업용 로봇",
            r"산업용\s*로봇|로봇|팔레타이징|매니퓰레이터|자동화",
            r"로봇|산업용\s*로봇|자동화\s*설비|팔레타이징",
            r"산업용\s*로봇|로봇\s*(?:암|팔|작동|내부|점검|티칭|정비|설비)|팔레타이징|매니퓰레이터|용접\s*로봇|이송\s*로봇|AGV|협동\s*로봇|자동화\s*설비",
        ),
        (
            "혼합·배합·교반기",
            r"혼합기|배합기|교반기|믹서|반죽기|니더|원심기|탈수기|분쇄기",
            r"혼합기|배합기|교반기|믹서|반죽기|분쇄|원료\s*투입",
            r"혼합기|배합기|교반기|믹서|반죽기|니더|원심기|압착식?\s*탈수기|교반조|혼합조|배합탱크|스크류|임펠러|원료\s*투입",
        ),
        (
            "목재·둥근톱",
            r"둥근톱|목재\s*가공|목재|제재|대패|합판",
            r"둥근톱|목재\s*가공|제재|합판",
            r"둥근톱|목재\s*가공|제재소|제재|합판|대패|루터|목공|각재|목재\s*절단|원목\s*절단|반발|킥백",
        ),
        (
            "롤러·압연",
            r"롤러|로울러|압연|연신기|와인더|캘린더|권취기|라미네이터|인쇄기|윤전기|초지기",
            r"롤러|압연|연신기|와인더|권취|인쇄기",
            r"롤러|로울러|압연기|압연|캘린더|연신기|와인더|권취|코터|라미네이터|인쇄기|윤전기|제지기|초지기|드럼|실린더\s*롤|말림|물림점",
        ),
        (
            "선반·밀링·CNC",
            r"선반|밀링|CNC|머시닝|보링|드릴|탭핑|공작\s*기계",
            r"선반|밀링|CNC|머시닝|보링|드릴|공작\s*기계",
            r"선반|밀링|CNC|머시닝\s*센터|보링머신|보링|드릴링|드릴|탭핑|공작\s*기계|척|주축|바이트|가공물|방전\s*가공|NC\s*선반",
        ),
        (
            "연삭·절단기",
            r"연삭기|연마기|그라인더|절단기|커터|밴드쏘|쇠톱|톱기계|레이저|절곡기",
            r"연삭|연마|절단기|그라인더|절삭|절단",
            r"연삭기|연마기|연삭\s*숫돌|숫돌|그라인더|절단기|커터기?|밴드쏘|쇠톱|톱기계|전단기|샤링|레이저\s*가공|절삭|절단\s*칼날|커팅",
        ),
    ],
    "confined_space": [
        (
            "콘크리트 양생·갈탄",
            r"갈탄|양생|일산화탄소|열풍기|연탄",
            r"양생|갈탄|열풍기|일산화탄소|CO\s*중독|숯탄|연탄",
            r"콘크리트\s*양생|양생\s*(?:작업|장|공간|중)|갈탄|숯탄|번개탄|연탄|열풍기|일산화탄소|CO\s*(?:중독|농도)|난로|보온\s*양생|화덕",
        ),
        (
            "맨홀·정화조·오폐수",
            r"맨홀|정화조|오폐수|분뇨|하수|오수|폐수|집수정|황화수소",
            r"맨홀|정화조|오폐수|분뇨|하수|오수|폐수|집수정|황화수소",
            r"맨홀|정화조|오폐수|분뇨|하수\s*(?:관|처리|구|시설)|오수\s*(?:조|관|처리|탱크)|폐수\s*(?:처리|탱크|조)|집수정|침전조|폭기조|펌프장|황화수소|H2S|메탄|오니|슬러지|준설",
        ),
        (
            "저장탱크·배관·반응조",
            r"저장\s*탱크|탱크|반응조|배관|사일로|저수조|물탱크|드럼|호퍼|선창|압력용기|잠수|스쿠버",
            r"저장\s*탱크|탱크|반응조|배관|사일로|저수조|잠수|스쿠버|질식|산소\s*결핍",
            r"저장\s*탱크|탱크\s*(?:내부|청소|점검|도장|용접|로리)|물\s*탱크|저수조|반응조|사일로|배관\s*(?:내부|플랜지|작업|점검|교체)|덕트\s*내부|선박|선창|밸러스트|호퍼|드럼|보일러\s*내부|아르곤|질소|이산화탄소|탄산가스|산소\s*결핍|화학\s*물질|지하\s*피트|피트\s*내부|잠수|수중|스쿠버",
        ),
    ],
    "electrical": [
        (
            "고압선·전주·배전선로 활선",
            r"전주|전신주|철탑|고압선|특고압|특별고압|송전|배전선로|활선|가공선|인입선|피뢰기|개폐기",
            r"고압선|전주|전신주|철탑|배전선로|송전|활선|특고압|특별고압|가공선",
            r"전주|전신주|철탑|송전탑|송전선|고압선|특고압|특별고압|배전선로|가공선|인입선|활선|정전\s*작업|전선\s*(?:교체|연결|접촉)|케이블\s*(?:포설|교체)|22\.?9kV|COS|개폐기|피뢰기|완금|애자|절연\s*스틱",
        ),
        (
            "배전반·분전반·변압기",
            r"배전반|분전반|변압기|배전실|전기실|제어반|수배전반|차단기|큐비클|MCC|콘덴서|모터",
            r"배전반|분전반|변압기|배전실|전기실|제어반|수배전반|차단기|충전부",
            r"배전반|분전반|수배전반|변압기|배전실|전기실|변전실|제어반|판넬|패널|차단기|MCC|부스바|큐비클|콘덴서|수변전|모선|단자대|릴레이|인버터|UPS|배터리|충전부|누전\s*차단기",
        ),
        (
            "전기공구·용접기·임시전원",
            r"용접기|전기\s*공구|드릴|그라인더|조명|등기구|가로등|형광등|LED|전등|리드선|연장선|콘센트|코드",
            r"용접기|전기\s*공구|임시\s*전원|가설\s*전기|조명|전등|등기구|배선",
            r"용접기|아크\s*용접|홀더|전기\s*공구|전동\s*공구|그라인더|핸드\s*드릴|임시\s*전원|가설\s*전기|리드선|연장선|멀티탭|콘센트|플러그|조명|등기구|형광등|LED|전등|가로등|보안등|전구|피복|전선\s*피복|누전|합선|단락|배선\s*(?:작업|교체|연결)",
        ),
    ],
    "excavator": [
        (
            "버킷·부속장치 이탈·맞음",
            r"버킷|바가지|크램쉘|브레이커|퀵커플러|부속장치|집게|크러셔",
            r"버킷|바가지|브레이커|퀵커플러|부속장치|이탈|낙하",
            r"버킷|바가지|부속장치|어태치먼트|브레이커|압쇄기|크러셔|집게|퀵커플러|안전핀|링크|치아|이탈|떨어져|낙하|인양|줄걸이|슬링|달아|매달|암대|붐대|맞음|타격",
        ),
        (
            "전도·사면 깔림",
            r"암석|석축|옹벽|사면",
            r"전도|뒤집|전복|깔림|추락|사면|붕괴",
            r"전도|뒤집|전복|넘어져|넘어짐|깔림|굴러|추락|떨어져|사면|비탈|경사|계곡|옹벽|석축|무너|붕괴|토사|구덩이|수로|빠져|하천|침수|수렁|계단으로\s*내려|내리막|오르막|경사로|이동\s*중.{0,12}(?:넘어|뒤집|추락|전도)",
        ),
        (
            "후진·선회 충돌·협착",
            r"후진|선회|회전|충돌",
            r"후진|선회|충돌|부딪|협착|끼임|사각지대",
            r"후진|선회|회전|충돌|부딪|협착|끼임|치여|치임|사각\s*지대|후방|측면|접근|통행|보행|신호수|유도|카운터\s*웨이트|궤도|캐터필러|타이어|바퀴|벽체.{0,10}사이|구조물.{0,10}사이|굴착기.{0,12}사이",
        ),
    ],
}


def parse_fine_equipment(rec, eq_grp, admin_decisions=None, f=None):
    """
    Pure fine equipment parser for Top 14 active `eq_grp`s.
    Applies admin decision rules (`ADM-ROOF-01`, `ADM-CRANE-01`, `ADM-VEH-01`,
    `ADM-AWP-01`, `ADM-EDGE-01`) and preserves Read-Only factual fields verbatim.
    """
    empty_res = {
        "eq_sub_grp": "",
        "eq_part": "",
        "confidence": 0.0,
        "margin": 0.0,
        "candidates": [],
        "ambiguity_code": "",
        "admin_decision_id": "",
        "core_field_hit": False,
        "official_master_exact": False,
    }
    if eq_grp not in _ACTIVE_TOP14_SET:
        return empty_res

    admin = admin_decisions if admin_decisions is not None else load_admin_decisions()
    if f is None:
        f = _extract_core_and_body_fields(rec)
    raw_eq = f["raw_eq"]
    all_txt = f["all_txt"]
    core_txt = f["core_txt"]
    ov_txt = f["ov"]
    hz = f["hz"]
    official_exact = _check_official_master_exact(raw_eq)

    def _finalize(cands, eq_part="", admin_id="", force_sub="", force_conf=None, force_amb=""):
        if force_sub:
            conf = force_conf if force_conf is not None else 0.93
            top2 = cands[1]["score"] if len(cands) >= 2 else 0.0
            if not cands:
                cands = [{"eq_sub_grp": force_sub, "score": conf, "core_hit": True, "eq_hit": True, "tokens": [f"adm:{admin_id}" if admin_id else "rule"]}]
            margin = round(max(0.0, conf - top2), 3) if (cands and cands[0]["eq_sub_grp"] == force_sub) else 0.25
            return {
                "eq_sub_grp": force_sub,
                "eq_part": eq_part,
                "confidence": round(min(0.99, conf), 3),
                "margin": margin,
                "candidates": cands[:5],
                "ambiguity_code": force_amb,
                "admin_decision_id": admin_id,
                "core_field_hit": bool(cands[0].get("core_hit") if cands else True),
                "official_master_exact": official_exact,
            }
        if not cands:
            amb = force_amb or ("UNSEEN_TERM_CANDIDATE" if (raw_eq and raw_eq not in _FINE_GENERIC_EQ_SET and not official_exact) else "CAUSE_PARSE_LOW_CONF")
            return {
                "eq_sub_grp": "",
                "eq_part": eq_part,
                "confidence": 0.0,
                "margin": 0.0,
                "candidates": [],
                "ambiguity_code": amb,
                "admin_decision_id": "",
                "core_field_hit": False,
                "official_master_exact": official_exact,
            }
        top1 = cands[0]
        top2_score = cands[1]["score"] if len(cands) >= 2 else 0.0
        margin = round(max(0.0, top1["score"] - top2_score), 3)
        core_hit = bool(top1.get("core_hit"))
        amb = force_amb
        if not amb and len(cands) >= 2 and margin < 0.15 and not core_hit and not admin_id:
            amb = "AMBIGUOUS_MULTI_EQUIP"
        return {
            "eq_sub_grp": top1["eq_sub_grp"],
            "eq_part": eq_part,
            "confidence": round(top1["score"], 3),
            "margin": margin,
            "candidates": cands[:5],
            "ambiguity_code": amb,
            "admin_decision_id": admin_id,
            "core_field_hit": core_hit,
            "official_master_exact": official_exact,
        }

    # --- ADM-ROOF-01: roof_skylight direct fall surface priority ---
    if eq_grp == "roof_skylight":
        sky_pat = r"채광창|선라이트|썬라이트|채광판|투명\s*(?:판|패널|지붕)|폴리카보네이트|PC\s*채광|FRP\s*채광"
        solar_pat = r"태양광|솔라|PV\s*패널|태양전지"
        slate_pat = r"슬레이트|스레트|노후\s*지붕|석면\s*지붕|석면\s*슬레이트"
        sloped_pat = r"경사\s*지붕|RC\s*지붕|콘크리트\s*지붕|기와|함석|강판|칼라\s*강판|징크|아스팔트\s*슁글|슁글|처마|홈통|박공|아치형\s*지붕"
        panel_pat = r"판넬|패널|샌드위치|조립식|지붕\s*단부|지붕\s*끝|단부|천막|지붕\s*(?:위|공사|보수|교체|철거|작업)"

        # Combined template label ("지붕 채광판 등(선라이트, 슬레이트)") must inspect overview/core-aux first
        is_combined_label = bool(re.search(r"선라이트.*슬레이트|슬레이트.*선라이트", raw_eq))
        part_scan_txt = f"{f['core_aux_txt']} {ov_txt}" if is_combined_label else all_txt
        part_hits = []
        if re.search(solar_pat, part_scan_txt, re.I):
            part_hits.append("태양광")
        if re.search(r"판넬|패널|샌드위치", part_scan_txt, re.I):
            part_hits.append("판넬·패널")
        if re.search(slate_pat, part_scan_txt, re.I):
            part_hits.append("슬레이트")
        if re.search(r"처마|홈통|단부", part_scan_txt, re.I):
            part_hits.append("처마·지붕단부")
        eq_part = "·".join(dict.fromkeys(part_hits[:2]))

        roof_rules = [
            ("채광창(밟음·교체)", sky_pat, sky_pat, sky_pat),
            ("태양광 지붕", solar_pat, solar_pat, solar_pat),
            ("슬레이트·노후지붕", slate_pat, slate_pat, slate_pat),
            ("경사지붕·RC지붕", sloped_pat, sloped_pat, sloped_pat),
            ("판넬·지붕단부", panel_pat, panel_pat, panel_pat),
        ]
        cands = _score_fine_buckets(
            roof_rules, f, eq_weight=0.60, aux_weight=0.40, body_weight=0.35,
            skip_eq_for_combined=is_combined_label,
        )
        # Strict ADM-ROOF-01 precedence: skylight > solar > slate > sloped/RC > panel/edge
        sky_ov_or_core = bool(re.search(sky_pat, f"{f['core_aux_txt']} {ov_txt}", re.I))
        sky_direct_eq = bool(re.search(sky_pat, raw_eq, re.I)) and not is_combined_label
        if sky_ov_or_core or sky_direct_eq:
            # Ensure secondary roof material recorded in eq_part without overriding skylight
            if "채광창" not in eq_part:
                eq_part = f"채광창/{eq_part}" if eq_part else "채광창"
            return _finalize(
                cands, eq_part=eq_part, admin_id="ADM-ROOF-01",
                force_sub="채광창(밟음·교체)", force_conf=0.95,
            )
        # Combined template label with explicit slate/solar/panel in body or aux
        if is_combined_label:
            if re.search(solar_pat, f"{f['core_aux_txt']} {ov_txt}", re.I):
                return _finalize(cands, eq_part=eq_part, admin_id="ADM-ROOF-01", force_sub="태양광 지붕", force_conf=0.92)
            if re.search(slate_pat, f"{f['core_aux_txt']} {ov_txt}", re.I):
                return _finalize(cands, eq_part=eq_part, admin_id="ADM-ROOF-01", force_sub="슬레이트·노후지붕", force_conf=0.92)
            if re.search(sloped_pat, f"{f['core_aux_txt']} {ov_txt}", re.I):
                return _finalize(cands, eq_part=eq_part, admin_id="ADM-ROOF-01", force_sub="경사지붕·RC지붕", force_conf=0.88)
            if re.search(r"판넬|패널|샌드위치|지붕\s*단부", f"{f['core_aux_txt']} {ov_txt}", re.I):
                return _finalize(cands, eq_part=eq_part, admin_id="ADM-ROOF-01", force_sub="판넬·지붕단부", force_conf=0.88)
            # Genuinely unspecified between skylight and slate in combined template label
            return _finalize(
                [
                    {"eq_sub_grp": "채광창(밟음·교체)", "score": 0.68, "core_hit": False, "eq_hit": False, "tokens": ["eq:combined_label"]},
                    {"eq_sub_grp": "슬레이트·노후지붕", "score": 0.65, "core_hit": False, "eq_hit": False, "tokens": ["eq:combined_label"]},
                ],
                eq_part=eq_part, force_amb="AMBIGUOUS_MULTI_EQUIP",
            )
        if re.search(solar_pat, f"{core_txt} {ov_txt}", re.I):
            return _finalize(cands, eq_part=eq_part, admin_id="ADM-ROOF-01", force_sub="태양광 지붕", force_conf=0.93)
        if re.search(slate_pat, f"{core_txt} {ov_txt}", re.I):
            return _finalize(cands, eq_part=eq_part, admin_id="ADM-ROOF-01", force_sub="슬레이트·노후지붕", force_conf=0.93)
        if cands and cands[0]["score"] >= 0.80:
            return _finalize(cands, eq_part=eq_part, admin_id="ADM-ROOF-01")
        if cands and cands[0]["core_hit"]:
            return _finalize(cands, eq_part=eq_part, admin_id="ADM-ROOF-01", force_sub=cands[0]["eq_sub_grp"], force_conf=max(0.86, cands[0]["score"]))
        if cands and len(cands) == 1 and cands[0]["score"] >= 0.35:
            return _finalize(cands, eq_part=eq_part, admin_id="ADM-ROOF-01", force_sub=cands[0]["eq_sub_grp"], force_conf=0.83)
        return _finalize(cands, eq_part=eq_part)

    # --- ADM-CRANE-01: crane_rigging body primary + concurrent eq_part ---
    if eq_grp == "crane_rigging":
        tower_pat = r"타워\s*크레인|타워크레인|T/?C|텔레스코픽\s*케이지|캣헤드|카운터\s*지브|메인\s*지브"
        mobile_pat = r"이동식\s*크레인|카고\s*크레인|하이드로\s*크레인|크롤러\s*크레인|집게차|트럭\s*크레인|차량\s*탑재형\s*크레인|유압\s*크레인|기중기|스카이\s*크레인|맹꽁이"
        eq_part = _extract_crane_part(all_txt)
        crane_rules = [
            ("타워크레인", tower_pat, tower_pat, tower_pat),
            ("이동식·카고크레인", mobile_pat, mobile_pat, mobile_pat + r"|아웃트리거|아우트리거|화물차.{0,10}크레인|탑승설비.{0,10}크레인"),
        ]
        cands = _score_fine_buckets(crane_rules, f, eq_weight=0.68, aux_weight=0.48, body_weight=0.42)
        if not cands:
            # Generic '크레인'/'줄걸이 기구'/'와이어로프' without body distinction -> honest ambiguity
            return _finalize(
                [
                    {"eq_sub_grp": "이동식·카고크레인", "score": 0.62, "core_hit": False, "eq_hit": False, "tokens": ["generic_crane"]},
                    {"eq_sub_grp": "타워크레인", "score": 0.58, "core_hit": False, "eq_hit": False, "tokens": ["generic_crane"]},
                ],
                eq_part=eq_part,
                force_amb="AMBIGUOUS_MULTI_EQUIP",
            )
        if len(cands) == 1:
            return _finalize(
                cands, eq_part=eq_part, admin_id="ADM-CRANE-01",
                force_sub=cands[0]["eq_sub_grp"], force_conf=max(0.88, cands[0]["score"]),
            )
        if cands[0]["score"] - cands[1]["score"] >= 0.15 or cands[0]["eq_hit"]:
            return _finalize(
                cands, eq_part=eq_part, admin_id="ADM-CRANE-01",
                force_sub=cands[0]["eq_sub_grp"], force_conf=max(0.88, cands[0]["score"]),
            )
        return _finalize(cands, eq_part=eq_part, force_amb="AMBIGUOUS_MULTI_EQUIP")

    # --- ADM-VEH-01: forklift Main=situation, Sub=eq_part (body/part) ---
    if eq_grp == "forklift":
        eq_part = _extract_forklift_part(all_txt)
        is_elevated_fork = bool(re.search(
            r"포크.{0,18}(?:올라|탑승|서서|작업|고소|디디|밟)|(?:팔레트|파렛트|적재함|바스켓|발판).{0,18}(?:올라|탑승|태우|타고|올려).{0,22}(?:추락|떨어)|고소\s*작업.{0,16}지게차|지게차.{0,22}(?:올려|들어\s*올).{0,20}(?:떨어|추락)|포크\s*위|운반구.{0,12}지게차",
            all_txt,
        )) or (hz == "떨어짐" and bool(re.search(r"포크|팔레트|파렛트|높이|올라|탑승|상부|바스켓|발판", all_txt)) and not re.search(r"지게차가.{0,10}(?:떨어|추락|빠짐|수로)", all_txt))
        is_load_drop = bool(re.search(
            r"(?:적재물|중량물|화물|톤백|자재|코일|철판|철근|박스|파이프|파렛트|팔레트|석재|목재|합판|유리).{0,22}(?:떨어|낙하|쏟아|무너|붕괴|쓰러|넘어|맞음|깔림|굴러|쏠림|전도)|하역\s*(?:중|하던).{0,22}(?:떨어|쏟아|무너|깔림|맞음|전도|넘어)|지게차.{0,20}(?:적재|하역|인양).{0,20}(?:쏟아|무너|떨어|낙하)",
            all_txt,
        )) or (hz in ("물체에 맞음", "붕괴·무너짐") and not is_elevated_fork)
        is_collision_rollover = bool(re.search(
            r"후진|주행|이동\s*중|운행|운전\s*중|전도|뒤집|전복|부딪|충돌|치여|치임|끼임|협착|경사|수로|급회전|브레이크|밀려|넘어져.{0,8}깔|마스트.{0,12}끼|포크.{0,10}(?:끼|충돌|찔)|바퀴.{0,10}(?:깔|끼)",
            all_txt,
        )) or (hz in ("부딪힘", "끼임") and not is_elevated_fork)

        cands = []
        if is_elevated_fork:
            cands.append({"eq_sub_grp": "포크 위 고소작업 추락", "score": 0.94, "core_hit": True, "eq_hit": "포크" in core_txt, "tokens": ["sit:fork_elevated"]})
        if is_load_drop:
            sc = 0.91 if hz in ("물체에 맞음", "붕괴·무너짐") else (0.87 if "적재" in all_txt or "톤백" in all_txt or "자재" in all_txt else 0.82)
            cands.append({"eq_sub_grp": "적재물 낙하", "score": sc, "core_hit": hz in ("물체에 맞음", "붕괴·무너짐"), "eq_hit": False, "tokens": ["sit:load_drop"]})
        if is_collision_rollover:
            sc = 0.91 if hz in ("부딪힘", "끼임") else (0.89 if re.search(r"후진|주행|전복|뒤집|치여|충돌|밀려", all_txt) else 0.84)
            cands.append({"eq_sub_grp": "후진·주행 충돌·전도", "score": sc, "core_hit": hz in ("부딪힘", "끼임"), "eq_hit": False, "tokens": ["sit:drive_rollover"]})
        if not cands:
            if hz == "깔림·뒤집힘":
                cands.append({"eq_sub_grp": "후진·주행 충돌·전도", "score": 0.83, "core_hit": False, "eq_hit": False, "tokens": ["hz:crush_rollover"]})
            elif hz == "떨어짐":
                cands.append({"eq_sub_grp": "포크 위 고소작업 추락", "score": 0.81, "core_hit": False, "eq_hit": False, "tokens": ["hz:fall"]})
            else:
                return _finalize([], eq_part=eq_part)
        cands.sort(key=lambda x: -x["score"])
        # Only override tie when explicit elevated fork vs generic drop/collision
        if is_elevated_fork:
            return _finalize(cands, eq_part=eq_part, admin_id="ADM-VEH-01", force_sub="포크 위 고소작업 추락", force_conf=0.94)
        # Keep genuine load_drop vs rollover tie honest when overview mixes both without strong hz signal
        if len(cands) >= 2 and (cands[0]["score"] - cands[1]["score"] < 0.04) and not cands[0]["core_hit"]:
            return _finalize(cands, eq_part=eq_part, force_amb="AMBIGUOUS_MULTI_EQUIP")
        return _finalize(cands, eq_part=eq_part, admin_id="ADM-VEH-01", force_sub=cands[0]["eq_sub_grp"], force_conf=max(0.84, cands[0]["score"]))

    # --- ADM-VEH-01: cargo_vehicle Main=situation, Sub=eq_part (vehicle type) ---
    if eq_grp == "cargo_vehicle":
        eq_part = _extract_cargo_vehicle_part(all_txt)
        is_pinch_gate = bool(re.search(
            r"윙바디|게이트|뒷문|문짝|안전\s*지주|안전\s*블록|유압\s*(?:실린더|호스|장치|하강)|적재함.{0,16}(?:하강|내려|닫히|사이|끼|협착)|덤프.{0,18}(?:적재함|하강|정비|수리|끼|협착)|압착식?\s*진개차.{0,18}(?:덮개|끼|압착|하강)",
            all_txt,
        )) or (hz == "끼임" and bool(re.search(r"덤프|윙바디|게이트|적재함|진개차|트럭|차량", all_txt)))
        is_bed_fall = bool(re.search(
            r"적재함.{0,22}(?:위|올라|상차|하차|결박|천막|방수포|덮개|떨어|추락|내려오|작업)|(?:상차|하차|상하차).{0,22}(?:떨어|추락|발을\s*헛|미끄러)|천막|방수포|로프\s*결박|덮개\s*개폐|결박\s*작업.{0,16}(?:떨어|추락)",
            all_txt,
        )) or (hz == "떨어짐" and not re.search(r"차량이.{0,12}(?:절벽|계곡|추락|떨어|빠짐)", all_txt))
        is_backing_hit = bool(re.search(
            r"후진|주행|운행|운전\s*중|통행|보행|신호수|부딪|충돌|치여|치임|밀려|브레이크|경사|전도|전복|뒤집|깔림|주차|정차|고임목",
            all_txt,
        )) or hz in ("부딪힘", "깔림·뒤집힘")

        cands = []
        if is_pinch_gate:
            cands.append({"eq_sub_grp": "덤프·윙바디·게이트 끼임", "score": 0.93 if hz == "끼임" else 0.87, "core_hit": hz == "끼임" or bool(re.search(r"윙바디|게이트|뒷문|안전지주", all_txt)), "eq_hit": False, "tokens": ["sit:gate_pinch"]})
        if is_bed_fall:
            cands.append({"eq_sub_grp": "적재함 상하차 추락", "score": 0.93 if hz == "떨어짐" else 0.86, "core_hit": hz == "떨어짐", "eq_hit": False, "tokens": ["sit:bed_fall"]})
        if is_backing_hit:
            sc = 0.91 if hz == "부딪힘" else (0.88 if re.search(r"후진|보행|치여|밀려|전복|뒤집", all_txt) else 0.83)
            cands.append({"eq_sub_grp": "후진·통행 충돌", "score": sc, "core_hit": hz == "부딪힘", "eq_hit": False, "tokens": ["sit:backing_hit"]})
        if not cands:
            if hz in ("물체에 맞음", "붕괴·무너짐") and re.search(r"적재함|상차|하차|화물|결박", all_txt):
                cands.append({"eq_sub_grp": "적재함 상하차 추락", "score": 0.80, "core_hit": False, "eq_hit": False, "tokens": ["sit:loading"]})
            else:
                return _finalize([], eq_part=eq_part)
        cands.sort(key=lambda x: -x["score"])
        if len(cands) >= 2 and (cands[0]["score"] - cands[1]["score"] < 0.04) and not cands[0]["core_hit"]:
            return _finalize(cands, eq_part=eq_part, force_amb="AMBIGUOUS_MULTI_EQUIP")
        return _finalize(cands, eq_part=eq_part, admin_id="ADM-VEH-01", force_sub=cands[0]["eq_sub_grp"], force_conf=max(0.84, cands[0]["score"]))

    # --- ADM-AWP-01: awp vehicle-mounted (sky) vs scissor (vertical/indoor) ---
    if eq_grp == "awp":
        scissor_pat = r"시저형?|씨저형?|수직\s*형?|가위형|렌탈|과상승\s*방지|과상승|테이블\s*리프트|상부\s*구조물.{0,12}(?:끼|협착)|천장.{0,12}(?:끼|협착)|배관.{0,12}(?:끼|협착)|덕트.{0,12}(?:끼|협착)|H빔.{0,12}(?:끼|협착)|트러스.{0,12}(?:끼|협착)"
        truck_pat = r"차량\s*탑재형?|차량형|스카이차?|굴절식?|붐대|아웃트리거|아우트리거|사다리차|이삿짐|외벽\s*(?:도색|도장|작업|마감|보수|유리)|간판|가로수|전지|전주|전신주|특고압"
        awp_rules = [
            ("시저형(수직/실내)", scissor_pat, scissor_pat, scissor_pat + r"|실내|물류창고|공장\s*내|조명\s*교체|전기\s*배관"),
            ("차량탑재형(스카이차)", truck_pat, truck_pat, truck_pat + r"|지붕\s*구간|지붕\s*철골|창문을\s*통해"),
        ]
        cands = _score_fine_buckets(awp_rules, f, eq_weight=0.66, aux_weight=0.45, body_weight=0.38)
        if cands:
            top = cands[0]
            eq_part = (
                "과상승방지장치·가위형리프트"
                if top["eq_sub_grp"] == "시저형(수직/실내)"
                else "아웃트리거·붐대·작업대난간"
            )
            # Clear pinch against overhead structure on AWP strongly aligns with scissor mechanism
            if len(cands) == 1 or (top["score"] - cands[1]["score"] >= 0.15) or top["eq_hit"]:
                return _finalize(
                    cands, eq_part=eq_part, admin_id="ADM-AWP-01",
                    force_sub=top["eq_sub_grp"], force_conf=max(0.87, top["score"]),
                )
            return _finalize(cands, eq_part=eq_part, force_amb="AMBIGUOUS_MULTI_EQUIP")
        # Secondary high-precision clue: pure pinch/crushing against overhead beam vs boom/outrigger
        if hz == "끼임" and re.search(r"끼임|협착|상승|리모콘|조작|난간|보|철골|천장|가드레일", ov_txt):
            return _finalize(
                [{"eq_sub_grp": "시저형(수직/실내)", "score": 0.82, "core_hit": False, "eq_hit": False, "tokens": ["hz:pinch_overrise"]}],
                eq_part="과상승방지장치·가위형리프트", admin_id="ADM-AWP-01",
                force_sub="시저형(수직/실내)", force_conf=0.82,
            )
        # Otherwise generic '고소작업대'/'고소작업대(차)' with no subtype clue -> honest ambiguity
        return _finalize(
            [
                {"eq_sub_grp": "차량탑재형(스카이차)", "score": 0.60, "core_hit": False, "eq_hit": False, "tokens": ["generic_awp"]},
                {"eq_sub_grp": "시저형(수직/실내)", "score": 0.56, "core_hit": False, "eq_hit": False, "tokens": ["generic_awp"]},
            ],
            eq_part="", force_amb="AMBIGUOUS_MULTI_EQUIP",
        )

    # --- ADM-EDGE-01: edge_opening 3-way split ---
    if eq_grp == "edge_opening":
        cands = _score_fine_buckets(_FINE_BUCKET_RULES["edge_opening"], f, eq_weight=0.64, aux_weight=0.42, body_weight=0.35)
        if not cands:
            return _finalize([], eq_part="")
        top = cands[0]
        eq_part = (
            "개구부 덮개·방호난간(제43조)"
            if top["eq_sub_grp"] == "바닥·승강로·피트 개구부"
            else ("슬라브·옥상 단부 난간" if top["eq_sub_grp"] == "옥상·슬라브 단부" else "발판·가설통로·안전난간")
        )
        if top["eq_hit"] or len(cands) == 1 or (top["score"] - cands[1]["score"] >= 0.15):
            # Core opening/edge hit is ADM-EDGE-01 authoritative
            conf = max(0.86, top["score"]) if (top["eq_hit"] or top["core_hit"] or len(cands) == 1) else top["score"]
            return _finalize(cands, eq_part=eq_part, admin_id="ADM-EDGE-01", force_sub=top["eq_sub_grp"], force_conf=conf)
        return _finalize(cands, eq_part=eq_part, force_amb="AMBIGUOUS_MULTI_EQUIP")

    # --- ladder: A-frame vs straight/leaning ---
    if eq_grp == "ladder":
        a_pat = r"A형|a형|조경용|발붙임|접이식|말\s*사다리|우마"
        l_pat = r"일자형|일자|기댐|고정식|수직\s*사다리|연결\s*사다리"
        a_ctx = r"천장|조명|전등|형광등|LED|전선|배선|전지|전정|가지치기|벌목|수목|벽면|도장|마감|석고보드|간판|설치|교체|점검|청소|보수|덕트|배관|에어컨|실외기|선반|창문"
        l_ctx = r"올라가던|내려오던|오르던|내려가던|타고\s*(?:올라|내려)|이동\s*중|승강|옥상.{0,20}(?:사다리|올라|내려)|지붕.{0,20}(?:사다리|올라|내려)|맨홀.{0,15}사다리|탱크.{0,15}사다리|기대어|기대고|고정\s*사다리|수직\s*사다리|비계.{0,15}사다리|발판.{0,15}사다리"
        ladder_rules = [
            ("A형·발붙임 사다리 작업", a_pat, a_pat + "|" + a_ctx, a_pat + "|" + a_ctx),
            ("일자형·기댐 사다리 이동·작업", l_pat, l_pat + "|" + l_ctx, l_pat + "|" + l_ctx),
        ]
        cands = _score_fine_buckets(ladder_rules, f, eq_weight=0.68, aux_weight=0.40, body_weight=0.34)
        # Explicit A형 or 일자형/고정식 in raw_eq is authoritative
        if re.search(a_pat, raw_eq, re.I):
            return _finalize(cands, eq_part="A형 프레임·발판", force_sub="A형·발붙임 사다리 작업", force_conf=0.94)
        if re.search(l_pat, raw_eq, re.I):
            return _finalize(cands, eq_part="지주·고정/미끄럼방지장치", force_sub="일자형·기댐 사다리 이동·작업", force_conf=0.94)
        if not cands:
            return _finalize([], eq_part="")
        top = cands[0]
        eq_part = "A형 프레임·발판" if top["eq_sub_grp"] == "A형·발붙임 사다리 작업" else "지주·미끄럼방지장치"
        if len(cands) == 1 or (top["score"] - cands[1]["score"] >= 0.12):
            return _finalize(cands, eq_part=eq_part, force_sub=top["eq_sub_grp"], force_conf=max(0.84, top["score"]))
        return _finalize(cands, eq_part=eq_part, force_amb="AMBIGUOUS_MULTI_EQUIP")

    # --- Generic table-driven Top 14 groups ---
    rules = _FINE_BUCKET_RULES.get(eq_grp)
    if not rules:
        return empty_res

    cands = _score_fine_buckets(rules, f, eq_weight=0.62, aux_weight=0.42, body_weight=0.34)
    if not cands:
        # Secondary safe default for excavator crush/rollover/fall
        if eq_grp == "excavator" and hz in ("깔림·뒤집힘", "떨어짐", "붕괴·무너짐"):
            return _finalize(
                [{"eq_sub_grp": "전도·사면 깔림", "score": 0.82, "core_hit": False, "eq_hit": False, "tokens": [f"hz:{hz}"]}],
                eq_part="붐·암·궤도(차체)", force_sub="전도·사면 깔림", force_conf=0.82,
            )
        if eq_grp == "excavator" and hz in ("부딪힘", "끼임"):
            return _finalize(
                [{"eq_sub_grp": "후진·선회 충돌·협착", "score": 0.82, "core_hit": False, "eq_hit": False, "tokens": [f"hz:{hz}"]}],
                eq_part="후방 사각지대·선회부", force_sub="후진·선회 충돌·협착", force_conf=0.82,
            )
        if eq_grp == "excavator" and hz == "물체에 맞음":
            return _finalize(
                [{"eq_sub_grp": "버킷·부속장치 이탈·맞음", "score": 0.82, "core_hit": False, "eq_hit": False, "tokens": [f"hz:{hz}"]}],
                eq_part="버킷·퀵커플러", force_sub="버킷·부속장치 이탈·맞음", force_conf=0.82,
            )
        return _finalize([], eq_part="")

    top = cands[0]
    eq_part = ""
    if eq_grp == "excavator":
        eq_part = (
            "버킷·퀵커플러" if top["eq_sub_grp"] == "버킷·부속장치 이탈·맞음"
            else ("후방 사각지대·선회부" if top["eq_sub_grp"] == "후진·선회 충돌·협착" else "궤도·사면 지지부")
        )
    elif eq_grp == "formwork_shoring":
        eq_part = (
            "동바리·서포트·멍에" if top["eq_sub_grp"] == "동바리·서포트 붕괴/설치"
            else ("거푸집·핀·타이" if top["eq_sub_grp"] == "거푸집·알폼·갱폼 조립/해체" else "철근·타설배관")
        )
    elif eq_grp == "electrical":
        eq_part = (
            "전주·고압선로" if top["eq_sub_grp"] == "고압선·전주·배전선로 활선"
            else ("배전반·차단기·충전부" if top["eq_sub_grp"] == "배전반·분전반·변압기" else "절연피복·누전차단기")
        )
    elif eq_grp == "confined_space":
        eq_part = (
            "갈탄·열풍기·밀폐양생공간" if top["eq_sub_grp"] == "콘크리트 양생·갈탄"
            else ("맨홀·정화조·오폐수" if top["eq_sub_grp"] == "맨홀·정화조·오폐수" else "탱크·배관·반응조")
        )
    elif eq_grp == "hot_work_fire":
        eq_part = (
            "용접기·불티비산부" if top["eq_sub_grp"] == "용접·용단 불티"
            else ("탱크·드럼·가스용기" if top["eq_sub_grp"] == "탱크·드럼 잔류가스 폭발"
                  else ("유기용제·도료·환기설비" if top["eq_sub_grp"] == "도장·방수 유기용제" else "버너·열교환·가열부"))
        )
    elif eq_grp == "excavation_shoring":
        eq_part = (
            "관로·트렌치 벽면" if top["eq_sub_grp"] == "관로·트렌치 굴착"
            else ("버팀보·띠장·토류판" if top["eq_sub_grp"] == "흙막이·지보공 설치·해체" else "사면·옹벽·석축")
        )

    margin = round(max(0.0, top["score"] - (cands[1]["score"] if len(cands) >= 2 else 0.0)), 3)
    if top["eq_hit"] or top["core_hit"] or (len(cands) == 1 and top["score"] >= 0.34) or (margin >= 0.15 and top["score"] >= 0.34):
        boosted_conf = max(top["score"], 0.89 if top["eq_hit"] else (0.85 if top["core_hit"] else 0.82))
        return _finalize(cands, eq_part=eq_part, force_sub=top["eq_sub_grp"], force_conf=boosted_conf)

    return _finalize(cands, eq_part=eq_part, force_amb="AMBIGUOUS_MULTI_EQUIP")


_TASK_ACTION_RULES = [
    ("해체·철거", r"해체|철거|뜯어|제거(?!.*이물질)|파쇄|발파|철거\s*공사"),
    ("설치·조립", r"설치|조립|시공|부설|배근|포설|타설|거치|장착|연결|배선|결속|부착|덧씌|교체|재설치"),
    ("청소·이물질제거", r"청소|세척|세정|이물질|끼임\s*제거|준설|스케일|물청소|분진\s*제거|오니|정리"),
    ("점검·보수", r"점검|보수|수리|정비|확인|측정|시험|조정|도색|도장|방수|코킹|티칭|교정|유지\s*보수|누전\s*확인"),
    ("상하차·적재·운반", r"상차|하차|상하차|적재|하역|운반|인양|양중|옮기|내리던|올리던|투입|반출|출하|납품|결박|고정"),
    ("가공·절단·용접", r"용접|용단|절단|가공|연삭|연마|성형|재단|천공|굴착|터파기|혼합|배합|교반|전지|전정|벌목|조리"),
    ("이동·통행·운행", r"이동|통행|보행|운행|운전|주행|후진|내려오|올라가|승강|출입|건너|접근|하강|상승|출퇴근"),
]
_TASK_ACTION_COMPILED = tuple((action, re.compile(pat)) for action, pat in _TASK_ACTION_RULES)
_RE_TAIL_ACTION = re.compile(r"(?:작업|시공|설치|해체|보수|점검|조립|운행)$")
_RE_DOT_WS = re.compile(r"[·\s]+")


@lru_cache(maxsize=8192)
def _shorten_sub_process_detail(base_sp, eq_sub_grp, task_action):
    """Builds concise standardized `sub_process_detail` strictly <= 28 chars."""
    def _clean(s):
        s = _RE_PAREN_STRIP.sub("", str(s or "")).strip()
        return _RE_WS.sub(" ", s)

    sg = _clean(eq_sub_grp)
    ta = _clean(task_action)
    bp = _clean(base_sp)

    candidates = []
    if sg and ta:
        candidates.append(f"{sg} {ta}")
    if bp and ta:
        # Remove duplicate tail action words
        bp_short = _RE_TAIL_ACTION.sub("", bp).strip()
        if bp_short:
            candidates.append(f"{bp_short}·{ta}")
    if sg:
        candidates.append(sg)
    if bp:
        candidates.append(bp)

    for c in candidates:
        c = _RE_DOT_WS.sub(" ", c).strip() if len(c) > 28 else c.strip()
        if 0 < len(c) <= 28:
            return c
    if candidates:
        return candidates[0][:28].rstrip("· ")
    return ""


def parse_fine_process(rec, eq_grp, eq_sub_grp, f=None):
    """
    Pure fine process parser extracting standardized `task_action` (7 canonical actions)
    and concise `sub_process_detail` (<= 28 chars).
    """
    if f is None:
        f = _extract_core_and_body_fields(rec)
    head_txt = f"{f['core_aux_txt']} {f['sp']}".strip()
    body_txt = f["body_txt"]

    scored = []
    for action, pat_re in _TASK_ACTION_COMPILED:
        score = 0.0
        tokens = []
        m_h = pat_re.search(head_txt)
        if m_h:
            score += 0.50
            tokens.append(f"core:{m_h.group(0)[:14]}")
        m_b = pat_re.search(body_txt)
        if m_b:
            score += 0.42
            tokens.append(f"ov:{m_b.group(0)[:14]}")
        if score > 0:
            scored.append({"task_action": action, "score": round(min(0.98, score), 3), "tokens": tokens})

    scored.sort(key=lambda x: (-x["score"], x["task_action"]))
    if not scored:
        return {
            "sub_process_detail": _shorten_sub_process_detail(f["sp"], eq_sub_grp, ""),
            "task_action": "",
            "confidence": 0.0,
            "margin": 0.0,
            "candidates": [],
            "ambiguity_code": "AMBIGUOUS_MULTI_PROCESS",
        }

    top1 = scored[0]
    top2 = scored[1]["score"] if len(scored) >= 2 else 0.0
    margin = round(max(0.0, top1["score"] - top2), 3)
    amb = "AMBIGUOUS_MULTI_PROCESS" if (len(scored) >= 2 and margin < 0.08 and top1["score"] < 0.90) else ""
    detail = _shorten_sub_process_detail(f["sp"], eq_sub_grp, top1["task_action"])
    return {
        "sub_process_detail": detail,
        "task_action": top1["task_action"],
        "confidence": round(max(top1["score"], 0.80 if len(scored) == 1 else top1["score"]), 3),
        "margin": margin,
        "candidates": scored[:4],
        "ambiguity_code": amb,
    }


_CAUSE_MECHANISM_RULES_BY_EQ = defaultdict(list)
for _cm_label, _cm_pat, _cm_eq_filter in (
    ("개구부 덮개·방호난간 미설치·임의해체(제43조)", r"개구부.{0,20}(?:덮개|난간|미설치|열|옮기|파손|없|떨어)|엘리베이터\s*피트|승강기\s*피트|승강로.{0,15}추락|바닥\s*개구부", ("edge_opening",)),
    ("채광창·슬레이트 파손 및 안전발판·덮개 미설치(제45조)", r"채광창|선라이트|썬라이트|슬레이트.{0,18}(?:밟|파손|깨|붕괴|뚫|떨어)", ("roof_skylight",)),
    ("지붕 단부 안전난간·추락방호망·안전대 미착용(제45·42조)", r"지붕|태양광|판넬|처마|홈통", ("roof_skylight",)),
    ("과상승방지장치 미설치·오작동 협착(안전인증고시·제186조)", r"과상승|시저형?|씨저형?|수직형?|가위형|렌탈|상부\s*구조물.{0,12}(?:끼|협착)", ("awp",)),
    ("아웃트리거·지반침하 전도 또는 난간해체·안전대 미체결(제186조)", r"아웃트리거|아우트리거|스카이|차량\s*탑재|붐대|난간|안전대|고소작업대", ("awp",)),
    ("포크·팔레트 위 용도외 고소작업 추락(제171·172조)", r"포크|팔레트|파렛트|운반구|고소\s*작업", ("forklift",)),
    ("적재화물 과적·결속불량 낙하·붕괴(제173조)", r"적재물|중량물|화물|톤백|코일|자재.{0,16}(?:떨어|쏟아|무너|낙하|붕괴)", ("forklift", "cargo_vehicle")),
    ("적재함 상하차·덮개작업 추락 및 안전대 미체결(제42·173조)", r"적재함|상차|하차|상하차|천막|방수포|결박", ("cargo_vehicle",)),
    ("유압 안전지주 미설치·게이트/윙바디 하강 끼임(제176조)", r"윙바디|게이트|뒷문|안전\s*지주|안전\s*블록|유압|하강.{0,12}(?:끼|압착|협착)", ("cargo_vehicle", "vehicle_hydraulic_repair")),
    ("후진·주행 사각지대 충돌·유도자 미배치(제172·179조)", r"후진|주행|사각\s*지대|유도자|신호수|부딪|충돌|치여|치임|밀려", ("forklift", "cargo_vehicle", "excavator", "construction_machinery")),
    ("지게차 급회전·경사로 전도(제171조)", r"전도|뒤집|전복|급회전|경사|수로", ("forklift",)),
    ("줄걸이·와이어로프 파단 및 인양물 이탈·낙하(제163·146조)", r"줄걸이|와이어\s*로프|슬링|샤클|훅|해지장치|파단|이탈|낙하|인양물", ("crane_rigging", "overhead_hoist")),
    ("크레인 전도·아웃트리거 미설치·설치해체 붕괴(제140·146조)", r"타워\s*크레인|이동식\s*크레인|카고\s*크레인|아웃트리거|지반|선회|붕괴|전도", ("crane_rigging",)),
    ("버킷·퀵커플러 체결불량 이탈·낙하(제205조)", r"버킷|바가지|퀵커플러|부속장치|브레이커|이탈|낙하|인양", ("excavator",)),
    ("굴착기 선회·후진 협착 및 유도자 미배치(제200·204조)", r"후진|선회|회전|협착|끼임|부딪|충돌", ("excavator",)),
    ("굴착기 경사지·사면 전도 및 안전벨트 미착용(제198·199조)", r"전도|뒤집|전복|사면|경사|계곡|깔림|추락", ("excavator",)),
    ("용접·용단 불티 비산 및 가연물 미격리(제241조)", r"용접|용단|불티|그라인더|토치|절단", ("hot_work_fire",)),
    ("잔류가스·유증기 미제거(퍼지) 점화 폭발(제232·239조)", r"드럼|탱크|반응기|잔류\s*가스|유증기|가스\s*누출|LPG|LNG|수소|폭발|분진", ("hot_work_fire",)),
    ("유기용제 유증기 환기불량·점화원 착화(제232·239조)", r"신너|시너|도장|페인트|방수|우레탄|에폭시|유기\s*용제|점착제|접착제", ("hot_work_fire",)),
    ("가열·건조설비 과열·이상연소 화재(제232조)", r"보일러|가열로|용해로|건조기|소각로|버너|히터|오븐", ("hot_work_fire",)),
    ("산소·유해가스 농도 미측정 및 환기불량 질식(제618·619조의2)", r"황화수소|일산화탄소|갈탄|양생|질식|산소\s*결핍|맨홀|정화조|오폐수|저장\s*탱크|반응조|밀폐", ("confined_space",)),
    ("정전·검전·접지 미이행 충전부 접촉 감전(제319·321조)", r"감전|활선|충전부|고압선|특고압|전주|전신주|배전반|분전반|변압기|정전|누전|검전", ("electrical",)),
    ("굴착면 기울기 미준수·흙막이 미설치 붕괴(제339~345조)", r"흙막이|지보공|굴착|사면|토사|옹벽|석축|관로|트렌치|붕괴|무너", ("excavation_shoring",)),
    ("동바리·거푸집 조립불량·하중초과 붕괴(제13·42조)", r"동바리|서포트|거푸집|알폼|갱폼|철근|타설|붕괴|무너", ("formwork_shoring",)),
    ("운전 미정지·LOTO 미이행 회전체·로봇 끼임(제87~93조)", r"운전\s*정지|정지|청소|이물질|점검|수리|로봇|혼합기|교반기|롤러|압연|선반|밀링|CNC|둥근톱|연삭|끼임|말림", ("mixer_machine_tool",)),
    ("사다리 아웃트리거 미설치·상부 무리한 작업 추락(제42·24조)", r"사다리|A형|일자형|전도|발을\s*헛|미끄러|떨어|추락", ("ladder",)),
    ("안전난간·작업발판 미설치 및 안전대 미체결(제42·56조)", r"단부|슬라브|옥상|발코니|작업\s*발판|가설\s*통로|계단|난간|추락|떨어", ("edge_opening",)),
):
    _cm_re = re.compile(_cm_pat, re.I)
    for _cm_eg in _cm_eq_filter:
        _CAUSE_MECHANISM_RULES_BY_EQ[_cm_eg].append((_cm_label, _cm_re))
_CAUSE_MECHANISM_RULES_BY_EQ = {k: tuple(v) for k, v in _CAUSE_MECHANISM_RULES_BY_EQ.items()}

_CAUSE_RF_FALLBACK = {
    "RF_FALL_ROOF_SKYLIGHT": "지붕·채광창 안전발판·안전대 미착용 추락(제45조)",
    "RF_FALL_LADDER_AWP": "사다리·고소작업대 전도·난간해체 추락(제42·186조)",
    "RF_FALL_EDGE_OPENING": "단부·개구부 방호조치 미설치 추락(제42·43조)",
    "RF_PINCH_HYDRAULIC_DROP": "유압장치 안전지주 미설치 하강 끼임(제176조)",
    "RF_PINCH_NONSTOP_LOTO": "운전 미정지·방호장치 해체 끼임(제92·93조)",
    "RF_STRUCK_RIGGING_DROP": "인양물·달기구 파단·낙하 맞음(제146·163조)",
    "RF_STRUCK_VEHICLE_BLIND": "차량·기계 사각지대 충돌·전도 깔림(제171·172조)",
    "RF_COLLAPSE_EXCAVATION": "굴착면·지보공·동바리 붕괴(제339~345조)",
    "RF_FIRE_EXPLOSION_VAPOR": "화기·잔류가스·유증기 화재·폭발(제232·241조)",
    "RF_ELECTRIC_ARC_SHOCK": "무전압 미확인·절연 미이행 감전(제319·321조)",
    "RF_CONFINED_GAS_ASPHYX": "산소·유해가스 농도 미측정 질식(제618·619조의2)",
}


def parse_cause_mechanism(rec, eq_grp, rf_cat, eq_sub_grp, eq_part, f=None):
    """
    Parses direct root-cause mechanism grounded in Occupational Safety and Health Rules
    (제13/42/43/45/87~93/140~163/171~186/198~206/232~241/319~345/618~619조의2)
    and 「위험기계·기구 안전인증 고시」.
    """
    if f is None:
        f = _extract_core_and_body_fields(rec)
    txt = f["all_txt"]
    hz = f["hz"]

    for label, pat_re in _CAUSE_MECHANISM_RULES_BY_EQ.get(eq_grp, ()):
        m = pat_re.search(txt)
        if m:
            ev = [f"eq_grp:{eq_grp}", f"tok:{m.group(0).strip()[:20]}"]
            if eq_sub_grp:
                ev.append(f"sub:{eq_sub_grp}")
            if eq_part:
                ev.append(f"part:{eq_part}")
            return {"cause_mechanism": label, "confidence": 0.88, "evidence": ev}

    # Risk-factor fallback grounded in exact legal articles
    fb = _CAUSE_RF_FALLBACK.get(rf_cat)
    if fb:
        return {
            "cause_mechanism": fb,
            "confidence": 0.80,
            "evidence": [f"rf_cat:{rf_cat}", f"hz:{hz}"],
        }
    return {"cause_mechanism": "", "confidence": 0.0, "evidence": []}


def evaluate_fine_taxonomy_for_records(records, admin_decisions=None):
    """
    Runs Top 14 fine parsing + 3-tier fallback & promotion gate across `records`
    without mutating any Read-Only verbatim factual fields or parent classifications.
    Returns `{"records_meta": dict[id -> meta], "summary": dict}`.
    """
    admin = admin_decisions if admin_decisions is not None else load_admin_decisions()
    case_overrides = admin.get("case_overrides") or {}

    # Stage 1: Parse candidates for every record (extract core/body fields ONCE per record)
    prelim = []
    bucket_counts = Counter()
    _EMPTY_FE = {
        "eq_sub_grp": "", "eq_part": "", "confidence": 0.0, "margin": 0.0,
        "candidates": [], "ambiguity_code": "", "admin_decision_id": "",
        "core_field_hit": False, "official_master_exact": False,
    }
    for rec in records:
        eg = rec.get("eq_grp", "general_facility")
        rf = rec.get("rf_cat", "RF_DROWNING_OTHER")
        f = _extract_core_and_body_fields(rec)
        if eg in _ACTIVE_TOP14_SET:
            fe = parse_fine_equipment(rec, eg, admin_decisions=admin, f=f)
            fp = parse_fine_process(rec, eg, fe["eq_sub_grp"], f=f)
            cm = parse_cause_mechanism(rec, eg, rf, fe["eq_sub_grp"], fe["eq_part"], f=f)
            if fe["eq_sub_grp"] and fe["confidence"] >= 0.75:
                bucket_counts[(eg, fe["eq_sub_grp"])] += 1
        else:
            fe = _EMPTY_FE
            fp = parse_fine_process(rec, eg, "", f=f)
            cm = parse_cause_mechanism(rec, eg, rf, "", "", f=f)
        prelim.append((rec, eg, fe, fp, cm))

    # Stage 2: 3-tier promotion gate
    records_meta = {}
    tier_counts = Counter()
    reason_counts = Counter()
    eq_sub_counts = Counter()
    task_action_counts = Counter()
    cause_mech_counts = Counter()
    per_eq_grp = defaultdict(lambda: {"total": 0, "fine": 0, "ambiguous_deferred": 0, "parent_fallback": 0})
    top14_active_total = 0
    top14_fine_count = 0
    top14_ambiguous_count = 0
    deferred_15_count = 0

    for rec, eg, fe, fp, cm in prelim:
        rid = str(rec.get("id") or "")
        ov = (rec.get("overview_raw") or "").strip()
        raw_eq = ((rec.get("sif_meta") or {}).get("orgtNm") or rec.get("equipment") or "").strip()
        ov_insufficient = bool(len(ov) < 25 or _FINE_BOILERPLATE_RE.search(ov))

        mapping_tier = "parent_fallback"
        fallback_reason = "DEFERRED_NEXT_PHASE"
        eq_sub_grp = ""
        eq_part = ""
        sub_process_detail = ""
        task_action = fp["task_action"] if fp["confidence"] >= 0.42 else ""
        cause_mechanism = cm["cause_mechanism"] if cm["confidence"] >= 0.80 else ""
        fine_candidates = []

        if eg not in _ACTIVE_TOP14_SET:
            deferred_15_count += 1
            mapping_tier = "parent_fallback"
            fallback_reason = "DEFERRED_NEXT_PHASE"
        else:
            top14_active_total += 1
            override = case_overrides.get(rid)
            if isinstance(override, dict) and override.get("eq_sub_grp"):
                mapping_tier = "fine"
                fallback_reason = ""
                eq_sub_grp = str(override["eq_sub_grp"])
                eq_part = str(override.get("eq_part") if "eq_part" in override else fe["eq_part"])
                task_action = str(override.get("task_action") or task_action)
                sub_process_detail = str(
                    override.get("sub_process_detail")
                    or _shorten_sub_process_detail(rec.get("sub_process", ""), eq_sub_grp, task_action)
                )
                cause_mechanism = str(override.get("cause_mechanism") or cause_mechanism)
            elif ov_insufficient:
                mapping_tier = "ambiguous_deferred"
                fallback_reason = "RAW_TEXT_INSUFFICIENT"
                fine_candidates = fe["candidates"]
            elif (
                not fe["eq_sub_grp"]
                and raw_eq
                and raw_eq not in _FINE_GENERIC_EQ_SET
                and not fe["official_master_exact"]
            ):
                mapping_tier = "ambiguous_deferred"
                fallback_reason = "UNSEEN_TERM_CANDIDATE"
                fine_candidates = fe["candidates"]
            elif (
                len(fe["candidates"]) >= 2
                and fe["margin"] < 0.15
                and not fe["core_field_hit"]
                and not fe["admin_decision_id"]
            ):
                mapping_tier = "ambiguous_deferred"
                fallback_reason = "AMBIGUOUS_MULTI_EQUIP"
                fine_candidates = fe["candidates"]
            elif (
                fe["eq_sub_grp"]
                and fe["confidence"] >= 0.80
                and (fe["margin"] >= 0.15 or fe["core_field_hit"] or fe["admin_decision_id"])
                and (bucket_counts[(eg, fe["eq_sub_grp"])] >= 5 or fe["official_master_exact"] or fe["admin_decision_id"])
            ):
                mapping_tier = "fine"
                fallback_reason = ""
                eq_sub_grp = fe["eq_sub_grp"]
                eq_part = fe["eq_part"]
                sub_process_detail = _shorten_sub_process_detail(rec.get("sub_process", ""), eq_sub_grp, task_action)
            elif (
                fe["eq_sub_grp"]
                and fe["confidence"] >= 0.80
                and bucket_counts[(eg, fe["eq_sub_grp"])] < 5
                and not fe["official_master_exact"]
                and not fe["admin_decision_id"]
            ):
                mapping_tier = "ambiguous_deferred"
                fallback_reason = "FINE_MEASURE_SPARSE"
                fine_candidates = fe["candidates"]
            else:
                mapping_tier = "ambiguous_deferred"
                fallback_reason = fe["ambiguity_code"] or (
                    "AMBIGUOUS_MULTI_PROCESS" if fp["ambiguity_code"] == "AMBIGUOUS_MULTI_PROCESS" else "CAUSE_PARSE_LOW_CONF"
                )
                fine_candidates = fe["candidates"]

            if mapping_tier == "fine":
                top14_fine_count += 1
            else:
                top14_ambiguous_count += 1

        tier_counts[mapping_tier] += 1
        if fallback_reason:
            reason_counts[fallback_reason] += 1
        if eq_sub_grp:
            eq_sub_counts[f"{eg}:{eq_sub_grp}"] += 1
        if task_action:
            task_action_counts[task_action] += 1
        if cause_mechanism:
            cause_mech_counts[cause_mechanism] += 1
        per_eq_grp[eg]["total"] += 1
        per_eq_grp[eg][mapping_tier] += 1

        records_meta[rid] = {
            "id": rid,
            "eq_grp": eg,
            "eq_sub_grp": eq_sub_grp,
            "eq_part": eq_part,
            "sub_process_detail": sub_process_detail,
            "task_action": task_action,
            "cause_mechanism": cause_mechanism,
            "mapping_tier": mapping_tier,
            "fallback_reason": fallback_reason,
            "confidence": fe["confidence"],
            "margin": fe["margin"],
            "admin_decision_id": fe["admin_decision_id"],
            "_fine_candidates": fine_candidates,
        }

    summary = {
        "by_mapping_tier": {
            "fine": tier_counts.get("fine", 0),
            "parent_fallback": tier_counts.get("parent_fallback", 0),
            "ambiguous_deferred": tier_counts.get("ambiguous_deferred", 0),
        },
        "by_fallback_reason": dict(reason_counts.most_common()),
        "top14_active_total": top14_active_total,
        "top14_fine_count": top14_fine_count,
        "top14_fine_pct": round((top14_fine_count / top14_active_total * 100), 1) if top14_active_total else 0.0,
        "top14_ambiguous_count": top14_ambiguous_count,
        "top14_ambiguous_pct": round((top14_ambiguous_count / top14_active_total * 100), 1) if top14_active_total else 0.0,
        "deferred_15_count": deferred_15_count,
        "eq_sub_grp_counts": dict(eq_sub_counts.most_common()),
        "task_action_counts": dict(task_action_counts.most_common()),
        "cause_mechanism_counts": dict(cause_mech_counts.most_common()),
        "by_eq_grp": {eg: dict(stats) for eg, stats in sorted(per_eq_grp.items()) if eg in _ACTIVE_TOP14_SET},
    }
    return {"records_meta": records_meta, "summary": summary}


_RE_HEATSTROKE_SCAFF = re.compile(r"비계|사다리")


def enrich_records_with_taxonomy_and_sif_matching(records):
    """
    1) Preserves original pre-reclassification API provenance (`orig_cls` / `oc`) without
       modifying any Read-Only verbatim KOSHA fact fields (`overview_raw`, `hazard_factor`,
       `orgtNm`, `occurred_date`, `source_ref`, `sif_meta`, `title`).
    2) Restores pre-reclassification classification inputs from `orig_cls` on re-runs (CE-1),
       guaranteeing mathematical idempotency `f(f(x)) == f(x)`.
    3) Runs Top 14 fine taxonomy parsing & 3-tier fallback gate BEFORE building SIF indexes
       so Pass 2 matching leverages `eq_sub_grp`, `eq_part`, `task_action`, and `cause_mechanism`.
    4) Runs deterministic (CE-2), O(1)-bitmask 3-stage SIF official measure cross-matching
       strictly inside `(cand["industry"] == ind AND cand["eq_grp"] == eq_grp)` for BOTH
       `FATALITY` and `CASE`:
         - Stage 1A: Direct / learned co-occurrence / sub-process / fine-subtype high-precision match (`>= 88`)
         - Stage 1B: Exact `(ind, eq_grp, rf_cat)` bucket consensus match (`>= 2` SIF, score `85`+)
         - Stage 1C: Exact `(ind, eq_grp)` compatible hazard-type guard (`>= 2` SIF, score `82`+)
    """
    sif_by_ind_rf_eq = defaultdict(list)
    sif_by_ind_eq = defaultdict(list)
    sif_indexed_total = 0
    industry_moved = 0
    aux_upgraded_from_gf = 0
    aux_vague_evidence_tagged = 0

    # Pass 1A: Parent classification & SIF official measure deduplication
    for rec in records:
        st = rec.get("source_type", "CASE")

        # CE-1 (Idempotency): restore original pre-reclassification provenance from `orig_cls`
        # whenever present so `enrich(enrich(records)) == enrich(records)` bit-for-bit.
        # Non-SIF records have no real KOSHA 3-tier process path (`orig_sp_pr` is synthetic
        # `"업종 · 작업유형"`), so keep `orig_pr = ""` for CASE/FATALITY to prevent synthetic
        # legacy labels like `"철골·지붕 고소 작업"` from polluting `resolve_equip_group`.
        existing_oc = rec.get("orig_cls")
        if existing_oc and existing_oc.count("|") >= 2:
            orig_ind, orig_wt, orig_sp_pr = existing_oc.split("|", 2)
            orig_pr = (
                rec.get("process", "")
                if (st == "SIF" and ">" in (rec.get("process") or ""))
                else (orig_sp_pr if (st == "SIF" and ">" in orig_sp_pr) else "")
            )
            rec["industry"] = orig_ind
            rec["work_type"] = orig_wt
            rec["process"] = orig_pr
            rec["sub_process"] = ""
        else:
            orig_ind = rec.get("industry", "건설현장")
            orig_wt = rec.get("work_type", "")
            orig_sp = rec.get("sub_process", "")
            raw_pr = rec.get("process", "")
            orig_pr = raw_pr if (st == "SIF" and ">" in raw_pr) else ""
            rec["orig_cls"] = f"{orig_ind}|{orig_wt}|{raw_pr or orig_sp}"
            rec["process"] = orig_pr
            rec["sub_process"] = ""

        new_ind = resolve_industry_conservative(rec)
        if new_ind != orig_ind:
            industry_moved += 1

        hz = rec.get("hazard_type", "")
        ti = rec.get("title", "")
        ov = rec.get("overview_raw", "")
        hf = rec.get("hazard_factor", "")
        hw = rec.get("high_risk_work", "")
        eq = (rec.get("sif_meta") or {}).get("orgtNm") or rec.get("equipment") or ""

        # Hygiene for legacy synthetic FATALITY heatstroke fallback ("이동식 비계 및 사다리")
        if (
            st == "FATALITY"
            and hz == "이상온도·온열질환"
            and eq in ("이동식 비계 및 사다리", "비계 및 사다리", "")
            and not _RE_HEATSTROKE_SCAFF.search(f"{ti} {ov}")
        ):
            eq = "옥외·고온 작업환경"
            rec["equipment"] = eq

        eq_grp = resolve_equip_group(new_ind, orig_wt, eq, ti, ov, hz, hw, orig_pr)

        # Clear stale auxiliary metadata before fresh evaluation (idempotent)
        rec.pop("eq_inferred_from", None)
        rec.pop("eq_inferred_evidence", None)
        rec.pop("eq_residual_reason", None)

        raw_eq_stripped = eq.strip()
        is_vague_raw_eq = raw_eq_stripped in ("분류 불가", "분류불능", "기타")
        if eq_grp == "general_facility" or is_vague_raw_eq:
            aux_eq, aux_info = infer_auxiliary_equip_group(rec, eq_grp)
            if eq_grp == "general_facility":
                if aux_eq and aux_eq != "general_facility":
                    eq_grp = aux_eq
                    rec["eq_inferred_from"] = "overview_situation_aux"
                    rec["eq_inferred_evidence"] = aux_info
                    aux_upgraded_from_gf += 1
                else:
                    rec["eq_residual_reason"] = aux_info
            elif aux_eq and aux_eq != "general_facility":
                # Keep primary eq_grp intact while recording traceable auxiliary evidence
                rec["eq_inferred_from"] = "overview_situation_aux"
                rec["eq_inferred_evidence"] = aux_info
                aux_vague_evidence_tagged += 1

        rf_cat = resolve_risk_factor(hz, eq_grp, ti, ov, hf, eq)
        new_wt = resolve_work_type_granular(new_ind, eq_grp, rf_cat, rec)

        rec["industry"] = new_ind
        rec["work_type"] = new_wt
        if st == "FATALITY":
            rec["process"] = f"{new_ind} · {new_wt}"

        sp, p1, p2, p3 = resolve_sub_process(rec, eq_grp, rf_cat)
        sp = (sp or "").strip()
        if not sp:
            sp = new_wt or EQUIP_GROUP_LABEL.get(eq_grp, "일반·부대 작업")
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

        if new_ind in ("제조업", "서비스업") and not rec.get("sub_process"):
            _, _, sp_std = match_official_mfg_svc_process(rec, eq_grp, rf_cat)
            rec["sub_process"] = sp_std

        if st == "SIF":
            rec["measure_source"] = "kosha_sif_official"
            raw_pm = rec.get("preventive_measures") or []
            dedup_pm = []
            seen_pm = set()
            for x in raw_pm:
                m = canonicalize_measure_text(x)
                if not m:
                    continue
                k = _RE_MEASURE_NORM.sub("", m)
                if k not in seen_pm:
                    seen_pm.add(k)
                    dedup_pm.append(m)
            if dedup_pm:
                rec["preventive_measures"] = dedup_pm
        else:
            rec["measure_source"] = "equip_standard"
            rec.pop("preventive_measures", None)
            rec.pop("sif_match_ref", None)
            rec.pop("sif_match_score", None)

    # Pass 1B: Top 14 Fine Taxonomy Parsing & 3-Tier Hierarchical Fallback Gate
    fine_eval = evaluate_fine_taxonomy_for_records(records)
    fine_meta = fine_eval["records_meta"]
    for rec in records:
        rid = str(rec.get("id") or "")
        fm = fine_meta.get(rid)
        if not fm:
            continue
        rec["eq_sub_grp"] = fm["eq_sub_grp"]
        rec["eq_part"] = fm["eq_part"]
        rec["sub_process_detail"] = fm["sub_process_detail"]
        rec["task_action"] = fm["task_action"]
        rec["cause_mechanism"] = fm["cause_mechanism"]
        rec["mapping_tier"] = fm["mapping_tier"]
        rec["fallback_reason"] = fm["fallback_reason"]
        if fm["mapping_tier"] == "ambiguous_deferred":
            rec["_fine_candidates"] = fm["_fine_candidates"]
        else:
            rec.pop("_fine_candidates", None)

    # Load learned API dictionaries once BEFORE Pass 1C so candidate synonym keys are precomputed
    ref_master = load_kosha_ref_master()
    learned_mach = ref_master.get("learned_mach_to_eq") or {}
    learned_cooccur = ref_master.get("learned_sif_cooccur") or {}

    # Pass 1C: Build strict (industry, rf_cat, eq_grp) and (industry, eq_grp) SIF indexes
    # with O(1) bitmasks & pre-cleaned measures; sort buckets by canonical ID (CE-2).
    for rec in records:
        if rec.get("source_type") != "SIF":
            continue
        dedup_pm = rec.get("preventive_measures") or []
        if not dedup_pm:
            continue
        new_ind = rec["industry"]
        eq_grp = rec["eq_grp"]
        rf_cat = rec["rf_cat"]
        tg = rec["trade_grp"]
        sp = rec["sub_process"]
        p2 = rec.get("p2", "")
        p3 = rec.get("p3", "")
        hw = rec.get("high_risk_work", "")
        hz = rec.get("hazard_type", "")
        ti = rec.get("title", "")
        hf = rec.get("hazard_factor", "")
        eq = (rec.get("sif_meta") or {}).get("orgtNm") or rec.get("equipment") or ""
        eq_norm = _RE_WS.sub("", eq.lower())
        eq_nk = _norm_ref_key(eq_norm) if eq_norm else ""
        c_compact = _RE_WS.sub("", f"{eq} {sp} {hf} {ti} {hw} {p2} {p3}".lower())
        entry = {
            "id": rec["id"],
            "industry": new_ind,
            "eq_grp": eq_grp,
            "rf_cat": rf_cat,
            "trade_grp": tg,
            "sub_process": sp,
            "eq_norm": eq_norm,
            "eq_norm_key": eq_nk,
            "eq_cluster_mask": _compute_cluster_mask(eq_nk) if eq_nk else 0,
            "eq_mach_grp": learned_mach.get(eq_nk) if (eq_nk and learned_mach) else None,
            "eq_cooccur_grp": (
                learned_cooccur.get(f"{eq_nk}|{_norm_ref_key(hz)}")
                if (eq_nk and learned_cooccur)
                else None
            ),
            "p2": p2,
            "p3": p3,
            "hw": hw,
            "hazard_type": hz,
            "eq_sub_grp": rec.get("eq_sub_grp", ""),
            "eq_part": rec.get("eq_part", ""),
            "part_tokens": _part_tokens(rec.get("eq_part", "")),
            "task_action": rec.get("task_action", ""),
            "cause_mechanism": rec.get("cause_mechanism", ""),
            "mapping_tier": rec.get("mapping_tier", "parent_fallback"),
            "tok_mask": _extract_token_mask(c_compact),
            "pre_measures": _precompute_sif_measures(dedup_pm),
            "measures": dedup_pm,
        }
        sif_by_ind_rf_eq[(new_ind, rf_cat, eq_grp)].append(entry)
        sif_by_ind_eq[(new_ind, eq_grp)].append(entry)
        sif_indexed_total += 1

    # CE-2: Canonical ID sort guarantees permutation equivariance across all buckets
    for bucket in sif_by_ind_rf_eq.values():
        bucket.sort(key=lambda e: e["id"])
    for bucket in sif_by_ind_eq.values():
        bucket.sort(key=lambda e: e["id"])

    # Pass 2: Fine-Weighted 3-Stage Same-(industry, eq_grp) SIF -> FATALITY & CASE Official Measure Cross-Matching
    fat_total = 0
    fat_matched = 0
    case_total = 0
    case_matched = 0
    stage_1a = 0
    stage_1b = 0
    stage_1c = 0
    fine_target_total = 0
    fine_sif_exact_matched = 0
    fine_sif_part_matched = 0
    fine_sif_parent_fallback = 0
    fat_scores = []
    all_scores = []

    for rec in records:
        st = rec.get("source_type")
        if st not in ("FATALITY", "CASE"):
            continue
        if st == "FATALITY":
            fat_total += 1
        else:
            case_total += 1

        rf_cat = rec["rf_cat"]
        eq_grp = rec["eq_grp"]
        ind = rec["industry"]
        sp = rec["sub_process"]
        tg = rec["trade_grp"]
        hz_t = rec.get("hazard_type", "")
        eq_raw = (rec.get("equipment") or "").strip()
        eq_norm = _RE_WS.sub("", eq_raw.lower())
        target_text = f"{eq_raw} {rec.get('title', '')} {rec.get('overview_raw', '')}"
        target_compact = _RE_WS.sub("", target_text)
        target_tok_mask = _extract_token_mask(target_compact.lower())
        target_tok_cnt = target_tok_mask.bit_count()
        concrete_eq = eq_grp != "general_facility"

        t_mt = rec.get("mapping_tier", "parent_fallback")
        t_esg = rec.get("eq_sub_grp", "")
        t_ep = rec.get("eq_part", "")
        t_part_tokens = _part_tokens(t_ep)
        t_ta = rec.get("task_action", "")
        t_cm = rec.get("cause_mechanism", "")
        is_fine_target = bool(t_mt == "fine" and t_esg)
        if is_fine_target:
            fine_target_total += 1

        # Skip vague catch-all buckets unless strongly grounded by >= 2 specific tokens
        if not concrete_eq and target_tok_cnt < 2:
            continue

        target_special_mask = _compute_target_special_mask(target_compact)
        t_nk = _norm_ref_key(eq_norm) if eq_norm else ""
        t_cluster_mask = _compute_cluster_mask(t_nk) if t_nk else 0
        t_mach_hit = bool(concrete_eq and t_nk and learned_mach.get(t_nk) == eq_grp)
        t_cooccur_hit = bool(
            concrete_eq and t_nk and learned_cooccur.get(f"{t_nk}|{_norm_ref_key(hz_t)}") == eq_grp
        )
        eq_norm_ge2 = bool(eq_norm and len(eq_norm) >= 2)

        chosen = []
        top_score = 0
        top_ref_id = ""
        matched_stage = ""
        matched_fine_tier = ""  # "exact" | "part" | "parent_fallback"

        # Strict invariant pool for Stage 1A & 1B: same industry AND exact eq_grp AND exact rf_cat
        same_ir_eq_pool = sif_by_ind_rf_eq.get((ind, rf_cat, eq_grp), ())

        # ---- Stage 1A: Direct / Co-occurrence / Sub-process / Fine-Subtype High-Precision Match ----
        if same_ir_eq_pool and not (rf_cat in ("RF_DROWNING_OTHER", "RF_SLIP_TRIP_FALL") and target_tok_cnt < 2):
            scored_cands = []
            for cand in same_ir_eq_pool:
                shared_cnt = (target_tok_mask & cand["tok_mask"]).bit_count()
                c_eq_norm = cand["eq_norm"]
                eq_direct = bool(
                    eq_norm_ge2 and c_eq_norm and (eq_norm in c_eq_norm or c_eq_norm in eq_norm)
                )
                # O(1) exact equivalent of `_are_equip_synonyms`
                if t_nk and cand["eq_norm_key"]:
                    if t_cluster_mask & cand["eq_cluster_mask"]:
                        cooccur_confirmed = True
                    elif concrete_eq:
                        c_mach_hit = cand["eq_mach_grp"] == eq_grp
                        c_cooccur_hit = cand["eq_cooccur_grp"] == eq_grp
                        cooccur_confirmed = bool(
                            (t_mach_hit and c_mach_hit)
                            or (t_cooccur_hit and (c_cooccur_hit or c_mach_hit))
                            or (c_cooccur_hit and t_mach_hit)
                        )
                    else:
                        cooccur_confirmed = False
                else:
                    cooccur_confirmed = False

                same_sp = bool(sp and cand["sub_process"] == sp)
                same_tg = bool(tg and cand["trade_grp"] == tg)

                if is_fine_target:
                    is_esg_exact = cand["eq_sub_grp"] == t_esg
                    is_part_hit = bool(t_part_tokens and (t_part_tokens & cand["part_tokens"]))
                    is_ta_exact = bool(t_ta and cand["task_action"] == t_ta)
                    is_cm_exact = bool(t_cm and cand["cause_mechanism"] == t_cm)
                else:
                    is_esg_exact = False
                    is_part_hit = False
                    is_ta_exact = False
                    is_cm_exact = False

                if not (eq_direct or cooccur_confirmed or shared_cnt or same_sp or is_esg_exact or is_part_hit):
                    continue

                score = 83  # exact industry + exact rf_cat + exact eq_grp
                if eq_direct:
                    score += 10
                if cooccur_confirmed:
                    score += 8
                if same_sp:
                    score += 9
                if same_tg:
                    score += 4
                score += min(16, shared_cnt * 6)
                if concrete_eq:
                    score += 2
                if is_fine_target:
                    if is_esg_exact:
                        score += 14
                    if is_part_hit:
                        score += 6
                    if is_ta_exact:
                        score += 5
                    if is_cm_exact:
                        score += 8

                if score >= 88:
                    scored_cands.append((
                        score,
                        1 if is_esg_exact else 0,
                        1 if is_part_hit else 0,
                        1 if is_cm_exact else 0,
                        1 if is_ta_exact else 0,
                        cand,
                    ))

            if scored_cands:
                # CE-2: Strict total-order sort with uncapped relevance score + ascending `cand["id"]`
                scored_cands.sort(key=lambda x: (-x[0], -x[1], -x[2], -x[3], -x[4], x[5]["id"]))
                target_sub_guard = t_esg if is_fine_target else ""

                if is_fine_target:
                    fine_exact_cands = [x for x in scored_cands if x[1] == 1]
                    if fine_exact_cands:
                        top_exact_pool = [(100 if x[0] > 100 else x[0], x[5]) for x in fine_exact_cands[:30]]
                        cand_chosen = _select_consensus_measures_fast(
                            top_exact_pool,
                            eq_grp,
                            target_special_mask,
                            target_tok_mask,
                            hz_t,
                            allow_concise_actionable=False,
                            target_eq_sub_grp=target_sub_guard,
                        )
                        if cand_chosen:
                            chosen = cand_chosen
                            top_score = top_exact_pool[0][0]
                            top_ref_id = top_exact_pool[0][1]["id"]
                            matched_stage = "stage_1a"
                            matched_fine_tier = "exact"

                    if not chosen:
                        fine_part_cands = [x for x in scored_cands if x[1] == 1 or x[2] == 1]
                        if fine_part_cands and len(fine_part_cands) > len(fine_exact_cands):
                            top_part_pool = [(100 if x[0] > 100 else x[0], x[5]) for x in fine_part_cands[:30]]
                            cand_chosen = _select_consensus_measures_fast(
                                top_part_pool,
                                eq_grp,
                                target_special_mask,
                                target_tok_mask,
                                hz_t,
                                allow_concise_actionable=False,
                                target_eq_sub_grp=target_sub_guard,
                            )
                            if cand_chosen:
                                chosen = cand_chosen
                                top_score = top_part_pool[0][0]
                                top_ref_id = top_part_pool[0][1]["id"]
                                matched_stage = "stage_1a"
                                matched_fine_tier = "part"

                # Parent (ind, eq_grp, rf_cat) fallback pool (runs for non-fine targets or sparse fine buckets < 2 measures)
                if not chosen:
                    top_pool = [(100 if x[0] > 100 else x[0], x[5]) for x in scored_cands[:30]]
                    cand_chosen = _select_consensus_measures_fast(
                        top_pool,
                        eq_grp,
                        target_special_mask,
                        target_tok_mask,
                        hz_t,
                        allow_concise_actionable=False,
                        target_eq_sub_grp=target_sub_guard,
                    )
                    if cand_chosen:
                        chosen = cand_chosen
                        top_score = top_pool[0][0]
                        top_ref_id = top_pool[0][1]["id"]
                        matched_stage = "stage_1a"
                        if is_fine_target:
                            matched_fine_tier = "parent_fallback"

        # ---- Stage 1B: Exact (ind, eq_grp, rf_cat) Bucket Consensus Match ----
        if not chosen and concrete_eq and len(same_ir_eq_pool) >= 2:
            target_sub_guard = t_esg if is_fine_target else ""
            if is_fine_target:
                fine_1b_pool = [c for c in same_ir_eq_pool if c["eq_sub_grp"] == t_esg]
                if len(fine_1b_pool) >= 2:
                    ranked_fine_1b = sorted(
                        fine_1b_pool,
                        key=lambda c: (
                            -1 if (t_part_tokens and (t_part_tokens & c["part_tokens"])) else 0,
                            -1 if (t_cm and c["cause_mechanism"] == t_cm) else 0,
                            -1 if (t_ta and c["task_action"] == t_ta) else 0,
                            -1 if (sp and c["sub_process"] == sp) else 0,
                            -1 if (tg and c["trade_grp"] == tg) else 0,
                            -((target_tok_mask & c["tok_mask"]).bit_count()),
                            c["id"],
                        ),
                    )
                    top_fine_1b = [
                        (
                            min(
                                100,
                                85
                                + 14
                                + (6 if (t_part_tokens and (t_part_tokens & c["part_tokens"])) else 0)
                                + (5 if (t_ta and c["task_action"] == t_ta) else 0)
                                + (8 if (t_cm and c["cause_mechanism"] == t_cm) else 0),
                            ),
                            c,
                        )
                        for c in ranked_fine_1b[:40]
                    ]
                    cand_chosen = _select_consensus_measures_fast(
                        top_fine_1b,
                        eq_grp,
                        target_special_mask,
                        target_tok_mask,
                        hz_t,
                        allow_concise_actionable=True,
                        target_eq_sub_grp=target_sub_guard,
                    )
                    if cand_chosen:
                        chosen = cand_chosen
                        top_score = top_fine_1b[0][0]
                        top_ref_id = top_fine_1b[0][1]["id"]
                        matched_stage = "stage_1b"
                        matched_fine_tier = "exact"

            if not chosen:
                ranked_pool = sorted(
                    same_ir_eq_pool,
                    key=lambda c: (
                        -1 if (is_fine_target and c["eq_sub_grp"] == t_esg) else 0,
                        -1 if (is_fine_target and t_part_tokens and (t_part_tokens & c["part_tokens"])) else 0,
                        -1 if (sp and c["sub_process"] == sp) else 0,
                        -1 if (tg and c["trade_grp"] == tg) else 0,
                        -((target_tok_mask & c["tok_mask"]).bit_count()),
                        c["id"],
                    ),
                )
                top_pool_1b = [(85, c) for c in ranked_pool[:40]]
                cand_chosen = _select_consensus_measures_fast(
                    top_pool_1b,
                    eq_grp,
                    target_special_mask,
                    target_tok_mask,
                    hz_t,
                    allow_concise_actionable=True,
                    target_eq_sub_grp=target_sub_guard,
                )
                if cand_chosen:
                    chosen = cand_chosen
                    top_score = 85
                    top_ref_id = top_pool_1b[0][1]["id"]
                    matched_stage = "stage_1b"
                    if is_fine_target:
                        matched_fine_tier = "parent_fallback"

        # ---- Stage 1C: Exact (ind, eq_grp) Compatible Hazard-Type Guard ----
        if not chosen and concrete_eq:
            target_sub_guard = t_esg if is_fine_target else ""
            same_ie_hz_pool = [
                cand for cand in sif_by_ind_eq.get((ind, eq_grp), ())
                if _hazards_compatible(hz_t, cand["hazard_type"])
            ]
            if is_fine_target and len(same_ie_hz_pool) >= 2:
                fine_1c_pool = [c for c in same_ie_hz_pool if c["eq_sub_grp"] == t_esg]
                if len(fine_1c_pool) >= 2:
                    ranked_fine_1c = sorted(
                        fine_1c_pool,
                        key=lambda c: (
                            -1 if c["hazard_type"] == hz_t else 0,
                            -1 if (t_part_tokens and (t_part_tokens & c["part_tokens"])) else 0,
                            -1 if (t_cm and c["cause_mechanism"] == t_cm) else 0,
                            -1 if (t_ta and c["task_action"] == t_ta) else 0,
                            -1 if (sp and c["sub_process"] == sp) else 0,
                            -1 if (tg and c["trade_grp"] == tg) else 0,
                            -((target_tok_mask & c["tok_mask"]).bit_count()),
                            c["id"],
                        ),
                    )
                    top_fine_1c = [
                        (
                            min(
                                100,
                                82
                                + 14
                                + (6 if (t_part_tokens and (t_part_tokens & c["part_tokens"])) else 0)
                                + (5 if (t_ta and c["task_action"] == t_ta) else 0)
                                + (8 if (t_cm and c["cause_mechanism"] == t_cm) else 0),
                            ),
                            c,
                        )
                        for c in ranked_fine_1c[:40]
                    ]
                    cand_chosen = _select_consensus_measures_fast(
                        top_fine_1c,
                        eq_grp,
                        target_special_mask,
                        target_tok_mask,
                        hz_t,
                        allow_concise_actionable=True,
                        target_eq_sub_grp=target_sub_guard,
                    )
                    if cand_chosen:
                        chosen = cand_chosen
                        top_score = top_fine_1c[0][0]
                        top_ref_id = top_fine_1c[0][1]["id"]
                        matched_stage = "stage_1c"
                        matched_fine_tier = "exact"

            if not chosen and len(same_ie_hz_pool) >= 2:
                ranked_pool = sorted(
                    same_ie_hz_pool,
                    key=lambda c: (
                        -1 if (is_fine_target and c["eq_sub_grp"] == t_esg) else 0,
                        -1 if (is_fine_target and t_part_tokens and (t_part_tokens & c["part_tokens"])) else 0,
                        -1 if c["hazard_type"] == hz_t else 0,
                        -1 if (sp and c["sub_process"] == sp) else 0,
                        -1 if (tg and c["trade_grp"] == tg) else 0,
                        -((target_tok_mask & c["tok_mask"]).bit_count()),
                        c["id"],
                    ),
                )
                top_pool_1c = [(82, c) for c in ranked_pool[:40]]
                cand_chosen = _select_consensus_measures_fast(
                    top_pool_1c,
                    eq_grp,
                    target_special_mask,
                    target_tok_mask,
                    hz_t,
                    allow_concise_actionable=True,
                    target_eq_sub_grp=target_sub_guard,
                )
                if cand_chosen:
                    chosen = cand_chosen
                    top_score = 82
                    top_ref_id = top_pool_1c[0][1]["id"]
                    matched_stage = "stage_1c"
                    if is_fine_target:
                        matched_fine_tier = "parent_fallback"

        if len(chosen) >= 2 and top_ref_id:
            rec["preventive_measures"] = chosen
            rec["measure_source"] = "kosha_sif_matched"
            rec["sif_match_ref"] = top_ref_id
            rec["sif_match_score"] = top_score
            if matched_stage == "stage_1a":
                stage_1a += 1
            elif matched_stage == "stage_1b":
                stage_1b += 1
            elif matched_stage == "stage_1c":
                stage_1c += 1
            if is_fine_target:
                if matched_fine_tier == "exact":
                    fine_sif_exact_matched += 1
                elif matched_fine_tier == "part":
                    fine_sif_part_matched += 1
                else:
                    fine_sif_parent_fallback += 1
            if st == "FATALITY":
                fat_matched += 1
                fat_scores.append(top_score)
            else:
                case_matched += 1
            all_scores.append(top_score)

    # Compute official KOSHA 3-Master-DB alignment telemetry (read-only metadata)
    con_total = 0
    con_trade_aligned = 0
    con_sub_aligned = 0
    for r in records:
        if r.get("industry") == "건설현장":
            con_total += 1
            tr_off, sb_off = match_official_construction_process(r, r.get("eq_grp", ""))
            if tr_off:
                con_trade_aligned += 1
            if sb_off:
                con_sub_aligned += 1

    total_sif_tbm_synced = sif_indexed_total + fat_matched + case_matched

    return {
        "total_records": len(records),
        "kosha_ref_alignment": {
            "ref_loaded": ref_master["loaded"],
            "official_industry_codes": ref_master["industry_codes_count"],
            "official_machinery_items": ref_master["machinery_count"],
            "official_construction_processes": ref_master["construction_processes_count"],
            "construction_total": con_total,
            "construction_official_trade_aligned": con_trade_aligned,
            "construction_official_trade_pct": round((con_trade_aligned / con_total * 100), 1) if con_total else 0.0,
            "construction_official_sub_aligned": con_sub_aligned,
            "construction_official_sub_pct": round((con_sub_aligned / con_total * 100), 1) if con_total else 0.0,
        },
        "industry_reclassified": industry_moved,
        "aux_upgraded_from_general_facility": aux_upgraded_from_gf,
        "aux_vague_evidence_tagged": aux_vague_evidence_tagged,
        "sif_indexed": sif_indexed_total,
        "stage_1a": stage_1a,
        "stage_1b": stage_1b,
        "stage_1c": stage_1c,
        "fine_target_total": fine_target_total,
        "fine_sif_exact_matched": fine_sif_exact_matched,
        "fine_sif_part_matched": fine_sif_part_matched,
        "fine_sif_parent_fallback": fine_sif_parent_fallback,
        "fatality_total": fat_total,
        "fatality_sif_matched": fat_matched,
        "fatality_sif_match_pct": round((fat_matched / fat_total * 100), 1) if fat_total else 0.0,
        "fatality_avg_score": round(sum(fat_scores) / len(fat_scores), 1) if fat_scores else 0.0,
        "case_total": case_total,
        "case_sif_matched": case_matched,
        "case_sif_match_pct": round((case_matched / case_total * 100), 1) if case_total else 0.0,
        "total_sif_tbm_synced": total_sif_tbm_synced,
        "avg_score": round(sum(all_scores) / len(all_scores), 1) if all_scores else 0.0,
        "fine_taxonomy_summary": fine_eval["summary"],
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

    # Auxiliary equipment inference telemetry
    aux_upgraded_total = 0
    aux_upgraded_vague = 0
    aux_residual_reasons = Counter()
    aux_vague_total = 0
    aux_vague_resolved = 0
    aux_vague_residual_gf = 0

    # Standard 3-tier process tree: ind -> wt -> trade -> sub_process -> (count, official_source)
    std_wt_totals = defaultdict(Counter)
    std_wt_trades = defaultdict(lambda: defaultdict(lambda: defaultdict(lambda: {"count": 0, "official_ref": "", "subs": Counter(), "sub_sources": {}})))

    for r in records:
        ind = r.get("industry", "건설현장")
        wt = r.get("work_type", "")
        sp = (r.get("sub_process") or "").strip() or wt
        tg = r.get("trade_grp", "")
        eg = r.get("eq_grp", "general_facility")
        rf = r.get("rf_cat", "RF_DROWNING_OTHER")

        by_ind_wt_sp[ind][wt][sp] += 1
        if tg:
            by_ind_tg[ind][tg] += 1
        eq_counts[eg] += 1
        rf_counts[rf] += 1
        lg_counts[r.get("legal_grp", "")] += 1
        ms_counts[r.get("measure_source", "equip_standard")] += 1
        source_counts[r.get("source_type", "CASE")] += 1

        # Auxiliary equipment inference summary
        raw_eq_s = ((r.get("sif_meta") or {}).get("orgtNm") or r.get("equipment") or "").strip()
        is_vague = raw_eq_s in ("분류 불가", "분류불능", "기타")
        if r.get("eq_inferred_from") == "overview_situation_aux":
            aux_upgraded_total += 1
            if is_vague:
                aux_upgraded_vague += 1
        if eg == "general_facility":
            rr = r.get("eq_residual_reason") or "NO_MACHINERY_MENTION"
            aux_residual_reasons[rr] += 1
        if is_vague:
            aux_vague_total += 1
            if eg != "general_facility":
                aux_vague_resolved += 1
            else:
                aux_vague_residual_gf += 1

        # Standard process tree (all 3 industries)
        std_wt_totals[ind][wt] += 1
        if ind == "건설현장":
            tr_off, sb_off = match_official_construction_process(r, eg)
            trade_name = tr_off or tg or "일반·가설·기타 건설공사"
            sub_name = sp or sb_off or wt
            official_ref = f"construction_processes:{tr_off}" if tr_off else f"taxonomy_canonical:{trade_name}"
            official_source = "construction_processes" if (tr_off or sb_off) else "taxonomy_canonical"
        else:
            p1_std, p2_std, sp_std, src_lbl = _match_official_mfg_svc_process_with_source(r, eg, rf)
            trade_name = p2_std or tg or p1_std
            sub_name = sp or sp_std or wt
            official_ref = f"industry_codes:{p1_std}>{p2_std}" if "industry_codes" in src_lbl else f"{src_lbl}:{trade_name}"
            official_source = src_lbl

        slot = std_wt_trades[ind][wt][trade_name]
        slot["count"] += 1
        if not slot["official_ref"]:
            slot["official_ref"] = official_ref
        slot["subs"][sub_name] += 1
        if sub_name not in slot["sub_sources"]:
            slot["sub_sources"][sub_name] = official_source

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

    standard_process_tree = {}
    for ind in ("건설현장", "제조업", "서비스업"):
        if ind not in std_wt_totals:
            continue
        standard_process_tree[ind] = {}
        for wt, wt_total in std_wt_totals[ind].most_common():
            trade_entries = []
            for t_name, slot in sorted(std_wt_trades[ind][wt].items(), key=lambda kv: -kv[1]["count"]):
                sub_entries = [
                    {
                        "name": s_name,
                        "count": s_cnt,
                        "official_source": slot["sub_sources"].get(s_name, "taxonomy_canonical"),
                    }
                    for s_name, s_cnt in slot["subs"].most_common()
                ]
                trade_entries.append({
                    "name": t_name,
                    "count": slot["count"],
                    "official_ref": slot["official_ref"],
                    "sub_processes": sub_entries,
                })
            standard_process_tree[ind][wt] = {
                "total": wt_total,
                "trades": trade_entries,
            }

    trade_groups = {
        ind: [{"name": name, "count": cnt} for name, cnt in cnts.most_common()]
        for ind, cnts in by_ind_tg.items()
    }

    ms_dict = match_stats or {}
    aux_equipment_inference = {
        "upgraded_count": aux_upgraded_total,
        "upgraded_from_general_facility": ms_dict.get("aux_upgraded_from_general_facility", aux_upgraded_total),
        "vague_evidence_tagged": ms_dict.get("aux_vague_evidence_tagged", 0),
        "upgraded_from_vague_equipment": aux_upgraded_vague,
        "residual_general_facility_count": eq_counts.get("general_facility", 0),
        "residual_reasons": {
            "NO_MACHINERY_MENTION": aux_residual_reasons.get("NO_MACHINERY_MENTION", 0),
            "VAGUE_RAW_OVERVIEW": aux_residual_reasons.get("VAGUE_RAW_OVERVIEW", 0),
            "NON_STANDARD_OBJECT": aux_residual_reasons.get("NON_STANDARD_OBJECT", 0),
        },
        "vague_equipment_summary": {
            "total": aux_vague_total,
            "inferred_success": aux_vague_resolved,
            "residual_general_facility": aux_vague_residual_gf,
        },
    }

    # Fine taxonomy summary (uses already-attached record metadata when present, else computes cleanly)
    fine_summary = ms_dict.get("fine_taxonomy_summary")
    if not isinstance(fine_summary, dict):
        if any(r.get("mapping_tier") for r in records):
            f_tiers = Counter()
            f_reasons = Counter()
            f_eq_subs = Counter()
            f_actions = Counter()
            f_causes = Counter()
            t14_tot = t14_fine = t14_amb = def_15 = 0
            for r in records:
                eg_r = r.get("eq_grp", "general_facility")
                mt = r.get("mapping_tier") or ("ambiguous_deferred" if eg_r in _ACTIVE_TOP14_SET else "parent_fallback")
                fr = r.get("fallback_reason") or ""
                f_tiers[mt] += 1
                if fr:
                    f_reasons[fr] += 1
                if r.get("eq_sub_grp"):
                    f_eq_subs[f"{eg_r}:{r['eq_sub_grp']}"] += 1
                if r.get("task_action"):
                    f_actions[r["task_action"]] += 1
                if r.get("cause_mechanism"):
                    f_causes[r["cause_mechanism"]] += 1
                if eg_r in _ACTIVE_TOP14_SET:
                    t14_tot += 1
                    if mt == "fine":
                        t14_fine += 1
                    else:
                        t14_amb += 1
                else:
                    def_15 += 1
            fine_summary = {
                "by_mapping_tier": {
                    "fine": f_tiers.get("fine", 0),
                    "parent_fallback": f_tiers.get("parent_fallback", 0),
                    "ambiguous_deferred": f_tiers.get("ambiguous_deferred", 0),
                },
                "by_fallback_reason": dict(f_reasons.most_common()),
                "top14_active_total": t14_tot,
                "top14_fine_count": t14_fine,
                "top14_fine_pct": round((t14_fine / t14_tot * 100), 1) if t14_tot else 0.0,
                "top14_ambiguous_count": t14_amb,
                "top14_ambiguous_pct": round((t14_amb / t14_tot * 100), 1) if t14_tot else 0.0,
                "deferred_15_count": def_15,
                "eq_sub_grp_counts": dict(f_eq_subs.most_common()),
                "task_action_counts": dict(f_actions.most_common()),
                "cause_mechanism_counts": dict(f_causes.most_common()),
            }
        else:
            fine_summary = evaluate_fine_taxonomy_for_records(records)["summary"]

    return {
        "format": "kosha-taxonomy-v1",
        "updated_at": updated_at,
        "totals": {
            "all": len(records),
            "by_source": dict(source_counts),
            "by_measure_source": dict(ms_counts),
        },
        "sif_fatality_matching": match_stats,
        "aux_equipment_inference": aux_equipment_inference,
        "fine_taxonomy_summary": fine_summary,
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
        "standard_process_tree": standard_process_tree,
        "shards": shard_stats,
    }
