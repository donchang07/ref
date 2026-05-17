# CMTX Executive Dashboard — PRD (Product Requirements Document)

**문서 버전**: v1.0
**작성일**: 2026-05-17
**대상 독자**: CMTX 박성훈 대표 및 임원진, 발표 시연용
**작성 목적**: 장동인 교수 "기업의 AX 핵심에 바이브 코딩이 있다" 발표 자료의 연장선상에서, CMTX 대표가 **직접 만들 수 있는** 임원용 비즈니스 대시보드의 요구사항을 정의한다.
**기술 스택**: LangChain · Streamlit · Supabase (+ OpenAI / Anthropic API)

---

## 0. 한 줄 요약 (TL;DR)

> **"박성훈 대표가 매일 아침 7시, 노트북을 열자마자 5초 안에 — TSMC 발주 시그널 · CMTX 글로벌 매체 감성 · 셀릭 잉곳 수급 · 단가 시나리오별 12개월 누적 영업이익 — 이 4가지를 한 화면에서 확인하고, AI에게 '이 데이터에서 네가 놓치고 있는 맹점 3가지를 솔직히 말해줘'라고 되묻는 대시보드."**

바이브 코딩으로 4주 안에 MVP, 8주 안에 사내 배포까지 가능한 범위로 정의한다.

---

## 1. 프로젝트 개요 (Project Overview)

### 1.1 프로젝트명
**CMTX Executive Intelligence Dashboard** (가칭: *CMTX EID*)

### 1.2 배경 (Why now?)
- CMTX는 TSMC 1차 협력사 지위를 유지하며 2nm/3nm Si 파츠 양산을 준비 중이다.
- 셀릭(Si 잉곳 자회사)·미코세라믹스 EB 합병 이슈로 IR·내부 의사결정 속도가 그 어느 때보다 중요해졌다.
- 그러나 현재 대표·임원의 의사결정 자료는 여전히 **PPT 보고서 + 엑셀 + 카톡 캡처**의 조합이며, 데이터가 모이는 데 평균 3~5일이 걸린다.
- 장동인 교수 발표(슬라이드 48~59)의 메시지: **"ERP의 원래 꿈 — Enterprise Resource Planning — 을 실현하는 것이 바이브 코딩의 본질"**.
- **CMTX의 ERP에서 cover되지 않는, 임원이 매일 봐야 하는 의사결정 데이터 레이어**를 바이브 코딩으로 구축한다.

### 1.3 핵심 가치 (Core Value)
| # | 가치 | 측정 가능한 효과 |
|---|------|-----------------|
| 1 | **의사결정 속도 (Agility)** | 주간 임원회의 자료 준비 시간 **2일 → 30분** |
| 2 | **임원의 직접 질문 능력 강화** | 슬라이드 70/77의 "AI 고문 5가지 질문"이 대시보드에 내장 |
| 3 | **CMTX ERP 외부의 데이터 통합** | 글로벌 매체·SNS·경쟁사 공시 등 외부 시그널 자동 수집 |
| 4 | **임원이 직접 만든 것** | 외부 컨설팅 의존도 ↓, 도메인 지식이 자연스럽게 반영 |

### 1.4 비전 (1-year horizon)
1. **3개월차**: 박성훈 대표 1명만 사용. 매일 아침 단독 활용.
2. **6개월차**: 임원 5~7명 사용. 주간 임원회의 자료로 화면 그대로 사용.
3. **12개월차**: CMTX IT부서가 정식 앱화. AIBB Lab 슬라이드 58의 *"계속적 활용이 필요하면 IT 부서에 요구"* 패턴 그대로.

---

## 2. 타겟 사용자 (Target Users)

### 2.1 1차 사용자 (Primary)
**박성훈 대표 (CMTX CEO)**
- 일 평균 데이터 확인 횟수: 6~10회 (출근 직후, 회의 전, IR 미팅 전, 퇴근 전)
- 디바이스: **노트북 + 회사 모니터 + 모바일 (외근/출장 중)**
- AI 친숙도: 슬라이드 7~8의 ChatGPT/Claude 시스템 프롬프트 활용 수준
- 가장 큰 페인포인트:
  - *"숫자를 직접 보고 싶은데, 매번 비서나 기획팀을 거쳐야 한다"*
  - *"AI 보고서가 너무 낙관적이다. 맹점을 누가 짚어주나?"*

