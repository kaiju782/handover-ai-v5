/*
 * 시연용 예시 데이터
 * 화면의 건수·합계·비율·진행률은 이 파일의 값으로 계산됩니다(미니앱 카드의 수치는 제외).
 * 실제 개인정보나 비공개 계약 정보를 넣지 마세요. 공개 사이트에서는 누구나 이 파일을 볼 수 있습니다.
 */
const DATA = {
  baseDate: "2026-12-28", // 만료 임박 여부를 계산하는 기준일

  people: {
    dept: "경영사무",
    from: { role: "인계자", name: "홍길동", title: "대리" },
    to: { role: "인수자", name: "김예시", title: "주임" },
    witness: { role: "입회자", name: "박예시", title: "팀장" }
  },

  // 진행률 = 완료(done)한 확인사항 / 전체 확인사항
  handovers: [
    {
      id: 1, name: "계약·구매 업무", due: "2026-12-24",
      checks: [
        { text: "진행 중 계약 목록과 계약서 원본 위치 확인", done: true },
        { text: "계약 담당 업체 연락처 전달", done: true },
        { text: "대금 지급 일정 공유", done: true },
        { text: "전자조달시스템 담당자 변경", done: true },
        { text: "계약 만료 예정 건 설명", done: true }
      ],
      form: {
        duty: "물품·용역 계약 체결, 검수, 대금 지급 요청, 계약 현황 공개 자료 관리",
        plan: "2027년도 연간 단가계약 갱신 준비\n월별 계약 현황 공개 자료 작성(매월 10일)",
        issue: "연초에 만료되는 계약이 몰려 있어 갱신 일정 관리 필요",
        pending: "복합기 임차 계약 연장 여부 결정",
        docs: "계약대장, 계약서 원본철, 검수조서, 대금 지급 내역",
        assets: "계약 인감 사용대장 1권, 전자조달 인증서 1건",
        etc: "계약 관련 문의 이력은 공유 폴더의 '계약 문의' 문서에서 확인"
      }
    },
    {
      id: 2, name: "급여·4대보험 신고", due: "2026-12-30",
      checks: [
        { text: "월별 급여 처리 일정 공유", done: true },
        { text: "4대보험 취득·상실 신고 절차 설명", done: true },
        { text: "급여 시스템 권한 신청", done: true },
        { text: "연말정산 준비 자료 목록 전달", done: true },
        { text: "1월 급여 모의 처리 함께 진행", done: false }
      ],
      form: {
        duty: "월 급여 자료 취합, 4대보험 취득·상실 신고, 연말정산 안내",
        plan: "1월 급여 자료 마감\n연말정산 안내문 배포와 증빙 취합",
        issue: "연말정산 기간에는 문의가 집중되므로 안내문 사전 배포 필요",
        pending: "1월 급여 모의 처리",
        docs: "급여대장, 4대보험 신고 내역, 연말정산 안내문",
        assets: "급여 시스템 사용자 권한 1건",
        etc: "급여 자료는 개인정보이므로 지정된 폴더에서만 취급"
      }
    },
    {
      id: 3, name: "법인차량·자산 관리", due: "2027-01-05",
      checks: [
        { text: "법인차량 운행일지 작성 방법 설명", done: true },
        { text: "차량 보험·정기검사 일정 공유", done: true },
        { text: "자산대장 최신본 전달", done: true },
        { text: "비품 실물 확인", done: false },
        { text: "차량 열쇠와 주유카드 인계", done: false }
      ],
      form: {
        duty: "법인차량 배차·정비, 비품 등록과 폐기, 자산 실사",
        plan: "상반기 자산 실사 계획 수립\n차량 정기검사 예약",
        issue: "자산대장과 실제 위치가 다른 비품 3건 확인 필요",
        pending: "비품 실물 확인, 차량 열쇠와 주유카드 인계",
        docs: "자산대장, 차량 운행일지, 보험증권",
        assets: "차량 열쇠 2개, 주유카드 2매, 자산 라벨 1묶음",
        etc: "정비 업체 연락처는 차량 관리 문서에 정리"
      }
    },
    {
      id: 4, name: "문서·기록물 관리", due: "2027-01-08",
      checks: [
        { text: "문서 분류 기준과 보존기간 설명", done: true },
        { text: "공유 폴더 접근 권한 변경", done: true },
        { text: "보존문서 목록 대조", done: false },
        { text: "폐기 예정 문서 확인", done: false },
        { text: "직인 사용대장 인계", done: false }
      ],
      form: {
        duty: "문서 접수·배부, 기록물 분류와 보존, 직인 관리",
        plan: "2026년 생산 문서 편철\n보존기간 만료 문서 심의 준비",
        issue: "전자문서와 종이문서의 분류 번호가 일부 일치하지 않음",
        pending: "보존문서 목록 대조, 폐기 예정 문서 확인, 직인 사용대장 인계",
        docs: "문서등록대장, 기록물 분류기준표, 직인 사용대장",
        assets: "문서고 열쇠 1개",
        etc: "문서 폐기는 심의 전 임의로 진행하지 않음"
      }
    },
    {
      id: 5, name: "사무실·시설 관리", due: "2027-01-12",
      checks: [
        { text: "시설 관리 업체 연락망 전달", done: true },
        { text: "사무실 임대차 계약 조건 설명", done: false },
        { text: "소방·전기 점검 일정 공유", done: false },
        { text: "출입카드 관리대장 인계", done: false },
        { text: "현장 점검 함께 진행", done: false }
      ],
      form: {
        duty: "사무실 임대차, 청소·경비 용역, 시설 점검, 출입카드 관리",
        plan: "1분기 소방·전기 점검\n회의실 환경 개선",
        issue: "회의실 냉난방기 점검 필요",
        pending: "임대차 조건 설명, 점검 일정 공유, 출입카드 관리대장 인계, 현장 점검",
        docs: "임대차 계약서, 시설 점검표, 출입카드 관리대장",
        assets: "예비 출입카드 5매, 사무실 마스터키 1개",
        etc: "긴급 상황 연락망은 사무실 게시판에도 비치"
      }
    }
  ],

  // 금액 단위: 원
  contracts: [
    { name: "본사 시설관리 용역", method: "일반경쟁", vendor: "예시업체 A", amount: 1180000000, start: "2026-01-01", end: "2027-12-31" },
    { name: "업무용 정보시스템 유지관리", method: "일반경쟁", vendor: "예시업체 B", amount: 860000000, start: "2026-03-01", end: "2028-02-29" },
    { name: "업무용 PC·주변기기 구매", method: "일반경쟁", vendor: "예시업체 C", amount: 640000000, start: "2026-04-15", end: "2026-07-31" },
    { name: "법인차량 장기 임차", method: "일반경쟁", vendor: "예시업체 D", amount: 425000000, start: "2026-02-01", end: "2029-01-31" },
    { name: "안전보건관리 위탁 용역", method: "제한경쟁", vendor: "예시업체 E", amount: 580000000, start: "2026-01-15", end: "2027-01-14" },
    { name: "직무교육 운영 용역", method: "제한경쟁", vendor: "예시업체 F", amount: 420000000, start: "2026-03-10", end: "2026-12-20" },
    { name: "사무용품 단가계약", method: "수의계약", vendor: "예시업체 G", amount: 18000000, start: "2026-01-02", end: "2026-12-31" },
    { name: "복합기 임차", method: "수의계약", vendor: "예시업체 H", amount: 22000000, start: "2026-02-01", end: "2027-01-31" },
    { name: "정수기·공기청정기 임차", method: "수의계약", vendor: "예시업체 I", amount: 15000000, start: "2026-03-01", end: "2027-02-28" },
    { name: "홍보물 제작", method: "수의계약", vendor: "예시업체 J", amount: 20000000, start: "2026-05-04", end: "2026-06-30" },
    { name: "회의실 음향장비 구매", method: "수의계약", vendor: "예시업체 K", amount: 19000000, start: "2026-06-08", end: "2026-07-10" },
    { name: "사무실 환경 개선 공사", method: "수의계약", vendor: "예시업체 L", amount: 21000000, start: "2026-07-01", end: "2026-08-14" },
    { name: "문서 보안 파쇄 용역", method: "수의계약", vendor: "예시업체 M", amount: 12000000, start: "2026-01-05", end: "2026-12-31" },
    { name: "소방시설 점검 용역", method: "수의계약", vendor: "예시업체 N", amount: 17000000, start: "2026-04-01", end: "2027-03-31" },
    { name: "근무복 구매", method: "수의계약", vendor: "예시업체 O", amount: 20000000, start: "2026-09-01", end: "2026-10-15" },
    { name: "임직원 건강검진", method: "수의계약", vendor: "예시업체 P", amount: 16000000, start: "2026-08-03", end: "2026-11-30" },
    { name: "전기안전관리 대행", method: "수의계약", vendor: "예시업체 Q", amount: 14000000, start: "2026-05-01", end: "2027-04-30" },
    { name: "누리집 콘텐츠 보완", method: "수의계약", vendor: "예시업체 R", amount: 22000000, start: "2026-10-01", end: "2027-01-29" },
    { name: "기록물 정리 용역", method: "수의계약", vendor: "예시업체 S", amount: 19000000, start: "2026-11-02", end: "2027-02-12" }
  ],

  // 실제 AWS Quick 미니앱. facts는 앱 화면의 수치를 옮겨 적은 값이라 앱이 바뀌면 직접 고쳐야 합니다.
  miniApps: [
    {
      name: "업무 인수인계 체크리스트",
      desc: "인수인계 업무별 진행 상태와 누락된 메모를 확인합니다.",
      facts: [["전체", "5건"], ["진행률", "20%"], ["누락 메모", "2건"]],
      url: "https://quick.aws.com/sn/accounts/074416823212/apps/40f5196d-28ed-4afb-9aa1-5106cb600887/public/app"
    },
    {
      name: "케이워터기술 계약 현황 대시보드",
      short: "계약 현황 대시보드", // 첫 화면 카드에 쓰는 짧은 이름
      desc: "계약 건수와 금액, 주의가 필요한 계약을 확인합니다.",
      facts: [["계약", "19건"], ["합계", "약 43억 원"], ["주의 계약", "2건"]],
      url: "https://quick.aws.com/sn/accounts/074416823212/apps/cc67019f-4864-4cb6-85a9-86a4684fd84e/public/app"
    },
    {
      name: "케이워터기술 업무인계인수서",
      short: "업무인계인수서",
      desc: "정해진 서식에 맞춰 인계서를 쓰고, 비어 있는 항목을 확인합니다. 한글이나 워드 파일로 받을 수 있습니다.",
      facts: [["서식", "별지 제12호"], ["작성률", "86%"]],
      url: "https://quick.aws.com/sn/accounts/074416823212/apps/49f44f4a-ec59-4cec-a871-350c767ed3e3/public/app"
    },
    {
      name: "문서 검색·일괄 수정 도구",
      desc: "여러 문서에서 같은 단어나 빈칸을 찾아 한 번에 수정합니다.",
      facts: [["빈 칸 일괄 수정", "6곳"]],
      url: "https://quick.aws.com/sn/accounts/074416823212/apps/a2197e6b-145d-4506-9c10-56d85cb05b68/public/app"
    }
  ],
  // 실제 Quick 임베드에 연결하지 못했을 때 오른쪽 도우미 패널에 보여 주는 로컬 시연 화면.
  // 요청 문장 → 새로 추가되는 카드. 위에서부터 words가 맞는 첫 항목을 쓴다.
  // app은 miniApps의 순서(0부터)이며, 새 카드는 그 실제 미니앱 링크로 연결된다.
  demo: {
    label: "시연 화면 · 실제 Quick 미연결 · 로컬 규칙 기반 답변",
    greeting: "안녕하세요. 필요한 도움을 말씀해 주세요. 현황을 물어보거나 미니앱을 만들어 달라고 해 보세요.",
    chips: ["인수인계 현황 알려줘", "만료 임박 계약 알려줘", "미결사항 알려줘"],
    recipes: [
      { id: "minutes", words: ["회의록", "회의"], name: "나의 회의록 요약", desc: "회의 내용을 요약하고 할 일을 정리합니다.", app: null },
      { id: "form", words: ["인계인수서", "인계서", "인수서"], name: "나의 업무인계인수서", desc: "정해진 서식에 맞춰 인계서를 쓰고, 비어 있는 항목을 확인합니다. 한글이나 워드 파일로 받을 수 있습니다.", app: 2 },
      { id: "search", words: ["문서", "검색"], name: "나의 문서 검색 도구", desc: "여러 문서에서 같은 단어나 빈칸을 찾아 한 번에 수정합니다.", app: 3 },
      { id: "contract", words: ["계약"], name: "나의 계약 현황 대시보드", desc: "계약 건수와 금액, 주의할 계약을 한눈에 봅니다.", app: 1 },
      { id: "checklist", words: ["인수인계", "체크"], name: "나의 인수인계 체크리스트", desc: "인수인계 진행 상태와 빠진 메모를 확인합니다.", app: 0 }
    ]
  },
  // 아래 두 링크는 버지니아 콘솔(IAM 로그인 필요)로 이어져, 사이트 맨 아래 작성자 줄에만 둡니다.
  quickChatUrl: "https://us-east-1.quicksight.aws.amazon.com/sn/account/musa-gyeongyeong/start/chat",
  quickSpaceUrl: "https://us-east-1.quicksight.aws.amazon.com/sn/account/musa-gyeongyeong/start/chat",
  boardUrl: "https://us-east-1.quicksight.aws.amazon.com/sn/account/musa-gyeongyeong/apps/45c42d64-03a3-42fe-874b-74d7ce2d2d77/view"
};

if (typeof module !== "undefined") module.exports = DATA;
