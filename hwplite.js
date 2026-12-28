/* HwpLite — HWP 5.0(OLE2/CFB) 생성·읽기·텍스트 치환을 위한 순수 JS 소형 라이브러리.
   - HWP 5.0 문서 포맷(한컴 공개 규격) 기반 자체 구현
   - 외부 CDN/라이브러리 없음, 브라우저·Node 공용
   전역: HwpLite */
(function (root) {
  'use strict';

  // ---------- 공통 바이트 유틸 ----------
  const ENDOFCHAIN = 0xfffffffe, FREESECT = 0xffffffff, FATSECT = 0xfffffffd, NOSTREAM = 0xffffffff;
  const b64ToBytes = (s) => {
    if (typeof atob === 'function') {
      const bin = atob(s); const out = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
      return out;
    }
    return new Uint8Array(Buffer.from(s, 'base64'));
  };
  const concat = (list) => {
    let n = 0; for (const a of list) n += a.length;
    const out = new Uint8Array(n); let p = 0;
    for (const a of list) { out.set(a, p); p += a.length; }
    return out;
  };
  const u32le = (v) => new Uint8Array([v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255]);
  const u16le = (v) => new Uint8Array([v & 255, (v >>> 8) & 255]);
  const view = (u8) => new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const utf16leBytes = (str) => {
    const out = new Uint8Array(str.length * 2);
    for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); out[i * 2] = c & 255; out[i * 2 + 1] = (c >>> 8) & 255; }
    return out;
  };

  // ---------- CFB(OLE2) 읽기 ----------
  function readCfb(u8) {
    if (u8.length < 512 || !(u8[0] === 0xd0 && u8[1] === 0xcf && u8[2] === 0x11 && u8[3] === 0xe0 && u8[4] === 0xa1 && u8[5] === 0xb1 && u8[6] === 0x1a && u8[7] === 0xe1)) {
      throw new Error('HWP 5.0(OLE2) 파일이 아닙니다. 매직 바이트 D0 CF 11 E0 A1 B1 1A E1 이 없습니다.');
    }
    const dv = view(u8);
    const sectorShift = dv.getUint16(30, true), sectorSize = 1 << sectorShift;
    const miniShift = dv.getUint16(32, true), miniSize = 1 << miniShift;
    const numFAT = dv.getUint32(44, true), firstDir = dv.getUint32(48, true);
    const miniCutoff = dv.getUint32(56, true), firstMiniFAT = dv.getUint32(60, true), numMiniFAT = dv.getUint32(64, true);
    const firstDIFAT = dv.getUint32(68, true), numDIFAT = dv.getUint32(72, true);
    const secOff = (id) => 512 + id * sectorSize;
    const getSector = (id) => {
      const o = secOff(id); if (o < 0 || o + sectorSize > u8.length + (u8.length % sectorSize ? sectorSize : 0)) {
        // allow last sector partial padding? throw
      }
      const end = Math.min(o + sectorSize, u8.length); const s = new Uint8Array(sectorSize);
      if (o < u8.length) s.set(u8.subarray(o, end));
      return s;
    };
    const difat = [];
    for (let i = 0; i < 109; i++) { const v = dv.getUint32(76 + i * 4, true); if (v !== FREESECT && v !== ENDOFCHAIN) difat.push(v); }
    let dsec = firstDIFAT, guard = 0;
    while (dsec !== ENDOFCHAIN && dsec !== FREESECT && guard++ < 10000) {
      const s = getSector(dsec); const sdv = view(s); const per = sectorSize / 4 - 1;
      for (let i = 0; i < per; i++) { const v = sdv.getUint32(i * 4, true); if (v !== FREESECT && v !== ENDOFCHAIN) difat.push(v); }
      dsec = sdv.getUint32(sectorSize - 4, true);
    }
    const fat = [];
    for (const fs of difat) {
      if (fs >= 0xfffffffc) continue;
      const s = getSector(fs); const sdv = view(s);
      for (let i = 0; i < sectorSize / 4; i++) fat.push(sdv.getUint32(i * 4, true));
    }
    const chainSectors = (start, maxLen) => {
      const ids = []; let cur = start; let g = 0;
      while (cur !== ENDOFCHAIN && cur !== FREESECT && cur < fat.length && g++ < 1000000) { ids.push(cur); cur = fat[cur]; }
      if (maxLen !== undefined && maxLen >= 0) {
        const need = Math.ceil(maxLen / sectorSize);
        if (ids.length > need) ids.length = need;
      }
      return ids;
    };
    const readBig = (start, size) => {
      if (size === 0) return new Uint8Array(0);
      const ids = chainSectors(start, size); let out = new Uint8Array(ids.length * sectorSize);
      ids.forEach((id, i) => out.set(getSector(id), i * sectorSize));
      return out.subarray(0, Math.min(size, out.length));
    };
    const dirBytes = readBig(firstDir, -1);
    const nEntries = Math.floor(dirBytes.length / 128);
    const entries = [];
    for (let i = 0; i < nEntries; i++) {
      const o = i * 128; const edv = view(dirBytes);
      const nameLen = edv.getUint16(o + 64, true);
      let name = '';
      for (let k = 0; k + 1 < nameLen && o + k < o + 64; k += 2) {
        const c = edv.getUint16(o + k, true); if (c === 0) break; name += String.fromCharCode(c);
      }
      const type = dirBytes[o + 66];
      const left = edv.getUint32(o + 68, true), right = edv.getUint32(o + 72, true), child = edv.getUint32(o + 76, true);
      const start = edv.getUint32(o + 116, true);
      const sizeLo = edv.getUint32(o + 120, true), sizeHi = edv.getUint32(o + 124, true);
      const size = sizeHi ? sizeHi * 4294967296 + sizeLo : sizeLo;
      entries.push({ name, type, left, right, child, start, size });
    }
    if (!entries.length) throw new Error('OLE2 디렉터리가 비어 있습니다.');
    const root = entries[0];
    // miniFAT / mini stream
    let miniFAT = [], miniStream = new Uint8Array(0);
    if (firstMiniFAT !== ENDOFCHAIN && firstMiniFAT !== FREESECT && numMiniFAT > 0) {
      const mfIds = chainSectors(firstMiniFAT);
      const mfBytes = new Uint8Array(mfIds.length * sectorSize);
      mfIds.forEach((id, i) => mfBytes.set(getSector(id), i * sectorSize));
      const mdv = view(mfBytes);
      for (let i = 0; i < mfBytes.length / 4; i++) miniFAT.push(mdv.getUint32(i * 4, true));
    }
    if (root.start !== ENDOFCHAIN && root.start !== FREESECT && root.size > 0) {
      miniStream = readBig(root.start, root.size);
    }
    const readMini = (start, size) => {
      if (size === 0) return new Uint8Array(0);
      const out = new Uint8Array(size); let cur = start, written = 0, g = 0;
      while (cur !== ENDOFCHAIN && cur !== FREESECT && cur < miniFAT.length && written < size && g++ < 1000000) {
        const src = cur * miniSize; const take = Math.min(miniSize, size - written);
        if (src < miniStream.length) out.set(miniStream.subarray(src, Math.min(src + take, miniStream.length)), written);
        written += take; cur = miniFAT[cur];
      }
      return out;
    };
    const streams = []; // {path, data}
    const seen = new Set();
    const walkTree = (idx, prefix) => {
      if (idx === NOSTREAM || idx < 0 || idx >= entries.length) return;
      if (seen.has(idx)) return; seen.add(idx);
      const e = entries[idx];
      if (e.left !== NOSTREAM) walkTree(e.left, prefix);
      if (e.right !== NOSTREAM) walkTree(e.right, prefix);
      if (e.type === 1) { // storage
        if (e.child !== NOSTREAM) walkTree(e.child, prefix + e.name + '/');
      } else if (e.type === 2) { // stream
        let data;
        if (e.size === 0) data = new Uint8Array(0);
        else if (e.size < miniCutoff) data = readMini(e.start, e.size);
        else data = readBig(e.start, e.size);
        streams.push({ path: prefix + e.name, data });
      }
    };
    if (root.child !== NOSTREAM) walkTree(root.child, '');
    return streams;
  }

  // ---------- CFB(OLE2) 쓰기 ----------
  function cfbCompare(a, b) {
    if (a.length !== b.length) return a.length - b.length;
    const ua = a.toUpperCase(), ub = b.toUpperCase();
    return ua < ub ? -1 : ua > ub ? 1 : 0;
  }
  function writeCfb(streams) {
    // streams: [{path, data}] (path e.g. 'FileHeader', 'BodyText/Section0')
    const nodes = [{ name: 'Root Entry', type: 5, data: null, children: [], start: ENDOFCHAIN, size: 0, left: -1, right: -1, child: -1 }];
    const ensureStorage = (name, parentIdx) => {
      const parent = nodes[parentIdx];
      for (const ci of parent.children) if (nodes[ci].name === name && nodes[ci].type === 1) return ci;
      const idx = nodes.length;
      nodes.push({ name, type: 1, data: null, children: [], start: 0, size: 0, left: -1, right: -1, child: -1 });
      parent.children.push(idx); return idx;
    };
    for (const s of streams) {
      const parts = s.path.split('/').filter(Boolean);
      let parent = 0;
      for (let i = 0; i < parts.length - 1; i++) parent = ensureStorage(parts[i], parent);
      const idx = nodes.length;
      nodes.push({ name: parts[parts.length - 1], type: 2, data: s.data, children: [], start: 0, size: s.data.length, left: -1, right: -1, child: -1 });
      nodes[parent].children.push(idx);
    }
    const buildTree = (list) => {
      if (!list.length) return -1;
      const mid = list.length >> 1; const idx = list[mid];
      nodes[idx].left = buildTree(list.slice(0, mid));
      nodes[idx].right = buildTree(list.slice(mid + 1));
      return idx;
    };
    for (const n of nodes) {
      if (n.children.length) {
        n.children.sort((a, b) => cfbCompare(nodes[a].name, nodes[b].name));
        n.child = buildTree(n.children);
      }
    }
    // allocate mini + normal sectors
    const SEC = 512, MINI = 64;
    const sectors = [];
    const fat = [];
    const addSector = (bytes512) => { const id = sectors.length; sectors.push(bytes512); fat.push(ENDOFCHAIN); return id; };
    const allocChain = (data) => {
      if (!data.length) return ENDOFCHAIN;
      const n = Math.ceil(data.length / SEC);
      const start = sectors.length;
      for (let i = 0; i < n; i++) {
        const chunk = new Uint8Array(SEC);
        chunk.set(data.subarray(i * SEC, Math.min(data.length, (i + 1) * SEC)));
        const id = addSector(chunk);
        if (i > 0) fat[id - 1] = id;
      }
      fat[start + n - 1] = ENDOFCHAIN;
      return start;
    };
    const miniChunks = [], miniFAT = [];
    for (const n of nodes) {
      if (n.type !== 2) continue;
      const d = n.data || new Uint8Array(0);
      n.size = d.length;
      if (d.length === 0) { n.start = ENDOFCHAIN; continue; }
      if (d.length < 4096) {
        const count = Math.ceil(d.length / MINI);
        const startMini = miniChunks.length;
        for (let i = 0; i < count; i++) {
          const m = new Uint8Array(MINI); m.set(d.subarray(i * MINI, Math.min(d.length, (i + 1) * MINI)));
          miniChunks.push(m); miniFAT.push(ENDOFCHAIN);
          if (i > 0) miniFAT[startMini + i - 1] = startMini + i;
        }
        miniFAT[startMini + count - 1] = ENDOFCHAIN;
        n.start = startMini;
      } else {
        n.start = allocChain(d);
      }
    }
    // root mini stream
    if (miniChunks.length) {
      const ms = concat(miniChunks);
      nodes[0].start = allocChain(ms); nodes[0].size = ms.length;
    } else { nodes[0].start = ENDOFCHAIN; nodes[0].size = 0; }
    // directory sectors
    let dirBytes = new Uint8Array(Math.ceil(nodes.length * 128 / SEC) * SEC);
    const ddv = view(dirBytes);
    nodes.forEach((n, i) => {
      const o = i * 128;
      const nm = n.name; const nl = Math.min(63, nm.length);
      for (let k = 0; k < nl; k++) ddv.setUint16(o + k * 2, nm.charCodeAt(k), true);
      ddv.setUint16(o + 64, (nl + 1) * 2, true);
      dirBytes[o + 66] = n.type;
      dirBytes[o + 67] = 1; // black
      ddv.setUint32(o + 68, n.left < 0 ? NOSTREAM : n.left, true);
      ddv.setUint32(o + 72, n.right < 0 ? NOSTREAM : n.right, true);
      ddv.setUint32(o + 76, n.child < 0 ? NOSTREAM : n.child, true);
      ddv.setUint32(o + 116, n.start >>> 0, true);
      ddv.setUint32(o + 120, n.size >>> 0, true);
      ddv.setUint32(o + 124, Math.floor(n.size / 4294967296) >>> 0, true);
    });
    const dirStart = allocChain(dirBytes);
    // miniFAT sectors
    let miniFatStart = ENDOFCHAIN, numMiniFatSec = 0;
    if (miniFAT.length) {
      const mfBytes = new Uint8Array(Math.ceil(miniFAT.length * 4 / SEC) * SEC);
      const mdv = view(mfBytes);
      for (let i = 0; i < mfBytes.length / 4; i++) mdv.setUint32(i * 4, i < miniFAT.length ? miniFAT[i] >>> 0 : FREESECT, true);
      numMiniFatSec = Math.ceil(mfBytes.length / SEC);
      miniFatStart = allocChain(mfBytes);
    }
    // FAT sectors
    const totalDataSectors = sectors.length;
    let numFat = 1;
    for (;;) { const need = Math.ceil((totalDataSectors + numFat) / (SEC / 4)); if (need === numFat) break; numFat = need; }
    const fatSecIds = [];
    for (let i = 0; i < numFat; i++) { const id = addSector(new Uint8Array(SEC)); fat[id] = FATSECT; fatSecIds.push(id); }
    // fill FAT table
    const totalFatEntries = numFat * (SEC / 4);
    for (let i = 0; i < totalFatEntries; i++) {
      if (i >= fat.length) fat.push(FREESECT);
    }
    for (let i = 0; i < numFat; i++) {
      const sec = sectors[fatSecIds[i]]; const sdv = view(sec);
      for (let k = 0; k < SEC / 4; k++) sdv.setUint32(k * 4, (fat[i * (SEC / 4) + k] ?? FREESECT) >>> 0, true);
    }
    // header
    const header = new Uint8Array(512); const hv = view(header);
    header.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1], 0);
    hv.setUint16(24, 0x003e, true); hv.setUint16(26, 3, true); hv.setUint16(28, 0xfffe, true);
    hv.setUint16(30, 9, true); hv.setUint16(32, 6, true);
    hv.setUint32(40, 0, true); hv.setUint32(44, numFat, true); hv.setUint32(48, dirStart, true);
    hv.setUint32(56, 4096, true); hv.setUint32(60, miniFatStart, true); hv.setUint32(64, numMiniFatSec, true);
    hv.setUint32(68, ENDOFCHAIN, true); hv.setUint32(72, 0, true);
    for (let i = 0; i < 109; i++) hv.setUint32(76 + i * 4, i < fatSecIds.length ? fatSecIds[i] : FREESECT, true);
    // if more than 109 FAT sectors, we would need DIFAT sectors; our files are far smaller.
    return concat([header, ...sectors]);
  }

  // ---------- HWP 스트림 압축(무압축 stored block raw-deflate + 8바이트 꼬리) ----------
  function hwpCompress(raw) {
    const chunks = [];
    if (raw.length === 0) {
      chunks.push(new Uint8Array([1, 0, 0, 0xff, 0xff]));
    } else {
      let p = 0;
      while (p < raw.length) {
        const n = Math.min(65535, raw.length - p);
        const fin = (p + n >= raw.length) ? 1 : 0;
        chunks.push(new Uint8Array([fin, n & 255, (n >>> 8) & 255, (~n) & 255, ((~n) >>> 8) & 255]));
        chunks.push(raw.subarray(p, p + n));
        p += n;
      }
    }
    chunks.push(new Uint8Array(4)); // reserved zeros
    const tr = new Uint8Array(4); view(tr).setUint32(0, raw.length >>> 0, true);
    chunks.push(tr);
    return concat(chunks);
  }

  async function inflateOnce(buf) {
    const ds = new DecompressionStream('deflate-raw');
    const stream = new Blob([buf]).stream().pipeThrough(ds);
    const ab = await new Response(stream).arrayBuffer();
    return new Uint8Array(ab);
  }
  async function inflateRawHwp(data) {
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('이 브라우저에서는 압축된 .hwp 읽기를 지원하지 않습니다 (DecompressionStream 없음).');
    }
    try {
      return await inflateOnce(data);
    } catch (e1) {
      // HWP 압축 스트림 끝에는 8바이트 꼬리(4바이트 0 + 원본 길이)가 붙는다.
      // 브라우저(Chromium/Safari)의 DecompressionStream은 이 꼬리를 오류로 볼 수 있어 잘라서 재시도한다.
      if (data.length > 8) {
        try { return await inflateOnce(data.subarray(0, data.length - 8)); } catch (e2) {}
      }
      throw new Error('압축된 HWP 스트림을 해제하지 못했습니다: ' + (e1 && e1.message ? e1.message : e1));
    }
  }

  // ---------- HWP 레코드 ----------
  function parseRecords(raw) {
    const dv = view(raw); const recs = []; let pos = 0;
    while (pos + 4 <= raw.length) {
      const hdr = dv.getUint32(pos, true); pos += 4;
      const tag = hdr & 0x3ff, lvl = (hdr >>> 10) & 0x3ff;
      let size = (hdr >>> 20) & 0xfff;
      if (size === 0xfff) { if (pos + 4 > raw.length) break; size = dv.getUint32(pos, true); pos += 4; }
      if (pos + size > raw.length) throw new Error('HWP 레코드가 손상되었습니다.');
      recs.push({ tag, lvl, payload: raw.subarray(pos, pos + size) });
      pos += size;
    }
    return recs;
  }
  function serializeRecord(tag, lvl, payload) {
    const size = payload.length;
    const hdr = u32le(((tag & 0x3ff) | ((lvl & 0x3ff) << 10) | ((Math.min(size, 0xfff)) << 20)) >>> 0);
    if (size >= 0xfff) return concat([hdr, u32le(size), payload]);
    return concat([hdr, payload]);
  }
  function serializeRecords(recs) {
    const chunks = [];
    for (const r of recs) chunks.push(serializeRecord(r.tag, r.lvl, r.payload));
    return concat(chunks);
  }
  const T_PARA_HEADER = 66, T_PARA_TEXT = 67, T_PARA_CHAR_SHAPE = 68;

  function decodeParaText(payload) {
    const dv = view(payload); const tokens = []; let p = 0;
    while (p + 2 <= payload.length) {
      const code = dv.getUint16(p, true);
      if (code > 31) { tokens.push({ kind: 'normal', code, rawSize: 2, charSize: 1 }); p += 2; continue; }
      let is16 = false;
      switch (code) {
        case 1: case 2: case 3: case 11: case 12: case 14: case 15: case 16: case 17: case 18: case 21: case 22: case 23:
        case 4: case 5: case 6: case 7: case 8: case 9: case 19: case 20:
          is16 = true; break;
      }
      if (is16 && p + 16 <= payload.length) {
        tokens.push({ kind: code === 4 || code === 5 || code === 6 || code === 7 || code === 8 || code === 9 || code === 19 || code === 20 ? 'inline' : 'extend', code, raw: payload.slice(p, p + 16), rawSize: 16, charSize: 8 });
        p += 16;
      } else {
        tokens.push({ kind: 'control', code, rawSize: 2, charSize: 1 }); p += 2;
      }
    }
    return tokens;
  }
  function tokenText(t) {
    if (t.kind === 'normal') return String.fromCharCode(t.code);
    if (t.kind === 'control' && t.code === 10) return '\n';
    if (t.kind === 'control' && t.code === 9) return '\t';
    return '';
  }
  function paragraphTextFromTokens(tokens) {
    let s = '';
    for (const t of tokens) {
      if (t.kind === 'normal') s += String.fromCharCode(t.code);
      else if (t.kind === 'control') { if (t.code === 10) s += '\n'; else if (t.code === 9) s += '\t'; }
    }
    return s;
  }
  function encodeTokens(tokens) {
    const chunks = [];
    for (const t of tokens) {
      if (t.kind === 'normal' || t.kind === 'control') chunks.push(u16le(t.code));
      else chunks.push(t.raw);
    }
    return concat(chunks);
  }

  // ---------- HWP 파일 열기/검증 ----------
  async function openHwp(bytes) {
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const streams = readCfb(u8);
    const map = new Map(streams.map(s => [s.path, s.data]));
    const fh = map.get('FileHeader');
    if (!fh || fh.length < 40) throw new Error('올바른 HWP 5.0 파일이 아닙니다 (FileHeader 없음).');
    let sig = ''; for (let i = 0; i < 32; i++) { const c = fh[i]; if (!c) break; sig += String.fromCharCode(c); }
    if (sig !== 'HWP Document File') throw new Error('올바른 HWP 5.0 파일이 아닙니다 (FileHeader 서명 불일치).');
    const fdv = view(fh); const flags = fdv.getUint32(36, true);
    if (flags & 0x2) throw new Error('암호가 설정된 .hwp 파일은 지원하지 않습니다.');
    if (flags & 0x4) throw new Error('배포용(DRM) .hwp 파일은 지원하지 않습니다.');
    const compressed = (flags & 0x1) !== 0;
    const sectionNames = streams.map(s => s.path).filter(p => /^BodyText\/Section\d+$/.test(p)).sort((a, b) => {
      const na = parseInt(a.split('Section')[1], 10), nb = parseInt(b.split('Section')[1], 10); return na - nb;
    });
    if (!sectionNames.length) throw new Error('HWP 본문(BodyText/Section0)이 없습니다.');
    return { streams, map, flags, compressed, sectionNames };
  }
  async function readSectionRaw(hwp, name) {
    const data = hwp.map.get(name);
    return hwp.compressed ? await inflateRawHwp(data) : data;
  }

  // ---------- HWP 텍스트 추출 ----------
  async function extractParagraphs(bytes) {
    const hwp = await openHwp(bytes);
    const out = [];
    for (const name of hwp.sectionNames) {
      const raw = await readSectionRaw(hwp, name);
      let recs; try { recs = parseRecords(raw); } catch (e) { throw new Error('HWP 본문 레코드를 읽지 못했습니다: ' + e.message); }
      for (const r of recs) {
        if (r.tag === T_PARA_TEXT) {
          const tokens = decodeParaText(r.payload);
          const text = paragraphTextFromTokens(tokens);
          if (text.trim().length > 0) out.push(text);
        }
      }
    }
    return out;
  }
  async function extractText(bytes) { return (await extractParagraphs(bytes)).join('\n'); }

  // ---------- HWP 텍스트 일괄 치환 ----------
  async function replaceAll(bytes, find, replace) {
    if (!find) return { bytes: bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes), count: 0 };
    const hwp = await openHwp(bytes);
    let totalCount = 0;
    const newMap = new Map(hwp.map);
    const findLower = String(find).toLowerCase();
    for (const name of hwp.sectionNames) {
      const raw = await readSectionRaw(hwp, name);
      const recs = parseRecords(raw);
      // paragraph blocks
      for (let i = 0; i < recs.length; i++) {
        if (recs[i].tag !== T_PARA_HEADER) continue;
        const baseLvl = recs[i].lvl;
        let j = i + 1;
        while (j < recs.length && recs[j].lvl > baseLvl) j++;
        // records i..j-1 belong to this paragraph; children direct at baseLvl+1
        let textIdx = -1, charShapeIdx = -1;
        for (let k = i + 1; k < j; k++) {
          if (recs[k].lvl !== baseLvl + 1) continue;
          if (recs[k].tag === T_PARA_TEXT && textIdx < 0) textIdx = k;
          if (recs[k].tag === T_PARA_CHAR_SHAPE && charShapeIdx < 0) charShapeIdx = k;
        }
        if (textIdx < 0) continue;
        const tokens = decodeParaText(recs[textIdx].payload);
        // searchable string mapping
        let s = ''; const tokOfChar = [];
        tokens.forEach((t, ti) => {
          if (t.kind === 'normal') { s += String.fromCharCode(t.code); tokOfChar.push(ti); }
          else { s += '\u0001'; tokOfChar.push(-1); }
        });
        const lower = s.toLowerCase();
        if (lower.length !== s.length) { /* rare unicode case fold; fall back exact-case search */ }
        const hay = lower.length === s.length ? lower : s;
        const needle = lower.length === s.length ? findLower : String(find);
        if (!hay.includes(needle)) continue;
        const matches = [];
        let from = 0;
        while (true) {
          const idx = hay.indexOf(needle, from);
          if (idx < 0) break;
          const endIdx = idx + needle.length;
          let ts = tokOfChar[idx], te = tokOfChar[endIdx - 1];
          if (ts !== undefined && te !== undefined) matches.push({ s: idx, e: endIdx, ts, te: te + 1 });
          from = endIdx;
        }
        if (!matches.length) continue;
        // compute old char offsets
        const oldStart = new Array(tokens.length + 1);
        let oc = 0;
        for (let k = 0; k < tokens.length; k++) { oldStart[k] = oc; oc += tokens[k].charSize; }
        oldStart[tokens.length] = oc;
        // new tokens build
        const newTokens = [];
        const charMap = new Array(tokens.length + 1); // old token start -> new token index? not needed directly
        const mByStart = new Map(matches.map(m => [m.ts, m]));
        let activeMatch = null;
        const matchNewInfo = [];
        for (let k = 0; k < tokens.length; k++) {
          if (activeMatch) {
            if (k < activeMatch.te) continue;
            activeMatch.newEndTok = newTokens.length;
            activeMatch = null;
          }
          if (mByStart.has(k)) {
            const m = mByStart.get(k);
            m.newStartTok = newTokens.length;
            m.newStartChar = (() => { let c = 0; for (let z = 0; z < newTokens.length; z++) c += newTokens[z].charSize; return c; })();
            // append replacement chars
            const rep = String(replace);
            for (let q = 0; q < rep.length; q++) {
              let ch = rep.charCodeAt(q);
              if (ch === 13) continue; // CR skip (LF used for newline)
              if (ch === 10) newTokens.push({ kind: 'control', code: 10, rawSize: 2, charSize: 1 });
              else if (ch < 32) newTokens.push({ kind: 'normal', code: 32, rawSize: 2, charSize: 1 });
              else newTokens.push({ kind: 'normal', code: ch, rawSize: 2, charSize: 1 });
            }
            m.newLen = (() => { let c = 0; for (let z = m.newStartTok; z < newTokens.length; z++) c += newTokens[z].charSize; return c; })();
            m.oldStartChar = oldStart[m.ts]; m.oldEndChar = oldStart[m.te];
            m.delta = m.newLen - (m.oldEndChar - m.oldStartChar);
            matchNewInfo.push(m);
            activeMatch = m;
            continue;
          }
          newTokens.push(tokens[k]);
        }
        // new char offsets
        const newOffsets = new Array(newTokens.length + 1); let nc = 0;
        for (let k = 0; k < newTokens.length; k++) { newOffsets[k] = nc; nc += newTokens[k].charSize; }
        newOffsets[newTokens.length] = nc;
        // recompute newStartChar accurately
        for (const m of matchNewInfo) m.newStartChar = newOffsets[m.newStartTok];
        // update char shape positions
        if (charShapeIdx >= 0) {
          const csPayload = recs[charShapeIdx].payload.slice();
          const cdv = view(csPayload);
          const pairs = Math.floor(csPayload.length / 8);
          const mapPos = (p) => {
            let shift = 0;
            for (const m of matchNewInfo) {
              if (p <= m.oldStartChar) break;
              if (p >= m.oldEndChar) { shift += m.delta; continue; }
              return (m.oldStartChar + shift) + Math.min(p - m.oldStartChar, m.newLen);
            }
            return p + shift;
          };
          for (let k = 0; k < pairs; k++) {
            const p = cdv.getUint32(k * 8, true);
            cdv.setUint32(k * 8, mapPos(p) >>> 0, true);
          }
          recs[charShapeIdx] = { tag: recs[charShapeIdx].tag, lvl: recs[charShapeIdx].lvl, payload: csPayload };
        }
        // update paragraph header char count
        const ph = recs[i].payload.slice();
        const pdv = view(ph);
        const oldVal = pdv.getUint32(0, true);
        const newVal = ((oldVal & 0x80000000) >>> 0) | (nc & 0x7fffffff);
        pdv.setUint32(0, newVal >>> 0, true);
        recs[i] = { tag: recs[i].tag, lvl: recs[i].lvl, payload: ph };
        recs[textIdx] = { tag: recs[textIdx].tag, lvl: recs[textIdx].lvl, payload: encodeTokens(newTokens) };
        totalCount += matchNewInfo.length;
        i = j - 1;
      }
      const rawNew = serializeRecords(recs);
      newMap.set(name, hwp.compressed ? hwpCompress(rawNew) : rawNew);
    }
    const streamsNew = hwp.streams.map(s => ({ path: s.path, data: newMap.has(s.path) ? newMap.get(s.path) : s.data }));
    return { bytes: writeCfb(streamsNew), count: totalCount };
  }

  // ---------- App1: 업무인계·인수서 HWP 생성 ----------
  // (아래 템플릿 상수는 생성 스크립트가 채운다)
  const DOCINFO_B64 = 'EACgAQEAAQABAAEAAQABAAEAAAAAAAAAAAAAAAAAEQCABAAAAAACAAAAAgAAAAIAAAACAAAAAgAAAAIAAAACAAAABgAAAAsAAAACAAAAAQAAAAAAAAAQAAAADgAAAAAAAAAAAAAAAAAAABMEsAJhBQBo1QjNbLjLs8DGAgMFBAABAQEBAQkASABDAFIAIABEAG8AdAB1AG0AEwTQAmEFAGjVCM1suBS81dACAwUEAAEBAQEBCgBIAEMAUgAgAEIAYQB0AGEAbgBnABMEsAJhBQBo1QjNbLjLs8DGAgMFBAABAQEBAQkASABDAFIAIABEAG8AdAB1AG0AEwTQAmEFAGjVCM1suBS81dACAwUEAAEBAQEBCgBIAEMAUgAgAEIAYQB0AGEAbgBnABMEsAJhBQBo1QjNbLjLs8DGAgMFBAABAQEBAQkASABDAFIAIABEAG8AdAB1AG0AEwTQAmEFAGjVCM1suBS81dACAwUEAAEBAQEBCgBIAEMAUgAgAEIAYQB0AGEAbgBnABMEsAJhBQBo1QjNbLjLs8DGAgMFBAABAQEBAQkASABDAFIAIABEAG8AdAB1AG0AEwTQAmEFAGjVCM1suBS81dACAwUEAAEBAQEBCgBIAEMAUgAgAEIAYQB0AGEAbgBnABMEsAJhBQBo1QjNbLjLs8DGAgMFBAABAQEBAQkASABDAFIAIABEAG8AdAB1AG0AEwTQAmEFAGjVCM1suBS81dACAwUEAAEBAQEBCgBIAEMAUgAgAEIAYQB0AGEAbgBnABMEsAJhBQBo1QjNbLjLs8DGAgMFBAABAQEBAQkASABDAFIAIABEAG8AdAB1AG0AEwTQAmEFAGjVCM1suBS81dACAwUEAAEBAQEBCgBIAEMAUgAgAEIAYQB0AGEAbgBnABMEsAJhBQBo1QjNbLjLs8DGAgMFBAABAQEBAQkASABDAFIAIABEAG8AdAB1AG0AEwTQAmEFAGjVCM1suBS81dACAwUEAAEBAQEBCgBIAEMAUgAgAEIAYQB0AGEAbgBnABQEgAIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAFARQAwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAAAAAAAQAAAP////8AAAD//////wAAAAAAFASAAgAAAQEAAAAAAQEAAAAAAQEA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';
  const P0_B64 = 'QgCAAREAAIAEAAAAAwAAAwEAAAABAAAAAAAAAEMEIAICAGRjZXMAAAAAAAAAAAIAAgBkbG9jAAAAAAAAAAACAA0ARASAAAAAAAAAAAAARQRAAgAAAAAAAAAA6AMAAOgDAABSAwAAWAIAAAAAAAAYpgAAAAAGAEcEYAJkY2VzAAAAAG4EAAAAAEAfAAABAAAAAAAAAAAAAAAAAAAAAAAAAEkIgAKI6AAA3EgBADghAAA4IQAAJBYAAJwQAACcEAAAnBAAAAAAAAAAAAAASgjAAQAAAAAAAAAAKQABAP////9SAzcCGwEBAQAAAABKCMABAAAAAAAAAAApAAEA+C/gAFIDNwIAAAEBAAAAAEsI4AABAAAAiQWJBYkFiQUBAEsI4AABAAAAiQWJBYkFiQUBAEsI4AABAAAAiQWJBYkFiQUBAEcEAAFkbG9jBBAAAAAAAAAAAAAA';
  const BF_BORDER = 3, BF_LABEL = 4, BF_NAVY = 5, BF_HEAD = 6;
  const CS_TITLE = 5, CS_SUB = 6, CS_LABEL = 7, CS_BODY = 8, CS_SEC = 9, CS_TH = 10;
  const PS_LEFT = 12, PS_CENTER = 13, PS_TITLE = 14, PS_SECTION = 15;

  function makeFileHeader(compressed) {
    const fh = new Uint8Array(256);
    const sig = 'HWP Document File';
    for (let i = 0; i < sig.length; i++) fh[i] = sig.charCodeAt(i);
    const dv = view(fh);
    dv.setUint32(32, 0x05000304, true); // 5.0.3.4
    dv.setUint32(36, compressed ? 1 : 0, true);
    return fh;
  }

  // paragraph record helpers
  function paraHeaderPayload({ last, charCount, ctrlMask, paraShape, style = 0, charShapeCount, lineAlignCount = 0 }) {
    const b = new Uint8Array(24); const dv = view(b);
    dv.setUint32(0, (((last ? 0x80000000 : 0) >>> 0) | (charCount & 0x7fffffff)) >>> 0, true);
    dv.setUint32(4, ctrlMask >>> 0, true);
    dv.setUint16(8, paraShape, true);
    b[10] = style & 255; b[11] = 0;
    dv.setUint16(12, charShapeCount, true);
    dv.setUint16(14, 0, true);
    dv.setUint16(16, lineAlignCount, true);
    dv.setUint32(18, 0, true);
    dv.setUint16(22, 0, true);
    return b;
  }
  function paraCharShapePayload(shapeId) {
    const b = new Uint8Array(8); const dv = view(b);
    dv.setUint32(0, 0, true); dv.setUint32(4, shapeId, true);
    return b;
  }
  function textTokensPayload(text) {
    const chunks = [];
    for (let i = 0; i < text.length; i++) {
      const c = text.charCodeAt(i);
      chunks.push(u16le(c === 13 ? 32 : c));
    }
    chunks.push(u16le(0x0d));
    return { payload: concat(chunks), charCount: text.length + 1 };
  }
  function tableParaTextPayload() {
    // 0x000B + 'tbl ' addition(12) + 0x000B + 0x000D  → 16 bytes + 2 = 18 bytes, charCount 9
    const add = new Uint8Array(12); add[0] = 0x20; add[1] = 0x6c; add[2] = 0x62; add[3] = 0x74;
    return concat([u16le(0x0b), add, u16le(0x0b), u16le(0x0d)]);
  }
  function gsoHeaderPayload({ width, height, instanceId }) {
    const b = new Uint8Array(46); const dv = view(b);
    dv.setUint32(0, 0x74626c20, true); // 'tbl '
    dv.setUint32(4, 0x082a2311, true); // GSO property (proven with Hancom-compatible renderer)
    dv.setUint32(8, 0, true); dv.setUint32(12, 0, true);
    dv.setUint32(16, width, true); dv.setUint32(20, height, true);
    dv.setUint32(24, 0, true); // zOrder
    dv.setUint16(28, 283, true); dv.setUint16(30, 283, true); dv.setUint16(32, 283, true); dv.setUint16(34, 283, true);
    dv.setUint32(36, instanceId >>> 0, true);
    dv.setUint32(40, 0, true); // preventPageDivide
    dv.setUint16(44, 0, true); // explanation length
    return b;
  }
  function tablePayload({ rowCount, colCount, cellCounts, borderFillId = BF_BORDER }) {
    const b = new Uint8Array(18 + rowCount * 2 + 2 + 2); const dv = view(b);
    let p = 0;
    dv.setUint32(p, 6, true); p += 4;
    dv.setUint16(p, rowCount, true); p += 2;
    dv.setUint16(p, colCount, true); p += 2;
    dv.setUint16(p, 0, true); p += 2;
    dv.setUint16(p, 141, true); p += 2; dv.setUint16(p, 141, true); p += 2; dv.setUint16(p, 141, true); p += 2; dv.setUint16(p, 141, true); p += 2;
    for (let i = 0; i < rowCount; i++) { dv.setUint16(p, cellCounts[i], true); p += 2; }
    dv.setUint16(p, borderFillId, true); p += 2;
    dv.setUint16(p, 0, true); p += 2; // zone count
    return b;
  }
  function listHeaderPayload({ col, row, width, height, borderFillId }) {
    const b = new Uint8Array(47); const dv = view(b);
    let p = 0;
    dv.setInt32(p, 1, true); p += 4; // paraCount
    dv.setUint32(p, 0x00010020, true); p += 4; // property: inner margin apply + vertical center
    dv.setUint16(p, col, true); p += 2;
    dv.setUint16(p, row, true); p += 2;
    dv.setUint16(p, 1, true); p += 2; dv.setUint16(p, 1, true); p += 2;
    dv.setUint32(p, width, true); p += 4;
    dv.setUint32(p, height, true); p += 4;
    dv.setUint16(p, 141, true); p += 2; dv.setUint16(p, 141, true); p += 2; dv.setUint16(p, 141, true); p += 2; dv.setUint16(p, 141, true); p += 2;
    dv.setUint16(p, borderFillId, true); p += 2;
    dv.setUint32(p, width, true); p += 4; // textWidth
    b[p] = 0; p += 1; // field flag
    // remaining 8 zero bytes
    return b;
  }

  function visualWidth(str, size) {
    let w = 0;
    for (let i = 0; i < str.length; i++) {
      const c = str.charCodeAt(i);
      if (c === 10) continue;
      if (c < 128) w += (c === 32 ? 0.45 : 0.58) * size;
      else w += 1.0 * size;
    }
    return w;
  }
  function estimateLines(text, width, size, marginL = 141, marginR = 141) {
    const inner = Math.max(1000, width - marginL - marginR);
    const parts = String(text).split('\n');
    let lines = 0;
    for (const seg of parts) {
      const w = visualWidth(seg, size);
      lines += Math.max(1, Math.ceil(w / (inner * 0.82)));
    }
    return Math.max(1, lines);
  }
  function rowHeightFor(cellTexts, widths, sizes, lineUnit = 1200, pad = 400, vm = 282) {
    let maxH = 1200;
    for (let i = 0; i < cellTexts.length; i++) {
      const lines = estimateLines(cellTexts[i], widths[i], sizes[i]);
      const h = lines * lineUnit + vm + pad;
      if (h > maxH) maxH = h;
    }
    return Math.floor(maxH / 2) * 2;
  }

  function buildHandover(data) {
    const d = data || {};
    const bi = d.basicInfo || {}, ds = d.dutyStatus || {};
    const qm = '추후 기재';
    const U = (v) => { if (v == null) return qm; const s = String(v); if (s.trim() === '' || s.trim() === qm) return qm; return s; };
    const Si = (v) => {
      if (!v) return '';
      const p = String(v).split('-');
      if (p.length !== 3) return String(v);
      return parseInt(p[0], 10) + '년 ' + parseInt(p[1], 10) + '월 ' + parseInt(p[2], 10) + '일';
    };
    const records = []; // list of Uint8Array chunks for Section0 (after P0)
    let instanceId = 100001;
    let lastChunkMark = null;

    const emit = (tag, lvl, payload) => records.push(serializeRecord(tag, lvl, payload));

    function emitTextParagraph(text, cs, ps, last) {
      const t = textTokensPayload(text);
      emit(T_PARA_HEADER, 0, paraHeaderPayload({ last, charCount: t.charCount, ctrlMask: 0, paraShape: ps, charShapeCount: 1 }));
      emit(T_PARA_TEXT, 1, t.payload);
      emit(T_PARA_CHAR_SHAPE, 1, paraCharShapePayload(cs));
    }

    function emitTable({ widths, headerRows = [], bodyRows, headerBg = BF_HEAD, labelCols = null, navy = false, fixedHeight = null, last = false, paraLast = false }) {
      // allRows: array of {cells:[{text, cs, ps, bf}], height}
      const allRows = [];
      if (headerRows.length) {
        for (const cells of headerRows) {
          const texts = cells.map(c => c.text);
          allRows.push({ cells: cells.map((c, i) => ({ text: c.text, cs: c.cs ?? CS_TH, ps: c.ps ?? PS_LEFT, bf: c.bf ?? headerBg })), height: fixedHeight ?? 1000 });
        }
      }
      for (const cells of bodyRows) {
        const texts = cells.map(c => c.text);
        const sizes = cells.map(c => c.cs === CS_LABEL || c.cs === CS_SEC || c.cs === CS_TH ? (c.cs === CS_SEC ? 1050 : 900) : 900);
        const h = fixedHeight ?? rowHeightFor(texts, widths, sizes);
        allRows.push({ cells: cells.map((c, i) => ({ text: c.text, cs: c.cs ?? CS_BODY, ps: c.ps ?? PS_LEFT, bf: c.bf ?? BF_BORDER })), height: h });
      }
      const rowCount = allRows.length;
      const colCount = widths.length;
      const totalWidth = widths.reduce((a, b) => a + b, 0);
      const totalHeight = allRows.reduce((a, r) => a + r.height, 0);
      // table paragraph: header + text(extend char) + charshape + GSO + TABLE + cells
      emit(T_PARA_HEADER, 0, paraHeaderPayload({ last, charCount: 9, ctrlMask: 0x800, paraShape: PS_LEFT, charShapeCount: 1 }));
      emit(T_PARA_TEXT, 1, tableParaTextPayload());
      emit(T_PARA_CHAR_SHAPE, 1, paraCharShapePayload(CS_BODY));
      emit(71, 1, gsoHeaderPayload({ width: totalWidth, height: totalHeight, instanceId: instanceId++ }));
      emit(77, 2, tablePayload({ rowCount, colCount, cellCounts: allRows.map(r => r.cells.length), borderFillId: BF_BORDER }));
      for (let ri = 0; ri < rowCount; ri++) {
        const row = allRows[ri];
        for (let ci = 0; ci < row.cells.length; ci++) {
          const cell = row.cells[ci];
          emit(72, 2, listHeaderPayload({ col: ci, row: ri, width: widths[ci], height: row.height, borderFillId: cell.bf }));
          // cell paragraph (single paragraph, lastInList true)
          const t = textTokensPayload(cell.text);
          emit(T_PARA_HEADER, 2, paraHeaderPayload({ last: true, charCount: t.charCount, ctrlMask: 0, paraShape: cell.ps, charShapeCount: 1 }));
          emit(T_PARA_TEXT, 3, t.payload);
          emit(T_PARA_CHAR_SHAPE, 3, paraCharShapePayload(cell.cs));
        }
      }
    }

    // 1) title & subtitle
    emitTextParagraph('업무인계·인수서', CS_TITLE, PS_TITLE, false);
    emitTextParagraph('[별지 제12호서식]', CS_SUB, PS_CENTER, false);

    // 2) info table
    const infoW = [6500, 15500, 6500, 15500];
    emitTable({
      widths: infoW,
      bodyRows: [
        [{ text: '본부', cs: CS_LABEL, bf: BF_LABEL }, { text: U(bi.headquarters) }, { text: '부서', cs: CS_LABEL, bf: BF_LABEL }, { text: U(bi.department) }],
        [{ text: '인계자', cs: CS_LABEL, bf: BF_LABEL }, { text: U(bi.handoverPerson) }, { text: '인수자', cs: CS_LABEL, bf: BF_LABEL }, { text: U(bi.takeoverPerson) }],
        [{ text: '인계일', cs: CS_LABEL, bf: BF_LABEL }, { text: Si(bi.handoverDate) || U(bi.handoverDate) }, { text: '확인자', cs: CS_LABEL, bf: BF_LABEL }, { text: U(bi.verifier) }]
      ],
      fixedHeight: 1300
    });

    // 3) section 1
    emitTable({ widths: [44000], bodyRows: [[{ text: '1. 담당업무 현황', cs: CS_SEC, bf: BF_NAVY, ps: PS_SECTION }]], fixedHeight: 1050 });
    emitTable({
      widths: [7000, 37000],
      bodyRows: [
        [{ text: '가. 주요업무', cs: CS_LABEL, bf: BF_LABEL }, { text: U(ds.mainDuties) }],
        [{ text: '나. 진행중인 업무', cs: CS_LABEL, bf: BF_LABEL }, { text: U(ds.ongoingWork) }],
        [{ text: '다. 예산 및 집행현황', cs: CS_LABEL, bf: BF_LABEL }, { text: U(ds.budgetStatus) }],
        [{ text: '라. 주요 미결사항', cs: CS_LABEL, bf: BF_LABEL }, { text: U(ds.pendingIssues) }]
      ]
    });

    // 4) section 2
    emitTable({ widths: [44000], bodyRows: [[{ text: '2. 관련 문서 및 보관 위치', cs: CS_SEC, bf: BF_NAVY, ps: PS_SECTION }]], fixedHeight: 1050 });
    emitTable({ widths: [44000], bodyRows: [[{ text: U(d.documentsLocation) }]] });

    // 5) section 3
    emitTable({ widths: [44000], bodyRows: [[{ text: '3. 주요 거래처·협력사 연락처', cs: CS_SEC, bf: BF_NAVY, ps: PS_SECTION }]], fixedHeight: 1050 });
    const contactW = [3000, 11000, 7000, 9000, 14000];
    const contacts = Array.isArray(d.contacts) && d.contacts.length ? d.contacts : [{ organization: '', contactPerson: '', phone: '', note: '' }];
    const contactRows = contacts.map((c, i) => [
      { text: String(i + 1), cs: CS_BODY }, { text: U(c.organization) }, { text: U(c.contactPerson) }, { text: U(c.phone) }, { text: U(c.note) }
    ]);
    emitTable({
      widths: contactW,
      headerRows: [[{ text: '번호' }, { text: '거래처·협력사명' }, { text: '담당자' }, { text: '연락처' }, { text: '비고' }]],
      bodyRows: contactRows,
      fixedHeight: null
    });

    // 6) section 4 (last)
    emitTable({ widths: [44000], bodyRows: [[{ text: '4. 인수자 주의사항 및 당부사항', cs: CS_SEC, bf: BF_NAVY, ps: PS_SECTION }]], fixedHeight: 1050 });
    emitTable({ widths: [44000], bodyRows: [[{ text: U(d.cautionNotes) }]], last: true });

    const p0 = b64ToBytes(P0_B64).slice();
    // P0는 이 문서의 첫 문단이므로 lastInList 비트(31)를 지운다 (템플릿은 단일 문단이라 켜져 있음)
    if (p0.length >= 8) { const v = view(p0); v.setUint32(4, v.getUint32(4, true) & 0x7fffffff, true); }
    const sectionRaw = concat([p0, ...records]);
    const docInfoRaw = b64ToBytes(DOCINFO_B64);
    const streams = [
      { path: 'FileHeader', data: makeFileHeader(true) },
      { path: 'DocInfo', data: hwpCompress(docInfoRaw) },
      { path: 'BodyText/Section0', data: hwpCompress(sectionRaw) }
    ];
    return writeCfb(streams);
  }

  // ---------- export ----------
  const api = {
    readCfb, writeCfb, hwpCompress, inflateRawHwp,
    inspect: async (bytes) => {
      const paragraphs = await extractParagraphs(bytes);
      return { paragraphs, text: paragraphs.join('\n') };
    },
    extractParagraphs, extractText, replaceAll,
    buildHandover
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.HwpLite = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
