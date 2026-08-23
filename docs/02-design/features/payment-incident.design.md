# payment-incident Design Document

> **Project**: hecto-incident
> **Date**: 2026-08-23
> **Status**: Confirmed (Option C 선택)
> **Upstream**: `docs/00-pm/payment-incident.prd.md`, `docs/01-plan/features/payment-incident.plan.md`

---

## Context Anchor

| Key | Value |
|-----|-------|
| **WHY** | 중복 조사로 낭비되는 시간이 가맹점 대기 시간이 된다 (42분) |
| **WHO** | 서비스운영 14 / 파트장 3 / 개발 20 |
| **RISK** | 대응 도구 자체가 장애에 취약하면 의미 없음 |
| **SUCCESS** | 1차 회신 12분, 중복 조사 0건, 화면에서 숫자 확인 |
| **SCOPE** | SCR-F01-01~03 + KPI + 연동 4종(모의) |

---

## 1. Overview

사내 웹(내부망 가정) + 야간 대응용 스마트폰. localhost 데모.

## 2. Architecture Options

| 안 | 구성 | 복잡도 | 유지보수 | 공수 | 리스크 |
|---|---|---|---|---|---|
| A. 최소 변경 | 기존 저장소의 Streamlit 재사용, SQLite | 낮음 | 낮음 | 소 | 화면 명세(상태 5종·권한)를 Streamlit 으로 재현 어려움, 동시 40명 부적합 |
| B. Clean Architecture | Next.js + Prisma + Postgres + 레이어 분리 | 높음 | 높음 | 대 | 요구된 SQLite/localhost 데모에 과설계, 빌드·의존성 리스크 |
| **C. Pragmatic Balance (선택)** | **Node 22 표준 라이브러리만 (`node:http` + `node:sqlite`) + 정적 SPA(바닐라 JS)** | 중간 | 중간 | 중 | 의존성 0 → 설치 실패 리스크 없음. 라우터/리포지토리/서비스 3계층으로 경계 유지 |

**선택: Option C.** 이유 — (1) 데모 요건이 "localhost 에서 바로 뜬다"이므로 `npm install` 실패 가능성 자체를 없앤다. (2) SQLite 는 Node 22 내장 `node:sqlite` 로 네이티브 빌드 없이 쓴다. (3) 그럼에도 `server/{routes,services,repo,integrations}` 로 계층을 나눠 유지보수성을 확보한다.

## 3. 모듈 구조 (Module Map)

```
app/
  server/
    index.js          # HTTP 부트스트랩, 정적 파일, 라우터 디스패치
    router.js         # 경로 매칭 + JSON 응답 헬퍼 + 에러 매핑
    errors.js         # AppError 와 에러 코드 팩토리 (VALIDATION/FORBIDDEN/...)
    codes.js          # 코드 정의 4·6·3·5종 + 규칙 상수 (30분·15분·12분)
    time.js           # 시각 유틸 (UTC 저장, 채번용 YYMMDD)
    faults.js         # 데모용 장애 주입 스위치
    auth.js           # 데모 로그인, 세션 쿠키, 역할 가드
    db.js             # node:sqlite 커넥션, 스키마 DDL, 마이그레이션
    seed.js           # 가맹점/결제로그/과거장애/모니터링알람 시드
    repo.js           # 데이터 접근 (incident, report, audit, notice)
    rules.js          # 업무 규칙 7종 (그룹핑·종결·권한·수정불가)
    ai.js             # 사내 검색 자산 모의: 원인 추정 + 유사 장애 3건 (격리)
    kpi.js            # KPI 4종 집계
    integrations/
      paymentLog.js   # 결제 시스템 로그 (읽기, 실패 주입 가능)
      merchant.js     # 가맹점 관리 (읽기)
      monitoring.js   # 모니터링 알람 (읽기)
      notice.js       # 공지 시스템 (쓰기)
    routes/
      auth.js         # 로그인/로그아웃/현재 사용자/데모 계정 목록
      incidents.js    # 목록/상세/조사·조치/중대선언/분리
      reports.js      # 신고 접수/붙이기
      lookup.js       # 거래 조회, 가맹점 검색, 코드 목록
      kpi.js          # KPI
      admin.js        # 데모용 장애 주입 토글
  public/
    index.html        # SPA 셸 (헥토 스타일 GNB)
    css/hecto.css     # 디자인 토큰 + 컴포넌트
    js/{app,api,screens/list,screens/intake,screens/investigate,screens/kpi}.js
  scripts/reset-db.mjs  # 데모 데이터 초기화
  tests/              # L1 API · L2 UI · L3 E2E · 하네스
  db/incident.db      # SQLite 파일 (자동 생성)
```

