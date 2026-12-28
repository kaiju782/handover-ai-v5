"use strict";

/* ---------- 공통 ---------- */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const main = $("#main");
const view = document.createElement("div"); // 메뉴마다 바뀌는 내용
const P = DATA.people;
const METHODS = ["수의계약", "일반경쟁", "제한경쟁"];

const won = (n) => n.toLocaleString("ko-KR");
const eok = (n) => (n / 1e8).toLocaleString("ko-KR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const dot = (d) => d.replaceAll("-", ".");
const sum = (list) => list.reduce((s, c) => s + c.amount, 0);
const person = (p) => `${p.name} ${p.title}`;
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;
};

// 재촬영할 수 있도록 어떤 상태도 저장하지 않는다. 새로고침하면 처음 상태로 돌아간다.
const state = { checks: {}, forms: {} };

let toastTimer;
function toast(text) {
  const el = $("#toast");
  el.textContent = text;
  el.classList.add("on");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("on"), 2600);
}

/* ---------- 계산 ---------- */
const isDone = (h, i) => state.checks[`${h.id}-${i}`] ?? h.checks[i].done;
const doneCount = (h) => h.checks.filter((_, i) => isDone(h, i)).length;
const percent = (h) => Math.round((doneCount(h) / h.checks.length) * 100);
const totalPercent = () => {
  const all = DATA.handovers.reduce((n, h) => n + h.checks.length, 0);
  return Math.round((DATA.handovers.reduce((n, h) => n + doneCount(h), 0) / all) * 100);
};
const handoverStatus = (h) => {
  const p = percent(h);
  return p === 100 ? ["완료", "done"] : p === 0 ? ["시작 전", ""] : ["진행 중", ""];
};
const contractStatus = (c) => {
  const days = (new Date(c.end) - new Date(DATA.baseDate)) / 864e5;
  return days < 0 ? ["종료", "closed"] : days <= 60 ? ["만료 임박", "soon"] : ["이행 중", ""];
};
const soonContracts = () => DATA.contracts
  .filter((c) => contractStatus(c)[1] === "soon")
  .sort((a, b) => a.end.localeCompare(b.end));

/* ---------- 화면 조각 ---------- */
const progress = (p, label) => `<div class="progress"><span class="track" role="progressbar" aria-label="${esc(label)} 진행률" aria-valuenow="${p}" aria-valuemin="0" aria-valuemax="100"><i style="width:${p}%"></i></span><b>${p}%</b></div>`;
const statusTag = ([text, cls]) => `<span class="status ${cls}">${text}</span>`;
const head = (title, desc, action = "") => `<div class="page-head"><div><h1 tabindex="-1">${title}</h1><p>${desc}</p></div>${action}</div>`;
const stats = (items) => `<dl class="stats">${items.map(([k, v, u]) => `<div><dt>${k}</dt><dd>${v}<small>${u}</small></dd></div>`).join("")}</dl>`;

function handoverTable(withForm) {
  return `<div class="table-wrap"><table class="stack">
    <thead><tr><th>업무</th><th>인계자</th><th>인수자</th><th>완료 예정일</th><th>상태</th><th>진행률</th>${withForm ? "<th>인계인수서</th>" : ""}</tr></thead>
    <tbody>${DATA.handovers.map((h) => `<tr>
      <th scope="row">${esc(h.name)}</th>
      <td data-label="인계자" class="nowrap">${esc(person(P.from))}</td>
      <td data-label="인수자" class="nowrap">${esc(person(P.to))}</td>
      <td data-label="완료 예정일" class="nowrap">${dot(h.due)}</td>
      <td data-label="상태">${statusTag(handoverStatus(h))}</td>
      <td data-label="진행률">${progress(percent(h), h.name)}</td>
      ${withForm ? `<td data-label="인계인수서"><a class="nowrap" href="#/handover/form/${h.id}" aria-label="${esc(h.name)} 인계인수서 열기">${STEPS[formOf(h).step].short}</a></td>` : ""}
    </tr>`).join("")}</tbody></table></div>`;
}

function bars(title, valueOf, format) {
  const rows = METHODS.map((m) => [m, valueOf(DATA.contracts.filter((c) => c.method === m))]);
  const max = Math.max(...rows.map((r) => r[1]));
  const total = rows.reduce((s, r) => s + r[1], 0);
  return `<figure class="bars"><figcaption>${title}</figcaption>${rows.map(([m, v]) => {
    const share = ((v / total) * 100).toFixed(1);
    return `<div class="bar" title="${m} ${format(v)}, 전체의 ${share}%"><span>${m}</span><span class="plot" aria-hidden="true"><i style="width:${(v / max) * 100}%"></i></span><span class="value"><b>${format(v)}</b> <small>${share}%</small></span></div>`;
  }).join("")}</figure>`;
}
const contractBars = () => `<div class="split">${bars("계약 건수", (l) => l.length, (v) => `${v}건`)}${bars("계약 금액", sum, (v) => `${eok(v)}억 원`)}</div>`;

/* ---------- 첫 화면 시연(채팅으로 미니앱 추가) ---------- */
// 영상 속도는 여기서 조절한다(밀리초). 각 값은 앞 단계가 나타난 뒤의 대기 시간이다.
const PACE = { typing: 900, reply: 1200, card: 1000, settle: 1000 };
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

const appCard = (name, desc, url, id) => `<li class="demo-card${id ? " added" : ""}"${id ? ` data-id="${esc(id)}"` : ""}>
  ${id ? `<span class="badge">새로 추가됨</span>` : ""}<h3>${esc(name)}</h3><p>${esc(desc)}</p>
  ${url ? `<a class="btn${id ? " primary" : ""}" href="${esc(url)}" target="_blank" rel="noopener" aria-label="${esc(name)} 실제 미니앱 열기 (새 탭)">실제 미니앱 열기 ↗</a>` : `<button class="btn" type="button" disabled>준비 중</button>`}</li>`;

// 한 번만 만들어 main에 계속 두고, 다른 메뉴에서는 숨기기만 한다. 새로고침하면 처음 상태가 된다.
// DOM에서 떼었다 붙이면 임베드 iframe이 다시 로드되는데, 임베드 URL은 한 번만 쓸 수 있어 채팅이 끊긴다.
const demo = document.createElement("section");
demo.className = "demo";
demo.setAttribute("aria-label", "미니앱 만들기 시연");
demo.innerHTML = `<section class="demo-chat" aria-labelledby="demoChatTitle">
    <header><div><h2 id="demoChatTitle">AI 도우미</h2><p class="demo-label">${esc(DATA.demo.label)}</p><p class="embed-status" role="status"></p></div>
      <button class="btn small" id="uploadBtn" type="button">문서 올리기</button><input id="uploadInput" type="file" multiple hidden></header>
    <div id="quickChatEmbed" hidden></div>
    <div class="demo-log" role="log" aria-live="polite" tabindex="0" aria-label="대화 내용"></div>
    <div class="demo-chips" role="group" aria-label="예시 요청">${DATA.demo.chips.map((c) => `<button type="button">${esc(c)}</button>`).join("")}</div>
    <form class="demo-form"><label class="sr" for="demoInput">요청 입력</label>
      <input id="demoInput" autocomplete="off" maxlength="100" placeholder="필요한 도움을 입력하세요">
      <button class="btn primary" type="submit">전송</button></form>
  </section>
  <section class="demo-apps" aria-labelledby="demoAppsTitle">
    <header><h2 id="demoAppsTitle">미니앱 목록 <span class="demo-count"></span></h2><button class="btn small" id="appsRefresh" type="button">목록 새로고침</button></header>
    <ul></ul>
  </section>`;
const homeTop = document.createElement("div"); // 현황판 제목 줄
// 올리기 진행 상태. 메뉴를 옮겨도 유지되고, 채팅 패널 높이를 줄이지 않도록 패널 밖에 둔다.
const uploadBox = document.createElement("div");
uploadBox.className = "upload no-print";
uploadBox.setAttribute("aria-live", "polite");
uploadBox.innerHTML = `<p class="upload-notice"></p><ul class="upload-list" aria-label="문서 올리기 상태"></ul>`;
main.append(homeTop, uploadBox, demo, view);
const demoLog = $(".demo-log", demo), demoList = $(".demo-apps ul", demo), demoInput = $("#demoInput", demo);
let demoRun = 0; // 값이 바뀌면 진행 중이던 이전 시연은 멈춘다.
let demoBusy = false;

