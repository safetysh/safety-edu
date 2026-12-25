import { AccidentCase, MeasureSourceFilter, TaxonomyFilter } from '../types/safety';

/**
 * Canonical 5-axis taxonomy labels synchronized 1:1 with `scripts/taxonomy_engine.py`
 * and `public/data/taxonomy_index.json` (kosha-shard-v4).
 */
export const EQUIP_GROUP_LABELS: Record<string, string> = {
  system_scaffold: '시스템·강관·외부 비계',
  hanging_scaffold: '달비계·곤돌라·외벽 로프',
  mobile_scaffold: '이동식 비계·말비계',
  ladder: '이동식·A형 사다리',
  awp: '고소작업대·스카이차',
  roof_skylight: '지붕·채광창·패널',
  steel_structure: '철골·H형강·데크플레이트',
  edge_opening: '단부·개구부·작업발판',
  crane_rigging: '타워·이동식 크레인·줄걸이',
  overhead_hoist: '천장크레인·호이스트·윈치',
  elevator_lift: '승강기·건설용·주차 리프트',
  forklift: '지게차·물류 하역장비',
  cargo_vehicle: '화물차·트레일러·덤프트럭',
  motorcycle_delivery: '이륜차·배달·오토바이',
  vehicle_hydraulic_repair: '차량·기계 유압 정비·리프트',
  excavator: '굴착기·토공 장비',
  construction_machinery: '도로·항타·건설기계',
  excavation_shoring: '굴착사면·흙막이·관로',
  formwork_shoring: '거푸집·동바리·철근',
  press_forming: '프레스·사출·절곡·전단기',
  conveyor_rotary: '컨베이어·이송설비',
  mixer_machine_tool: '혼합기·로봇·공작·절단기',
  waste_crusher: '폐기물 파쇄·압축·선별기',
  confined_space: '밀폐공간·저장탱크·맨홀',
  hot_work_fire: '화기·용접·가열설비·인화물',
  electrical: '전기·배전반·변압기·전로',
  forestry_agri: '임업·벌목·농업·축산 기계',
  kitchen_food: '주방·조리·식품가공 기구',
  general_facility: '일반 건물·현장 설비',
};

export const RISK_FACTOR_LABELS: Record<string, string> = {
  RF_FALL_ROOF_SKYLIGHT: '지붕·채광창 파손 추락',
  RF_FALL_SCAFFOLD: '비계·작업발판 해체·이탈 추락',
  RF_FALL_LADDER_AWP: '사다리·고소작업대 전도·오사용 추락',
  RF_FALL_STEEL_STRUCTURE: '철골·고소 구조물 이동 추락',
  RF_FALL_EDGE_OPENING: '단부·개구부 방호 미설치 추락',
  RF_PINCH_HYDRAULIC_DROP: '유압·적재함·리프트 하강 끼임',
  RF_PINCH_PRESS_GUARD: '프레스·성형기 방호 미작동 끼임',
  RF_PINCH_NONSTOP_LOTO: '운전 미정지·LOTO 미이행 끼임',
  RF_STRUCK_RIGGING_DROP: '인양물·달기구 파단 낙하 맞음',
  RF_STRUCK_VEHICLE_BLIND: '차량·건설기계 사각지대 충돌·깔림',
  RF_STRUCK_OBJECT_COLLAPSE: '적재물·자재·벌도목 전도·낙하 맞음',
  RF_COLLAPSE_EXCAVATION: '굴착사면·흙막이·거푸집 붕괴',
  RF_FIRE_EXPLOSION_VAPOR: '유증기·잔류가스·화기 화재·폭발',
  RF_ELECTRIC_ARC_SHOCK: '충전부 접촉·무전압 미확인 감전·아크',
  RF_CONFINED_GAS_ASPHYX: '밀폐공간 산소결핍·유해가스 질식·중독',
  RF_SLIP_TRIP_FALL: '바닥 미끄러짐·계단·전도 넘어짐',
  RF_THERMAL_CHEM_BURN: '고온 유체·화학물질·열탕 화상·접촉',
  RF_DROWNING_OTHER: '익사·수상·기타 중대재해',
};