## 4. API Contract

모든 응답은 `{ ok, data }` 또는 `{ ok:false, error:{ code, message, fields? } }`.

| # | Method | Path | 권한 | 설명 |
|---|---|---|---|---|
| 1 | POST | `/api/auth/login` | 공개 | `{userId}` 데모 로그인, 세션 쿠키 발급 |
| 2 | POST | `/api/auth/logout` | 로그인 | 세션 종료 |
| 3 | GET | `/api/auth/me` | 로그인 | 현재 사용자·역할 |
| 4 | GET | `/api/meta/codes` | 로그인 | 접수경로4·증상6·영향범위3·원인코드·상태5 |
| 5 | GET | `/api/merchants?q=` | 로그인 | 가맹점 검색 (담당자 연락처는 접수 컨텍스트에서만) |
| 6 | GET | `/api/payment-log/:transactionId` | `payment_log:read` | 거래 조회. 감사 기록 남김. 실패 시 503 + `degraded` |
| 7 | GET | `/api/incidents?tab=open\|mine\|closed` | 로그인 | 목록. `logFeed{ok,lastReceivedAt}` 포함 |
| 8 | GET | `/api/incidents/:no` | 로그인 | 상세: 신고목록·집계·AI추정·유사장애3건 |
| 9 | POST | `/api/reports` | 서비스운영/파트장 | 신고 접수. 30분·동일 응답코드면 기존 장애에 병합 |
| 10 | POST | `/api/reports/attach` | 서비스운영/파트장 | 지정 장애에 신고 붙이기 |
| 11 | GET | `/api/reports/similar-open?responseCode=` | 로그인 | 유사 진행 장애 |
| 12 | POST | `/api/incidents/:no/claim` | 담당자 | 조사 착수 (중복 조사 카운트 기록) |
| 13 | POST | `/api/incidents/:no/first-reply` | 담당자 | 회신 문안 저장 + `first_reply_at` 기록 |
| 14 | POST | `/api/incidents/:no/dev-request` | 담당자 | 개발 확인 요청 |
| 15 | POST | `/api/incidents/:no/dev-note` | 개발 | 기술 조치 등록 |
| 16 | POST | `/api/incidents/:no/confirm-cause` | 담당자 | 확정 원인+상세. 이미 확정이면 409 |
| 17 | POST | `/api/incidents/:no/close` | 담당자 | 조치 내용 필수. 없으면 400 |
| 18 | POST | `/api/incidents/:no/follow-up` | 로그인 | 종결 건 후속 기록 |
| 19 | POST | `/api/incidents/:no/critical` | 파트장 | 중대 선언 |
| 20 | POST | `/api/incidents/:no/notice` | 파트장 | 전체 가맹점 공지 발송 (공지 시스템 쓰기) |
| 21 | POST | `/api/incidents/:no/split` | 담당자 | 신고 분리. `reason` 필수 |
| 22 | GET | `/api/kpi` | 로그인 | KPI 4종 |
| 23 | GET | `/api/notifications` | 로그인 | 파트장 알림 (다수 가맹점/중대) |
| 24 | GET | `/api/monitoring/alarms` | 로그인 | 모니터링 알람 이벤트 |
| 25 | POST | `/api/admin/fault` | 로그인 | 데모용 장애 주입 `{paymentLog:bool, ai:bool}` |
| 26 | GET | `/api/admin/fault` | 로그인 | 현재 주입 상태 |
| 27 | GET | `/api/audit?limit=` | 파트장 | 감사 기록 조회 |
| 28 | GET | `/api/auth/users` | 공개 | 데모 로그인 화면의 계정 목록 (데모 전용) |