function setDemoBusy(on) {
  demoBusy = on;
  $$(".demo-chips button, .demo-form button", demo).forEach((b) => b.setAttribute("aria-disabled", String(on)));
}
function demoSay(text, cls = "") {
  const el = document.createElement("div");
  el.className = `bubble ${cls}`;
  el.textContent = text;
  demoLog.append(el);
  demoLog.scrollTo({ top: demoLog.scrollHeight, behavior: "smooth" });
  return el;
}
const countCards = () => { $(".demo-count", demo).textContent = `${demoList.children.length}개`; };

function addDemoCard({ id, name, desc, url }) {
  const before = new Map([...demoList.children].map((li) => [li, li.offsetTop]));
  $(`[data-id="${CSS.escape(id)}"]`, demoList)?.remove();
  demoList.insertAdjacentHTML("afterbegin", appCard(name, desc, url, id));
  const card = demoList.firstElementChild;
  countCards();
  demoList.scrollTop = 0;
  card.classList.add("entering");
  setTimeout(() => card.classList.remove("entering"), 3200);
  if (window.matchMedia("(prefers-reduced-motion: no-preference)").matches) {
    // 기존 카드는 새 자리로 부드럽게 밀려난다.
    before.forEach((top, li) => {
      const shift = top - li.offsetTop;
      if (li.isConnected && shift) li.animate([{ transform: `translateY(${shift}px)` }, { transform: "none" }], { duration: 800, easing: "ease-out" });
    });
  }
  if (!demo.hidden && window.matchMedia("(max-width: 900px)").matches) card.scrollIntoView({ block: "center", behavior: "smooth" });
}

async function runDemo(text) {
  if (demoBusy) return;
  const run = ++demoRun;
  const wait = async (ms) => { await sleep(ms); return run === demoRun; };
  const q = text.replace(/\s+/g, "");
  const wantsApp = /만들|생성|미니앱/.test(q);
  const recipe = wantsApp ? DATA.demo.recipes.find((r) => r.words.some((w) => q.includes(w))) : null;
  const statusAnswer = !recipe && (() => {
    if (/만료|임박/.test(q)) {
      const list = soonContracts();
      return `60일 안에 만료되는 계약은 ${list.length}건이에요. ${list.map((c) => `${c.name}(${dot(c.end)})`).join(", ")}`;
    }
    if (/인수인계|진행/.test(q)) return `인수인계는 ${DATA.handovers.length}건, 전체 진행률 ${totalPercent()}%예요. ${DATA.handovers.map((h) => `${h.name} ${percent(h)}%`).join(", ")}`;
    if (/계약/.test(q)) return `계약은 ${DATA.contracts.length}건, 합계 ${eok(sum(DATA.contracts))}억 원이에요.`;
    if (/현황|상황|알려/.test(q)) return `인수인계 ${DATA.handovers.length}건(진행률 ${totalPercent()}%), 계약 ${DATA.contracts.length}건·${eok(sum(DATA.contracts))}억 원이에요.`;
    return null;
  })();
  const again = recipe && $(`[data-id="${recipe.id}"]`, demoList);

  setDemoBusy(true);
  demoSay(text, "me");
  if (!await wait(PACE.typing)) return;
  const typing = demoSay(recipe ? "만드는 중" : "확인하는 중", "typing");
  // 현황 질문은 카드 추가 없이 답만 한다.
  typing.insertAdjacentHTML("beforeend", `<span class="dots" aria-hidden="true"><i>.</i><i>.</i><i>.</i></span>`);
  if (!await wait(PACE.reply)) return;
  typing.remove();
  demoSay(statusAnswer || (!recipe ? "현황을 묻거나, 계약 현황·문서 검색·회의록 요약·인수인계 미니앱을 만들어 달라고 해 보세요."
    : again ? "이미 만든 미니앱이에요. 오른쪽 목록에서 다시 보여드릴게요."
    : "미니앱을 만들었어요. 오른쪽 목록에 추가했어요."));
  if (recipe) {
    if (!await wait(PACE.card)) return;
    addDemoCard({ ...recipe, url: recipe.app == null ? null : DATA.miniApps[recipe.app].url });
    if (!await wait(PACE.settle)) return;
  }
  setDemoBusy(false);
}

function resetDemo() {
  demoRun += 1;
  setDemoBusy(false);
  demoInput.value = "";
  demoLog.replaceChildren();
  demoSay(DATA.demo.greeting);
  // 실제 채팅으로 추가된 카드도 함께 지운다. 폴링과 knownApps는 그대로 두므로 지운 카드가 다시 붙거나
  // 중복되지 않고, 리셋 뒤에 새로 만든 미니앱만 추가된다(재촬영용).
  // 처음에는 업무인계인수서만 보이고, 나머지는 채팅으로 만들면 추가된다.
  demoList.innerHTML = DATA.miniApps.filter((a) => ["업무인계인수서","계약 현황 대시보드","문서 검색·일괄 수정"].some((n) => a.name.includes(n))).map((a) => appCard(a.short || a.name, a.desc, a.url)).join("") + appCard("인수인계 현황판", "업무 5건의 상태·담당자·진행률을 함께 수정합니다.", "https://us-east-1.quicksight.aws.amazon.com/sn/account/musa-gyeongyeong/apps/45c42d64-03a3-42fe-874b-74d7ce2d2d77/view");
  demoList.scrollTop = 0;
  countCards();
}
$(".demo-chips", demo).onclick = (e) => { if (e.target.matches("button")) runDemo(e.target.textContent); };
$(".demo-form", demo).onsubmit = (e) => {
  e.preventDefault();
  const text = demoInput.value.trim();
  if (!text || demoBusy) return;
  demoInput.value = "";
  runDemo(text);
};
resetDemo();

/* ---------- 실제 Quick 채팅 임베드 ---------- */
const EMBED_TIMEOUT = 30000; // 함수 호출, SDK 로드, 임베드 생성을 합친 제한 시간(밀리초)
const embedBox = $("#quickChatEmbed", demo);
const setEmbedStatus = (text) => { $(".embed-status", demo).textContent = text; };

async function connectEmbed(apiUrl, signal) {
  const res = await fetch(apiUrl, { signal });
  if (!res.ok) throw new Error(`임베드 API 응답 ${res.status}`);
  const { embedUrl, agentArn } = (await res.json()) ?? {};
  if (!embedUrl) throw new Error("응답에 embedUrl이 없음");
  while (!window.QuickSightEmbedding && !signal.aborted) await sleep(100);
  signal.throwIfAborted();
  const ctx = await window.QuickSightEmbedding.createEmbeddingContext();
  signal.throwIfAborted();
  const contentOptions = agentArn ? { fixedAgentArn: agentArn } : {}; // agentArn은 응답에 없을 수도 있다.
  await ctx.embedQuickChat({ url: embedUrl, container: "#quickChatEmbed", height: "100%", width: "100%" }, contentOptions);
}

/* ---------- 실제 채팅으로 만든 미니앱 자동 추가 ---------- */
const APPS_POLL = 600000; // 앞 요청이 끝난 뒤 다음 요청까지의 간격(밀리초)
const APPS_TIMEOUT = 60000; // 응답이 없는 요청 하나 때문에 폴링이 멈추지 않도록 끊는 시간(밀리초)
const appUrl = (id) => `https://quick.aws.com/sn/accounts/722936253985/apps/${encodeURIComponent(id)}/public/app`;
let knownApps = null; // 기준선과 이미 추가한 AppId. null이면 아직 기준선을 잡지 못한 상태다.

async function fetchApps(apiUrl) {
  const url = new URL(apiUrl);
  url.searchParams.set("apps", "1");
  const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(APPS_TIMEOUT) });
  if (!res.ok) throw new Error(`미니앱 목록 응답 ${res.status}`);
  const apps = (await res.json())?.apps;
  // ?apps=1을 아직 지원하지 않는 Lambda의 응답({embedUrl})을 빈 기준선으로 오인하지 않는다.
  if (!Array.isArray(apps)) throw new Error("응답에 apps 배열이 없음");
  return apps.filter((a) => a?.id).map((a) => ({ ...a, id: String(a.id) }));
}