### 2.2 2차 사용자 (Secondary)
- **CMTX 임원 5명** (영업본부장 · 기술본부장 · 품질본부장 · CFO · 셀릭 대표)
- **기획팀장 1명** (대시보드 데이터 정합성 관리 책임)
- **IT팀장 1명** (Supabase 운영, API Key 관리)

### 2.3 사용자 페르소나 (대표 페르소나)
> "박성훈 대표(58세)는 매일 06:30에 사무실에 도착해 신문 3종을 읽고, 07:00에 노트북을 켠다. 가장 먼저 보는 화면이 **'어제 TSMC와 삼성 파운드리 관련 뉴스 + 우리 회사 매체 언급 + 셀릭 잉곳 재고'**다. 지금까지는 비서가 정리한 카톡 메시지를 봤지만, 이제는 대시보드를 직접 열어 30초 만에 확인하고, AI에게 *'이 중에서 내가 오늘 영업본부장에게 물어봐야 할 질문 3개를 뽑아줘'*라고 시킨다."

---

## 3. 핵심 사용자 시나리오 (Key User Scenarios)

### 시나리오 1: 아침 출근 직후 5분 브리핑
1. 대표가 대시보드에 로그인 (Supabase Auth, SSO).
2. 메인 화면에 4개 카드(자동화/예측/시뮬레이션/최적화)가 자동 로드된다.
3. 가장 위 "**오늘의 임원 한 줄 브리핑**" 영역에 AI가 작성한 3문장이 노출.
4. 대표가 "이 브리핑에서 네가 놓치고 있는 맹점 3가지" 버튼 클릭 → 추가 인사이트 노출.

### 시나리오 2: IR 미팅 30분 전
1. 대표가 "**IR 모드**" 토글을 켠다.
2. 미코세라믹스 EB·셀릭 합병 관련 최신 외부 매체 반응 · 주주 게시판 시그널 · 애널리스트 리포트 요약이 1페이지로 정리된다.
3. "이 이슈에 대해 IR 미팅에서 받을 가능성이 높은 질문 7개와 답변 골자"가 자동 생성.

### 시나리오 3: 주간 임원회의 (월요일 09:00)
1. 대표가 대시보드를 회의실 대형 모니터에 미러링.
2. "**시뮬레이션 모드**"에서 슬라이더로 단가(-5/-10/-15%) · 셀릭 자가공급률(70/85/100%) · 2nm 비중(40/60/80%)을 실시간 조정.
3. **"단가 -10%, 셀릭 자가공급 85%, 2nm 비중 60% → 12개월 누적이익 +147억"** 같은 결과가 즉시 차트로 갱신.
4. 영업본부장이 본인 가설을 슬라이더로 직접 조작.

### 시나리오 4: AI 보고서 검증 (시스템 2 사고)
1. 대시보드의 모든 AI 생성 텍스트 하단에는 **"AI 고문 5가지 질문"** 버튼이 고정 노출 (슬라이드 77 기반).
   - Q1 맹점 발굴 · Q2 Hallucination 자수 · Q3 반대 시나리오 · Q4 통계 검증 · Q5 신뢰 못 할 이유
2. 한 번 클릭하면 같은 질문을 동일 LLM에 다시 보내고, 결과를 원본 옆에 토글로 표시.

---

## 4. 4단계 기능 정의 (Functional Requirements)

> 슬라이드 75의 **자동화 → 예측 → 시뮬레이션 → 최적화** 4단계를 대시보드의 4개 메인 탭으로 그대로 구현한다.

### 4.1 [Tab 1] 자동화 (Automation) — *"수작업을 없앤다"*