**에러 코드**: `UNAUTHENTICATED`(401) · `FORBIDDEN`(403) · `NOT_FOUND`(404) · `VALIDATION`(400) · `CONFLICT`(409) · `UPSTREAM_DOWN`(503)

## 5. 데이터 모델 (SQLite)

```sql
incident(incident_no TEXT PK, response_code, occurred_at, status, ai_cause, ai_confidence, confirmed_cause,
         cause_detail, action_detail, first_reply_at, reply_text, is_critical, owner_id,
         impact_scope, affected_count, dev_request, created_at, updated_at, closed_at, retention_until)
report(report_no TEXT PK, incident_no FK, merchant_code, channel, transaction_id, response_code,
       symptom_code, symptom_note, impact_scope, contact, occurred_at, reported_at, reporter_id, detached_reason)
merchant(merchant_code PK, merchant_name, contract_service, manager_name, manager_contact)
payment_log(transaction_id PK, merchant_code, response_code, response_message, processed_at,
            pay_method, amount)
past_incident(incident_no PK, occurred_at, response_code, symptom_code, symptom_text,
              impact_scope, confirmed_cause, cause_detail, action_detail, reply_text)
audit(id PK, actor_id, action, target, detail, created_at)         -- 보존 5년
notice(id PK, incident_no, title, body, approved_by, sent_at, status)
investigation(id PK, incident_no, actor_id, started_at)             -- 중복 조사 측정
follow_up(id PK, incident_no, actor_id, note, created_at)
dev_note(id PK, incident_no, actor_id, note, created_at)
notification(id PK, to_role, incident_no, kind, message, created_at)
alarm(id PK, source, metric, threshold, value, occurred_at, message)
user(user_id PK, name, role, can_read_payment_log)
seq(name PK, value)                                                 -- 문자 14 자동 채번 카운터
```

`retention_until` = created_at + 5년. `contact` 는 목록/통계 응답에서 제외한다.

## 6. 업무 규칙 구현 (rules.js)

| BR | 규칙 | 구현 |
|---|---|---|
| BR-1 | 동일 응답코드 30분 내 신고는 하나의 장애로 | `findMergeTarget()` — status != 종결 AND response_code 동일 AND `abs(occurred_at - now) <= 30min` |
| BR-2 | AI 추정을 확정 원인 기본값으로 넣지 않음 | 응답 분리(`ai_cause`/`confirmed_cause`), 클라이언트 select 기본값 `""` |
| BR-3 | 조치 내용 없이 종결 불가 | `close()` 에서 `action_detail` 공백 검사 → `VALIDATION` |
| BR-4 | 다수 가맹점이면 파트장 즉시 알림 | 접수 시 `impact_scope==='MULTI'` → `notification(to_role='LEAD')` |
| BR-5 | 중대 선언·전체 공지는 파트장만 | `requireRole('LEAD')` |
| BR-6 | 종결 건 수정 불가, 후속 기록만 | `assertMutable()` — status==='CLOSED' 이면 `CONFLICT` |
| BR-7 | 결제 취소·재처리 미실행 | 실행 엔드포인트 없음. UI 는 운영 도구 외부 링크만 |

## 7. AI 모듈 (ai.js) — 격리 설계

입력: `responseCode, symptomCode, symptomText, impactScope`
출력: `{ aiCause, confidence, similar:[3건], degraded:boolean }`

- 사내 검색 자산 호출을 모의: 응답코드 사전 + 증상 문장 토큰 유사도(자카드)로 과거 장애 스코어링
- **원인을 지어내지 않는다**: 최고 점수 < 0.25 이면 `aiCause=null`
- 모든 호출은 `safeEstimate()` 안에서 try/catch. 예외·주입된 장애 시 `{aiCause:null, similar:[], degraded:true}` 반환하고 상위 요청은 200 유지

## 8. Test Plan

| Level | 대상 | 케이스 |
|---|---|---|
| L1 API | 27개 엔드포인트 | 인증·권한·검증·병합·종결거부·409·503 (30+ 케이스) |
| L2 UI | 3화면 상태 5종 | 정상/데이터없음/처리중/오류/권한없음 |
| L3 E2E | 접수→병합→회신→확정→종결 / AI 다운 / 파트장 공지 | Playwright 시나리오 |

