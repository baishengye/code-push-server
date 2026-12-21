# CodePush 服务端

[English](./README.md) · [PostgreSQL 部署和升级](./docs/postgresql.md) · [CLI 项目](https://github.com/shm-open/code-push-cli)

本分支 `mysql-2-pgsql` 用 PostgreSQL 保存账号、应用和发布记录，用 Redis 缓存灰度结果，也可启用更新检查缓存。Web 控制台、CLI 和手机 SDK 共用一个服务地址。**每个平台单独建应用。登录一次即可管理所有已授权的应用。**

- 已有服务的同事可直接看[登录与授权](#登录与授权)和[发布与回滚](#发布与回滚)。
- 首次在本机部署请看[本机快速启动](#本机快速启动)。已有 PostgreSQL 和 Redis 的服务器按[外部数据库配置](./docs/postgresql.md)部署，无需再启动本地数据库。

## 登录与授权

用浏览器打开服务根地址。下文的 Docker 示例使用 [本机控制台](http://127.0.0.1:13000/)，同事和手机应使用服务器的局域网地址或域名。

1. 全新数据库的默认账号为 `admin`，密码为 `123456`。仅在隔离测试环境使用默认密码。向团队开放前，在「个人设置 → 修改密码」设置强密码，并为正式环境配置 HTTPS。
2. 默认关闭自助注册。管理员在「账号管理 → 新建账号」填写同事邮箱和初始密码。普通账号可以创建自己的应用。
3. 应用所有者在每个需要授权的应用下，通过「应用成员 → 添加协作者」添加已注册邮箱。协作者可发布、推广、调整灰度和回滚。只有所有者能管理部署环境和成员。
4. 通过网页发布无需 CLI 令牌。Web 登录有效期为两小时。修改密码后需重新登录，已有 CLI 令牌仍有效，可在「个人设置 → CLI 访问令牌」单独撤销。

## 三端共用一个服务

全新数据库没有预置应用。进入「应用管理 → 新建应用」，分别选择实际平台。下表使用 OpenOA 的应用名，已有应用可直接沿用。

| 平台 | 应用示例 | Web 上传的 ZIP 根目录入口 | 目标原生版本取值 |
| --- | --- | --- | --- |
| Android | `DeviceAndroid` | `index.android.bundle` | APK 的 `versionName` |
| Harmony | `DeviceHarmony` | `bundle.harmony.js` | HAP 的 `versionName` |
| iOS | `DeviceIOS` | `main.jsbundle` | IPA 的 `CFBundleShortVersionString` |

每个应用自动创建 `Staging` 和 `Production`。三端共六个独立的 **Deployment Key**，在「部署管理 → 部署密钥」查看。给原生 SDK 配置相同的服务根地址和各自平台、环境对应的 Key。不同部署分别维护发布号、灰度、历史和统计。删除并重建应用或部署会改变 Key，已安装的客户端将无法通过旧 Key 获取更新。

**Access Key** 是个人管理凭证，仅用于 CLI 或发布系统。在「个人设置 → CLI 访问令牌 → 生成令牌」创建后立即保存，关闭弹窗后无法再次查看。请勿将它写入应用、代码仓库或日志。

早期通过 CLI 登记为 Android 的 `DeviceHarmony` 可以保留原有密钥和发布记录。若应用名含 `Harmony` 或 `OHOS`，控制台会预选 Harmony，上传时核对「目标平台」。

## 发布与回滚

### 准备更新包

热更新包含 JS 和依赖的静态资源。变更原生模块、权限或 SDK 时，重新构建并分发原生安装包。开发人员可离线打包，把 ZIP、目标平台、目标原生版本和 JS 版本交给发布人员，无需获取服务器账号。

在 OpenOA 中，先更新 `apps/oa/src/screens/demo/jsVersion.ts` 的 `JS_VERSION`，再用 Node.js 22.11+ 在 **OpenOA 工作区根目录** 按目标平台选一条命令。将 `1.1.0` 换成测试设备上的原生版本。`--dry-run` 只在 `apps/.codepush-files/` 生成目录和 ZIP。

```bash
pnpm oa:code-push:android-staging 1.1.0 --dry-run
pnpm oa:code-push:harmony-staging 1.1.0 --dry-run
pnpm oa:code-push:ios-staging 1.1.0 --dry-run
```

其他 React Native 项目可自行打包，压缩目录内的文件，避免在 ZIP 根目录多套一层文件夹。用 `unzip -l update.zip` 检查入口和图片。Android 的 `drawable-*` 目录与入口同级。

**Harmony 图片资源**

将 Metro 输出的图片目录放到 `bundle.harmony.js` 同级。若 SDK 解压后整体替换旧目录，差分包会缺少未变更的导航、编辑器等图标。将 Harmony 两个部署的 Key 用英文逗号分隔，写入服务端 `.env.pg` 的 `FULL_PACKAGE_DEPLOYMENT_KEYS`，再用原 Compose 配置重新创建服务容器（本机示例为 `compose_local up -d --no-deps server`，局域网使用 `compose_lan`）。这些部署在检查更新时获取完整包，灰度仍然有效。已装同哈希包的设备需发布新内容或回滚到资源完整的版本才能重新下载。

### 在 Web 控制台操作

1. 选择应用和 `Staging`，打开「版本发布 → 发布更新」，上传 ZIP。填写目标原生版本、发布说明和比例。首次验收建议使用精确原生版本和 100% 的发布比例，在说明中记录可在页面上核对的 JS 版本。
2. 在设备上检查并同步更新。OpenOA 采用下次启动安装，需彻底退出后冷启动。对照「发布历史」中的发布号、包哈希以及设备上的 JS 版本。
3. 测试灰度时，修改 JS 版本并重新打包，以 1%–99% 发布。在「调整灰度」将同一发布扩大至 100%。默认按包、比例和设备标识缓存 7 天，改变比例会重新抽取。一台设备能验证更新流程，无法测出整体命中率。
4. 验证通过后，选择「推广至其他环境」，核对 `Production`、原生版本及发布比例再确认。推广复用已有包，目标部署独立编号。
5. 如需回滚，在「发布历史」选择与当前发布**目标原生版本相同、哈希不同且未停用**的版本，点击「回滚」。服务端将旧包内容发布为新编号，沿用目标包的灰度比例和强制更新设置。核对比例后让设备再次同步并冷启动。

例如 `v1` 运行 JS `2.1.0`，`v2` 运行 JS `2.1.1`。从 `v2` 回滚到 `v1` 后，若中间没有其他发布，设备同步后显示 **`v3` 和 JS `2.1.0`**。原生版本保持不变。

### 恢复安装包内置版本

即使只有首个热更新包，也可以让设备回到当前安装包自带的 JS。应用所有者或协作者在当前发布卡片或指定原生版本范围的最新发布详情中选择「恢复内置版本」，核对应用、部署环境及版本范围后，输入当前发布号。Production 需额外勾选确认。

也可使用带访问令牌的管理接口。以下示例假设当前发布号为 `v3`，其目标原生版本为 `1.1.0`。版本范围必须与发布记录完全一致。

```http
POST /apps/DeviceAndroid/deployments/Staging/restore-binary
Authorization: Bearer <access-token>
Content-Type: application/json

{"label":"v3","appVersion":"1.1.0"}
```

- 服务端检查当前发布号，拒绝过期或重复的请求。成功时新增一条 `RestoreBinary` 记录，例如 `v4`。没有 ZIP，不能调整灰度、推广或作为历史回滚目标。无需迁移数据库。
- 指令对该部署和原生版本范围内的**全部匹配设备**生效，包括运行更早热更新的设备。恢复期间，该范围停止提供旧包，并拒绝重新发布刚撤回的相同内容。发布修正后的包可继续升级。
- 对有 OTA 的客户端，`update_check` 返回 `should_run_binary_version=true` 和 `is_available=false`。**当前运行的客户端 JS 必须支持此指令**，例如集成新版 `@itc/hotfix`。旧 SDK 只会看到无更新，已安装的 OTA 仍会保留。
- 设备同步后清理已安装和待生效的 OTA，重启后运行内置 JS。收到内置版本的启动上报后，旧包的活跃数才会减少。未联网或尚未同步的设备不会立即恢复。

### 使用 CLI

使用配套的 [`@shm-open/code-push-cli`](https://github.com/shm-open/code-push-cli) 2.6.5。将 `SERVER` 换为实际服务根地址。按终端提示在浏览器登录并把 Access Key 交给 CLI。已有会话可跳过 `login`，切换平台只需更换 `APP`。

```bash
npm install --prefix "$HOME/.local/openoa-cli" @shm-open/code-push-cli@2.6.5
export PATH="$HOME/.local/openoa-cli/node_modules/.bin:$PATH"
code-push --version
SERVER=http://127.0.0.1:13000
APP=DeviceAndroid
code-push login "$SERVER"
code-push app ls
code-push deployment ls "$APP"
code-push deployment history "$APP" Staging --format json
```

以下示例向 Android 的 `Staging` 发布 10% 灰度包。`OTA_DIR` 指向包含入口和资源的**解压目录**。OpenOA 可直接使用打包输出的「本地归档」路径，去掉末尾的 `.zip`。

CLI 2.6.5 会自行压缩并保留顶层目录名。Harmony 应用可直接发布含 `bundle.harmony.js` 和同级资源的目录。服务端和当前 Harmony SDK 要求根目录或一层子目录中只有一个非空入口，另支持入口名 `index.harmony.bundle`。通过 Web 上传时仍须将 `bundle.harmony.js` 放在 ZIP 根目录。

```bash
APP=DeviceAndroid
BINARY=1.1.0
OTA_DIR=./android-ota
test -s "$OTA_DIR/index.android.bundle" &&
  code-push release "$APP" "$OTA_DIR" "$BINARY" -d Staging --description "JS 2.1.1" -r 10
code-push deployment history "$APP" Staging --format json
```

先从历史记录确认发布号。以下是两个独立操作，按需执行并替换示例编号。`-r` 在 `patch` 中表示百分比，在 `rollback` 中表示目标发布号。

```bash
# 将 v2 扩至全量
code-push patch "$APP" Staging -l v2 -r 100
```

```bash
# 仅在决定回滚时执行，检查目标无误后输入 y 确认
code-push rollback "$APP" Staging -r v1
```

## 本机快速启动

在本仓库根目录使用 Bash、OpenSSL 和 Docker Compose v2 或更高版本。显式指定 [compose.pg.yml](./compose.pg.yml) 和 [compose.local.yml](./compose.local.yml)。仓库中旧的 `docker-compose.yml` 面向 MySQL。

**仅在新环境生成一次配置。** 以下命令会拒绝覆盖已有 `.env.pg`。已有部署请沿用原配置、Compose 项目名和数据卷。先确认本机端口 13000、15432 和 16379 空闲。

```bash
(
  umask 077
  set -eC
  db_password=$(openssl rand -hex 24)
  token_secret=$(openssl rand -hex 32)
  cat > .env.pg <<EOF
RDS_HOST=postgres
RDS_DATABASE=codepush
RDS_USERNAME=codepush
RDS_PASSWORD=$db_password
REDIS_HOST=redis
TOKEN_SECRET=$token_secret
HTTP_PORT=13000
BIND_ADDRESS=127.0.0.1
DOWNLOAD_URL=http://127.0.0.1:13000/download
FULL_PACKAGE_DEPLOYMENT_KEYS=
EOF
)
```

如果需要自定义初始密码，请先看下方的 `ADMIN_PASSWORD` 用法，再执行初始化。

```bash
compose_local() {
  docker compose -p codepush-local --env-file .env.pg \
    -f compose.pg.yml -f compose.local.yml "$@"
}

compose_local up -d --wait postgres redis
compose_local build server
compose_local run --rm --no-deps server node bin/db.js init
compose_local up -d server
compose_local ps
```

初始化成功会打印 `PostgreSQL schema ready: 0.5.1`。启动后访问 [Web 控制台](http://127.0.0.1:13000/)。用 `compose_local logs --tail=100 server` 排查启动问题。重新打开终端时先重新定义函数。后续启动用 `compose_local up -d`。

如需指定初始密码，请在首次初始化时用下面几行**替换**上面的 `init` 命令。已有账号的密码会保留，重复初始化或重启容器都不会重设密码。

```bash
read -rs -p 'Initial admin password: ' ADMIN_PASSWORD
export ADMIN_PASSWORD
compose_local run --rm --no-deps -e ADMIN_PASSWORD server node bin/db.js init
unset ADMIN_PASSWORD
```

### 局域网与 USB 共用同一实例

将 `.env.pg` 中下面三项改为服务器实际网卡地址和端口，示例使用 `192.168.0.3`。手机和 CLI 连接根地址，`DOWNLOAD_URL` 需包含 `/download`，且手机能直接访问。

```dotenv
BIND_ADDRESS=192.168.0.3
HTTP_PORT=13000
DOWNLOAD_URL=http://192.168.0.3:13000/download
```

本机数据库保持运行。追加 [compose.lan.yml](./compose.lan.yml) 后，同一个容器同时监听局域网和本机回环地址。后续管理此实例使用相同的 `compose_lan` 函数及项目名。

```bash
compose_lan() {
  docker compose -p codepush-local --env-file .env.pg \
    -f compose.pg.yml -f compose.local.yml -f compose.lan.yml "$@"
}
compose_lan up -d --no-deps server
```

已配置局域网地址的设备可直接访问。仅当测试包使用 `127.0.0.1:13000` 时，Android 执行 `adb reverse tcp:13000 tcp:13000`，Harmony 执行 `hdc rport tcp:13000 tcp:13000`。服务端会给这些回环请求返回对应的下载地址。

## 运维与排查

| 现象 | 检查项 |
| --- | --- |
| 账号看不到应用 | 确认服务器地址、登录邮箱及该应用的协作者授权。 |
| 检查不到更新 | 依次核对 Deployment Key、原生版本、停用状态、当前包哈希及灰度。[版本匹配规则](./src/core/utils/common.ts)支持 `1.2.3`、`1.2.*`、`>=1.2.3 <1.2.7` 等。 |
| 能检查但下载失败 | 从设备核对 `DOWNLOAD_URL`、端口和网络。容器内的 `INTERNAL_DOWNLOAD_URL` 供服务端生成差分包使用。 |
| 安装成功数与活跃设备数不同 | 安装成功为 `installed - failed`。`active` 按应用只统计每台设备最近一次成功使用的热更新包，设备升级后计数转移。它不表示实时在线人数。 |

默认使用 `storage` 卷保存更新包。备份时同时保留 PostgreSQL、该卷和受保护的 `.env.pg`。使用七牛、S3、阿里云 OSS 或腾讯云 COS 时，需向容器额外传入[存储配置](./src/core/config.ts)。从 PostgreSQL 0.5.0 升级请先备份并停旧服务，再按[迁移说明](./docs/postgresql.md)执行 `upgrade`。该命令只升级 PostgreSQL 表结构。原 MySQL 数据需要单独迁移。

本项目基于 [shm-open/code-push-server](https://github.com/shm-open/code-push-server) 和 [lisong/code-push-server](https://github.com/lisong/code-push-server)，采用 [MIT 许可证](./LICENSE)。
