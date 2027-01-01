#!/usr/bin/env python3
"""
Zero-External-API automated regression test suite for safety-edu code health.

Covers:
  1. ADM-OBJ-01 object-vs-cause classification (체인블럭 변압기 인양 사례)
  2. `_adm_obj_domain_allowed` guards across electrical / confined_space / hot_work_fire
  3. `public/data/refs_legal.json` stats consistency (`laws_count == law_count == len(laws_by_id)`)
  4. MOLEG drift scanner coverage for canonical slogan and TBM blocks
  5. Frontend hazard compatibility & slogan alignment via `npx tsx`
  6. AST check: zero unused imports and zero bare `except:` across all `scripts/*.py`
"""

import ast
import glob
import json
import subprocess
import sys
import unittest
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
SCRIPTS_DIR = REPO_ROOT / "scripts"
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import audit_moleg_drift  # noqa: E402
import taxonomy_engine  # noqa: E402


class TestSafetyEduHealthRegressions(unittest.TestCase):
    def test_adm_obj_01_transformer_hoist_case(self) -> None:
        title = "체인블럭으로 변압기 인양 중 고정볼트 파손으로 물체에 맞음"
        overview = (
            "경북 경산시 사업장에서 체인블럭을 사용하여 변압기를 인양하던 중 "
            "고정볼트가 파손되어 낙하하는 변압기에 맞아 사망"
        )
        eq_grp = taxonomy_engine.resolve_equip_group(
            industry="제조업",
            work_type="",
            equipment="변압기",
            title=title,
            overview=overview,
            hazard_type="물체에 맞음",
        )
        self.assertEqual(eq_grp, "overhead_hoist")
        legal_grp = taxonomy_engine.resolve_legal_group(
            {
                "industry": "제조업",
                "work_type": "타워크레인·이동식크레인 양중 작업",
                "hazard_type": "물체에 맞음",
                "equipment": "변압기",
                "title": title,
                "overview_raw": overview,
            },
            eq_grp=eq_grp,
            rf_cat="RF_STRUCK_RIGGING_DROP",
        )
        self.assertEqual(legal_grp, "천장크레인·호이스트 작업")
        self.assertNotIn("전기", legal_grp)

    def test_adm_obj_domain_allowed_guards(self) -> None:
        guard = taxonomy_engine._adm_obj_domain_allowed
        # Electrical
        self.assertFalse(guard("electrical", "물체에 맞음", "변압기 인양 중 고정볼트 파손"))
        self.assertTrue(guard("electrical", "감전", "배전반 점검 중 사고"))
        self.assertTrue(guard("electrical", "물체에 맞음", "활선상태 단자 접촉 사고"))
        # Confined space
        self.assertFalse(guard("confined_space", "떨어짐", "저수조 덮개 파손으로 추락"))
        self.assertFalse(guard("confined_space", "깔림·뒤집힘", "저장탱크 원료 쏟아짐"))
        self.assertTrue(guard("confined_space", "질식·중독", "맨홀 내부 작업"))
        self.assertTrue(guard("confined_space", "물체에 맞음", "배관 퍼지가스 누출"))
        self.assertTrue(guard("confined_space", "물체에 맞음", "TMAH 충전 설비 비산"))
        # Hot work / fire / high-temp pressure rupture
        self.assertFalse(guard("hot_work_fire", "붕괴·무너짐", "열교환기 주변 구조물 전도"))
        self.assertTrue(guard("hot_work_fire", "화재·폭발", "용접 작업 중 착화"))
        self.assertTrue(guard("hot_work_fire", "깔림·뒤집힘", "래들에서 용탕이 쏟아짐"))
        self.assertTrue(guard("hot_work_fire", "물체에 맞음", "고온 수증기 누출 사고"))

    def test_refs_legal_stats_consistency(self) -> None:
        refs_path = REPO_ROOT / "public" / "data" / "refs_legal.json"
        with refs_path.open("r", encoding="utf-8") as f:
            data = json.load(f)
        stats = data.get("stats") or {}
        laws_count_actual = len(data.get("laws_by_id") or {})
        groups_count_actual = len(data.get("groups") or {})
        self.assertEqual(stats.get("laws_count"), laws_count_actual)
        self.assertEqual(stats.get("law_count"), laws_count_actual)
        self.assertEqual(stats.get("groups_count"), groups_count_actual)

    def test_moleg_drift_scans_canonical_slogans_and_tbm(self) -> None:
        matrix_path = REPO_ROOT / "src" / "data" / "compositeHazardMatrix.ts"
        entries = audit_moleg_drift.extract_composite_matrix_entries(
            matrix_path, target_label="composite_matrix"
        )
        rf_slogans = [e for e in entries if e["item_id"].startswith("RF_WORKER_SLOGANS.")]
        hz_slogans = [e for e in entries if e["item_id"].startswith("HAZARD_CANONICAL_SLOGANS.")]
        hz_tbm = [e for e in entries if e["item_id"].startswith("HAZARD_CANONICAL_TBM.")]
        self.assertGreaterEqual(len(rf_slogans), 18)
        self.assertGreaterEqual(len(hz_slogans), 12)
        self.assertGreaterEqual(len(hz_tbm), 18)

    def test_frontend_hazard_compatibility_and_slogan_alignment(self) -> None:
        ts_code = (
            "import { isContentCompatibleWithHazard, resolveAlignedWorkerSlogan } "
            "from './src/data/compositeHazardMatrix.ts';"
            "const checks = ["
            "  !isContentCompatibleWithHazard('전원 차단·LOTO 잠금! 검전기 무전압 확인 전 접촉 금지!', '물체에 맞음', 'RF_STRUCK_RIGGING_DROP'),"
            "  !isContentCompatibleWithHazard('산소 18~23.5% 측정 및 환기 실시', '떨어짐', 'RF_FALL_EDGE_OPENING'),"
            "  !isContentCompatibleWithHazard('화기작업허가서 발급 및 불티비산방지포 설치', '끼임', 'RF_PINCH_NONSTOP_LOTO'),"
            "  isContentCompatibleWithHazard('줄걸이 사전 점검! 인양물 하부 출입금지!', '물체에 맞음', 'RF_STRUCK_RIGGING_DROP'),"
            "];"
            "const slogan = resolveAlignedWorkerSlogan({"
            "  eqPrioritySlogan: '전원 차단! LOTO 잠금! 검전기 무전압 확인 전 접촉 절대 금지!',"
            "  rfCat: 'RF_STRUCK_RIGGING_DROP',"
            "  hazardType: '물체에 맞음',"
            "});"
            "if (checks.some((ok) => !ok)) throw new Error('Compatibility check failed');"
            "if (/검전기|무전압|전원\\s*차단/.test(slogan)) throw new Error('Electrical slogan leaked: ' + slogan);"
            "console.log('OK:' + slogan);"
        )
        proc = subprocess.run(
            ["npx", "tsx", "-e", ts_code],
            cwd=str(REPO_ROOT),
            capture_output=True,
            text=True,
            check=False,
        )
        self.assertEqual(proc.returncode, 0, msg=f"stdout={proc.stdout}\nstderr={proc.stderr}")
        self.assertIn("OK:", proc.stdout)

    def test_python_scripts_zero_unused_imports_and_bare_excepts(self) -> None:
        issues = []
        for path in sorted(glob.glob(str(SCRIPTS_DIR / "*.py"))):
            src = Path(path).read_text(encoding="utf-8")
            tree = ast.parse(src, filename=path)
            imports = []
            for node in ast.walk(tree):
                if isinstance(node, ast.Import):
                    for alias in node.names:
                        imports.append((alias.asname or alias.name.split(".")[0], node.lineno))
                elif isinstance(node, ast.ImportFrom):
                    if node.module == "__future__":
                        continue
                    for alias in node.names:
                        if alias.name != "*":
                            imports.append((alias.asname or alias.name, node.lineno))
            used_names = {node.id for node in ast.walk(tree) if isinstance(node, ast.Name)}
            unused = [(n, ln) for n, ln in imports if n not in used_names]
            bare = [
                n.lineno
                for n in ast.walk(tree)
                if isinstance(n, ast.ExceptHandler) and n.type is None
            ]
            if unused or bare:
                issues.append(f"{Path(path).name}: unused={unused} bare_except={bare}")
        self.assertEqual(issues, [], msg="\n".join(issues))


if __name__ == "__main__":
    unittest.main(verbosity=2)
