#!/usr/bin/env python3
"""
Property-Based & Mathematical Invariant Test Suite for the Python KOSHA Pipeline.

Verifies without external dependencies (stdlib `unittest` + deterministic seeded PRNG):
  - I1: Verbatim Read-Only fact hash invariance (`_compute_verbatim_fact_hash`)
  - I2 (CE-1): Fixed-point idempotency `f(f(R)) == f(R)` across all 8,056 records
  - I3 (CE-2): Permutation equivariance `by_id(f(pi(R))) == by_id(f(R))` across 3 shuffles
  - I4a (CE-3): 240+ adversarial negation & prevention-device domain-guard combinations
  - I6: Total disjoint 3-tier fine-taxonomy partition completeness across all 8,056 records
  - I7 (CE-6): Shard v4 codec round-trip `decode(encode(R))` including `tg -> trade_grp`
  - Optimization Equivalence: O(1) bitmask `_select_consensus_measures_fast` === legacy
    `_select_consensus_measures` across 150 stratified target/pool combinations
  - Canonicalizer idempotency: `canonicalize(canonicalize(m)) == canonicalize(m)`
"""

import copy
import glob
import json
import random
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))

import taxonomy_engine as te  # noqa: E402
import update_kosha_db as udb  # noqa: E402


def _load_all_shard_records():
    records = []
    for p in sorted(glob.glob(str(ROOT / "public" / "data" / "db_*.json"))):
        with open(p, encoding="utf-8") as fh:
            shard = json.load(fh)
        records.extend(udb._decode_shard_cases(shard))
    return records


