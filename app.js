"use strict";

/* ---------- 공통 ---------- */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const METHODS = ["수의계약", "일반경쟁", "제한경쟁"];

const won = (n) => n.toLocaleString("ko-KR");
const eok = (n) => (n / 1e8).toLocaleString("ko-KR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const dot = (d) => d.replaceAll("-", ".");
const sum = (list) => list.reduce((s, c) => s + c.amount, 0);
const person = (p) => `${p.name} ${p.title}`;

let toastTimer;
function toast(text) {
  const el = $("#toast");
  el.textContent = text;
  el.classList.add("on");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("on"), 4000);
}

/* ---------- 계산 ---------- */
const doneCount = (h) => h.checks.filter((c) => c.done).length;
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

/* ---------- 숫자·링크·미니앱 카드 ---------- */
// Quick 공개 앱은 X-Frame-Options: DENY, frame-ancestors 'none'이라 iframe 대신 새 탭으로 연다.
const appCard = (name, desc, url, badge) => `<li><a class="card" href="${esc(url)}" target="_blank" rel="noopener">
  <span class="badge">${esc(badge)}</span><h3>${esc(name)}</h3><p>${esc(desc)}</p><span class="sr">새 탭에서 열림</span></a></li>`;

$("#figures").innerHTML = [
  `인수인계 <b>${DATA.handovers.length}건</b> · 진행률 <b>${totalPercent()}%</b>`,
  `계약 <b>${DATA.contracts.length}건</b> · <b>${eok(sum(DATA.contracts))}억 원</b>`,
  `60일 내 만료 <b>${soonContracts().length}건</b>`
].map((x) => `<li>${x}</li>`).join("");
$("#apps").innerHTML = DATA.miniApps.map((a) => appCard(a.name, a.desc, a.url, "승인됨 · 바로 열림")).join("");
$("#createLink").href = DATA.quickChatUrl;
$("#boardLink").href = DATA.boardUrl;

/* ---------- 채팅 패널 상태 ---------- */
const chat = $("#chat"), embedBox = $("#quickChatEmbed"), chipButtons = $$("#chips button");
const CHAT_TITLES = {
  live: "AI 도우미 · 실제 AWS Quick 연결됨 · 답변은 한국어",
  failed: "AI 도우미 · 연결 실패 · 시연 화면"
};
function setChatMode(mode) {
  chat.dataset.mode = mode;
  $("#chatTitle").textContent = CHAT_TITLES[mode];
  $("#skeleton").hidden = true;
  embedBox.hidden = mode !== "live";
  $("#demo").hidden = mode !== "failed";
  chipButtons.forEach((b) => { b.disabled = false; });
}

// 실제 채팅은 다른 출처의 iframe이라 입력칸에 직접 써넣을 수 없다. 질문을 복사해 붙여넣게 한다.
async function copyQuestion(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast("질문을 복사했습니다. 채팅 입력칸에 붙여 넣어 주세요.");
  } catch {
    toast(`채팅 입력칸에 ‘${text}’라고 입력해 주세요.`);
  }
}
$("#chips").onclick = (e) => {
  if (!e.target.matches("button")) return;
  const text = e.target.textContent;
  if (chat.dataset.mode === "live") copyQuestion(text); else runDemo(text);
};

/* ---------- 시연 채팅(실제 연결에 실패했을 때만 사용) ---------- */
const demoLog = $("#demoLog"), demoInput = $("#demoInput");
let demoBusy = false;

function demoSay(text, cls = "") {
  const el = document.createElement("div");
  el.className = `bubble ${cls}`;
  el.textContent = text;
  demoLog.append(el);
  demoLog.scrollTop = demoLog.scrollHeight;
  return el;
}