export const MEASURE_SOURCE_FILTER_OPTIONS: Array<{
  id: MeasureSourceFilter;
  label: string;
}> = [
  { id: 'ALL', label: '전체 대책' },
  { id: 'kosha_sif_official', label: 'SIF 원문' },
  { id: 'kosha_sif_matched', label: 'SIF 권고 매칭' },
  { id: 'equip_standard', label: '표준 가이드' },
];

export const EMPTY_TAXONOMY_FILTER: TaxonomyFilter = {
  equipGroup: '',
  tradeGroup: '',
  riskFactorCode: '',
  subProcess: '',
};

export function getEquipGroupLabel(code?: string): string {
  if (!code) return '';
  return EQUIP_GROUP_LABELS[code] || code;
}

export function getRiskFactorLabel(code?: string): string {
  if (!code) return '';
  return RISK_FACTOR_LABELS[code] || code;
}

export function hasActiveTaxonomyFilter(filter?: TaxonomyFilter | null): boolean {
  if (!filter) return false;
  return Boolean(
    filter.equipGroup || filter.tradeGroup || filter.riskFactorCode || filter.subProcess
  );
}

export function countActiveTaxonomyFilters(filter?: TaxonomyFilter | null): number {
  if (!filter) return 0;
  let n = 0;
  if (filter.equipGroup) n += 1;
  if (filter.tradeGroup) n += 1;
  if (filter.riskFactorCode) n += 1;
  if (filter.subProcess) n += 1;
  return n;
}

/** Counts active secondary precision filter axes (tradeGroup, subProcess, riskFactorCode) excluding primary equipGroup. */
export function countPrecisionSubFilters(filter?: TaxonomyFilter | null): number {
  if (!filter) return 0;
  let n = 0;
  if (filter.tradeGroup) n += 1;
  if (filter.subProcess) n += 1;
  if (filter.riskFactorCode) n += 1;
  return n;
}

export function matchesTaxonomyFilter(
  c: AccidentCase,
  filter?: TaxonomyFilter | null
): boolean {
  if (!filter) return true;
  if (filter.equipGroup && c.equip_group !== filter.equipGroup) return false;
  if (filter.tradeGroup && c.trade_group !== filter.tradeGroup) return false;
  if (filter.riskFactorCode && c.risk_factor_code !== filter.riskFactorCode) return false;
  if (filter.subProcess && c.sub_process !== filter.subProcess) return false;
  return true;
}

/**
 * Prunes any taxonomy axis whose value has 0 matching records under `scopedCases`
 * (validating in priority order: equipGroup -> tradeGroup -> subProcess -> riskFactorCode),
 * preventing stale hidden filters from trapping <select> controls in a 0-result state.
 */
export function pruneTaxonomyFilter(
  scopedCases: AccidentCase[],
  filter: TaxonomyFilter
): TaxonomyFilter {
  if (!hasActiveTaxonomyFilter(filter) || scopedCases.length === 0) {
    return filter;
  }

  let nextEq = filter.equipGroup;
  if (nextEq && !scopedCases.some((c) => c.equip_group === nextEq)) {
    nextEq = '';
  }

  let nextTg = filter.tradeGroup;
  if (
    nextTg &&
    !scopedCases.some(
      (c) => (!nextEq || c.equip_group === nextEq) && c.trade_group === nextTg
    )
  ) {
    nextTg = '';
  }

  let nextSp = filter.subProcess;
  if (
    nextSp &&
    !scopedCases.some(
      (c) =>
        (!nextEq || c.equip_group === nextEq) &&
        (!nextTg || c.trade_group === nextTg) &&
        c.sub_process === nextSp
    )
  ) {
    nextSp = '';
  }

  let nextRf = filter.riskFactorCode;
  if (
    nextRf &&
    !scopedCases.some(
      (c) =>
        (!nextEq || c.equip_group === nextEq) &&
        (!nextTg || c.trade_group === nextTg) &&
        (!nextSp || c.sub_process === nextSp) &&
        c.risk_factor_code === nextRf
    )
  ) {
    nextRf = '';
  }

  if (
    nextEq === filter.equipGroup &&
    nextTg === filter.tradeGroup &&
    nextRf === filter.riskFactorCode &&
    nextSp === filter.subProcess
  ) {
    return filter;
  }
  return {
    equipGroup: nextEq,
    tradeGroup: nextTg,
    riskFactorCode: nextRf,
    subProcess: nextSp,
  };
}

