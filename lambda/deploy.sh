#!/usr/bin/env bash
# PDF 변환 Lambda를 만들거나 갱신한다. AWS CloudShell에서 실행한다. 여러 번 실행해도 된다.
set -euo pipefail
cd "$(dirname "$0")"

ACCOUNT_ID="${ACCOUNT_ID:-722936253985}"
BUCKET="${BUCKET:-musa-handover-docs-722936253985}"
PREFIX="${PREFIX-uploads/}"
SITE_ORIGIN="${SITE_ORIGIN:-https://kaiju782.github.io}"
FUNCTION="${FUNCTION:-handover-pdf-converter}"
ROLE="${ROLE:-handover-pdf-converter-role}"
export AWS_REGION="${DEPLOY_REGION:-us-east-1}" AWS_DEFAULT_REGION="${DEPLOY_REGION:-us-east-1}" AWS_PAGER=""

current=$(aws sts get-caller-identity --query Account --output text)
if [ "$current" != "$ACCOUNT_ID" ]; then
  echo "현재 AWS 계정($current)이 대상 계정($ACCOUNT_ID)과 다릅니다." >&2
  exit 1
fi

echo "1/4 배포 파일 만들기"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cp -r index.mjs package.json package-lock.json fonts "$work/"
(cd "$work" && npm ci --omit=dev --ignore-scripts --no-audit --no-fund && zip -qr function.zip index.mjs package.json fonts node_modules)

echo "2/4 실행 역할"
if ! aws iam get-role --role-name "$ROLE" >/dev/null 2>&1; then
  aws iam create-role --role-name "$ROLE" --assume-role-policy-document \
    '{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"Service":"lambda.amazonaws.com"},"Action":"sts:AssumeRole"}]}' >/dev/null
fi
aws iam attach-role-policy --role-name "$ROLE" --policy-arn arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole
aws iam put-role-policy --role-name "$ROLE" --policy-name put-pdf --policy-document \
  "{\"Version\":\"2012-10-17\",\"Statement\":[{\"Effect\":\"Allow\",\"Action\":\"s3:PutObject\",\"Resource\":\"arn:aws:s3:::$BUCKET/$PREFIX*\"}]}"

echo "3/4 함수"
config=(--function-name "$FUNCTION" --runtime nodejs24.x --handler index.handler
  --role "arn:aws:iam::$ACCOUNT_ID:role/$ROLE" --memory-size 2048 --timeout 60
  --environment "Variables={BUCKET=$BUCKET,PREFIX=$PREFIX}")
if aws lambda get-function --function-name "$FUNCTION" >/dev/null 2>&1; then
  aws lambda update-function-configuration "${config[@]}" >/dev/null
  aws lambda wait function-updated-v2 --function-name "$FUNCTION"
  aws lambda update-function-code --function-name "$FUNCTION" --zip-file "fileb://$work/function.zip" >/dev/null
  aws lambda wait function-updated-v2 --function-name "$FUNCTION"
else
  # 방금 만든 역할을 Lambda가 인식하기까지 몇 초 걸릴 수 있어 다시 시도한다.
  for try in 1 2 3 4 5 6; do
    if aws lambda create-function "${config[@]}" --architectures x86_64 --zip-file "fileb://$work/function.zip" >/dev/null; then break; fi
    if [ "$try" = 6 ]; then echo "함수를 만들지 못했습니다." >&2; exit 1; fi
    echo "  10초 뒤 다시 시도합니다($try/5)."
    sleep 10
  done
  aws lambda wait function-active-v2 --function-name "$FUNCTION"
fi

echo "4/4 함수 URL"
url=(--function-name "$FUNCTION" --auth-type NONE
  --cors "{\"AllowOrigins\":[\"$SITE_ORIGIN\"],\"AllowMethods\":[\"POST\"],\"AllowHeaders\":[\"content-type\"],\"MaxAge\":3600}")
if aws lambda get-function-url-config --function-name "$FUNCTION" >/dev/null 2>&1; then
  aws lambda update-function-url-config "${url[@]}" >/dev/null
else
  aws lambda create-function-url-config "${url[@]}" >/dev/null
fi
# 2025년 10월부터 공개 함수 URL에는 권한 두 개가 모두 필요하다. 이미 있으면 그대로 둔다.
policy=$(aws lambda get-policy --function-name "$FUNCTION" --query Policy --output text 2>/dev/null || true)
if [[ "$policy" != *'"public-url"'* ]]; then
  aws lambda add-permission --function-name "$FUNCTION" --statement-id public-url \
    --action lambda:InvokeFunctionUrl --principal '*' --function-url-auth-type NONE >/dev/null
fi
if [[ "$policy" != *'"public-invoke"'* ]]; then
  aws lambda add-permission --function-name "$FUNCTION" --statement-id public-invoke \
    --action lambda:InvokeFunction --principal '*' --invoked-via-function-url >/dev/null
fi

echo
echo "완료. 아래 주소를 config.js의 PDF_API_URL에 넣으세요."
aws lambda get-function-url-config --function-name "$FUNCTION" --query FunctionUrl --output text