## 9. 화면 설계

### SCR-F01-01 신고 목록
- 상단: 로그 연동 배너(실패 시 마지막 수신 시각), 탭 3종(진행중·내 담당·종결)
- 표: 장애/신고번호 · 가맹점 · 증상요약(40자) · 응답코드 · 묶인 건수(2 이상만) · AI 추정 · 상태 · 경과시간(15분 초과 강조) · 중대 배지
- 정렬: 경과 시간 내림차순, 중대 건 상단 고정
- 상단 알림: 다수 가맹점 영향·중대 선언 알림을 배너로 표시 (BR-4 의 화면측 귀결)
- 버튼: [신규 신고] → F01-02, [중대 선언] (파트장만 노출), 행 클릭 → F01-03
- 연락처 컬럼 없음 (REQ-12)

### SCR-F01-02 신고 접수
- 좌: 입력(가맹점 코드*, 접수 경로*, 거래ID, 증상*, 증상 상세, 영향 범위*, 연락처)
- 우: 자동 조회 결과(응답코드·처리시각·결제수단·금액), 유사 진행 장애
- 버튼: [거래 조회](거래ID 입력 시 활성, 조회 중 비활성) · [신규 접수](필수 충족 시 활성) · [기존 장애에 붙이기](유사 건 있을 때) · [취소]
- 오류: 로그 조회 실패 시 응답코드 수동 입력 필드로 전환
- 데이터 없음: "거래를 찾을 수 없습니다"

### SCR-F01-03 조사와 조치
- 상단: 신고 내용(묶인 신고 목록), 자동 조회 결과(응답코드·발생 건수·시간대 분포·영향 가맹점 수), AI 추정 원인, 유사 과거 장애 3건
- 하단: 확정 원인(기본값 없음)·원인 상세·조치 내용·개발 확인 요청·회신 문안
- 버튼: [유사 장애 보기](별도 창 = 모달 뷰) · [1차 회신] · [개발 요청] · [원인 확정] · [종결] · [운영 도구로 이동](결제 취소/재처리는 외부)
- 개발 확인 요청 체크를 켜야 요청 내용 입력과 [개발 요청] 이 열린다
- 상태: 이미 확정된 건 → 조회 모드 전환, 담당자 아니면 조회만, 종결 건은 후속 기록만

### 디자인 토큰 (헥토그룹 전통 기업 사이트 톤)
| 토큰 | 값 | 용도 |
|---|---|---|
| `--hf-navy` | `#0a2240` | GNB 배경, 헤딩 |
| `--hf-blue` | `#0b3fa8` | 주 버튼, 링크, 활성 탭 |
| `--hf-blue-600` | `#1f6feb` | 강조, 포커스 링 |
| `--hf-sky` | `#eaf1fb` | 표 헤더, 선택 행 |
| `--hf-line` | `#d7dde5` | 1px 경계선 |
| `--hf-red` | `#c8102e` | 중대·초과 경과시간 |
| `--hf-amber` | `#b26a00` | 경고·저하 상태 |
| `--hf-green` | `#0f7b4f` | 정상·종결 |
| 서체 | Pretendard → Noto Sans KR → system-ui | 본문 |
| 라운드 | 2px (사각에 가까운 전통 기업형) | 카드/버튼 |

## 10. 성능
- 모든 목록 쿼리 인덱스: `incident(status, occurred_at)`, `report(incident_no)`, `payment_log(transaction_id)`
- 목록 2초 / 로그 조회 3초 이내 (로컬 SQLite 로 수 ms)

## 11. Implementation Guide

### 11.3 Session Guide (Module Map)
| module | 내용 |
|---|---|
| module-1 | db.js · seed.js · repo.js (스키마 + 시드) |
| module-2 | auth.js · router.js · index.js (부트스트랩·권한) |
| module-3 | rules.js · ai.js · kpi.js · integrations/* |
| module-4 | routes/* (27 엔드포인트) |
| module-5 | public/* (3화면 + KPI + 디자인 시스템) |
| module-6 | tests (L1/L2/L3) |

## 12. 다음 단계
`/pdca do payment-incident`