export interface TaxonomyFacetOption {
  value: string;
  label: string;
  count: number;
}

export interface ComputedTaxonomyFacets {
  equipGroups: TaxonomyFacetOption[];
  tradeGroups: TaxonomyFacetOption[];
  riskFactors: TaxonomyFacetOption[];
  subProcesses: TaxonomyFacetOption[];
  matchedCount: number;
}

export function getIndustryProcessAxisLabels(industry?: string): {
  tradeLabel: string;
  subProcessLabel: string;
} {
  if (industry === '제조업') {
    return { tradeLabel: '제조 공정군', subProcessLabel: '단위공정' };
  }
  if (industry === '서비스업') {
    return { tradeLabel: '서비스 업무군', subProcessLabel: '단위작업' };
  }
  return { tradeLabel: '공종', subProcessLabel: '세부공정' };
}

/**
 * Computes cascading cross-filtered taxonomy facet counts from a scoped case list.
 * Each axis is filtered by the other active axes so users can freely switch sibling
 * options while still seeing accurate live counts.
 */
export function computeTaxonomyFacets(
  scopedCases: AccidentCase[],
  filter: TaxonomyFilter,
  maxSubProcesses = 60
): ComputedTaxonomyFacets {
  const eqCounts = new Map<string, number>();
  const tgCounts = new Map<string, number>();
  const rfCounts = new Map<string, number>();
  const spCounts = new Map<string, number>();
  let matchedCount = 0;

  for (let i = 0; i < scopedCases.length; i++) {
    const c = scopedCases[i];
    const matchEq = !filter.equipGroup || c.equip_group === filter.equipGroup;
    const matchTg = !filter.tradeGroup || c.trade_group === filter.tradeGroup;
    const matchRf = !filter.riskFactorCode || c.risk_factor_code === filter.riskFactorCode;
    const matchSp = !filter.subProcess || c.sub_process === filter.subProcess;

    if (matchEq && matchTg && matchRf && matchSp) {
      matchedCount += 1;
    }
    if (matchTg && matchRf && matchSp && c.equip_group) {
      eqCounts.set(c.equip_group, (eqCounts.get(c.equip_group) || 0) + 1);
    }
    if (matchEq && matchRf && matchSp && c.trade_group) {
      tgCounts.set(c.trade_group, (tgCounts.get(c.trade_group) || 0) + 1);
    }
    if (matchEq && matchTg && matchSp && c.risk_factor_code) {
      rfCounts.set(c.risk_factor_code, (rfCounts.get(c.risk_factor_code) || 0) + 1);
    }
    if (matchEq && matchTg && matchRf && c.sub_process) {
      spCounts.set(c.sub_process, (spCounts.get(c.sub_process) || 0) + 1);
    }
  }

  const equipGroups = Array.from(eqCounts.entries())
    .map(([value, count]) => ({ value, label: getEquipGroupLabel(value), count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'ko'));

  const tradeGroups = Array.from(tgCounts.entries())
    .map(([value, count]) => ({ value, label: value, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'ko'));

  const riskFactors = Array.from(rfCounts.entries())
    .map(([value, count]) => ({ value, label: getRiskFactorLabel(value), count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'ko'));

  const allSubProcesses = Array.from(spCounts.entries())
    .map(([value, count]) => ({ value, label: value, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'ko'));

  const subProcesses = allSubProcesses.slice(0, maxSubProcesses);
  if (
    filter.subProcess &&
    !subProcesses.some((opt) => opt.value === filter.subProcess)
  ) {
    const selected = allSubProcesses.find((opt) => opt.value === filter.subProcess);
    if (selected) {
      subProcesses.unshift(selected);
    }
  }

  return { equipGroups, tradeGroups, riskFactors, subProcesses, matchedCount };
}
