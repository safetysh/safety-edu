# safety-edu 정기점검 · 심층점검 운영 가이드 (`safety-edu-audit`)

> **원클릭 실행 트리거:** 사용자가 채팅에서 **`정기점검해줘`**, **`심층점검해줘`**, **`정기점검`** 이라고 입력하면 커스텀 스킬 `safety-edu-audit`이 즉시 조회되어 아래 절차를 실행합니다.

이 문서는 `safetysh/safety-edu` 저장소의 전체 기능을 Playwright E2E 및 정적 분석으로 점검·축적하고, 발견된 오류를 안전하게 수정해 Draft PR로 제출하기 위한 표준 운영 절차서입니다.

---

## 1. 로컬 실행 명령

```bash
# 1) 의존성 설치 (필수 표준)
npm install --legacy-peer-deps

# 2) 정적 타입 검사 및 프로덕션 빌드
npm run lint
npm run build

# 3) 일일 전체 기능 클릭-스루 점검 (목표 2~4분, 전체 기능 100% 커버)
npm run test:e2e:daily

# 4) 심층 점검 (daily 전체 + DB 스마트 샘플링 120~150건 A4 넘침 스캔 + 옵션 매트릭스 + 스트레스 테스트, 25분 상한)
npm run test:e2e:deep

# 5) 브라우저 화면 시연 모드 (slowMo: 400ms)
HEADED=1 npm run test:e2e:daily
```

- 실행 시 자동으로 `npm run build`를 수행하고 `vite preview --host 127.0.0.1 --strictPort` 서버를 기동·헬스체크한 뒤, 성공/실패와 무관하게 `finally` 블록에서 서버 프로세스를 반드시 종료합니다.
- 리포트는 `e2e-reports/` (`summary.json`, `report.md`, `screenshots/`, `checkpoints/`)에 저장되며, `.gitignore`에 등록되어 Git에 커밋되지 않습니다.

---

## 2. 매일 자동 정기점검 CI (`.github/workflows/e2e-audit.yml`)

- **실행 스케줄:** 매일 한국시간 새벽 3시 (`cron: '0 18 * * *'`), `main` push, 수동 실행(`workflow_dispatch`에서 `daily`/`deep` 선택).
- **실행 환경:** Ubuntu + `fonts-noto-cjk` 한글 폰트 + `npm install --legacy-peer-deps` + Chromium 전용(`npx playwright install --with-deps chromium`).
- **실패 시에도 보존:** Artifact 업로드(30일 보관) 및 누적 Issue 갱신 스텝은 `if: always()`로 항상 실행되며, 최종 게이트 스텝이 실제 실패 상태를 워크플로 결과에 반영합니다.
- **단일 누적 Issue 운영:** `[E2E 정기점검] 누적 오류 로그` (`e2e-audit` 라벨)
  - Issue 본문 최상단의 **현재 미해결 오류 현황표**를 항상 최신 상태로 유지합니다.
  - 직전 기록과 **오류 핑거프린트 목록이 달라졌을 때(신규 오류 / 일부 해결 / 전체 복구)** 만 날짜(KST)·커밋 SHA·Actions 링크를 코멘트로 추가해 중복 알림 스팸을 방지합니다.

---

## 3. '정기점검해줘' 원클릭 실행 절차 (Steps A ~ F)

### Step A: 누적 이슈 확인 + 정적 검사 + 심층 E2E 점검
1. GitHub의 `[E2E 정기점검] 누적 오류 로그`(`e2e-audit` 라벨) 미해결 항목 및 핑거프린트 목록을 확인합니다.
2. 정적 오류 검토(`npm run lint`, `npm run build`, `public/data/*.json` 무결성)를 수행합니다.
3. `npm run test:e2e:deep`을 실행해 전체 오류를 **심각도(치명 / 보통 / 사소)** 와 **`fingerprint`** 별로 집계합니다.

### Step B: 오류 0건 시 종료
- 누적 이슈·정적 검사·심층 E2E 오류가 모두 0건이면 별도 브랜치/PR을 만들지 않고, **100% Pass 실측 리포트**만 깔끔하게 제출하고 종료합니다.

### Step C: 오류 발견 시 안전 자동 수정
- `main`을 절대 직접 건드리지 말고 새 브랜치(`fix/e2e-audit-YYYYMMDD`)를 생성합니다.
- **치명 → 보통** 등급 순으로 원인별로 작은 커밋 단위로 수정합니다.

### Step D: 절대 준수 가드레일
- 테스트 기대치(assertion)를 약화·삭제하거나, 기능을 숨기거나, 시나리오를 건너뛰어 억지로 Pass 처리하는 행위를 **절대 금지**합니다.
- **동일 오류는 최대 3회까지만 수정 시도**하고, 3회 후에도 실패하면 변경을 원상복구한 뒤 **`보류(원인 분석 기록)`** 로 넘기고 다음 오류를 진행합니다.
- 기획·디자인 판단이 필요한 애매한 이슈는 임의로 변경하지 말고 **`보류(검토 필요)`** 목록으로 분리합니다.

### Step E: 회귀 검증 및 Draft PR 제출
- 각 수정 커밋마다 `npm run lint`, `npm run build`, `npm run test:e2e:daily` 및 실패했던 `deep` 항목을 재검증합니다.
- **수정 전/후 실측 비교표 · 커밋별 요약 · 보류 항목 · 주요 스크린샷 요약**을 본문에 담은 `main` 대상 **Draft PR**을 생성하고 종료합니다. (**절대 직접 머지하지 않고 사용자 검토 대기**)

### Step F: 기능 개발 동반 규칙 (회귀 원천 차단)
- 평소 새 기능 추가·수정 작업을 할 때도, 새 기능이 추가되면 `e2e/scenarios/`에 검증 항목(실제 DOM/상태/파일 Assertion 포함)을 **1개 이상 함께 추가**해 `e2e/scenarios/index.mjs`에 등록함으로써 회귀 버그를 원천 차단합니다.
