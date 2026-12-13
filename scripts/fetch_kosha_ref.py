#!/usr/bin/env python3
"""
Standalone KOSHA Public Data Master DB Pipeline (data.go.kr / api.odcloud.kr).

Fetches, validates, deterministically sorts, and stores 3 official KOSHA reference datasets
under `public/data/kosha_ref/`:
  1. industry_codes.json          (산업 분류(업종) 코드 정보)
  2. industry_machinery.json      (업종별 기계설비 목록)
  3. construction_processes.json  (건설업 공종별 세부공정 목록)
  4. sync_meta.json               (동기화 상태·UDDI·건수·SHA-256 메타데이터)

Design guarantees:
  - Zero third-party Python dependencies (standard library only).
  - Secret hygiene: reads DATA_GO_KR_API_KEY (fallback: KOSHA_API_KEY) from OS env or `.env`,
    never prints or persists raw keys, masks serviceKey in all logs/errors.
  - Dynamic latest UDDI resolution via Swagger OAS with safe fallback.
  - Schema validation + 15% Drop Guard before overwriting any dataset file.
  - Deterministic item-only SHA-256 diffing to avoid timestamp-only churn/commits.
  - Fault isolation per dataset: saves successful updates and exits non-zero if any dataset fails.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import sys
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.parse import quote, unquote, urlencode
from urllib.request import Request, urlopen

ROOT_DIR = Path(__file__).resolve().parent.parent
DEFAULT_ENV_PATH = ROOT_DIR / ".env"
DEFAULT_OUTPUT_DIR = ROOT_DIR / "public" / "data" / "kosha_ref"
SYNC_META_FILENAME = "sync_meta.json"

BASE_URL = "https://api.odcloud.kr/api"
USER_AGENT = "safety-edu-kosha-ref-sync/1.0"

PER_PAGE = 1000
REQUEST_DELAY_SEC = 0.2
REQUEST_TIMEOUT_SEC = 30
MAX_RETRIES = 3
DROP_GUARD_MIN_RATIO = 0.85

KST = timezone(timedelta(hours=9))

SERVICE_KEY_QUERY_RE = re.compile(r"(serviceKey=)[^&\s'\"]+", re.IGNORECASE)
DATE_YMD_RE = re.compile(r"(?<!\d)((?:19|20)\d{2})[-./]?([01]\d)[-./]?([0-3]\d)(?!\d)")
DATE_YM_RE = re.compile(r"(?<!\d)((?:19|20)\d{2})[-./]([01]\d)(?!\d)")
DATE_Y_RE = re.compile(r"(?<!\d)((?:19|20)\d{2})(?!\d)")

DATASETS: list[dict[str, Any]] = [
    {
        "name": "industry_codes",
        "label": "산업 분류(업종) 코드 정보",
        "oas_url": "https://infuser.odcloud.kr/oas/docs?namespace=15171014/v1",
        "fallback_path": "/15171014/v1/uddi:91648bdc-5eeb-498e-8a05-e056237db85e",
        "required_fields": [
            "업종대분류코드",
            "업종대분류코드명",
            "업종중분류코드",
            "업종중분류코드명",
            "업종코드",
            "업종코드명",
        ],
        "required_any_of": [],
        "sort_field": "업종코드",
        "sort_numeric": False,
    },
    {
        "name": "industry_machinery",
        "label": "업종별 기계설비 목록",
        "oas_url": "https://infuser.odcloud.kr/oas/docs?namespace=15087796/v1",
        "fallback_path": "/15087796/v1/uddi:9c26704c-6a61-418e-ae73-d0ae33dbbf50",
        "required_fields": [
            "번호",
            "업종대분류",
            "업종중분류",
            "업종소분류",
            "기계설비명",
            "기계설비설명",
        ],
        # Live OAS uses `기계설비영문명`; keep alias compatibility if schema changes.
        "required_any_of": [("기계설비영문명", "기계설비안전대")],
        "sort_field": "번호",
        "sort_numeric": True,
    },
    {
        "name": "construction_processes",
        "label": "건설업 공종별 세부공정 목록",
        "oas_url": "https://infuser.odcloud.kr/oas/docs?namespace=15087828/v1",
        "fallback_path": "/15087828/v1/uddi:ee8adf63-a65d-4b18-a111-cbf52d845262",
        "required_fields": [
            "번호",
            "공사종류",
            "공종명",
            "세부공정명",
        ],
        "required_any_of": [],
        "sort_field": "번호",
        "sort_numeric": True,
    },
]


def now_kst_iso() -> str:
    return datetime.now(KST).isoformat(timespec="seconds")


def load_dotenv_file(dotenv_path: Path = DEFAULT_ENV_PATH) -> None:
    if not dotenv_path.exists():
        return
    with dotenv_path.open("r", encoding="utf-8") as fp:
        for raw_line in fp:
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, val = line.split("=", 1)
            key = key.strip()
            val = val.strip().strip("'").strip('"')
            if key and key not in os.environ:
                os.environ[key] = val


def resolve_api_key() -> tuple[str, str]:
    """Returns (normalized_api_key, source_env_name). Prefers DATA_GO_KR_API_KEY then KOSHA_API_KEY."""
    for env_name in ("DATA_GO_KR_API_KEY", "KOSHA_API_KEY"):
        raw = os.environ.get(env_name, "").strip()
        if raw:
            # Normalize once to prevent double URL-encoding when building query strings.
            return unquote(raw), env_name
    return "", ""


def mask_secrets(message: Any, secrets: list[str]) -> str:
    text = SERVICE_KEY_QUERY_RE.sub(r"\1***MASKED***", str(message))
    for secret in secrets:
        if not secret or len(secret) < 6:
            continue
        variants = {secret, unquote(secret), quote(secret, safe="")}
        for variant in variants:
            if variant and len(variant) >= 6:
                text = text.replace(variant, "***MASKED***")
    return text


def http_get_json(url: str, secrets: list[str], retries: int = MAX_RETRIES) -> dict[str, Any]:
    last_error: Exception | None = None
    for attempt in range(1, retries + 1):
        req = Request(
            url,
            headers={
                "Accept": "application/json",
                "User-Agent": USER_AGENT,
            },
            method="GET",
        )
        try:
            with urlopen(req, timeout=REQUEST_TIMEOUT_SEC) as resp:
                raw_bytes = resp.read()
                return json.loads(raw_bytes.decode("utf-8"))
        except HTTPError as exc:
            status = exc.code
            body_snippet = ""
            try:
                body_snippet = exc.read().decode("utf-8", errors="replace")[:200]
            except Exception:
                pass
            safe_msg = mask_secrets(
                f"HTTP {status} {exc.reason} ({body_snippet})".strip(),
                secrets,
            )
            # Fail fast on non-retryable client errors (e.g. 401/403/404)
            if status in (400, 401, 403, 404):
                raise RuntimeError(safe_msg) from None
            last_error = RuntimeError(safe_msg)
        except (URLError, TimeoutError, json.JSONDecodeError, OSError) as exc:
            last_error = RuntimeError(mask_secrets(f"{type(exc).__name__}: {exc}", secrets))

        if attempt < retries:
            backoff = float(2 ** (attempt - 1))
            time.sleep(backoff)

    raise last_error or RuntimeError("Unknown HTTP request failure")


def _extract_date_score(text: str) -> tuple[int, int]:
    """Extracts the latest plausible YYYYMMDD integer score from OAS path metadata."""
    best = 0
    for y_s, m_s, d_s in DATE_YMD_RE.findall(text):
        y, m, d = int(y_s), int(m_s), int(d_s)
        if 1 <= m <= 12 and 1 <= d <= 31:
            best = max(best, y * 10000 + m * 100 + d)
    if best > 0:
        return (2, best)

    for y_s, m_s in DATE_YM_RE.findall(text):
        y, m = int(y_s), int(m_s)
        if 1 <= m <= 12:
            best = max(best, y * 10000 + m * 100)
    if best > 0:
        return (1, best)

    for y_s in DATE_Y_RE.findall(text):
        y = int(y_s)
        best = max(best, y * 10000)
    if best > 0:
        return (1, best)

    return (0, 0)


def resolve_latest_uddi_path(oas_url: str, fallback_path: str, secrets: list[str]) -> tuple[str, str]:
    """
    Queries odcloud Swagger OAS JSON and returns `(selected_path, resolution_note)`.
    Selects the newest `/uddi:...` path by parsed date/version metadata (fallback: OAS order).
    Falls back to `fallback_path` only when OAS lookup fails or yields no `/uddi:` paths.
    """
    try:
        doc = http_get_json(oas_url, secrets=secrets, retries=MAX_RETRIES)
    except Exception as exc:
        return fallback_path, f"fallback (OAS error: {mask_secrets(exc, secrets)})"

    paths = doc.get("paths")
    if not isinstance(paths, dict) or not paths:
        return fallback_path, "fallback (OAS paths empty)"

    info_version = str((doc.get("info") or {}).get("version") or "")
    candidates: list[tuple[tuple[int, int, int], str]] = []

    for idx, (path_key, path_spec) in enumerate(paths.items()):
        if not isinstance(path_key, str) or "/uddi:" not in path_key:
            continue
        get_spec = path_spec.get("get") if isinstance(path_spec, dict) else {}
        if not isinstance(get_spec, dict):
            get_spec = {}
        meta_text = " ".join(
            [
                str(get_spec.get("summary") or ""),
                str(get_spec.get("description") or ""),
                str(get_spec.get("operationId") or ""),
                info_version,
            ]
        )
        tier, date_num = _extract_date_score(meta_text)
        candidates.append(((tier, date_num, idx), path_key))

    if not candidates:
        return fallback_path, "fallback (no /uddi: path in OAS)"

    best_score, best_path = max(candidates, key=lambda pair: pair[0])
    return best_path, f"oas (candidates={len(candidates)}, date_score={best_score[1]})"


def fetch_all_pages(uddi_path: str, api_key: str, secrets: list[str]) -> list[dict[str, Any]]:
    normalized_path = uddi_path if uddi_path.startswith("/") else f"/{uddi_path}"
    endpoint = f"{BASE_URL}{normalized_path}"

    items: list[dict[str, Any]] = []
    page = 1
    expected_total: int | None = None

    while True:
        query = urlencode(
            {
                "page": page,
                "perPage": PER_PAGE,
                "serviceKey": api_key,
            }
        )
        url = f"{endpoint}?{query}"
        payload = http_get_json(url, secrets=secrets, retries=MAX_RETRIES)

        if not isinstance(payload, dict) or "data" not in payload:
            raise RuntimeError("Unexpected API response shape: missing 'data' field")

        page_rows = payload.get("data")
        if not isinstance(page_rows, list):
            raise RuntimeError("Unexpected API response shape: 'data' is not a list")

        if expected_total is None:
            raw_total = payload.get("totalCount")
            if isinstance(raw_total, int):
                expected_total = raw_total
            elif isinstance(raw_total, str) and raw_total.isdigit():
                expected_total = int(raw_total)

        items.extend(row for row in page_rows if isinstance(row, dict))

        if not page_rows:
            break
        if expected_total is not None and len(items) >= expected_total:
            break
        if expected_total is None and len(page_rows) < PER_PAGE:
            break

        page += 1
        time.sleep(REQUEST_DELAY_SEC)

    if expected_total is not None and expected_total > 0 and len(items) < expected_total:
        raise RuntimeError(
            f"Incomplete pagination: fetched {len(items)} rows < totalCount {expected_total}"
        )

    return items


def sort_items_deterministically(
    items: list[dict[str, Any]],
    sort_field: str,
    sort_numeric: bool,
) -> list[dict[str, Any]]:
    def _row_key(row: dict[str, Any]) -> tuple[Any, ...]:
        raw_val = row.get(sort_field)
        val_str = "" if raw_val is None else str(raw_val).strip()
        if sort_numeric:
            try:
                primary: tuple[Any, ...] = (0, int(val_str), val_str)
            except ValueError:
                try:
                    primary = (1, float(val_str), val_str)
                except ValueError:
                    primary = (2, 0, val_str)
        else:
            primary = (0 if val_str else 1, val_str)

        tiebreak = tuple(
            (k, "" if row[k] is None else str(row[k]))
            for k in sorted(row.keys())
        )
        return (primary, tiebreak)

    return sorted(items, key=_row_key)


def compute_items_sha256(sorted_items: list[dict[str, Any]]) -> str:
    canonical = json.dumps(
        sorted_items,
        ensure_ascii=False,
        sort_keys=True,
        separators=(",", ":"),
    ).encode("utf-8")
    return hashlib.sha256(canonical).hexdigest()


def validate_schema(
    items: list[dict[str, Any]],
    required_fields: list[str],
    required_any_of: list[tuple[str, ...]],
) -> None:
    if not items:
        raise RuntimeError("Schema validation failed: total_count is 0")

    sample_indices = sorted(
        {
            0,
            len(items) // 2,
            len(items) - 1,
            *range(min(5, len(items))),
        }
    )
    for idx in sample_indices:
        row = items[idx]
        missing = [field for field in required_fields if field not in row]
        if missing:
            raise RuntimeError(
                f"Schema validation failed at row {idx}: missing required fields {missing}"
            )
        for group in required_any_of:
            if not any(field in row for field in group):
                raise RuntimeError(
                    f"Schema validation failed at row {idx}: missing any of {list(group)}"
                )


def load_json_if_exists(path: Path) -> dict[str, Any] | None:
    if not path.exists():
        return None
    try:
        with path.open("r", encoding="utf-8") as fp:
            data = json.load(fp)
            return data if isinstance(data, dict) else None
    except Exception:
        return None


def write_json_atomic(path: Path, payload: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = path.with_suffix(path.suffix + ".tmp")
    with tmp_path.open("w", encoding="utf-8") as fp:
        json.dump(payload, fp, ensure_ascii=False, indent=2)
        fp.write("\n")
    os.replace(tmp_path, path)


def sync_all_datasets(output_dir: Path, api_key: str, key_source: str) -> int:
    secrets = [api_key, os.environ.get(key_source, "")]
    sync_meta_path = output_dir / SYNC_META_FILENAME
    prev_meta_doc = load_json_if_exists(sync_meta_path) or {}
    prev_datasets_meta = (
        prev_meta_doc.get("datasets")
        if isinstance(prev_meta_doc.get("datasets"), dict)
        else {}
    )

    new_datasets_meta: dict[str, dict[str, Any]] = {}
    any_failed = False
    any_changed = False

    print(f"[kosha-ref] Starting sync (key_source={key_source}, output_dir={output_dir})")

    for cfg in DATASETS:
        name = cfg["name"]
        dataset_path = output_dir / f"{name}.json"
        existing_doc = load_json_if_exists(dataset_path)
        prev_entry = prev_datasets_meta.get(name) if isinstance(prev_datasets_meta.get(name), dict) else {}

        prev_count = 0
        if isinstance(existing_doc, dict) and isinstance(existing_doc.get("total_count"), int):
            prev_count = existing_doc["total_count"]
        elif isinstance(prev_entry.get("total_count"), int):
            prev_count = prev_entry["total_count"]

        prev_sha = (
            existing_doc.get("sha256")
            if isinstance(existing_doc, dict) and existing_doc.get("sha256")
            else prev_entry.get("sha256")
        )
        prev_uddi = (
            existing_doc.get("uddi")
            if isinstance(existing_doc, dict) and existing_doc.get("uddi")
            else prev_entry.get("last_uddi")
        )

        resolved_uddi, uddi_note = resolve_latest_uddi_path(
            oas_url=cfg["oas_url"],
            fallback_path=cfg["fallback_path"],
            secrets=secrets,
        )
        timestamp = now_kst_iso()

        try:
            raw_items = fetch_all_pages(resolved_uddi, api_key=api_key, secrets=secrets)
            validate_schema(
                raw_items,
                required_fields=cfg["required_fields"],
                required_any_of=cfg["required_any_of"],
            )

            new_count = len(raw_items)
            if prev_count >= 1 and new_count < int(prev_count * DROP_GUARD_MIN_RATIO):
                raise RuntimeError(
                    f"Drop Guard blocked update: new_count={new_count} < "
                    f"85% of prev_count={prev_count}"
                )

            sorted_items = sort_items_deterministically(
                raw_items,
                sort_field=cfg["sort_field"],
                sort_numeric=cfg["sort_numeric"],
            )
            new_sha = compute_items_sha256(sorted_items)

            if dataset_path.exists() and prev_sha == new_sha and prev_uddi == resolved_uddi:
                # No data or UDDI change: keep existing dataset file untouched.
                preserved_synced_at = (
                    existing_doc.get("synced_at")
                    if isinstance(existing_doc, dict) and existing_doc.get("synced_at")
                    else prev_entry.get("last_synced_at") or timestamp
                )
                new_datasets_meta[name] = {
                    "last_uddi": resolved_uddi,
                    "total_count": new_count,
                    "sha256": new_sha,
                    "last_synced_at": preserved_synced_at,
                    "status": "skipped",
                    "error": None,
                }
                print(
                    f"  [SKIP] {name}: unchanged (count={new_count}, "
                    f"sha256={new_sha[:12]}..., uddi={resolved_uddi}, via={uddi_note})"
                )
            else:
                payload = {
                    "dataset": name,
                    "uddi": resolved_uddi,
                    "synced_at": timestamp,
                    "total_count": new_count,
                    "sha256": new_sha,
                    "items": sorted_items,
                }
                write_json_atomic(dataset_path, payload)
                any_changed = True
                new_datasets_meta[name] = {
                    "last_uddi": resolved_uddi,
                    "total_count": new_count,
                    "sha256": new_sha,
                    "last_synced_at": timestamp,
                    "status": "updated",
                    "error": None,
                }
                print(
                    f"  [UPDATED] {name}: count={new_count}, "
                    f"sha256={new_sha[:12]}..., uddi={resolved_uddi}, via={uddi_note}"
                )
        except Exception as exc:
            any_failed = True
            err_msg = mask_secrets(exc, secrets)
            new_datasets_meta[name] = {
                "last_uddi": prev_uddi or resolved_uddi,
                "total_count": prev_count,
                "sha256": prev_sha,
                "last_synced_at": prev_entry.get("last_synced_at")
                or (existing_doc.get("synced_at") if isinstance(existing_doc, dict) else None),
                "status": "failed",
                "error": err_msg,
            }
            print(f"  [FAILED] {name}: {err_msg} (via={uddi_note})", file=sys.stderr)

    # Avoid rewriting sync_meta.json when all datasets are unchanged and meta already matches.
    all_skipped = all(entry["status"] == "skipped" for entry in new_datasets_meta.values())
    meta_already_clean = (
        sync_meta_path.exists()
        and isinstance(prev_meta_doc.get("datasets"), dict)
        and all(
            isinstance(prev_datasets_meta.get(d["name"]), dict)
            and prev_datasets_meta[d["name"]].get("last_uddi") == new_datasets_meta[d["name"]]["last_uddi"]
            and prev_datasets_meta[d["name"]].get("sha256") == new_datasets_meta[d["name"]]["sha256"]
            and prev_datasets_meta[d["name"]].get("total_count") == new_datasets_meta[d["name"]]["total_count"]
            and prev_datasets_meta[d["name"]].get("error") is None
            for d in DATASETS
        )
    )

    try:
        meta_display = str(sync_meta_path.relative_to(ROOT_DIR))
    except ValueError:
        meta_display = str(sync_meta_path)

    if any_changed or any_failed or not (all_skipped and meta_already_clean):
        meta_payload = {
            "schema_version": "kosha-ref-v1",
            "updated_at": now_kst_iso(),
            "datasets": new_datasets_meta,
        }
        write_json_atomic(sync_meta_path, meta_payload)
        print(f"[kosha-ref] Wrote {meta_display}")
    else:
        print(f"[kosha-ref] All 3 datasets unchanged — skipped rewriting {meta_display}")

    if any_failed:
        print("[kosha-ref] Completed with partial/full failures (exit 1).", file=sys.stderr)
        return 1

    print("[kosha-ref] Completed successfully (exit 0).")
    return 0


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Sync KOSHA Open API reference master DBs into public/data/kosha_ref/."
    )
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=DEFAULT_OUTPUT_DIR,
        help="Target output directory (default: public/data/kosha_ref)",
    )
    parser.add_argument(
        "--env-file",
        type=Path,
        default=DEFAULT_ENV_PATH,
        help="Optional local .env path (default: .env)",
    )
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    load_dotenv_file(args.env_file)
    api_key, key_source = resolve_api_key()

    if not api_key:
        print(
            "[kosha-ref] ERROR: DATA_GO_KR_API_KEY (or fallback KOSHA_API_KEY) is not set. "
            "Configure it in local `.env` or GitHub Secrets before running. "
            "No dummy files were created.",
            file=sys.stderr,
        )
        return 1

    return sync_all_datasets(output_dir=args.output_dir, api_key=api_key, key_source=key_source)


if __name__ == "__main__":
    sys.exit(main())