| 위젯 | 데이터 소스 | 갱신 주기 | LangChain 컴포넌트 |
|------|-----------|----------|-------------------|
| TSMC·삼성전자 공시·뉴스·실적 자동수집 카드 | DART, TSMC IR, Google News, Reuters | **매시간** | `langchain.agents.tool` + Tavily/Serper Tool |
| CMTX 글로벌 매체 감성 (The Verge·Reddit·X·YouTube) | OpenAI `web_search` Tool + RSS | 매 6시간 | `RunnableParallel` + Sentiment Chain |
| 월별 발주 데이터 정형화 대시보드 | Supabase `orders` 테이블 (Excel 자동 인입) | 실시간 | n/a (직접 SQL) |
| Si 폐파츠 회수율 자동 리포트 | Supabase `recycle_ops` | 일 1회 | Pandas + Streamlit Chart |

**구현 메모**:
- **데이터 인입**: 기획팀이 매월 올리는 엑셀은 Supabase Storage에 업로드 → Supabase Edge Function(Deno)이 파싱 → `orders` 테이블 적재.
- **외부 매체 수집**: LangChain Agent가 키워드 `["CMTX", "씨엠텍스", "Si parts etching", "TSMC 1st-tier supplier"]`로 매 시간 검색 → `mentions` 테이블 적재. **임원 보고서 톤(중립 + 팩트)**으로 요약 (시스템 프롬프트 슬라이드 7 기반).

### 4.2 [Tab 2] 예측 (Prediction) — *"다음 분기를 본다"*

| 위젯 | 입력 | 출력 | 모델 |
|------|------|------|------|
| 2026 Q3 TSMC 2nm 웨이퍼 투입량 예측 | TSMC 공시 + Trendforce 리포트 텍스트 | 분기별 투입량 + 신뢰구간 | LangChain RAG(Supabase pgvector) → GPT-4/Claude reasoning model |
| 신규 모델 발주 시점·수량 예측 | 과거 36개월 발주 패턴 + 거시지표 | 향후 3개월 발주 예측 | Prophet (Python lib) + LLM 해설 |
| 셀릭 잉곳 수요량 3개월 선행 예측 | 자사 발주 + Si 가격 | 월별 잉곳 수요 (kg) | 동일 |

**핵심 원칙 (슬라이드 77 반영)**:
- 모든 예측 결과 옆에 **"과거 3년 예측 오차 평균"**과 **"신뢰구간 95%"**를 강제 노출.
- 예측 값이 ±20% 이상 변동 시 **위기 시그널 카드**가 메인 화면에 자동 푸시.

### 4.3 [Tab 3] 시뮬레이션 (Simulation) — *"가정을 바꿔본다"*

**핵심 UI**: 3개 슬라이더 + 즉시 갱신 차트

```
┌─────────────────────────────────────────────────────────┐
│  단가 변화       [-15% ─────●───── 0%]   현재: -10%       │
│  셀릭 자가공급   [ 70% ──────●──── 100%]  현재:  85%       │
│  2nm 비중       [ 30% ──●──────── 80%]  현재:  60%       │
├─────────────────────────────────────────────────────────┤
│  → 12개월 누적 영업이익:  +147억 원                       │
│  → 환율 1,380원 가정, 셀릭 잉곳가 동결 시                 │
└─────────────────────────────────────────────────────────┘
```

| 시나리오 묶음 | 입력 변수 | 출력 |
|-------------|---------|------|
| 단가 시나리오 | 단가 -5/-10/-15% | 12개월 영업이익 변화 |
| 셀릭 자가공급 | 70/85/100% | 원가 비교 |
| 환율·원소재 | USD/KRW · Si 잉곳 가격 4종 | 4개 시나리오 동시 비교 |

**구현 메모**:
- 시뮬레이션 엔진은 Python `pandas` + 간단한 비용/매출 식. **블랙박스 ML 금지** (임원이 슬라이더를 움직였을 때 결과를 설명 가능해야 함).
- 슬라이더 변경 시 **LangChain Chain**이 *"이 시나리오의 가장 큰 리스크 1가지"*를 1문장 생성.

### 4.4 [Tab 4] 최적화 (Optimization) — *"비즈니스 결과"*