function demoAnswer(text) {
  const q = text.replace(/\s+/g, "");
  if (/미결|남은|할일/.test(q)) return `주요 미결사항입니다.\n${DATA.handovers.map((h) => `· ${h.name}: ${h.form.pending}`).join("\n")}`;
  if (/만료|임박/.test(q)) {
    const list = soonContracts();
    return `60일 안에 만료되는 계약은 ${list.length}건입니다.\n${list.map((c) => `· ${c.name}: ${dot(c.end)}`).join("\n")}`;
  }
  if (/인수인계|진행/.test(q)) return `인수인계는 ${DATA.handovers.length}건, 전체 진행률은 ${totalPercent()}%입니다.\n${DATA.handovers.map((h) => `· ${h.name}: ${percent(h)}%`).join("\n")}`;
  if (/계약/.test(q)) return `계약은 ${DATA.contracts.length}건, 합계 ${eok(sum(DATA.contracts))}억 원입니다.`;
  return "시연 화면에서는 인수인계 현황, 계약, 미결사항만 안내해 드립니다.";
}

async function runDemo(text) {
  if (demoBusy) return;
  demoBusy = true;
  demoSay(text, "me");
  const typing = demoSay("확인하고 있습니다...");
  await sleep(700);
  typing.remove();
  demoSay(demoAnswer(text));
  demoBusy = false;
}
$("#demoForm").onsubmit = (e) => {
  e.preventDefault();
  const text = demoInput.value.trim();
  if (!text || demoBusy) return;
  demoInput.value = "";
  runDemo(text);
};

