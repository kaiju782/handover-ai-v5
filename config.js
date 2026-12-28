// 실제 AWS Quick 채팅 임베드 설정
// 아래 EMBED_API_URL의 따옴표 안에 임베드 URL을 발급하는 Lambda 함수 URL을 넣으세요.
// 예: "https://xxxxxxxx.lambda-url.us-east-1.on.aws/"
// 비워 두면 임베드를 시도하지 않고 시연 채팅을 보여 줍니다.
// PDF_API_URL에는 한글 파일을 PDF로 바꾸는 Lambda 함수 URL을 넣으세요(lambda/deploy.sh가 마지막에 출력).
// 비워 두면 한글 파일을 브라우저에서 마크다운(.md)으로 바꿔 올립니다.
// 이 파일은 브라우저에 공개되므로 AWS 액세스 키 같은 비밀 값은 넣지 마세요.
window.EMBED_CONFIG = {
  EMBED_API_URL: "https://pakuowvao6ri7fprid3ew2fysq0ujwmx.lambda-url.us-east-1.on.aws/",
  PDF_API_URL: "https://kg4w2drfobckp5n3blrz4fpnpy0yiakx.lambda-url.us-east-1.on.aws/"
};
