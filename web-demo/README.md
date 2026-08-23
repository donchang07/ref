# 브라우저 단독 실행 데모

`app/` 의 **서버 코드와 SQLite 스키마를 그대로** 브라우저에서 돌리는 단일 HTML 빌드입니다.
서버를 띄우지 못하는 환경(공유 링크, 사내 열람 등)에서 화면과 업무 규칙을 그대로 확인할 때 씁니다.

## 빌드

```bash
npm install sql.js            # 저장소 루트에서 한 번만
node web-demo/build.mjs
```

| 출력 | 용도 |
|---|---|
| `web-demo/hecto-incident-demo.html` | 파일을 브라우저로 바로 열면 동작 (단독 실행) |
| `web-demo/artifact.html` | Artifact 배포용 — `<html>/<head>/<body>` 래퍼 없이 내용만 |

## 어떻게 도는가

| 실서버 | 브라우저 데모 |
|---|---|
| `node:sqlite` (`DatabaseSync`) | sql.js(asm.js) 위에 같은 API 를 얹은 얇은 어댑터 |
| `node:http` 요청 → 라우터 | `window.fetch` 를 가로채 **같은 라우터·같은 핸들러**로 전달 |
| `app/db/incident.db` 파일 | 탭 메모리 (새로고침하면 초기화) |

`server/routes/*` · `rules.js` · `ai.js` · `kpi.js` · `repo.js` · `seed.js` · DDL · 화면 코드는
빌드 시점에 원본에서 그대로 읽어 넣습니다. 앱을 고치면 다시 빌드만 하면 됩니다.

교체되는 부분은 셋뿐입니다 — `db.js`(sql.js 어댑터), `router.js` 의 `readJson`(스트림 대신 파싱된 본문),
`auth.js` 의 `randomUUID`(`crypto.randomUUID`).

## 검증

같은 E2E 스위트를 데모 번들에 그대로 돌립니다.

```bash
cd app && DEMO_HTML=../web-demo/hecto-incident-demo.html node tests/l3-e2e.mjs
# L3 E2E: 23 passed, 0 failed
```

L2(화면 상태 처리)는 Playwright 의 네트워크 가로채기에 기대므로 데모에는 적용되지 않습니다.
데모에서 오류·저하 상태를 보려면 **지표** 탭 하단의 연동 장애 주입 스위치를 쓰세요.

## 한계

- 데이터가 브라우저 메모리에만 남습니다. 여러 사람이 함께 쓰거나 이력을 보존하려면 실서버로 띄우세요.
- 번들 크기 약 1.4 MB (대부분 sql.js). 첫 로딩에 1~2초 걸립니다.