| 위젯 | 설명 |
|------|------|
| 가격·CAPA·재고 동시 최적화 | 다변수 제약하 12개월 누적이익 최대화 (간이 LP 또는 GPT 기반 권고) |
| 12개월 누적이익 최대화 전략 도출 | LangChain Agent가 시뮬레이션 결과 묶음을 비교해 권고안 3개 생성 |
| 박성훈 대표 의사결정 지원 보고서 자동생성 | 대표 보고 스타일(슬라이드 73 ④번) 학습된 프롬프트로 1페이지 PDF 출력 |

**핵심**: 최적화 탭의 모든 권고는 **"임원이 검토 후 의사결정한다"는 전제**로 만들어진다. 슬라이드 69의 핵심 메시지 — *"AI가 할 일 vs 사람이 할 일"* 분리 — 를 UI에서 명시한다.

---

## 5. 공통 기능 (Cross-cutting Features)

### 5.1 임원 한 줄 브리핑 (Top of Page)
- 매일 06:30 KST 자동 생성, Supabase `briefings` 테이블에 적재.
- LLM 프롬프트는 슬라이드 7의 시스템 프롬프트 톤 + 슬라이드 70의 *"맹점·반대 시나리오·신뢰구간을 반드시 포함"* 룰.

### 5.2 "AI 고문" 5가지 질문 (모든 AI 텍스트 하단)
슬라이드 77 그대로:
- Q1 맹점 발굴 / Q2 Hallucination 자수 / Q3 반대 시나리오 / Q4 통계 검증 / Q5 신뢰 못 할 이유
- 클릭 시 동일 LLM 재호출, 원본 옆 토글 표시.

### 5.3 IR 모드 (토글 스위치)
- 미코세라믹스 EB·셀릭 합병, 오버행 등 민감 이슈 전용 화면.
- 외부 공유 가능한 1페이지 PDF 자동 생성 (회사 워터마크 포함).

### 5.4 대화형 질의 (사이드바)
- LangChain `ConversationalRetrievalChain` + Supabase pgvector.
- 인덱싱 문서: 슬라이드 자료, 분기 IR, 사내 KPI 정의서, TSMC/삼성 공시.
- 대표가 *"이번 분기에 셀릭에서 가장 큰 리스크는?"* 같은 질문을 직접 입력.

### 5.5 알림 (Alert)
- 위기 시그널 발생 시 Supabase Realtime → 카카오 알림톡 / 이메일.
- 임계치: 예측치 ±20%, 글로벌 매체 부정 감성 일 5건 이상, TSMC 공시 키워드 매치.

---

## 6. 기술 아키텍처 (Technical Architecture)

```
┌─────────────────────────────────────────────────────────────────┐
│                    Streamlit (UI / Auth Gate)                   │
│  - st.tabs(자동화/예측/시뮬레이션/최적화) + IR 모드 토글             │
│  - st.session_state 로 대화 메모리                                │
└──────────────────┬─────────────────────────┬────────────────────┘
                   │                         │
        ┌──────────▼────────────┐  ┌─────────▼──────────────┐
        │  LangChain Layer       │  │  Supabase              │
        │  - Agents (Tavily/RAG) │◄─┤  - Postgres (정형)     │
        │  - Chains (요약/감성) │  │  - pgvector (RAG)      │
        │  - Memory (대화)       │  │  - Auth (SSO)          │
        │  - Output Parser       │  │  - Storage (PDF/Excel) │
        └──────────┬────────────┘  │  - Edge Functions      │
                   │               │  - Realtime (Alert)    │
        ┌──────────▼────────────┐  └─────────▲──────────────┘
        │  LLM Provider          │            │
        │  - OpenAI GPT-4 / 5    │            │
        │  - Anthropic Claude    │  ┌─────────┴──────────────┐
        │  - (모델 중립 설계)    │  │  외부 데이터 수집기      │
        └────────────────────────┘  │  - Tavily / Serper API │
                                    │  - DART API            │
                                    │  - RSS / Web Scraping  │
                                    └────────────────────────┘
```

### 6.1 Streamlit 구성
| 화면 | 라우팅 | 비고 |
|-----|-------|------|
| `/` (메인) | 4개 탭 + 한 줄 브리핑 | 기본 진입 |
| `/ir` | IR 모드 | 토글 |
| `/chat` | 대화형 질의 | 사이드바 또는 별도 페이지 |
| `/admin` | 데이터 인입·로그 | IT팀장만 접근 |

