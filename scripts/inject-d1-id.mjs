#!/usr/bin/env node

import { readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'

const databaseId = process.env.D1_DATABASE_ID?.trim()

if (!databaseId) {
  console.error('缺少 D1_DATABASE_ID。请在 Cloudflare Settings → Build → Build Variables and Secrets 中添加它。')
  process.exit(1)
}

if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/iu.test(databaseId)) {
  console.error('D1_DATABASE_ID 格式不正确，应为 Cloudflare D1 返回的 UUID。')
  process.exit(1)
}

const redirectFile = resolve('.wrangler/deploy/config.json')
const redirect = JSON.parse(await readFile(redirectFile, 'utf8'))
const deployConfigFile = resolve(dirname(redirectFile), redirect.configPath)
const deployConfig = JSON.parse(await readFile(deployConfigFile, 'utf8'))
const database = deployConfig.d1_databases?.find((entry) => entry.binding === 'DB')

if (!database) {
  console.error('生成的 Wrangler 配置中没有找到 DB 绑定。')
  process.exit(1)
}

database.database_id = databaseId
await writeFile(deployConfigFile, `${JSON.stringify(deployConfig)}\n`, { mode: 0o600 })
console.log('已把 Cloudflare Build 变量中的 D1 数据库 ID 写入临时部署配置。')
