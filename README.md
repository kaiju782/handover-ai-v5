# handover-ai-v5

케이워터기술(주) 경영사무 인수인계 시연 사이트입니다. 화면은 v4 디자인을 따릅니다. 상단 네이비 헤더에 `현황판`, `인수인계`, `계약 현황`, `미니앱` 탭이 있고, 현황판 첫 화면은 왼쪽 AI 도우미(실제 AWS Quick 채팅 임베드)와 오른쪽 미니앱 목록으로 나뉩니다. 함수 URL을 설정하지 않았거나 연결에 실패하면 AI 도우미 패널에만 시연 화면이 나옵니다. `data.js`의 이름, 계약, 문서는 모두 예시 데이터입니다.

## 구조

| 파일 | 역할 |
| --- | --- |
| `index.html` | 화면 뼈대. 상단 헤더·탭 + 본문 + 맨 아래 관리자 문서 올리기. AI 도우미 패널은 `app.js`가 만듭니다. QuickSight Embedding SDK 2.11.3(unpkg), `config.js`, `data.js`, `app.js`를 불러옵니다. |
| `config.js` | Lambda 함수 URL 설정(임베드용 `EMBED_API_URL`, PDF 변환용 `PDF_API_URL`) |
| `data.js` | 예시 데이터, 공개 미니앱 4종(공개 링크), 작성자용 링크(로그인 필요) |
| `app.js` | 화면 전환(탭), 공개 미니앱 카드, 시연 채팅(연결 실패 시), Quick 채팅 임베드(`startEmbed`), 문서 올리기(`uploadFile`) |
| `hwplite.js` | 브라우저에서 hwp 글자 추출(PDF 변환 폴백용) |
| `style.css` | 스타일(v4 기반, 좁은 화면에서는 세로로 쌓임) |
| `lambda/` | 한글 파일을 PDF로 바꿔 S3에 올리는 Lambda 함수와 배포 스크립트 |

## AI 도우미 패널

- 현황판에서는 왼쪽에 고정된 패널로, 다른 메뉴에서는 오른쪽 아래 `업무 AI 도우미` 버튼으로 여는 팝업으로 보입니다. 같은 iframe을 쓰므로 메뉴를 옮겨도 대화가 유지됩니다.
- 로딩 중에는 스켈레톤만 보입니다. 연결에 실패했을 때만 `연결 실패 · 시연 화면`과 로컬 시연 채팅이 나타납니다.
- 추천 질문은 Quick 채팅 안에 있으므로 사이트에는 넣지 않습니다.

## 공개 미니앱과 작성자용 링크

- `data.js`의 `miniApps` 4종은 모두 로그인 없이 열리는 AWS Quick 공개 앱입니다.
  - 업무 인수인계 체크리스트
  - 케이워터기술 계약 현황 대시보드
  - 케이워터기술 업무인계인수서
  - 문서 검색·일괄 수정 도구
- `인수인계 현황판`(공동 수정 현황판)과 `미니앱 생성하러 가기(AWS Quick 이동)`는 AWS 콘솔(IAM) 로그인이 필요해, 사이트 맨 아래 작성자 줄에 `작성자용 (로그인 필요 · 작성자용)`으로 표시합니다.
- 미니앱 카드는 AWS Quick 정책상 iframe 대신 새 탭에서 엽니다.

## 함수 URL 넣는 법

`config.js`의 따옴표 안에 Lambda 함수 URL을 넣고 페이지를 새로고침합니다.

```js
window.EMBED_CONFIG = {
  EMBED_API_URL: "https://xxxxxxxx.lambda-url.us-east-1.on.aws/", // 채팅 임베드, 업로드 주소 발급(기존 함수)
  PDF_API_URL: "https://yyyyyyyy.lambda-url.us-east-1.on.aws/"    // PDF 변환(아래 ‘PDF 변환 서버’)
};
```

`EMBED_API_URL` 연결 조건:

- 함수는 GET 요청에 `{"embedUrl": "https://..."}` 형식의 JSON으로 답해야 합니다.
- 함수 URL의 CORS 허용 출처에 이 사이트 주소를 넣어야 합니다.
- Quick 관리 화면의 임베드 허용 도메인에도 이 사이트 주소를 등록해야 합니다.
- `config.js`는 브라우저에 공개됩니다. AWS 액세스 키 같은 비밀 값은 넣지 마세요.

## 임베드와 fallback 동작

페이지를 열 때 한 번만 연결을 시도합니다. 다시 시도하려면 새로고침합니다.

