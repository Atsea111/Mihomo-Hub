#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

if [[ ! -f ~/.nvm/nvm.sh ]]; then
  echo "未找到 ~/.nvm/nvm.sh，请先把宿主机的 nvm 目录持久化到容器。" >&2
  exit 1
fi

source ~/.nvm/nvm.sh
nvm use

if [[ ! -f .dev.vars ]]; then
  echo "缺少 .dev.vars，请先复制 .dev.vars.example 并填写本地密码和 APP_SECRET。" >&2
  exit 1
fi

npm install
npm run db:migrate:local
exec npm run dev
