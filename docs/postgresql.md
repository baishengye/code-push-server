# PostgreSQL + Redis 部署

适用于 mysql-2-pgsql 分支的全新数据库和已有的 PostgreSQL 0.5.0 版表结构。保留原 MySQL 脚本供历史版本参考，不能直接导入 PostgreSQL。原 docker-compose.yml 使用上游 MySQL 镜像，请显式指定本分支的 Compose 文件。

## 连接已有服务

提前创建独立的 codepush 数据库，确保应用账号可在目标 schema 建表和建索引。Redis 使用独立实例或逻辑库。将以下变量写入本机权限受限的 .env.pg，替换示例地址和空值。容器内的 127.0.0.1 指向容器自身。

```dotenv
RDS_HOST=postgres.internal
RDS_PORT=5432
RDS_DATABASE=codepush
RDS_USERNAME=codepush
RDS_PASSWORD=
REDIS_HOST=redis.internal
REDIS_PORT=6379
REDIS_PASSWORD=
REDIS_DB=0
ROLLOUT_CLIENT_UNIQUE_ID_CACHE=true
FULL_PACKAGE_DEPLOYMENT_KEYS=
TOKEN_SECRET=
DOWNLOAD_URL=https://updates.example.com/download
```

TOKEN_SECRET 使用随机长密钥。默认只监听宿主机 127.0.0.1:3000，通过反向代理提供访问。DOWNLOAD_URL 必须能被客户端访问，差分包生成使用容器内的 INTERNAL_DOWNLOAD_URL。首次启动在 Bash 中执行以下命令。

```bash
compose_pg() { docker compose -p codepush-pg --env-file .env.pg -f compose.pg.yml "$@"; }
compose_pg build server
read -rs -p 'Initial admin password: ' ADMIN_PASSWORD
export ADMIN_PASSWORD
compose_pg run --rm -e ADMIN_PASSWORD server node bin/db.js init
unset ADMIN_PASSWORD
compose_pg up -d server
compose_pg logs server
```

本分支首次初始化的默认账号为 `admin`。未设置 `ADMIN_PASSWORD` 时使用测试密码 `123456`。建议在非隔离环境显式设置强密码。可在初始化时传入 `-e ADMIN_EMAIL=...`。新库执行 `init` 会直接建立 0.5.1 版表结构。同版本重复执行保留已有账号和数据。

## 从 0.5.0 升级到 0.5.1

先备份 PostgreSQL 和 storage 卷，并确认部署文件在持久卷中。迁移会扫描部署日志并建索引，请预留维护时间。沿用原 Compose 项目名和环境变量，停止所有旧版 Server 实例，保留数据库与 Redis。以下命令使用上面的 `compose_pg` 函数。

```bash
compose_pg build server
compose_pg stop server
compose_pg run --rm --no-deps server node bin/db.js upgrade
compose_pg up -d --no-deps server
compose_pg logs server
```

确认升级输出 `PostgreSQL schema ready: 0.5.1` 后再启动新版。升级在一个事务中执行，失败会回滚，重复执行不会重复计数。升级成功后若需退回旧版 Server，请配套恢复升级前的数据库备份。

### 统计口径

- `active` 统计最近一次确认成功使用该 OTA 包的设备，无法判断实时在线状态或已卸载的设备。每个应用内，同一个 `client_unique_id` 最多归属一个发布号，跨部署切换也会转移计数。不同应用独立统计。
- 成功启动才转移计数。下载、启动失败和失败重试不会扣减上一可用版本。SDK 上报启动内置包后清除该设备的 OTA 归属。没有设备标识的上报只统计安装和失败尝试。
- 两个上报接口兼容下划线和驼峰字段。上一次发布号和部署 Key 仅用于追溯。按应用和设备串行处理，日志与计数在同一事务提交。请保留 `log_report_deploy` 中每台设备最近的有效状态记录。
- [迁移脚本](../sql/postgres-0.5.1.sql) 根据历史日志重建 `active`，保留 `installed`、`failed`、`downloaded`。历史上缺失的设备标识和未上报的状态无法补算。可用 `code-push deployment history <应用名> <部署名> --format json` 核对每个发布号的 `metrics.active` 和部署的 `metrics.totalActive`。

## Harmony 图片资源

将 Harmony 的 Staging 和 Production 部署 key 用英文逗号分隔写入 FULL_PACKAGE_DEPLOYMENT_KEYS，重建并重新创建 server 容器。这些部署跳过更新检查缓存和差分包选择，仍保留 Redis 灰度缓存。当前 Harmony CodePush SDK 解压到新目录后直接替换 Bundles，差分包不含未变化的图片，会导致图标丢失。完整 OTA 包必须将 Metro 输出的 assets 目录内容放在 bundle.harmony.js 同级。修改配置后需发布新内容或回滚到含完整资源的版本，已安装的同哈希版本不会自动重下。

## 灰度验证

Compose 默认启用 Redis 灰度缓存。同一包、同一灰度百分比、同一 client_unique_id 的首次判断会缓存 7 天。改变比例会重新抽取，无法保证扩量后原设备仍命中。单机可先在 Staging 发布 1% 并重复检查，再提高到 99% 重试，最后调至 100% 验证安装。1% 和 99% 都是概率，未命中和已是最新在客户端都显示无可用更新。通过服务端核对实际发布版本，不能用一台设备推算总体比例。

## 本地 Docker 验证

在单独的 Bash 会话中操作，默认只绑定本机。若用手机验证，将 DOWNLOAD_URL 改为手机能访问的局域网地址并设置 BIND_ADDRESS 为相应网卡 IP。

```bash
export RDS_HOST=postgres REDIS_HOST=redis HTTP_PORT=13000
export RDS_PASSWORD="$(openssl rand -hex 24)" TOKEN_SECRET="$(openssl rand -hex 32)"
export DOWNLOAD_URL=http://127.0.0.1:13000/download
compose_local() { docker compose -p codepush-local -f compose.pg.yml -f compose.local.yml "$@"; }
compose_local up -d --wait postgres redis
compose_local build server
compose_local run --rm server node bin/db.js init
compose_local up -d server
```

如需同时支持局域网和本机 USB 转发，指定网卡的 `BIND_ADDRESS`、`HTTP_PORT=13000` 和局域网 `DOWNLOAD_URL`，在 Compose 命令中追加 `-f compose.lan.yml`。同一容器会监听两个主机地址。仅从 `127.0.0.1:13000` 检查更新的 SDK 会收到回环下载链接。

请保存首次生成的 RDS_PASSWORD 和 TOKEN_SECRET 以便重启。使用 compose_local down 停止，保留数据卷。只运行本地数据库时只需 up postgres redis。宿主机可运行以下集成测试，每次创建独立的测试数据库，需要 CREATEDB 权限。只使用测试 Redis，不清空其他库。

```bash
npm ci
npm run build
NODE_ENV=test ALLOW_REGISTRATION=true RDS_HOST=127.0.0.1 RDS_PORT=15432 \
  RDS_DATABASE=codepush_test_$(date +%s) REDIS_HOST=127.0.0.1 REDIS_PORT=16379 REDIS_DB=15 npm test
```