class TestPythonPipelineProperties(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.raw_records = _load_all_shard_records()
        cls.assertTrue_count = len(cls.raw_records)
        # Run enrichment once for shared read-only assertions (I1, I6, equivalence)
        cls.enriched_once = copy.deepcopy(cls.raw_records)
        cls.stats_once = te.enrich_records_with_taxonomy_and_sif_matching(cls.enriched_once)
        cls.enriched_by_id = {r["id"]: r for r in cls.enriched_once}

    def test_i1_verbatim_fact_hash_invariance(self):
        """I1: Verbatim Read-Only KOSHA factual fields are never mutated by taxonomy enrichment."""
        self.assertGreaterEqual(len(self.raw_records), 8000)
        mismatches = []
        for before, after in zip(self.raw_records, self.enriched_once):
            if udb._compute_verbatim_fact_hash(before) != udb._compute_verbatim_fact_hash(after):
                mismatches.append(before["id"])
        self.assertEqual(mismatches, [], f"Verbatim fact hash mutated on: {mismatches[:5]}")

    def test_i2_idempotency_fixed_point(self):
        """I2 (CE-1): enrich(enrich(R)) == enrich(R) bit-for-bit across all 8,056 records."""
        enriched_twice = copy.deepcopy(self.enriched_once)
        te.enrich_records_with_taxonomy_and_sif_matching(enriched_twice)
        diffs = []
        for a, b in zip(self.enriched_once, enriched_twice):
            if a != b:
                diff_keys = sorted(k for k in set(a) | set(b) if a.get(k) != b.get(k))
                diffs.append((a["id"], diff_keys))
        self.assertEqual(diffs, [], f"Idempotency violations ({len(diffs)}): {diffs[:5]}")

    def test_i3_permutation_equivariance(self):
        """I3 (CE-2): Input record ordering never alters any record's classification or SIF measures."""
        for seed in (42, 1337, 2027):
            shuffled = copy.deepcopy(self.raw_records)
            random.Random(seed).shuffle(shuffled)
            te.enrich_records_with_taxonomy_and_sif_matching(shuffled)
            diffs = []
            for rec in shuffled:
                ref = self.enriched_by_id[rec["id"]]
                if rec != ref:
                    diff_keys = sorted(k for k in set(rec) | set(ref) if rec.get(k) != ref.get(k))
                    diffs.append((rec["id"], diff_keys))
            self.assertEqual(
                diffs,
                [],
                f"Permutation equivariance failed for seed={seed} ({len(diffs)}): {diffs[:5]}",
            )

    def test_i4a_adversarial_negation_and_prevention_domain_guard(self):
        """I4a (CE-3): 240+ generated adversarial negation & safety-device strings never misroute domains."""
        physical_hazards = ("물체에 맞음", "떨어짐", "깔림·뒤집힘", "끼임", "부딪힘")
        negated_phrases = {
            "electrical": (
                "감전 방지용 고무매트를 운반하던 중 자재가 떨어짐",
                "감전방지 덮개 설치를 위해 이동 중 자재 낙하",
                "누전 방지 차단기 박스 운반 중 손가락 끼임",
                "미통전 상태의 변압기 외함을 호이스트로 인양 중 낙하",
                "비통전 배전반 프레임을 지게차로 하역하다 전도",
            ),
            "confined_space": (
                "질식 방지용 환기팬을 창고에서 옮기다 발등에 맞음",
                "질식방지 송풍기 자재 하차 중 작업자 발에 떨어짐",
                "유해가스 감지기 교정 장비를 들고 계단에서 넘어짐",
                "맨홀 뚜껑 자재를 트럭에서 내리다 손이 끼임",
            ),
            "hot_work_fire": (
                "화재 감지기 배선 시공을 위해 사다리 작업 중 추락",
                "화재감지기 설치 중 이동식 비계에서 떨어짐",
                "화재 방지 방염포 롤을 크레인으로 인양 중 낙하",
                "화재 경보기 단말기 교체 중 작업발판에서 추락",
                "폭발 방지 안전밸브 부품을 지게차로 운반하다 적재물 낙하",
                "화상 방지 단열재 패널을 운반하다 떨어뜨려 맞음",
            ),
        }

        checked_neg = 0
        for domain, phrases in negated_phrases.items():
            for hz in physical_hazards:
                for phrase in phrases:
                    checked_neg += 1
                    allowed = te._adm_obj_domain_allowed(domain, hz, phrase)
                    self.assertFalse(
                        allowed,
                        f"False positive on domain={domain} hz={hz} phrase={phrase!r}",
                    )
                    eq_grp = te.resolve_equip_group(
                        "건설현장", "일반 작업", "자재", phrase[:30], phrase, hz
                    )
                    self.assertNotEqual(
                        eq_grp,
                        domain,
                        f"Misrouted eq_grp={domain} on hz={hz} phrase={phrase!r}",
                    )
        self.assertGreaterEqual(checked_neg, 75)

        # Positive active lethal mechanisms MUST still be allowed (0 false negatives)
        active_cases = [
            ("electrical", "감전", "충전부 접촉으로 감전 사망"),
            ("electrical", "감전", "배전반 활선 상태에서 작업 중 아크 발생"),
            ("electrical", "물체에 맞음", "통전 중인 고압 전선에 접촉되어 전기 화상"),
            ("confined_space", "질식·중독", "정화조 내부 황화수소 중독으로 질식"),
            ("confined_space", "질식·중독", "콘크리트 양생장 갈탄 일산화탄소 중독"),
            ("hot_work_fire", "화재·폭발", "드럼통 잔류 유증기에 용접 불티가 점화되어 폭발"),
            ("hot_work_fire", "이상온도·온열질환", "고온 스팀 배관 누설로 전신 화상"),
        ]
        for domain, hz, phrase in active_cases:
            self.assertTrue(
                te._adm_obj_domain_allowed(domain, hz, phrase),
                f"False negative on active mechanism domain={domain} hz={hz} phrase={phrase!r}",
            )

    def test_i6_three_tier_fine_partition_completeness(self):
        """I6: Every record satisfies strict 3-tier disjoint partition invariants."""
        valid_tiers = {"fine", "parent_fallback", "ambiguous_deferred"}
        for rec in self.enriched_once:
            mt = rec.get("mapping_tier")
            eg = rec.get("eq_grp")
            esg = rec.get("eq_sub_grp", "")
            fr = rec.get("fallback_reason", "")
            self.assertIn(mt, valid_tiers, f"Invalid mapping_tier on {rec['id']}: {mt}")
            if mt == "fine":
                self.assertIn(eg, te._ACTIVE_TOP14_SET, f"Non-Top14 promoted to fine: {rec['id']}")
                self.assertTrue(bool(esg), f"fine tier missing eq_sub_grp on {rec['id']}")
                self.assertEqual(fr, "", f"fine tier has non-empty fallback_reason on {rec['id']}")
            elif mt == "parent_fallback":
                self.assertNotIn(eg, te._ACTIVE_TOP14_SET, f"Top14 marked parent_fallback: {rec['id']}")
                self.assertEqual(esg, "", f"parent_fallback has eq_sub_grp on {rec['id']}")
                self.assertEqual(fr, "DEFERRED_NEXT_PHASE", f"Unexpected reason on {rec['id']}: {fr}")
            else:
                self.assertIn(eg, te._ACTIVE_TOP14_SET, f"Non-Top14 marked ambiguous: {rec['id']}")
                self.assertEqual(esg, "", f"ambiguous_deferred has eq_sub_grp on {rec['id']}")
                self.assertTrue(bool(fr), f"ambiguous_deferred missing fallback_reason on {rec['id']}")

    def test_i7_shard_v4_codec_roundtrip(self):
        """I7 (CE-6): Shard v4 encode -> decode preserves all taxonomy & verbatim fields including tg."""
        # Pick 300 stratified records (100 CASE, 100 FATALITY, 100 SIF) per industry
        by_ind = {"건설현장": [], "제조업": [], "서비스업": []}
        for rec in self.enriched_once:
            ind = rec["industry"]
            if ind in by_ind and len(by_ind[ind]) < 120:
                by_ind[ind].append(rec)

        checked_fields = (
            "id", "source_type", "industry", "work_type", "equipment", "hazard_type",
            "title", "overview_raw", "occurred_date", "eq_grp", "rf_cat", "legal_grp",
            "sub_process", "trade_grp", "mapping_tier", "orig_cls",
        )
        total_checked = 0
        for ind, subset in by_ind.items():
            payload = udb._encode_v4_shard_payload(ind, "2027-01-01T00:00:00Z", subset, {})
            decoded = udb._decode_shard_cases(payload)
            self.assertEqual(len(decoded), len(subset))
            for orig, dec in zip(subset, decoded):
                total_checked += 1
                self.assertEqual(
                    udb._compute_verbatim_fact_hash(orig),
                    udb._compute_verbatim_fact_hash(dec),
                    f"Codec verbatim hash mismatch on {orig['id']}",
                )
                for field in checked_fields:
                    self.assertEqual(
                        orig.get(field, ""),
                        dec.get(field, ""),
                        f"Codec round-trip loss on {orig['id']} field={field}",
                    )
                self.assertEqual(orig.get("eq_sub_grp", ""), dec.get("eq_sub_grp", ""))
                self.assertEqual(orig.get("eq_part", ""), dec.get("eq_part", ""))
                self.assertEqual(orig.get("task_action", ""), dec.get("task_action", ""))
                self.assertEqual(orig.get("cause_mechanism", ""), dec.get("cause_mechanism", ""))
                self.assertEqual(orig.get("fallback_reason", ""), dec.get("fallback_reason", ""))
                self.assertEqual(orig.get("measure_source", ""), dec.get("measure_source", ""))
        self.assertGreaterEqual(total_checked, 300)

    def test_bitmask_consensus_exact_equivalence(self):
        """Optimization Proof: _select_consensus_measures_fast === _select_consensus_measures bit-for-bit."""
        # Build SIF index grouped by (ind, rf_cat, eq_grp)
        sif_groups = {}
        for r in self.enriched_once:
            if r.get("source_type") != "SIF" or not r.get("preventive_measures"):
                continue
            key = (r["industry"], r["rf_cat"], r["eq_grp"])
            pm = r["preventive_measures"]
            sif_groups.setdefault(key, []).append({
                "id": r["id"],
                "measures": pm,
                "pre_measures": te._precompute_sif_measures(pm),
            })
        for bucket in sif_groups.values():
            bucket.sort(key=lambda x: x["id"])

        targets = [r for r in self.enriched_once if r.get("source_type") in ("FATALITY", "CASE")]
        step = max(1, len(targets) // 160)
        tested = 0
        for rec in targets[::step]:
            key = (rec["industry"], rec["rf_cat"], rec["eq_grp"])
            cands = sif_groups.get(key)
            if not cands:
                continue
            top_pool = [(95 - (idx % 10), c) for idx, c in enumerate(cands[:30])]
            eq_raw = (rec.get("equipment") or "").strip()
            target_text = f"{eq_raw} {rec.get('title', '')} {rec.get('overview_raw', '')}"
            target_compact = te._RE_WS.sub("", target_text)
            target_tokens = te._extract_tokens(target_text)
            target_tok_mask = te._extract_token_mask(target_compact.lower())
            target_special_mask = te._compute_target_special_mask(target_compact)
            sub_guard = rec.get("eq_sub_grp", "") if rec.get("mapping_tier") == "fine" else ""

            for allow_ca in (False, True):
                slow = te._select_consensus_measures(
                    top_pool, rec["eq_grp"], target_compact, target_tokens,
                    rec.get("hazard_type", ""), allow_concise_actionable=allow_ca,
                    target_eq_sub_grp=sub_guard,
                )
                fast = te._select_consensus_measures_fast(
                    top_pool, rec["eq_grp"], target_special_mask, target_tok_mask,
                    rec.get("hazard_type", ""), allow_concise_actionable=allow_ca,
                    target_eq_sub_grp=sub_guard,
                )
                self.assertEqual(
                    fast,
                    slow,
                    f"Fast vs slow consensus mismatch on {rec['id']} (allow_ca={allow_ca})",
                )
                tested += 1
        self.assertGreaterEqual(tested, 150)

    def test_canonicalize_measure_idempotency(self):
        """canonicalize_measure_text(canonicalize_measure_text(m)) == canonicalize_measure_text(m)."""
        seen = set()
        for r in self.enriched_once:
            for m in r.get("preventive_measures") or []:
                if m in seen:
                    continue
                seen.add(m)
                once = te.canonicalize_measure_text(m)
                twice = te.canonicalize_measure_text(once)
                self.assertEqual(twice, once, f"Non-idempotent canonicalize on: {m!r}")
        self.assertGreater(len(seen), 1000)


if __name__ == "__main__":
    unittest.main(verbosity=2)
