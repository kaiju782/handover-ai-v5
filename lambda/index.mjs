// 한글 파일(hwp, hwpx)을 받아 PDF로 바꾼 뒤 S3에 올리는 Lambda 함수.
// 요청: POST <함수 URL>?name=<URL 인코딩한 파일 이름>, 본문은 파일 그대로
// 응답: 200 {"key", "size"} 또는 4xx/5xx {"error"}
// CORS 헤더는 함수 URL 설정에서 붙이므로 여기서는 넣지 않는다(중복되면 브라우저가 거부한다).
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3"; // Lambda Node.js 런타임에 들어 있다.

const run = promisify(execFile);
const s3 = new S3Client({});
const BUCKET = process.env.BUCKET || "musa-handover-docs-722936253985";
const PREFIX = process.env.PREFIX ?? "uploads/";
const CONVERT_TIMEOUT = Number(process.env.CONVERT_TIMEOUT_MS) || 50000; // Lambda 제한 시간(60초)보다 짧아야 오류를 답할 수 있다.
const CLI = fileURLToPath(new URL("./cli.js", import.meta.resolve("hwpx2f")));
const FONT = fileURLToPath(new URL("./fonts/NanumGothic-Regular.ttf", import.meta.url)); // Lambda에는 한글 폰트가 없다.

const reply = (statusCode, body) => ({
  statusCode,
  headers: { "Content-Type": "application/json; charset=utf-8" },
  body: JSON.stringify(body)
});

// 경로 구분자와 제어 문자를 없애 PREFIX 밖에 쓰지 못하게 한다. 한글 파일 이름이 아니면 null.
export function pdfName(name) {
  const clean = String(name ?? "").normalize("NFC").replace(/[\\/]/g, "_").replace(/\p{Cc}/gu, "").trim();
  const match = /^(.*[^.\s].*)\.hwpx?$/i.exec(clean);
  return match && Buffer.byteLength(clean) <= 900 ? `${match[1]}.pdf` : null; // S3 키는 1024바이트까지다.
}

// 파일마다 새 프로세스에서 변환한다. 손상된 파일로 변환기가 멈추거나 죽어도 다음 요청에 영향이 없다.
async function toPdf(bytes) {
  const dir = await mkdtemp(join(tmpdir(), "pdf-"));
  try {
    const input = join(dir, "input.hwp"), output = join(dir, "output.pdf"); // 형식은 확장자가 아니라 내용으로 판별된다.
    await writeFile(input, bytes);
    await run(process.execPath, [CLI, input, "pdf", "-o", output], {
      timeout: CONVERT_TIMEOUT,
      killSignal: "SIGKILL",
      env: { ...process.env, HWPX2F_FONT: FONT }
    });
    return await readFile(output);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export async function handler(event) {
  if (event.requestContext?.http?.method !== "POST") return reply(405, { error: "POST로 요청해 주세요" });
  const name = pdfName(event.queryStringParameters?.name);
  if (!name) return reply(400, { error: "hwp 또는 hwpx 파일 이름이 필요해요" });
  const bytes = Buffer.from(event.body ?? "", event.isBase64Encoded ? "base64" : "utf8");
  if (!bytes.length) return reply(400, { error: "파일 내용이 비어 있어요" });

  let pdf;
  try {
    pdf = await toPdf(bytes);
  } catch (err) {
    console.error("PDF 변환 실패", err);
    return err.killed ? reply(504, { error: "PDF 변환 시간 초과" }) : reply(422, { error: "PDF로 바꾸지 못한 파일(손상, 암호, 미지원 형식)" });
  }

  const key = PREFIX + name;
  try {
    await s3.send(new PutObjectCommand({ Bucket: BUCKET, Key: key, Body: pdf, ContentType: "application/pdf" }));
  } catch (err) {
    console.error("S3 저장 실패", err);
    return reply(502, { error: "변환한 PDF를 저장하지 못함" });
  }
  return reply(200, { key, size: pdf.length });
}