### 6.2 LangChain 구성
- **Agents**: `Tavily Search`, `Supabase Vector Store`, `Pandas DataFrame Tool`.
- **Chains**: `Summarization`, `Sentiment Aspect Extraction` (슬라이드 50의 GMSI BRD와 동일 패턴), `Critique Chain`(AI 고문 5질문).
- **Memory**: `ConversationBufferMemory` (사용자별 Supabase row에 영속화).
- **Prompts**: 슬라이드 7의 시스템 프롬프트를 기본 시스템 메시지로 사용. *"불리하더라도 팩트에 의거"* 강제.

### 6.3 Supabase 스키마 (초안)
```sql
-- 사용자
create table profiles (
  id uuid primary key references auth.users,
  display_name text,
  role text check (role in ('ceo','exec','planner','it_admin')),
  created_at timestamptz default now()
);

-- 외부 매체 멘션
create table mentions (
  id bigserial primary key,
  source text,                    -- 'reuters', 'reddit', ...
  url text,
  title text,
  body text,
  published_at timestamptz,
  sentiment_score numeric,        -- -1.0 ~ +1.0
  aspect jsonb,                   -- {"품질":0.82,"TSMC 협력":0.71,...}
  keywords text[],
  collected_at timestamptz default now()
);

-- 발주 / 매출 (ERP에서 일 1회 동기화)
create table orders (
  id bigserial primary key,
  customer text,                  -- 'TSMC', 'Samsung Foundry', ...
  product_line text,              -- '2nm Si Parts', 'DRAM Parts', ...
  qty integer,
  unit_price numeric,
  order_date date,
  delivery_date date
);

-- 예측 결과 (모델이 적재)
create table forecasts (
  id bigserial primary key,
  target text,                    -- 'tsmc_2nm_wafer_in', 'cellic_ingot_demand'
  horizon_months int,
  forecast_value numeric,
  lower_bound numeric,
  upper_bound numeric,
  past_error_pct numeric,         -- 과거 3년 평균 오차
  generated_at timestamptz default now()
);

-- 한 줄 브리핑 (매일 06:30 자동 생성)
create table briefings (
  id bigserial primary key,
  briefing_date date unique,
  one_liner text,
  bullets jsonb,
  blind_spots jsonb,              -- AI가 자수한 맹점
  generated_at timestamptz default now()
);

-- AI 응답 로그 (감사용, 책임 추적용)
create table ai_audit_log (
  id bigserial primary key,
  user_id uuid references auth.users,
  prompt text,
  response text,
  model text,
  tokens_in int,
  tokens_out int,
  cost_usd numeric,
  created_at timestamptz default now()
);

-- RAG 임베딩
create table doc_chunks (
  id bigserial primary key,
  doc_name text,
  chunk_text text,
  embedding vector(1536),         -- pgvector
  metadata jsonb
);
```

### 6.4 보안 / 권한 (RLS)
- 모든 테이블 Row Level Security 활성화.
- `ceo`, `exec` 만 `briefings`, `forecasts` SELECT 가능.
- `ai_audit_log` 는 본인 행만 SELECT (감사 추적용).
- Supabase Auth는 회사 SSO(Google Workspace 또는 MS 365)와 연동.

---

## 7. UI/UX 가이드

### 7.1 디자인 토큰
- **컬러**: Navy `#0B2545` + White + Accent Gold `#D4AF37`
  (슬라이드 76의 *"임원 브랜드 가이드(Navy & White)"* 반영)
- **폰트**: Pretendard / Noto Sans KR
- **반응형**: 데스크탑 우선, 태블릿 보조. 모바일은 한 줄 브리핑 + 알림만.
- **다크모드**: v2로 미룸.

### 7.2 정보 위계 (Information Hierarchy)
1. 가장 위: 한 줄 브리핑 (3 sentences max)
2. KPI 카드 4개: 멘션 수 · 감성지수 · 위기 시그널 · 예상 분기 영업이익
3. 4개 메인 탭
4. 하단 고정: "AI 고문 5질문" 패널