async function checkApps(apiUrl, showAll = false) {
  const apps = await fetchApps(apiUrl);
  if (!knownApps) knownApps = new Set();
  if (!showAll && knownApps.size === 0) {
    apps.forEach((a) => knownApps.add(a.id));
    return;
  }
  // 맨 앞에 하나씩 넣으므로 오래된 것부터 추가해야 최신 앱이 맨 위에 온다.
  const time = (a) => new Date(a.created).getTime() || 0;
  apps.sort((a, b) => time(a) - time(b)).forEach(({ id, name }) => {
    if (knownApps.has(id)) return;
    knownApps.add(id);
    addDemoCard({ id, name: name || "이름 없는 미니앱", desc: "채팅에서 만든 미니앱", url: appUrl(id) });
  });
}

// 임베드 연결에 성공했을 때 한 번만 호출한다. 실패해도 화면에는 알리지 않고 다음 차례에 다시 시도한다.
async function pollApps(apiUrl) {
  for (;;) {
    try {
      await checkApps(apiUrl);
    } catch (err) {
      console.warn("미니앱 목록을 확인하지 못했습니다. 잠시 뒤 다시 시도합니다.", err);
    }
    await sleep(APPS_POLL);
  }
}

let embedStarted = false;
async function startEmbed() {
  if (embedStarted) return;
  embedStarted = true;
  const apiUrl = window.EMBED_CONFIG?.EMBED_API_URL?.trim();
  if (!apiUrl) return setEmbedStatus("시연 채팅 (실제 임베드 미연결)");

  setEmbedStatus("채팅 연결 중…");
  const abort = new AbortController();
  let timer;
  try {
    await Promise.race([
      connectEmbed(apiUrl, abort.signal),
      new Promise((_, fail) => { timer = setTimeout(() => fail(new Error("시간 초과")), EMBED_TIMEOUT); })
    ]);
    embedBox.hidden = false;
    [".demo-label", ".demo-log", ".demo-chips", ".demo-form"].forEach((sel) => { $(sel, demo).hidden = true; });
    demo.classList.add("embedded");
    setEmbedStatus("채팅 연결됨");
    pollApps(apiUrl);
    const refreshBtn = $("#appsRefresh", demo);
    if (refreshBtn) refreshBtn.onclick = async () => {
      refreshBtn.disabled = true; refreshBtn.textContent = "확인 중…";
      try { await checkApps(apiUrl, true); refreshBtn.textContent = "목록 새로고침"; }
      catch (e) { refreshBtn.textContent = "다시 시도"; console.warn(e); }
      refreshBtn.disabled = false;
    };
  } catch (err) {
    abort.abort();
    embedBox.replaceChildren();
    setEmbedStatus("시연 채팅 (실제 임베드 미연결: " + (err && err.message ? err.message : err) + ")");
    console.warn("Quick 채팅 임베드에 실패해 시연 채팅을 사용합니다.", err);
  } finally {
    clearTimeout(timer);
  }
}

/* ---------- 문서 올리기 ---------- */
const UPLOAD_URL_TIMEOUT = 30000; // 업로드 주소 발급 제한 시간(밀리초). 파일 전송은 크기에 따라 오래 걸리므로 제한하지 않는다.
const PDF_TIMEOUT = 75000; // PDF 변환 제한 시간(밀리초). Lambda 제한 시간 60초보다 길어야 한다.
const PDF_MAX_BYTES = 4400000; // Lambda 요청 한도 6MB에서 base64로 늘어나는 크기를 뺀 값
const UPLOAD_DONE = "올렸어요. 동기화 중이에요. 보통 1~2분 뒤 채팅에서 물어볼 수 있어요.";
const UPLOAD_STATES = { wait: "대기", sending: "올리는 중", syncing: "동기화 중", done: "완료", failed: "실패" };
const uploadInput = $("#uploadInput", demo), uploadList = $(".upload-list", uploadBox);
const uploadApiUrl = () => window.EMBED_CONFIG?.EMBED_API_URL?.trim();
const setUploadNotice = (text) => { $(".upload-notice", uploadBox).textContent = text; };
let uploadQueue = Promise.resolve(); // 파일은 고른 순서대로 하나씩 올린다.

function setUploadState(row, fileName, status, detail = "") {
  row.dataset.state = status;
  row.innerHTML = `<span class="upload-name">${esc(fileName)}</span><b>${UPLOAD_STATES[status]}</b>${detail ? `<span class="upload-detail">${esc(detail)}</span>` : ""}`;
}

function uploadError(err) {
  if (err?.name === "TimeoutError") return "시간 초과";
  if (err instanceof TypeError) return "서버에 연결하지 못함(네트워크 또는 CORS 오류)";
  return err?.message || String(err);
}


async function convertHwp(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let text = "";
  if (/\.hwp$/i.test(file.name)) {
    text = (await HwpLite.inspect(bytes)).text;
  } else if (/\.hwpx$/i.test(file.name)) {
    text = await extractHwpxText(bytes);
  } else return file;
  if (!text.trim()) throw new Error("한글 파일에서 글자를 찾지 못했어요");
  const name = file.name.replace(/\.hwpx?$/i, "") + ".md";
  return new File(["# " + file.name + "\n\n" + text], name, { type: "text/markdown" });
}
async function extractHwpxText(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const parts = [];
  for (let i = 0; i + 30 < bytes.length; i++) {
    if (dv.getUint32(i, true) !== 0x04034b50) continue;
    const method = dv.getUint16(i + 8, true);
    const size = dv.getUint32(i + 18, true);
    const nameLen = dv.getUint16(i + 26, true), extraLen = dv.getUint16(i + 28, true);
    const name = new TextDecoder().decode(bytes.slice(i + 30, i + 30 + nameLen));
    const start = i + 30 + nameLen + extraLen;
    if (/Contents\/section\d+\.xml$/.test(name) && size > 0) {
      let data = bytes.slice(start, start + size);
      if (method === 8) data = new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer());
      const xml = new TextDecoder().decode(data);
      parts.push(xml.replace(/<[^>]+>/g, "\n").replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&amp;/g,"&").split("\n").map(x=>x.trim()).filter(Boolean).join("\n"));
    }
    i = start + size - 1;
  }
  return parts.join("\n\n");
}

// 한글 파일을 Lambda로 보낸다. Lambda가 PDF로 바꿔 S3에 바로 저장한다.
async function uploadAsPdf(pdfUrl, file) {
  if (file.size > PDF_MAX_BYTES) throw new Error("PDF로 바꿀 수 있는 크기(4.4MB)를 넘음");
  const url = new URL(pdfUrl);
  url.searchParams.set("name", file.name);
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: file, signal: AbortSignal.timeout(PDF_TIMEOUT) });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(body?.error || `PDF 변환 응답 ${res.status}`);
  if (!body?.key) throw new Error("PDF 변환 응답에 key가 없음");
}

// PDF 변환에 실패해 글자만 올렸으면 그 사유를, 아니면 빈 문자열을 돌려준다.
async function uploadFile(apiUrl, file) {
  const pdfUrl = window.EMBED_CONFIG?.PDF_API_URL?.trim();
  let fallback = "";
  if (pdfUrl && /\.hwpx?$/i.test(file.name)) {
    try {
      await uploadAsPdf(pdfUrl, file);
      return "";
    } catch (err) {
      console.warn("PDF로 바꾸지 못해 마크다운으로 올립니다.", file.name, err);
      fallback = `PDF 대신 글자만 올렸어요(${uploadError(err)}). `;
    }
  }
  file = await convertHwp(file);
  const url = `${apiUrl}${apiUrl.includes("?") ? "&" : "?"}upload=${encodeURIComponent(file.name)}`;
  const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(UPLOAD_URL_TIMEOUT) });
  if (!res.ok) throw new Error(`업로드 주소 요청 응답 ${res.status}`);
  const body = await res.json().catch((err) => {
    throw err?.name === "SyntaxError" ? new Error("업로드 주소 응답이 JSON이 아님") : err;
  });
  // ?upload를 아직 지원하지 않는 Lambda는 {embedUrl}로 답하므로 여기서 걸러진다.
  if (!body?.uploadUrl) throw new Error("응답에 uploadUrl이 없음");
  const put = await fetch(body.uploadUrl, { method: "PUT", headers: { "Content-Type": file.type || "application/octet-stream" }, body: file });
  if (!put.ok) throw new Error(`파일 전송 응답 ${put.status}`);
  return fallback;
}