| 상황 | AI 도우미 패널 | 상태 표시 |
| --- | --- | --- |
| 연결 중 | 스켈레톤 | 실제 AWS Quick 연결 중… |
| 연결 성공 | 실제 Quick 채팅 | AWS Quick 연결됨 |
| `EMBED_API_URL`이 비어 있음 | 시연 채팅(요청을 보내지 않음) | 연결 실패 · 시연 화면 |
| 요청 실패, 30초 초과, SDK 없음, `embedUrl` 없음 | 시연 채팅 | 연결 실패 · 시연 화면 |

- 30초는 함수 호출, SDK 로드, 임베드 생성을 모두 합친 제한 시간입니다. 실패 원인은 브라우저 콘솔에 경고로 남습니다.
- 임베드를 만든 뒤에도 프레임이 뜰 때까지(최대 15초) 스켈레톤을 유지합니다. 프레임 안에서 생긴 오류(미등록 도메인, 만료된 URL 등)는 감지하지 못하므로 시연 채팅으로 바뀌지 않고 패널에 오류 화면이 보일 수 있습니다.
- 연결에 성공하면 함수 URL에 `?apps=1`을 붙여 10분 간격으로 미니앱 목록을 확인하고, 연결 뒤 새로 생긴 앱을 현황판의 미니앱 목록 맨 앞에 `새로 추가됨`으로 보여 줍니다. `목록 새로고침`을 누르면 바로 확인합니다. 함수는 `{"apps": [{"id", "name", "created"}]}` 형식으로 답해야 합니다. 실패하면 콘솔 경고만 남기고 계속 재시도합니다.

## 문서 올리기

페이지 맨 아래의 `관리자 문서 올리기`를 누르면 바로 위에 접히는 바가 열립니다. 이름만 관리자용이며 로그인이나 권한을 확인하지는 않습니다. `파일 고르기`로 파일을 여러 개 고를 수 있습니다.

한글 파일(hwp, hwpx)은 PDF로 바꿔 올립니다.

1. 파일을 `PDF_API_URL`로 보냅니다(`POST ?name=<파일 이름>`).
2. Lambda가 PDF로 바꿔 S3 버킷 `musa-handover-docs-722936253985`의 `uploads/<파일 이름>.pdf`에 저장합니다.

다음 경우에는 기존 방식(폴백)으로 브라우저에서 글자만 뽑아 `.md`로 올립니다. `PDF_API_URL`을 설정했는데 폴백을 썼다면 사유가 상태 옆에 표시됩니다.

- `PDF_API_URL`이 비어 있음
- 파일이 4.4MB보다 큼(Lambda 요청 한도 6MB, 전송할 때 base64로 약 1.33배 커짐)
- 변환 실패, 시간 초과, 연결 오류

폴백과 한글 이외의 파일은 presigned URL로 올립니다.

1. 함수 URL에 `?upload=<URL 인코딩한 파일 이름>`을 붙여 GET으로 요청합니다. 함수는 `{"uploadUrl": "https://...", "key": "..."}` 형식으로 답해야 합니다.
2. 받은 `uploadUrl`로 파일 본문을 PUT으로 보냅니다. `Content-Type`은 파일 형식이고, 알 수 없으면 `application/octet-stream`입니다.
3. 파일을 하나씩 차례로 올리며 파일별 상태(대기, 올리는 중, 동기화 중, 완료, 실패)를 표시합니다. 한 파일이 실패해도 사유를 표시하고 다음 파일을 계속 올립니다.

- `EMBED_API_URL`이 비어 있으면 파일 선택창 대신 미연결 안내가 나옵니다.
- `uploadUrl` 쪽(S3 버킷 등)의 CORS에도 이 사이트 주소, `PUT` 메서드, `Content-Type` 헤더를 허용해야 합니다.
- 이름이 같은 파일은 덮어씁니다. `보고서.hwp`와 `보고서.hwpx`는 둘 다 `보고서.pdf`가 됩니다.
- 예전에 올린 `.md`는 자동으로 지워지지 않습니다. 같은 문서를 PDF로 다시 올렸다면 S3에서 이전 `.md`를 지워야 채팅이 두 파일을 함께 참고하지 않습니다.

## 체크 상태 저장

체크리스트(`#/handover/checklist`)에서 체크를 바꾸거나 되돌리면, 마지막 변경 2초 뒤 전체 상태를 `handover_status.md`로 한 번 저장합니다. 문서 올리기와 같은 presigned PUT(`putFile`)을 쓰며 매번 덮어씁니다.

- 상태 문구는 `저장 중`, `저장됨`, `저장 실패 - 동기화 필요`입니다. 실패해도 체크는 그대로 동작하고, 다음에 체크를 바꿀 때 다시 저장합니다.
- `저장됨`은 S3에 썼다는 뜻입니다. 채팅에 반영하려면 수동 동기화가 필요하고 몇 분 걸릴 수 있습니다.
- 사이트는 이 파일을 다시 읽지 않습니다. 새로고침하면 화면은 예시 상태로 돌아가며, 그 뒤 체크를 바꾸면 예시 상태를 기준으로 파일을 덮어씁니다.

