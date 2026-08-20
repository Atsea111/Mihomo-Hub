# Mihomo Hub V1 架构与需求基线

## 产品边界

V1 是单管理员自用的 Mihomo YAML 配置生成与链接管理服务，首先运行在 Cloudflare Workers。它管理的是“配置链接请求量和响应字节数”，无法也不会统计代理节点转发的真实流量。

现有 `calsh` 仓库及其中仍被订阅地址引用的 `shadowrocket.conf`、`Clash-All.ini`、`README.md` 等文件不属于本项目，保持原路径和内容不变。

## 页面与公开路由

| 路由 | 用途 | 访问控制 |
| --- | --- | --- |
| `/` | 302 跳转至伪装页 | 公开 |
| `/config` | 登录页 | 公开 |
| `/config/links` | 配置链接列表与创建/编辑窗口 | 登录会话 |
| `/config/analytics` | 配置下载统计 | 登录会话 |
| `/config/settings` | 伪装地址和站点设置 | 登录会话 |
| `/m/{slug}` | 返回生成后的 YAML | 可选 `?token=...`，并检查启用状态和到期时间 |

管理表单固定为八组：配置文件名、备注、模板、一个或多个机场订阅、六位短码、可选 Token、永不过期/有效天数、个人规则。

`shared/reserved-paths.ts` 是当前 `/m/{slug}` 和未来根目录短链接的统一保留清单。系统路由与明显弱短码在前端随机生成、手动输入提示、服务端写入校验和公开读取四处共用同一判断，不能只依赖页面校验。

## 请求与数据流

1. 浏览器用 Worker Secret `ADMIN_PASSWORD` 登录。
2. Worker 返回 7 天有效的 HttpOnly、SameSite=Strict 签名 Cookie。
3. 创建或编辑配置时，Worker 校验输入，读取构建时发现的模板，并生成完整 YAML 快照。
4. 订阅 URL、可回显 Token 和 YAML 快照使用 `APP_SECRET` 派生的 AES-GCM 密钥加密后写入 D1；Token 另存 HMAC 摘要用于公开链接验证。
5. `/m/{slug}` 只读取已生成的加密快照，不在每次访问时重新拼接模板。模板升级不会无提示改变既有配置。
6. 每次公开链接请求按 UTC 日期累计成功数、响应字节、Token 失败数和过期请求数。

`APP_SECRET` 同时影响数据解密和签名验证。生产环境创建数据后必须备份并保持不变；遗失后，已有密文无法恢复。

## 模板扩展接口

模板放在 `templates/mihomo/*.yaml`，构建时自动发现。兼容模板必须包含 provider、provider-groups、custom-rules 三组开始/结束标记。前端模板下拉框会显示所有文件，并禁用缺少标记的模板。

每个配置保存 `template_id`、模板 SHA-256 和渲染快照。后续增加 DNS、IPv6、TUN、嗅探和策略高级选项时，应扩展模板变量/生成器输入，不要在前端直接修改 YAML 文本。

## 数据模型与多用户预留

- `users`：当前只预置 `local-admin`，保留角色字段。
- `profiles`：每条配置都有 `owner_id`，短码、模板、Token、到期、状态和加密 YAML 快照在这里维护。
- `subscriptions`：按配置和顺序保存机场名称与加密 URL。
- `custom_rules`：按配置和顺序保存个人规则。
- `daily_stats`：配置链接的每日聚合统计。
- `site_settings`：按所有者保存站点设置。
- `login_attempts`：按 HMAC 化后的来源地址执行登录限速，不保存原始 IP。

所有管理查询都从会话取得 `owner_id`，因此以后增加正式用户登录时可以继续使用同一数据隔离模型。

## 平台适配边界

生成器、输入契约和前端 API 不依赖 D1。持久化通过 `ProfileRepository` 接口进入当前的 `D1ProfileRepository`。后续适配 Vercel 时建议：

1. 增加 Postgres/Neon Repository；
2. 在 Vercel 路由层复用同一验证、生成和加密代码；
3. 不改变前端 API JSON 契约；
4. 通过迁移脚本转换 D1 数据，而不是让两套数据库同时作为写入主库。

## 安全基线

- 管理密码与应用密钥只放 Worker Secrets，本地仅放被 Git 忽略的 `.dev.vars`。
- D1 `database_id` 是部署期绑定标识，不能由 Worker 运行时 Secret 建立绑定；Cloudflare Builds 从 `D1_DATABASE_ID` Build Secret 注入被忽略的临时部署配置。
- 登录失败按来源限速；管理写操作校验同源请求。
- 公开链接 Token 使用 HMAC 验证；无 Token、错误 Token和停用链接统一返回 404，减少信息泄露。
- 过期链接在 Token 验证通过后返回 410。
- YAML 响应使用 `Cache-Control: no-store, private` 和 `X-Robots-Tag: noindex, nofollow`。
- Worker 部署 dry-run 已检查，本地 `.dev.vars` 不进入上传 bundle 或静态资源。
