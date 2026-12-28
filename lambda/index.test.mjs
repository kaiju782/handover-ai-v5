// 실제 변환까지 확인하려면: SAMPLE=/경로/문서.hwpx npm test
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { after, test } from "node:test";

const puts = [];
let s3Status = 200;
const fakeS3 = createServer(async (req, res) => {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  puts.push({ method: req.method, path: decodeURIComponent(req.url.split("?")[0]), type: req.headers["content-type"], body: Buffer.concat(chunks) });
  res.writeHead(s3Status).end();
});
await new Promise((ok) => fakeS3.listen(0, "127.0.0.1", ok));
after(() => { fakeS3.close(); fakeS3.closeAllConnections(); });
Object.assign(process.env, {
  AWS_ENDPOINT_URL_S3: `http://127.0.0.1:${fakeS3.address().port}`, AWS_REGION: "us-east-1",
  AWS_ACCESS_KEY_ID: "test", AWS_SECRET_ACCESS_KEY: "test", BUCKET: "test-bucket", PREFIX: "uploads/"
});
const { handler, pdfName } = await import("./index.mjs");
const post = (name, bytes) => handler({
  requestContext: { http: { method: "POST" } }, queryStringParameters: { name },
  body: bytes.toString("base64"), isBase64Encoded: true
});

test("파일 이름", () => {
  assert.equal(pdfName("보고서.hwpx"), "보고서.pdf");
  assert.equal(pdfName("v1.2 보고서.HWP".normalize("NFD")), "v1.2 보고서.pdf");
  assert.equal(pdfName("../../a/b.hwp"), ".._.._a_b.pdf");
  for (const bad of [undefined, "", ".hwp", "..hwp", "a.pdf", "가".repeat(400) + ".hwp"]) assert.equal(pdfName(bad), null);
});

test("잘못된 요청은 저장하지 않는다", async () => {
  assert.equal((await handler({ requestContext: { http: { method: "GET" } } })).statusCode, 405);
  assert.equal((await post("a.txt", Buffer.from("x"))).statusCode, 400);
  assert.equal((await post("a.hwp", Buffer.alloc(0))).statusCode, 400);
  assert.equal((await post("a.hwp", Buffer.from("한글 파일이 아님"))).statusCode, 422);
  assert.equal(puts.length, 0);
});

test("변환해서 S3에 저장한다", { skip: !process.env.SAMPLE && "SAMPLE 없음" }, async () => {
  const bytes = await readFile(process.env.SAMPLE);
  const res = await post("시험 문서.hwpx", bytes);
  assert.equal(res.statusCode, 200, res.body);
  const { key, size } = JSON.parse(res.body);
  assert.equal(key, "uploads/시험 문서.pdf");
  assert.equal(puts.length, 1);
  assert.equal(puts[0].path, "/test-bucket/uploads/시험 문서.pdf");
  assert.equal(puts[0].type, "application/pdf");
  assert.ok(puts[0].body.includes("%PDF-") && puts[0].body.length >= size);
  s3Status = 403;
  assert.equal((await post("시험 문서.hwpx", bytes)).statusCode, 502);
});