## PDF 변환 서버

`lambda/`에 있는 Node.js 함수입니다. [hwpx2f](https://github.com/seongWan03/hwpx2f) 0.1.0으로 변환합니다. Lambda에는 한글 폰트가 없어서 나눔고딕(SIL OFL, `lambda/fonts/`)을 함께 배포합니다. 모든 글자가 나눔고딕으로 그려지므로 한컴오피스에서 본 모양과 조금 다르고, 문서 속 그림은 PNG와 JPEG만 나옵니다.

### 배포(AWS CloudShell)

IAM 역할과 Lambda 함수를 만들 수 있는 사용자로 진행합니다.

1. 이 저장소의 변경 사항을 GitHub에 올립니다.
2. AWS 콘솔에 계정 `722936253985`로 로그인하고 리전을 **버지니아 북부(us-east-1)** 로 바꿉니다.
3. 콘솔 위쪽의 CloudShell 아이콘(`>_`)을 눌러 아래를 실행합니다.

   ```bash
   git clone https://github.com/kaiju782/handover-ai-v5.git
   bash handover-ai-v5/lambda/deploy.sh
   ```

4. 마지막에 출력된 주소를 `config.js`의 `PDF_API_URL`에 넣습니다.
5. `index.html`에서 `?v=` 뒤의 값을 모두 새 값으로 바꿔 GitHub에 올립니다. 바꾸지 않으면 브라우저가 이전 `config.js`를 계속 쓸 수 있습니다.

코드를 고친 뒤 다시 배포할 때는 CloudShell에서 `git -C handover-ai-v5 pull`을 하고 `deploy.sh`를 다시 실행합니다. 주소는 바뀌지 않습니다.

### 스크립트가 만드는 AWS 설정

콘솔에서 직접 만들 때도 이 값을 씁니다.

| 항목 | 값 |
| --- | --- |
| 함수 | `handover-pdf-converter`, Node.js 24.x, x86_64, 핸들러 `index.handler` |
| 메모리, 제한 시간 | 2048MB, 60초 |
| 환경 변수 | `BUCKET=musa-handover-docs-722936253985`, `PREFIX=uploads/` |
| 실행 역할 | `handover-pdf-converter-role`: `AWSLambdaBasicExecutionRole`, `uploads/*`에 대한 `s3:PutObject` |
| 함수 URL | 인증 `NONE` |
| 함수 URL CORS | 출처 `https://kaiju782.github.io`, 메서드 `POST`, 헤더 `content-type` |
| 공개 호출 권한 | `lambda:InvokeFunctionUrl`, `lambda:InvokeFunction`(함수 URL 호출만) |

- S3 버킷 CORS는 바꿀 필요가 없습니다. PDF는 브라우저가 아니라 Lambda가 저장합니다.
- 버킷을 고객 관리형 KMS 키로 암호화했다면 실행 역할에 그 키의 `kms:GenerateDataKey` 권한도 추가해야 합니다.
- 사이트 주소가 바뀌면 `SITE_ORIGIN=https://새주소 bash deploy.sh`로 다시 배포합니다. 경로 없이 도메인까지만 씁니다.
- 함수 URL은 로그인 없이 호출할 수 있습니다. CORS는 다른 웹사이트의 브라우저 요청만 막으므로, 주소를 아는 사람은 버킷에 PDF를 올리거나 같은 이름의 파일을 덮어쓸 수 있습니다. 시연이 끝나면 함수 URL을 지우고, 실제 업무에 쓰려면 로그인을 붙이세요. 비용을 제한하려면 함수의 예약된 동시성을 작은 값으로 설정합니다.

### 확인과 문제 해결

```bash
curl -X POST --data-binary @문서.hwpx -H "Content-Type: application/octet-stream" "<함수 URL>?name=test.hwpx"
# {"key":"uploads/test.pdf","size":126323}
```

| 증상 | 확인할 것 |
| --- | --- |
| 403 | 공개 호출 권한 두 개가 모두 있는지 |
| 브라우저에서만 연결 오류 | 함수 URL CORS의 출처가 사이트 주소와 같은지 |
| 422 | 손상되었거나 암호가 걸린 파일인지 |
| 502 `저장하지 못함` | 실행 역할의 S3(KMS) 권한과 버킷 이름 |
| 504 | 문서가 너무 복잡함. 메모리를 늘리면 CPU도 늘어 빨라집니다 |

자세한 오류는 CloudWatch 로그 그룹 `/aws/lambda/handover-pdf-converter`에 남습니다.

로컬 시험: `cd lambda && npm ci && SAMPLE=/경로/문서.hwpx npm test`(AWS 계정이 필요 없습니다)