function queueUploads(apiUrl, files) {
  files.forEach((file) => {
    const row = document.createElement("li");
    setUploadState(row, file.name, "wait");
    uploadList.append(row);
    uploadQueue = uploadQueue.then(async () => {
      setUploadState(row, file.name, "sending");
      try {
        const note = await uploadFile(apiUrl, file);
        setUploadState(row, file.name, "syncing", note + UPLOAD_DONE);
        setTimeout(() => setUploadState(row, file.name, "done", note + "채팅에서 물어보세요."), 90000);
      } catch (err) {
        setUploadState(row, file.name, "failed", uploadError(err));
        console.warn("문서를 올리지 못했습니다.", file.name, err);
      }
    });
  });
}

// 끝난 항목만 지운다. 대기 중이거나 올리는 중인 파일은 계속 보여 준다.
function clearUploads() {
  setUploadNotice("");
  $$("[data-state=done], [data-state=failed]", uploadList).forEach((row) => row.remove());
}

$("#uploadBtn", demo).onclick = () => {
  if (!uploadApiUrl()) return setUploadNotice("문서 올리기가 아직 연결되지 않았어요(미연결). config.js에 EMBED_API_URL을 설정해 주세요.");
  setUploadNotice("");
  uploadInput.click();
};
uploadInput.onchange = () => {
  const files = [...uploadInput.files];
  uploadInput.value = ""; // 같은 파일을 다시 골라도 change가 발생하게 한다.
  queueUploads(uploadApiUrl(), files);
};

/* ---------- 현황판 ---------- */
function viewHome() {
  const soon = soonContracts();
  homeTop.innerHTML = `<div class="demo-bar"><h1 tabindex="-1">업무 현황판</h1>
      <p class="demo-figures"><span>인수인계 <b>${DATA.handovers.length}건</b></span><span>계약 <b>${DATA.contracts.length}건 · ${eok(sum(DATA.contracts))}억 원</b></span></p>
      <div class="actions"><a class="btn small" href="${esc(DATA.quickChatUrl)}" target="_blank" rel="noopener">미니앱 생성하러 가기 ↗</a><button class="btn small" id="demoReset" type="button">처음으로</button></div></div>`;
  view.innerHTML = `<section class="section"><div class="section-head"><h2>전체 현황</h2><span class="muted">${dot(DATA.baseDate)} 기준</span></div>${stats([
      ["인수인계 업무", DATA.handovers.length, "건"],
      ["전체 진행률", totalPercent(), "%"],
      ["공개 계약", DATA.contracts.length, "건"],
      ["계약 합계", eok(sum(DATA.contracts)), "억 원"]
    ])}</section>
    <section class="section"><div class="section-head"><h2>인수인계 현황</h2><a href="#/handover">인수인계로 이동</a></div>${handoverTable(false)}</section>
    <section class="section"><div class="section-head"><h2>계약 현황 요약</h2><a href="#/contracts">계약 전체 보기</a></div>${contractBars()}</section>
    <section class="section"><div class="section-head"><h2>60일 안에 만료되는 계약</h2><span class="muted">${soon.length}건</span></div>
      ${soon.length ? `<div class="table-wrap"><table class="stack"><thead><tr><th>계약명</th><th>계약 방법</th><th>만료일</th></tr></thead><tbody>${soon.map((c) => `<tr><th scope="row">${esc(c.name)}</th><td data-label="계약 방법">${c.method}</td><td data-label="만료일">${dot(c.end)}</td></tr>`).join("")}</tbody></table></div>` : `<p class="empty">해당 계약이 없습니다.</p>`}
    </section>`;
  demoLog.scrollTop = demoLog.scrollHeight;
  $("#demoReset").onclick = () => { resetDemo(); clearUploads(); window.scrollTo({ top: 0, behavior: "smooth" }); };
  startEmbed();
}

/* ---------- 인수인계 ---------- */
const STEPS = [
  { short: "작성 중", note: "내용을 확인하고 수정한 뒤 상신하세요. 수정한 내용은 새로고침하면 처음 상태로 돌아갑니다.", action: "결재 상신" },
  { short: "인수자 확인 대기", note: "상신했습니다. 시연에서는 아래 버튼으로 인수자 확인을 대신 처리합니다.", action: "인수자 확인 처리" },
  { short: "입회자 확인 대기", note: "인수자가 확인했습니다. 시연에서는 아래 버튼으로 입회자 확인을 대신 처리합니다.", action: "입회자 확인 처리" },
  { short: "결재 완료", note: "모든 결재가 끝났습니다. 인쇄하거나 PDF로 저장할 수 있습니다." }
];
const formOf = (h) => state.forms[h.id] || { step: 0, stamps: [], fields: {} };

function viewHandover() {
  const forms = DATA.handovers.map((h) => formOf(h).step);
  view.innerHTML = head("인수인계", "업무별 진행률을 확인하고 업무인계인수서를 작성해 결재를 올립니다.",
    `<div class="actions"><a class="btn" href="#/handover/checklist">체크리스트</a><a class="btn primary" href="#/handover/form">인계인수서 작성</a></div>`)
    + stats([
      ["전체 진행률", totalPercent(), "%"],
      ["인수인계 완료", DATA.handovers.filter((h) => percent(h) === 100).length, "건"],
      ["결재 진행", forms.filter((s) => s === 1 || s === 2).length, "건"],
      ["결재 완료", forms.filter((s) => s === 3).length, "건"]
    ])
    + `<section class="section"><div class="section-head"><h2>업무별 현황</h2></div>${handoverTable(true)}</section>`;
}