/* ---------- 실제 Quick 채팅 임베드 ---------- */
const EMBED_TIMEOUT = 30000; // 함수 호출, SDK 로드, 임베드 생성을 합친 제한 시간(밀리초)
const FRAME_WAIT = 15000; // 임베드 생성 뒤 프레임이 뜰 때까지 스켈레톤을 유지하는 최대 시간(밀리초)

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
// 이미 카드나 아래쪽 링크로 보여 주는 앱은 목록 API가 돌려줘도 다시 추가하지 않는다.
const shownApps = new Set([...DATA.miniApps.map((a) => a.url), DATA.boardUrl].map((url) => url.match(/\/apps\/([^/]+)/)?.[1]));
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
  // 맨 앞에 하나씩 넣으므로 오래된 것부터 추가해야 최신 앱이 맨 앞에 온다.
  const time = (a) => new Date(a.created).getTime() || 0;
  apps.sort((a, b) => time(a) - time(b)).forEach(({ id, name }) => {
    if (knownApps.has(id)) return;
    knownApps.add(id);
    if (shownApps.has(id)) return;
    // 승인 여부를 알 수 없으므로 ‘승인됨’ 배지를 붙이지 않는다.
    $("#newApps").insertAdjacentHTML("afterbegin", appCard(name || "이름 없는 미니앱", "채팅에서 만든 미니앱입니다.", appUrl(id), "새로 추가됨"));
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

function enableRefresh(apiUrl) {
  const refreshBtn = $("#appsRefresh");
  refreshBtn.disabled = false;
  refreshBtn.onclick = async () => {
    refreshBtn.disabled = true;
    refreshBtn.textContent = "확인 중…";
    try {
      await checkApps(apiUrl, true);
      refreshBtn.textContent = "목록 새로고침";
    } catch (err) {
      refreshBtn.textContent = "다시 시도";
      console.warn("미니앱 목록을 새로고침하지 못했습니다.", err);
    }
    refreshBtn.disabled = false;
  };
}

async function startEmbed() {
  const apiUrl = window.EMBED_CONFIG?.EMBED_API_URL?.trim();
  const abort = new AbortController();
  // load 이벤트는 버블링되지 않으므로 캡처 단계에서 받는다. SDK가 iframe을 만들기 전에 등록해야 한다.
  const frameLoaded = new Promise((done) => embedBox.addEventListener("load", done, { capture: true, once: true }));
  let timer;
  try {
    if (!apiUrl) throw new Error("EMBED_API_URL이 비어 있음");
    await Promise.race([
      connectEmbed(apiUrl, abort.signal),
      new Promise((_, fail) => { timer = setTimeout(() => fail(new Error("시간 초과")), EMBED_TIMEOUT); })
    ]);
  } catch (err) {
    abort.abort();
    embedBox.replaceChildren();
    setChatMode("failed");
    demoSay("실제 채팅에 연결하지 못해 시연 화면으로 안내해 드립니다.");
    console.warn("Quick 채팅 임베드에 실패해 시연 채팅을 사용합니다.", err);
    return;
  } finally {
    clearTimeout(timer);
  }
  pollApps(apiUrl);
  enableRefresh(apiUrl);
  await Promise.race([frameLoaded, sleep(FRAME_WAIT)]);
  setChatMode("live");
}

/* ---------- 문서 올리기 ---------- */
const UPLOAD_URL_TIMEOUT = 30000; // 업로드 주소 발급 제한 시간(밀리초). 파일 전송은 크기에 따라 오래 걸리므로 제한하지 않는다.
const PDF_TIMEOUT = 75000; // PDF 변환 제한 시간(밀리초). Lambda 제한 시간 60초보다 길어야 한다.
const PDF_MAX_BYTES = 4400000; // Lambda 요청 한도 6MB에서 base64로 늘어나는 크기를 뺀 값
const SYNC_WAIT = 90000; // 올린 문서가 채팅에 반영될 때까지 기다리는 시간(밀리초)
const uploadInput = $("#uploadInput");
const uploadApiUrl = () => window.EMBED_CONFIG?.EMBED_API_URL?.trim();
let uploadQueue = Promise.resolve(); // 파일은 고른 순서대로 하나씩 올린다.
let batch = null; // 진행 중인 묶음 { total, ok, failed, error, textOnly }. 올리는 중에 더 고르면 같은 묶음에 더한다.
let syncTimer;

function setUploadStatus(text, status = "") {
  $("#uploadStatus").textContent = text;
  $("#uploadStatus").dataset.state = status;
}

function uploadError(err) {
  if (err?.name === "TimeoutError") return "시간 초과";
  if (err instanceof TypeError) return "서버에 연결하지 못함";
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
  if (!text.trim()) throw new Error("한글 파일에서 글자를 찾지 못함");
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

// PDF 변환에 실패해 글자만 올렸으면 true를 돌려준다. 사유는 콘솔에 남긴다.
async function uploadFile(apiUrl, file) {
  const pdfUrl = window.EMBED_CONFIG?.PDF_API_URL?.trim();
  let textOnly = false;
  if (pdfUrl && /\.hwpx?$/i.test(file.name)) {
    try {
      await uploadAsPdf(pdfUrl, file);
      return false;
    } catch (err) {
      console.warn("PDF로 바꾸지 못해 마크다운으로 올립니다.", file.name, err);
      textOnly = true;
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
  return textOnly;
}

// 파일명을 나열하지 않고 묶음 전체의 진행 상황만 한 줄로 보여 준다.
function showUploadStatus() {
  const { total, ok, failed, error, textOnly } = batch;
  if (ok + failed < total) return setUploadStatus(`문서 올리는 중 (${ok + failed + 1}/${total})`, "sending");
  batch = null;
  if (failed) return setUploadStatus(`${ok ? `${ok}건은 올렸고, ` : ""}${failed}건은 올리지 못했습니다. (${error})`, "failed");
  if (chat.dataset.mode === "failed") return setUploadStatus("문서를 올렸습니다. 채팅이 연결되면 물어보실 수 있습니다.");
  setUploadStatus(`${textOnly ? "문서의 글자만 올렸습니다." : "문서를 올렸습니다."} 1~2분 뒤 물어보실 수 있습니다.`);
  syncTimer = setTimeout(() => setUploadStatus("이제 올린 문서에 대해 물어보실 수 있습니다."), SYNC_WAIT);
}

function queueUploads(apiUrl, files) {
  if (!files.length) return;
  clearTimeout(syncTimer);
  batch ??= { total: 0, ok: 0, failed: 0, error: "", textOnly: false };
  batch.total += files.length;
  showUploadStatus();
  files.forEach((file) => {
    uploadQueue = uploadQueue.then(async () => {
      try {
        if (await uploadFile(apiUrl, file)) batch.textOnly = true;
        batch.ok += 1;
      } catch (err) {
        batch.failed += 1;
        batch.error = uploadError(err);
        console.warn("문서를 올리지 못했습니다.", file.name, err);
      }
      showUploadStatus();
    });
  });
}

$("#uploadBtn").onclick = () => {
  if (!uploadApiUrl()) return setUploadStatus("문서 올리기가 아직 연결되지 않았습니다.", "failed");
  uploadInput.click();
};
uploadInput.onchange = () => {
  const files = [...uploadInput.files];
  uploadInput.value = ""; // 같은 파일을 다시 골라도 change가 발생하게 한다.
  queueUploads(uploadApiUrl(), files);
};

/* ---------- 근거 자료 ---------- */
const statusTag = ([text, cls]) => `<span class="status ${cls}">${text}</span>`;

function renderEvidence() {
  const P = DATA.people;
  $("#evidence").innerHTML = `<p class="muted">${dot(DATA.baseDate)} 기준입니다. 담당자와 업체명은 예시 표기입니다.</p>
    <h3>인수인계 ${DATA.handovers.length}건</h3>
    <div class="table-wrap"><table>
      <thead><tr><th>업무</th><th>인계자</th><th>인수자</th><th>완료 예정일</th><th>상태</th><th class="num">진행률</th><th>미결사항</th></tr></thead>
      <tbody>${DATA.handovers.map((h) => `<tr><th scope="row">${esc(h.name)}</th><td class="nowrap">${esc(person(P.from))}</td><td class="nowrap">${esc(person(P.to))}</td><td class="nowrap">${dot(h.due)}</td><td>${statusTag(handoverStatus(h))}</td><td class="num">${percent(h)}%</td><td>${esc(h.form.pending)}</td></tr>`).join("")}</tbody>
    </table></div>
    <h3>계약 ${DATA.contracts.length}건</h3>
    <div class="filters">
      <select id="method" aria-label="계약 방법"><option value="">계약 방법 전체</option>${METHODS.map((m) => `<option>${m}</option>`).join("")}</select>
      <input id="query" type="search" aria-label="계약명·업체 검색" placeholder="계약명·업체 검색">
      <button class="btn" id="csv" type="button">CSV 내려받기</button>
    </div>
    <div class="table-wrap"><table>
      <thead><tr><th>계약명</th><th>계약 방법</th><th>계약 업체</th><th class="num">금액(원)</th><th>계약 기간</th><th>상태</th></tr></thead>
      <tbody id="rows"></tbody><tfoot id="foot" aria-live="polite"></tfoot>
    </table></div>`;

  let list;
  const draw = () => {
    const m = $("#method").value;
    const q = $("#query").value.trim().toLowerCase();
    list = DATA.contracts.filter((c) => (!m || c.method === m) && `${c.name} ${c.vendor}`.toLowerCase().includes(q));
    $("#rows").innerHTML = list.map((c) => `<tr><th scope="row">${esc(c.name)}</th><td class="nowrap">${c.method}</td><td class="nowrap">${esc(c.vendor)}</td><td class="num">${won(c.amount)}</td><td class="nowrap">${dot(c.start)} ~ ${dot(c.end)}</td><td>${statusTag(contractStatus(c))}</td></tr>`).join("")
      || `<tr><td colspan="6" class="muted">조건에 맞는 계약이 없습니다.</td></tr>`;
    $("#foot").innerHTML = `<tr><th scope="row" colspan="3">합계 ${list.length}건</th><td class="num">${won(sum(list))}</td><td colspan="2"></td></tr>`;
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

renderEvidence();
startEmbed();