### 7.3 글쓰기 톤
- 슬라이드 7 시스템 프롬프트 그대로.
- *"항상 한국어로, 팩트에 근거, 불리해도 있는 그대로, 답변 끝에 <인사이트>와 <추가질문>"*.

---

## 8. 비기능 요구사항 (Non-Functional)

| 항목 | 요구 수준 |
|------|---------|
| 응답 속도 (페이지 로드) | 메인 화면 3초 이내 (캐싱 활용) |
| LLM 응답 속도 | 한 줄 브리핑 5초 이내, 자유 질의 15초 이내 |
| 가용성 | 평일 06:00 ~ 23:00 99.5% (Supabase + Streamlit Cloud) |
| 데이터 보존 | 모든 AI 응답 1년 보존 (감사·책임 추적, 슬라이드 67 반영) |
| 비용 한도 | 월 LLM API 비용 USD 500 이하 (Tier 1) |
| 보안 | 모든 외부 호출 HTTPS, API Key는 Supabase Vault |
| 개인정보 | 외부 댓글 수집 시 개인정보 익명화 |

---

## 9. 단계별 구현 로드맵 (Vibe Coding Roadmap)

> 슬라이드 51·58의 "신속하게 BRD → 신속하게 구현 → 활용 → (필요 시) IT 정식화" 패턴을 그대로 따른다.

### Sprint 0 — 환경 셋업 (Day 1, 4시간)
- [ ] Supabase 프로젝트 생성, pgvector 활성화
- [ ] OpenAI / Anthropic API Key 등록
- [ ] Streamlit Cloud (또는 회사 내부 서버) 연결
- [ ] 기본 인증 화면

### Sprint 1 — MVP (Week 1, 5일)
- [ ] Tab 1 자동화: 외부 매체 수집 Agent + 멘션 카드
- [ ] Tab 2 예측: TSMC 2nm 투입량 1종 예측만
- [ ] 한 줄 브리핑 자동 생성
- [ ] "AI 고문 5질문" 패널
- **시연 가능 상태로 도달** (장동인 교수 발표 시연용)

### Sprint 2 — 시뮬레이션 (Week 2-3)
- [ ] Tab 3 시뮬레이션 슬라이더 3종
- [ ] 단가 / 셀릭 자가공급 / 2nm 비중 모델링
- [ ] 시뮬레이션 결과 LLM 1문장 해설

### Sprint 3 — 최적화 + IR 모드 (Week 4)
- [ ] Tab 4 최적화 권고안
- [ ] IR 모드 토글 + 1페이지 PDF 출력
- [ ] 카카오 알림톡 연동

### Sprint 4 — 확장 (Week 5-8)
- [ ] 임원 5명 추가 + 권한 분리
- [ ] 대화형 질의 (RAG) 정식 오픈
- [ ] 비용 모니터링 대시보드
- [ ] 슬라이드 73 데모 흐름 그대로 재현 가능 상태

---

## 10. 성공 지표 (Success Metrics)

| 단계 | 지표 | 목표값 |
|------|------|-------|
| 4주 | 박성훈 대표 일 평균 접속 횟수 | ≥ 3회 |
| 8주 | 임원 주간회의에서 화면 직접 활용 | ≥ 70% |
| 12주 | 주간 회의 자료 준비 시간 단축 | -80% |
| 16주 | AI 고문 5질문 일 평균 클릭 | ≥ 10회 |
| 24주 | 시뮬레이션 결과가 실제 의사결정에 인용된 사례 | ≥ 5건 |

---

## 11. 리스크와 대응 (Risks & Mitigations)