function viewForm(id) {
  const h = DATA.handovers.find((x) => x.id === Number(id)) || DATA.handovers[0];
  const f = formOf(h);
  const step = STEPS[f.step];
  const left = h.checks.length - doneCount(h);
  const text = (k) => f.fields[k] ?? h.form[k];
  const row = (label, k) => `<tr><th scope="row">${label}</th><td><div class="edit" data-field="${k}" ${f.step === 0 ? `contenteditable="true" role="textbox" aria-multiline="true" aria-label="${label}"` : ""}>${esc(text(k))}</div></td></tr>`;
  const signers = [P.from, P.to, P.witness];

  view.innerHTML = `<div class="no-print"><a class="back" href="#/handover">인수인계 목록</a>${head("업무인계인수서", "별지 제12호서식 형식의 시연용 문서입니다.")}
    <div class="form-bar"><label class="field">인계할 업무<select id="formItem">${DATA.handovers.map((x) => `<option value="${x.id}" ${x === h ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</select></label>
      <div class="actions"><button class="btn" id="reset" type="button">${f.step ? "회수 후 다시 작성" : "예시 내용으로 되돌리기"}</button><button class="btn" id="print" type="button">인쇄·PDF 저장</button>${step.action ? `<button class="btn primary" id="advance" type="button">${step.action}</button>` : ""}</div></div>
    <p class="approval-note"><strong>${step.short}</strong><br>${step.note}${f.step === 0 && left ? ` 아직 끝나지 않은 확인사항이 ${left}건 있습니다. <a href="#/handover/checklist">체크리스트 확인</a>` : ""}</p></div>

  <article class="sheet" aria-label="업무인계인수서">
    <p class="form-no">[별지 제12호서식] 시연용 예시 문서</p>
    <div class="sheet-top"><h2>업무인계·인수서</h2>
      <table class="stamps" aria-label="결재"><thead><tr>${signers.map((s) => `<th scope="col">${s.role}</th>`).join("")}</tr></thead><tbody><tr>${signers.map((s, i) => `<td>${f.stamps[i] ? `<b>${esc(s.name)}</b>${i ? "확인" : "상신"}<br>${esc(f.stamps[i])}` : `<span class="muted">대기</span>`}</td>`).join("")}</tr></tbody></table></div>
    <table><tbody>
      <tr><th scope="row">부서</th><td>${esc(P.dept)}</td></tr>
      <tr><th scope="row">인계 업무</th><td>${esc(h.name)}</td></tr>
      <tr><th scope="row">완료 예정일</th><td>${dot(h.due)}</td></tr>
    </tbody></table>
    <h3>1. 업무 현황</h3><table><tbody>${row("가. 담당 업무", "duty")}${row("나. 주요 업무 계획 및 진행 사항", "plan")}${row("다. 현안 사항 및 문제점", "issue")}${row("라. 주요 미결 사항", "pending")}</tbody></table>
    <h3>2. 관련 문서 및 인계 물품</h3><table><tbody>${row("관련 문서 현황", "docs")}${row("주요 물품 및 예산", "assets")}</tbody></table>
    <h3>3. 그 밖의 참고 사항</h3><table><tbody>${row("참고 사항", "etc")}</tbody></table>
    <div class="sign"><p>위와 같이 업무를 인계·인수합니다.</p><p>${esc(f.stamps[2] || f.stamps[0] || today())}</p>
      <ul>${signers.map((s) => `<li><span>${s.role}</span> ${esc(person(s))} (서명 또는 인)</li>`).join("")}</ul></div>
  </article>`;

  const store = (next) => { state.forms[h.id] = next; };
  $("#formItem").onchange = (e) => { location.hash = `#/handover/form/${e.target.value}`; };
  $("#print").onclick = () => window.print();
  $("#reset").onclick = () => {
    if (f.step === 0 && !confirm("이 업무에서 수정한 내용을 지우고 예시 내용으로 되돌릴까요?")) return;
    store({ step: 0, stamps: [], fields: f.step ? f.fields : {} });
    viewForm(h.id);
    toast(f.step ? "문서를 회수했습니다." : "예시 내용으로 되돌렸습니다.");
  };
  if (step.action) $("#advance").onclick = () => {
    store({ step: f.step + 1, stamps: [...f.stamps, today()], fields: f.fields });
    viewForm(h.id);
    ($("#advance") || $("#print")).focus();
    toast(["결재를 상신했습니다.", "인수자 확인을 처리했습니다.", "결재가 완료되었습니다."][f.step]);
  };
  $$(".edit[contenteditable]").forEach((el) => {
    el.addEventListener("input", () => {
      f.fields[el.dataset.field] = el.innerText.replace(/\n$/, "");
      store(f);
    });
    // 서식 없는 글자만 붙여넣는다.
    el.addEventListener("paste", (e) => {
      e.preventDefault();
      document.execCommand("insertText", false, e.clipboardData.getData("text/plain"));
    });
  });
}

/* ---------- 계약 현황 ---------- */
function viewContracts() {
  const active = DATA.contracts.filter((c) => contractStatus(c)[1] !== "closed").length;
  view.innerHTML = head("계약 현황", `공개 계약 ${DATA.contracts.length}건의 시연용 목록입니다. ${dot(DATA.baseDate)} 기준입니다.`)
    + stats([
      ["공개 계약", DATA.contracts.length, "건"],
      ["계약 합계", eok(sum(DATA.contracts)), "억 원"],
      ["이행 중인 계약", active, "건"],
      ["60일 안에 만료", soonContracts().length, "건"]
    ])
    + `<section class="section"><div class="section-head"><h2>계약 방법별 현황</h2></div>${contractBars()}</section>
    <section class="section"><div class="section-head"><h2>계약 목록</h2></div>
      <div class="filters"><label class="field">계약 방법<select id="method"><option value="">전체</option>${METHODS.map((m) => `<option>${m}</option>`).join("")}</select></label>
      <label class="field grow">계약명·업체 검색<input id="query" type="search" placeholder="예: 임차"></label><button class="btn" id="csv" type="button">CSV 내려받기</button></div>
      <div class="table-wrap"><table class="stack"><thead><tr><th>계약명</th><th>계약 방법</th><th>계약 업체</th><th class="num">금액(원)</th><th>계약 기간</th><th>상태</th></tr></thead><tbody id="rows"></tbody><tfoot id="foot" aria-live="polite"></tfoot></table></div></section>`;

  let list;
  const draw = () => {
    const m = $("#method").value;
    const q = $("#query").value.trim().toLowerCase();
    list = DATA.contracts.filter((c) => (!m || c.method === m) && `${c.name} ${c.vendor}`.toLowerCase().includes(q));
    $("#rows").innerHTML = list.map((c) => `<tr><th scope="row">${esc(c.name)}</th><td data-label="계약 방법" class="nowrap">${c.method}</td><td data-label="계약 업체" class="nowrap">${esc(c.vendor)}</td><td data-label="금액(원)" class="num">${won(c.amount)}</td><td data-label="계약 기간" class="nowrap">${dot(c.start)} ~ ${dot(c.end)}</td><td data-label="상태">${statusTag(contractStatus(c))}</td></tr>`).join("")
      || `<tr><td colspan="6" class="empty">조건에 맞는 계약이 없습니다.</td></tr>`;
    $("#foot").innerHTML = `<tr><th scope="row" colspan="3">합계 ${list.length}건</th><td class="num" data-label="금액(원)">${won(sum(list))}</td><td colspan="2"></td></tr>`;
    $("#csv").disabled = !list.length;
  };
  $("#method").onchange = draw;
  $("#query").oninput = draw;
  $("#csv").onclick = () => {
    const rows = [["계약명", "계약 방법", "계약 업체", "금액(원)", "시작일", "종료일", "상태", "비고"],
      ...list.map((c) => [c.name, c.method, c.vendor, c.amount, c.start, c.end, contractStatus(c)[0], "시연용 예시 데이터"])];
    const csv = "\ufeff" + rows.map((r) => r.map((v) => `"${String(v).replaceAll('"', '""')}"`).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: "계약현황_시연용.csv" });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  draw();
}

/* ---------- 미니앱(실제 AWS Quick 앱) ---------- */
// Quick 공개 앱은 X-Frame-Options: DENY, frame-ancestors 'none'이라 iframe 대신 새 탭으로 연다.
function viewApps() {
  view.innerHTML = head("미니앱", `실제 AWS Quick 미니앱 ${DATA.miniApps.length}종을 엽니다.`)
    + `<p class="approval-note">AWS Quick 보안 정책으로 페이지 안 임베드는 차단되어 새 탭에서 실제 미니앱이 열립니다.</p>
    <ul class="apps">${DATA.miniApps.map((a) => `<li><h2>${esc(a.name)}</h2><p>${esc(a.desc)}</p>
      <dl>${a.facts.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>
      <a class="btn primary" href="${esc(a.url)}" target="_blank" rel="noopener" aria-label="${esc(a.name)} 실제 미니앱 열기 ↗ (새 탭)">실제 미니앱 열기 ↗</a></li>`).join("")}</ul>
    <p class="muted apps-note">카드의 수치는 각 미니앱 기준의 요약이며 자동으로 갱신되지 않습니다. 이 사이트의 예시 데이터로 계산한 진행률·건수와 다를 수 있습니다.</p>
    <section class="section space-link"><div><h2>미니앱 만들기</h2><p class="muted">미니앱 생성은 Quick 화면에서 합니다. 만들면 이 목록에 자동으로 추가됩니다.</p></div>
      <a class="btn" href="${esc(DATA.quickSpaceUrl)}" target="_blank" rel="noopener" aria-label="미니앱 생성하러 가기 ↗ (새 탭)">미니앱 생성하러 가기 ↗</a></section>`;
}

/* ---------- ERP 연동 시연(가상) ---------- */
// 실제 ERP와 연결된 화면이 아니다. 공개 계약 데이터 19건으로 흐름만 재현한다.
const erpState = { loaded: false, loading: false, role: "staff", approved: false, syncedAt: "" };
const erpReview = () => DATA.contracts
  .filter((c) => { const d = (new Date(c.end) - new Date(DATA.baseDate)) / 864e5; return d >= 0 && d <= 90 && c.amount >= 20000000; })
  .sort((a, b) => a.end.localeCompare(b.end));

const ERP_NO_AUTH = "권한 없음";
const ERP_TODO = "담당자 입력 필요";
const ERP_NOTE = "시연용 초안입니다. 자동으로 발송되거나 상신되지 않으며, 담당자가 승인하기 전에는 원본 ERP 데이터가 바뀌지 않습니다.";
const erpStaff = () => erpState.role === "staff";
const erpHandovers = () => erpStaff() ? DATA.handovers.slice(0, 2) : DATA.handovers;

// 초안에 들어가는 업체와 금액도 화면과 같은 권한 기준으로 가린다.
function erpDraft(kind, c) {
  const vendor = erpStaff() ? ERP_NO_AUTH : c.vendor;
  const amount = erpStaff() ? ERP_NO_AUTH : `${won(c.amount)}원`;
  const days = Math.round((new Date(c.end) - new Date(DATA.baseDate)) / 864e5);
  const sender = `${P.dept} ${person(P.to)}`;
  const info = [
    `- 계약명: ${c.name}`,
    `- 계약 업체: ${vendor}`,
    `- 계약 금액: ${amount}`,
    `- 계약 기간: ${dot(c.start)} ~ ${dot(c.end)}`,
    `- 만료일: ${dot(c.end)} (${dot(DATA.baseDate)} 기준 ${days}일 남음)`
  ];
  if (kind === "mail") return { title: "갱신 안내 메일 초안", text: [
    `제목: [계약 만료 안내] ${c.name} 갱신 여부 협의 요청`,
    `수신: ${vendor}${erpStaff() ? "" : " 담당자"}`, "",
    "안녕하세요.", `케이워터기술(주) ${sender}입니다.`, "",
    "아래 계약의 만료일이 다가와 갱신 여부를 협의하고자 연락드립니다.", "",
    ...info, "",
    "만료일 전에 아래 내용을 회신해 주시기 바랍니다.",
    "1. 계약 갱신 의사", "2. 갱신할 경우 희망 조건과 견적서", "3. 담당자 연락처 변경 여부", "",
    "이 메일은 협의를 위한 안내이며 계약 갱신을 확정하는 것은 아닙니다.", "",
    "감사합니다.", `${sender} 드림`
  ].join("\n") };
  return { title: "지출결의 검토 요청 초안", text: [
    `제목: [검토 요청] ${c.name} 지출결의`,
    `수신: ${person(P.witness)}`, `요청: ${sender}`, "",
    "아래 계약의 지출결의 검토를 요청드립니다.", "",
    ...info, "",
    "검토 요청 사항",
    "1. 계약 금액과 지급 조건이 맞는지", "2. 검수 완료 여부와 검수조서", "3. 세금계산서 등 증빙 서류", "",
    `이번 지급 금액: ${ERP_TODO}`, `지급 예정일: ${ERP_TODO}`
  ].join("\n") };
}

// 사이트에 이미 있는 인계 정보만 채운다. 실제로 확인해야 아는 값은 비워 두고 표시한다.
function erpFill(h, i) {
  const field = (k) => formOf(h).fields[k] ?? h.form[k];
  return [
    ["담당 업무", field("duty")],
    ["인계자 → 인수자", `${person(P.from)} → ${person(P.to)}`],
    ["완료 예정일", dot(h.due)],
    ["관련 문서", field("docs")],
    ["인계 물품", field("assets")],
    ["현안 사항", field("issue")],
    ["확인 결과", ""],
    ["확인일", ""]
  ];
}

const erpDialog = document.createElement("dialog"); // 화면을 다시 그려도 열린 초안이 사라지지 않도록 view 밖에 둔다.
erpDialog.className = "erp-dialog";
erpDialog.setAttribute("aria-labelledby", "erpDialogTitle");
document.body.append(erpDialog);
window.addEventListener("hashchange", () => erpDialog.close());

async function erpCopy(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch { // https가 아니거나 권한이 막힌 브라우저
    const area = Object.assign(document.createElement("textarea"), { value: text, className: "sr" });
    erpDialog.append(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    return ok;
  }
}

function openErpDialog(title, body, text) {
  erpDialog.innerHTML = `<div class="erp-dialog-head"><div><p class="erp-virtual">가상 ERP · 시연용</p><h2 id="erpDialogTitle">${esc(title)}</h2></div><button class="btn small" type="button" data-close>닫기</button></div>
    ${body}
    <p class="approval-note">${ERP_NOTE}</p>
    <div class="actions"><button class="btn primary" type="button" data-copy>초안 복사</button><span class="erp-copied" role="status"></span></div>`;
  $("[data-close]", erpDialog).onclick = () => erpDialog.close();
  $("[data-copy]", erpDialog).onclick = async (e) => {
    const button = e.currentTarget;
    const ok = await erpCopy(text);
    $(".erp-copied", erpDialog).textContent = ok ? "복사했습니다." : "복사하지 못했습니다. 내용을 직접 선택해 복사해 주세요.";
    button.focus();
  };
  erpDialog.showModal();
  erpDialog.scrollTop = 0;
}

function openErpDraft(kind, c) {
  const { title, text } = erpDraft(kind, c);
  openErpDialog(title, `${erpStaff() ? `<p class="erp-masked">일반 담당자 권한이라 업체와 금액을 가렸습니다.</p>` : ""}
    <textarea class="erp-text" readonly rows="16" aria-label="${esc(title)} 내용">${esc(text)}</textarea>`, text);
}

function openErpFill(h, i) {
  const rows = erpFill(h, i);
  const filled = rows.filter(([, v]) => v).length;
  const item = h.checks[i].text;
  openErpDialog("인수인계서 빈칸 자동 채움 미리보기", `<p><strong>${esc(h.name)}</strong> · ${esc(item)}</p>
    <p class="muted">빈칸 ${rows.length}개 중 ${filled}개를 채웠습니다. 나머지 ${rows.length - filled}개는 담당자가 확인한 뒤 입력해야 합니다.</p>
    <div class="table-wrap erp-fill"><table class="stack"><thead><tr><th>항목</th><th>Before</th><th>After</th></tr></thead>
    <tbody>${rows.map(([k, v]) => `<tr><th scope="row">${esc(k)}</th><td data-label="Before" class="muted nowrap">미기재</td><td data-label="After">${v ? `<strong>${esc(v)}</strong>` : `<span class="status soon">${ERP_TODO}</span>`}</td></tr>`).join("")}</tbody></table></div>`,
  [`[인수인계서 초안] ${h.name} - ${item}`, ...rows.map(([k, v]) => `- ${k}: ${v || ERP_TODO}`)].join("\n"));
}

const erpCompare = () => `<section class="section"><div class="section-head"><h2>초안 작성 방식 비교</h2><span class="muted">시연용 비교</span></div>
  <div class="erp-compare">
    <article><h3>Before · 수기 방식</h3><p class="erp-time">약 30분~2시간</p>
      <ol><li>계약대장에서 만료 예정 계약 찾기</li><li>업체·금액·만료일 옮겨 적기</li><li>메일과 검토 요청 문서 직접 작성</li></ol></article>
    <article class="after"><h3>After · 가상 ERP 연동</h3><p class="erp-time">원클릭</p>
      <ol><li>만료 임박 계약 자동 분류</li><li>버튼을 누르면 계약 정보가 채워진 초안 생성</li><li>담당자가 확인한 뒤 복사해 사용</li></ol></article>
  </div>
  <p class="muted erp-compare-note">※ 시연용 비교입니다. 수기 소요 시간은 실제로 측정한 값이 아닌 예시이며, 업무와 담당자에 따라 다릅니다. After에는 담당자가 초안을 검토하는 시간이 포함되지 않습니다.</p></section>`;

function viewErp() {
  const soon = soonContracts();
  const review = erpReview();
  const missing = DATA.handovers.flatMap((h) => h.checks.map((c, i) => ({ h, i, text: c.text, done: isDone(h, i) })).filter((x) => !x.done));
  const staff = erpStaff();
  const visibleHandovers = erpHandovers();
  const mask = (v) => staff ? ERP_NO_AUTH : v;
  const loaded = erpState.loaded;

  view.innerHTML = head("ERP 연동 시연", "<span class=\"erp-virtual\">가상 ERP</span> 시연용 가상 ERP 연동(공개 계약 데이터 19건 기반)입니다. 실제 케이워터기술 내부 ERP와 연결되어 있지 않습니다.",
    `<button class="btn primary" id="erpLoad" type="button" ${erpState.loading ? "disabled" : ""}>${erpState.loading ? "불러오는 중…" : loaded ? "ERP 데이터 다시 불러오기(읽기 전용 동기화)" : "ERP 데이터 불러오기(읽기 전용 동기화)"}</button>`)
    + `<ol class="erp-steps">
        <li class="${loaded ? "done" : "now"}"><b>1</b> ERP 데이터 불러오기</li>
        <li class="${loaded ? "now" : ""}"><b>2</b> 자동 알림·위험 신호</li>
        <li><b>3</b> 권한별 조회</li>
        <li class="${erpState.approved ? "done" : ""}"><b>4</b> AI 초안 확인·승인</li>
      </ol>
      <p class="approval-note" role="status">${loaded
        ? `읽기 전용 동기화 완료 · ${esc(erpState.syncedAt)} · 계약 ${DATA.contracts.length}건, 인수인계 ${DATA.handovers.length}건을 수기 입력 없이 채웠습니다. 원본 ERP 데이터는 바뀌지 않았습니다.`
        : "아직 불러오지 않았습니다. 위 버튼을 누르면 계약·인수인계 현황이 자동으로 채워집니다."}</p>`
    + erpCompare()
    + (loaded ? `
    <section class="section"><div class="section-head"><h2>자동으로 채워진 현황</h2><span class="muted">${dot(DATA.baseDate)} 기준 · 수기 입력 없음</span></div>${stats([
      ["계약", DATA.contracts.length, "건"],
      ["계약 합계", staff ? "—" : eok(sum(DATA.contracts)), staff ? "" : "억 원"],
      ["인수인계", DATA.handovers.length, "건"],
      ["전체 진행률", totalPercent(), "%"]
    ])}</section>

    <section class="section"><div class="section-head"><h2>자동 알림 · 위험 신호</h2><span class="muted">조건에 맞는 건만 자동 분류</span></div>
      <div class="erp-alerts">
        <article><h3>만료 임박 계약 <span>${soon.length}건</span></h3><ul>${soon.map((c) => `<li>${esc(c.name)} <small>${dot(c.end)} 만료</small></li>`).join("")}</ul></article>
        <article><h3>지급·검토 대상 <span>${review.length}건</span></h3><ul>${review.map((c) => `<li>${esc(c.name)} <small>검수·정산 확인 · ${mask(won(c.amount) + "원")}</small></li>`).join("") || "<li>해당 없음</li>"}</ul></article>
        <article><h3>미기재 인계 항목 <span>${missing.length}건</span></h3><ul>${missing.map((x) => `<li>${esc(x.h.name)} <small>${esc(x.text)}</small>${visibleHandovers.includes(x.h)
          ? `<button class="btn small" type="button" data-fill="${x.h.id}-${x.i}" aria-label="${esc(x.text)} 빈칸 자동 채움 미리보기">빈칸 자동 채움 미리보기</button>`
          : `<small>미리보기 ${ERP_NO_AUTH}</small>`}</li>`).join("") || "<li>해당 없음</li>"}</ul></article>
      </div></section>

    <section class="section"><div class="section-head"><h2>권한별 조회</h2>
      <div class="erp-role" role="group" aria-label="권한 선택">
        <button class="btn small${staff ? " primary" : ""}" type="button" data-role="staff" aria-pressed="${staff}">일반 담당자</button>
        <button class="btn small${staff ? "" : " primary"}" type="button" data-role="lead" aria-pressed="${!staff}">팀장·관리자</button>
      </div></div>
      <p class="muted erp-role-note">${staff
        ? "일반 담당자 화면: 자기 업무 2건만 보이고, 계약 금액·업체는 가려집니다."
        : "팀장·관리자 화면: 전체 업무 5건과 계약 금액·업체까지 보입니다."}</p>
      <div class="table-wrap"><table class="stack"><thead><tr><th>인수인계 업무</th><th>진행률</th><th>완료 예정일</th></tr></thead>
      <tbody>${visibleHandovers.map((h) => `<tr><th scope="row">${esc(h.name)}</th><td data-label="진행률">${progress(percent(h), h.name)}</td><td data-label="완료 예정일">${dot(h.due)}</td></tr>`).join("")}</tbody></table></div>
      <div class="table-wrap erp-gap"><table class="stack"><thead><tr><th>만료 임박 계약</th><th>계약 업체</th><th class="num">금액(원)</th><th>만료일</th><th>초안 만들기</th></tr></thead>
      <tbody>${soon.map((c) => `<tr><th scope="row">${esc(c.name)}</th><td data-label="계약 업체">${mask(esc(c.vendor))}</td><td data-label="금액(원)" class="num">${mask(won(c.amount))}</td><td data-label="만료일" class="nowrap">${dot(c.end)}</td><td data-label="초안 만들기"><div class="erp-row-actions">
        <button class="btn small" type="button" data-draft="mail" data-contract="${DATA.contracts.indexOf(c)}" aria-label="${esc(c.name)} 갱신 안내 메일 초안">갱신 안내 메일 초안</button>
        <button class="btn small" type="button" data-draft="expense" data-contract="${DATA.contracts.indexOf(c)}" aria-label="${esc(c.name)} 지출결의 검토 요청 초안">지출결의 검토 요청 초안</button></div></td></tr>`).join("")}</tbody></table></div>
    </section>

    <section class="section"><div class="section-head"><h2>AI 초안 → 담당자 확인</h2><span class="status ${erpState.approved ? "done" : "soon"}">${erpState.approved ? "담당자 승인 완료" : "승인 전 · 원본 미변경"}</span></div>
      <article class="erp-draft"><h3>인수인계 현황 요약 (AI 초안)</h3>
        <p>계약 ${DATA.contracts.length}건 중 60일 안에 만료되는 계약은 ${soon.length}건입니다. 인수인계 전체 진행률은 ${totalPercent()}%이고, 아직 끝나지 않은 확인사항은 ${missing.length}건입니다. 먼저 챙길 일은 ${esc(soon[0]?.name || "없음")} 갱신 여부 확인입니다.</p>
        <p class="muted">이 초안은 읽기 전용 데이터로 만들었습니다. 담당자가 확인·승인하기 전에는 원본이 바뀌지 않습니다.</p>
        ${erpState.approved
          ? `<p><strong>승인됐습니다.</strong> 그래도 이 시연에서는 실제 ERP 원본을 바꾸지 않습니다.</p>`
          : `<button class="btn primary" id="erpApprove" type="button">담당자 확인·승인</button>`}
      </article></section>` : "");

  $("#erpLoad").onclick = async () => {
    erpState.loading = true;
    viewErp();
    await sleep(900);
    erpState.loading = false;
    erpState.loaded = true;
    erpState.syncedAt = today();
    if (!$("#erpLoad", view)) return; // 불러오는 동안 다른 메뉴로 옮겼으면 그 화면을 덮어쓰지 않는다.
    viewErp();
    toast("ERP 데이터를 불러왔습니다. 원본은 바뀌지 않았습니다.");
  };
  $$("[data-role]", view).forEach((b) => b.onclick = () => { erpState.role = b.dataset.role; viewErp(); });
  $$("[data-draft]", view).forEach((b) => b.onclick = () => openErpDraft(b.dataset.draft, DATA.contracts[b.dataset.contract]));
  $$("[data-fill]", view).forEach((b) => b.onclick = () => {
    const [id, i] = b.dataset.fill.split("-").map(Number);
    openErpFill(DATA.handovers.find((h) => h.id === id), i);
  });
  const approve = $("#erpApprove", view);
  if (approve) approve.onclick = () => { erpState.approved = true; viewErp(); toast("승인했습니다. 원본 ERP 데이터는 바뀌지 않았습니다."); };
}


/* ---------- 체크리스트(이 사이트의 진행률 계산용) ---------- */
function viewChecklist() {
  view.innerHTML = `<a class="back" href="#/handover">인수인계 목록</a>`
    + head("인수인계 체크리스트", "표시한 내용은 진행률에 반영되며, 새로고침하면 처음 상태로 돌아갑니다.", `<button class="btn" id="resetChecks" type="button">처음 상태로 되돌리기</button>`)
    + DATA.handovers.map((h) => `<fieldset class="checks" data-id="${h.id}"><legend><span class="legend-row"><strong>${esc(h.name)}</strong><span class="slot">${progress(percent(h), h.name)}</span></span></legend>
      ${h.checks.map((c, i) => `<label><input type="checkbox" data-i="${i}" ${isDone(h, i) ? "checked" : ""}><span>${esc(c.text)}</span></label>`).join("")}</fieldset>`).join("");
  $$(".checks").forEach((box) => {
    const h = DATA.handovers.find((x) => x.id === Number(box.dataset.id));
    box.onchange = (e) => {
      state.checks[`${h.id}-${e.target.dataset.i}`] = e.target.checked;
      $(".slot", box).innerHTML = progress(percent(h), h.name);
    };
  });
  $("#resetChecks").onclick = () => {
    if (!confirm("체크리스트를 처음 상태로 되돌릴까요?")) return;
    state.checks = {};
    viewChecklist();
    toast("체크리스트를 되돌렸습니다.");
  };
}

/* ---------- 화면 전환 ---------- */
function route(first) {
  const [page = "home", sub, id] = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
  const views = {
    home: viewHome,
    handover: sub === "form" ? () => viewForm(id) : sub === "checklist" ? viewChecklist : viewHandover,
    contracts: viewContracts,
    apps: viewApps,
    erp: viewErp
  };
  const name = Object.hasOwn(views, page) ? page : "home";
  demo.hidden = uploadBox.hidden = name !== "home";
  if (demo.hidden) homeTop.replaceChildren();
  views[name]();
  // 첫 화면에는 고정 채팅 패널이 있으므로 팝업 도우미는 다른 메뉴에서만 보인다.
  if (name === "home") chat.hidden = true;
  openBtn.hidden = name === "home" || !chat.hidden;
  openBtn.setAttribute("aria-expanded", String(!chat.hidden));
  document.body.classList.toggle("is-home", name === "home");
  $$("[data-nav]").forEach((a) => {
    if (a.dataset.nav === name) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  });
  document.title = `${$("h1", main).textContent} | 케이워터기술(주) 경영사무 인수인계 시연`;
  if (first !== true) {
    window.scrollTo(0, 0);
    $("h1", main).focus({ preventScroll: true });
  }
}
$("#skip").onclick = (e) => { e.preventDefault(); main.focus(); };
window.addEventListener("hashchange", route);

/* ---------- 업무 AI 도우미(로컬 규칙 기반) ---------- */
const CHIPS = ["인수인계 진행 상황", "만료 임박 계약", "계약 합계", "남은 할 일", "인계인수서 작성 방법"];
const bullet = (items) => `<ul>${items.map((x) => `<li>${x}</li>`).join("")}</ul>`;
const link = (url, text) => `<a href="${url}">${text}</a>`;

function methodAnswer(m) {
  const list = DATA.contracts.filter((c) => c.method === m);
  return `${m}은 ${list.length}건, ${eok(sum(list))}억 원입니다. ${link("#/contracts", "계약 목록 보기")}`;
}

function answer(question) {
  const q = question.toLowerCase().replace(/\s+/g, "");
  const has = (...words) => words.some((w) => q.includes(w));

  const contract = DATA.contracts.find((c) => q.includes(c.name.toLowerCase().replace(/\s+/g, "")));
  if (contract) return `<strong>${esc(contract.name)}</strong>${bullet([`${contract.method}, ${esc(contract.vendor)}`, `${won(contract.amount)}원`, `${dot(contract.start)} ~ ${dot(contract.end)}`, contractStatus(contract)[0]])}`;

  if (has("만료", "임박", "갱신")) {
    const list = soonContracts();
    return `60일 안에 만료되는 계약은 ${list.length}건입니다.${bullet(list.map((c) => `${esc(c.name)}: ${dot(c.end)}`))}${link("#/contracts", "계약 현황 보기")}`;
  }
  const method = METHODS.find((m) => q.includes(m.slice(0, 2)));
  if (method) return methodAnswer(method);

  if (has("인계인수서", "인수인계서", "인계서", "인수서", "서식", "별지", "결재", "상신")) {
    return `업무를 고르면 예시 내용이 채워집니다.${bullet(["내용을 확인하고 수정합니다.", "‘결재 상신’을 누릅니다.", "인수자와 입회자 확인을 차례로 처리합니다.", "인쇄하거나 PDF로 저장합니다."])}${link("#/handover/form", "인계인수서 열기")}`;
  }
  if (has("남은", "할일", "미완료", "미결", "체크")) {
    const rest = DATA.handovers.flatMap((h) => h.checks.filter((_, i) => !isDone(h, i)).map((c) => `${esc(h.name)}: ${esc(c.text)}`));
    return rest.length ? `남은 확인사항은 ${rest.length}건입니다.${bullet(rest.slice(0, 5))}${rest.length > 5 ? `이 밖에 ${rest.length - 5}건이 더 있습니다. ` : ""}${link("#/handover/checklist", "체크리스트 열기")}` : "남은 확인사항이 없습니다.";
  }

  const topics = { 1: ["구매"], 2: ["급여", "보험", "연말정산"], 3: ["차량", "자산", "비품"], 4: ["기록물", "직인", "보존"], 5: ["시설", "사무실", "출입카드"] };
  const item = DATA.handovers.find((h) => q.includes(h.name.replace(/\s+/g, "")) || has(...(topics[h.id] || [])));
  if (item) return `<strong>${esc(item.name)}</strong>${bullet([`진행률 ${percent(item)}%, ${handoverStatus(item)[0]}`, `완료 예정일 ${dot(item.due)}`, `현안: ${esc(item.form.issue)}`])}${link(`#/handover/form/${item.id}`, "인계인수서 보기")}`;

  if (has("문서", "검색", "일괄", "바꾸", "수정")) return `문서 검색·일괄 수정은 실제 AWS Quick 미니앱에서 할 수 있습니다. ${link("#/apps", "미니앱 보기")}`;
  if (has("계약", "합계", "금액", "얼마")) {
    return `공개 계약은 ${DATA.contracts.length}건, 합계 ${eok(sum(DATA.contracts))}억 원입니다.${bullet(METHODS.map((m) => { const l = DATA.contracts.filter((c) => c.method === m); return `${m}: ${l.length}건, ${eok(sum(l))}억 원`; }))}${link("#/contracts", "계약 현황 보기")}`;
  }
  if (has("인수인계", "진행", "현황", "상황")) return `전체 진행률은 ${totalPercent()}%입니다.${bullet(DATA.handovers.map((h) => `${esc(h.name)}: ${percent(h)}%`))}${link("#/handover", "인수인계 보기")}`;
  if (has("미니앱", "도구", "퀵", "quick")) return `실제 AWS Quick 미니앱 ${DATA.miniApps.length}종을 새 탭에서 열 수 있습니다.${bullet(DATA.miniApps.map((a) => esc(a.name)))}${link("#/apps", "미니앱 보기")}`;
  if (has("안녕", "반가")) return "안녕하세요. 인수인계, 계약, 인계인수서에 대해 물어보세요.";
  return "준비된 답변이 없는 질문입니다. 이 도우미는 인수인계, 계약, 인계인수서, 문서 도구에 관한 질문에만 답합니다. 아래 추천 질문을 눌러 보세요.";
}

const chat = $("#chat"), log = $("#chatLog"), openBtn = $("#chatOpen");
function say(html, me) {
  const el = document.createElement("div");
  el.className = me ? "msg me" : "msg";
  el.innerHTML = html;
  log.append(el);
  if (me) log.scrollTop = log.scrollHeight;
  else log.scrollTop = el.offsetTop - log.offsetTop - 60;
}
function ask(text) {
  say(esc(text), true);
  say(answer(text));
}
function toggleChat(open) {
  chat.hidden = !open;
  openBtn.hidden = open;
  openBtn.setAttribute("aria-expanded", String(open));
  if (open && !log.children.length) say("안녕하세요. 인수인계와 계약 현황을 안내합니다. 아래 추천 질문을 누르거나 직접 물어보세요.");
  (open ? $("#chatInput") : openBtn).focus();
}
$("#chips").innerHTML = CHIPS.map((c) => `<button type="button">${c}</button>`).join("");
$("#chips").onclick = (e) => { if (e.target.matches("button")) ask(e.target.textContent); };
$("#chatForm").onsubmit = (e) => {
  e.preventDefault();
  const input = $("#chatInput");
  const text = input.value.trim();
  if (!text) return;
  input.value = "";
  ask(text);
};
openBtn.onclick = () => toggleChat(true);
$("#chatClose").onclick = () => toggleChat(false);
chat.addEventListener("keydown", (e) => { if (e.key === "Escape" && !e.isComposing) toggleChat(false); });
// 좁은 화면에서는 도우미가 전체를 덮으므로 답변의 링크를 누르면 닫는다.
log.addEventListener("click", (e) => {
  if (e.target.matches("a") && window.matchMedia("(max-width: 820px)").matches) toggleChat(false);
});

route(true);