| 리스크 | 영향 | 대응 |
|-------|------|------|
| Hallucination (슬라이드 66) | 잘못된 의사결정 | "AI 고문 5질문" 패널 상시 노출, 모든 응답에 출처 표기 강제 |
| LLM 비용 초과 | 운영 지속 불가 | 캐싱(매시간 단위 결과 재사용), 비싼 모델은 reasoning이 필요한 곳에만 |
| 외부 데이터 수집 차단 | 자동화 탭 무력화 | Tavily/Serper 다중 백업, 실패 시 마지막 캐시 표시 |
| 임원이 안 쓴다 (슬라이드 22) | 프로젝트 사망 | 박성훈 대표 1명을 집요하게 페르소나로 잡고, 매주 1회 대표 인터뷰 |
| ERP 인입 지연 | 데이터 부정확 | Excel 업로드 백업 경로 항상 열어둠 |
| 책임 소재 (슬라이드 67·68) | 의사결정 후 누가 책임? | 모든 화면 하단에 *"의사결정 및 책임은 사람이 진다"* 명시, audit log 1년 보존 |

---

## 12. 범위 외 (Out of Scope, v1 기준)

- 셀릭 잉곳 생산 라인의 실시간 IoT 데이터 수집 → v2 검토
- 자동 거래 / 자동 발주 → 영구 out of scope (책임 소재 문제)
- 모바일 앱 (네이티브) → v2, 일단 모바일 웹으로
- 외부 거래처와의 공유 → v3
- 다국어 (영문) → v2, 일단 한국어 only

---

## 13. 부록 A — 슬라이드 73~77 라이브 데모 매핑

장동인 교수 발표의 5개 라이브 데모를 본 대시보드에 어떻게 녹였는지:

| 슬라이드 | 데모 내용 | 본 PRD에서 구현되는 곳 |
|---------|---------|----------------------|
| 73 (Demo #1) | 임원의 5분 ChatGPT 활용 | 사이드바 대화형 질의 + 한 줄 브리핑 |
| 74 (Demo #2) | Si 파츠 식각공정 문제정의 | Tab 2 예측의 BRD 자동 생성 위젯 (v2) |
| 75 (Demo #3) | 4단계 (자동화→예측→시뮬→최적화) | **본 대시보드의 4개 메인 탭 전체** |
| 76 (Demo #4) | 글로벌 매체 모니터링 앱 | **Tab 1 자동화 전체** (Navy & White 톤도 반영) |
| 77 (Demo #5) | AI 결과 검증 5질문 | **모든 AI 응답 하단의 "AI 고문" 패널** |

## 14. 부록 B — 파일/리포 구조 (제안)

```
cmtx-eid/
├── app.py                      # Streamlit 진입점
├── pages/
│   ├── 1_자동화.py
│   ├── 2_예측.py
│   ├── 3_시뮬레이션.py
│   ├── 4_최적화.py
│   ├── 5_IR_모드.py
│   └── 99_관리자.py
├── core/
│   ├── llm.py                  # LangChain 체인 & 에이전트
│   ├── prompts.py              # 시스템 프롬프트 (슬라이드 7 기반)
│   ├── critique.py             # AI 고문 5질문 체인
│   └── supabase_client.py
├── data/
│   ├── ingest_news.py          # 외부 매체 수집 (cron)
│   ├── ingest_orders.py        # ERP 동기화
│   └── forecast_models.py      # 예측 모델
├── ui/
│   ├── components.py           # KPI 카드, 슬라이더 등
│   └── styles.py
├── supabase/
│   ├── migrations/             # SQL 마이그레이션
│   └── functions/              # Edge Functions
├── requirements.txt
├── .streamlit/
│   └── config.toml             # Navy & White 테마
└── README.md
```

---

## 15. 다음 단계 (Next Step)

1. **이 PRD를 박성훈 대표에게 1페이지로 요약 보고** (의사결정자 한 줄 메시지 + 4주 후 시연 약속).
2. **장동인 교수 발표(2026.2.26) 직후 1주 안에 Sprint 0 + Sprint 1 착수** — 발표의 라이브 데모를 그대로 사내에 가져온다는 메시지.
3. **박성훈 대표가 슬라이더를 직접 움직이는 영상**을 Sprint 2 종료 시점에 확보, 슬라이드 75를 CMTX 자체 버전으로 업데이트.

---

> **마지막 한 줄**:
> *"AI는 도구, 책임은 사람. 그리고 이 대시보드는, 박성훈 대표가 직접 만들었다고 말할 수 있어야 한다."* (슬라이드 67·77 통합 메시지)
