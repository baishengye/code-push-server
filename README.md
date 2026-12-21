# CodePush Server

[中文文档](./README.cn.md) · [PostgreSQL deployment and upgrades (Chinese)](./docs/postgresql.md) · [CLI project](https://github.com/shm-open/code-push-cli)

The `mysql-2-pgsql` branch stores accounts, apps and release history in PostgreSQL. Redis caches rollout decisions and can also cache update checks. The web console, CLI and mobile SDKs share one server URL. **Create one app per platform. One login covers every app your account can access.**

- Joining an existing server? Start with [accounts and access](#accounts-and-access) and [releasing updates](#releasing-updates).
- For a new installation, use the [local quick start](#local-quick-start). To connect existing PostgreSQL and Redis services, follow the [external database instructions](./docs/postgresql.md).

## Accounts and access

Open the server root URL in a browser. The Docker example uses the [local console](http://127.0.0.1:13000/). Use the server's LAN address or domain name from other computers and phones.

1. A new database defaults to `admin` with password `123456`. Keep these defaults confined to isolated tests. Before sharing the server, set a strong password under **个人设置 → 修改密码** and use HTTPS for production.
2. Self-registration is off by default. The administrator can create accounts under **账号管理 → 新建账号** using an email address and an initial password. Users can create their own apps.
3. The app owner adds each registered email under **应用成员 → 添加协作者** for each relevant app. Collaborators can publish, promote, adjust rollouts and roll back. Only the owner can manage deployment environments and members.
4. Web publishing needs no CLI token. Web sessions last two hours. After changing your password, sign in again. Existing CLI tokens remain valid until expiry or revocation under **个人设置 → CLI 访问令牌**.

## One server for three platforms

A fresh database starts without apps. Use **应用管理 → 新建应用** to select the platform for each new app. The names below are examples from OpenOA. Reuse existing apps where available.

| Platform | Example app | Entry at the root of a web ZIP | Target binary version |
| --- | --- | --- | --- |
| Android | `DeviceAndroid` | `index.android.bundle` | APK `versionName` |
| Harmony | `DeviceHarmony` | `bundle.harmony.js` | HAP `versionName` |
| iOS | `DeviceIOS` | `main.jsbundle` | IPA `CFBundleShortVersionString` |

Every new app gets `Staging` and `Production`. The three apps have six distinct **Deployment Keys**, available under **部署管理 → 部署密钥**. Configure each SDK with the shared server root URL and the key for its platform and environment. Each deployment has independent labels, rollout settings, history and metrics. Deleting and recreating an app or deployment invalidates keys in existing builds.

An **Access Key** is a personal management credential for CLI or release automation. You can create one under **个人设置 → CLI 访问令牌 → 生成令牌**. Save it before closing the dialog, as it is only displayed once. Keep it out of client builds, source control and logs.

Older CLI installations may have registered `DeviceHarmony` as Android. Keep that app to preserve its keys and history. The web console preselects Harmony for Android registrations whose names contain `Harmony` or `OHOS`. Check the target platform before uploading.

## Releasing updates

### Prepare a package

Include the JS bundle and all required static assets. Changes to native modules, permissions or SDKs require a new native build. Developers can build offline and hand the ZIP, platform, binary version and JS version to a release operator without signing in.

For **OpenOA**, update `JS_VERSION` in `apps/oa/src/screens/demo/jsVersion.ts`. Use Node.js 22.11+ and run the relevant command from the OpenOA workspace root. Replace `1.1.0` with the installed binary version. With `--dry-run` the script creates a directory and ZIP under `apps/.codepush-files/` without uploading.

```bash
pnpm oa:code-push:android-staging 1.1.0 --dry-run
pnpm oa:code-push:harmony-staging 1.1.0 --dry-run
pnpm oa:code-push:ios-staging 1.1.0 --dry-run
```

Other React Native projects can use their own bundler. Zip the contents of the output directory so the entry sits at the archive root. Inspect files with `unzip -l update.zip`. On Android, keep `drawable-*` directories next to the bundle.

**Harmony images**

Place the image directories produced by Metro next to `bundle.harmony.js`. If the SDK replaces the bundle directory on installation, differential packages can lose unchanged assets such as navigation or editor icons. Set `FULL_PACKAGE_DEPLOYMENT_KEYS` in the server's `.env.pg` to the two Harmony deployment keys separated by a comma. Recreate the server using the original Compose configuration. For the local example, run `compose_local up -d --no-deps server` or use `compose_lan` for LAN deployments. These deployments receive full packages and still support rollouts. To restore assets on a device already running the same hash, publish changed content or roll back to a complete package.

### Publish in the web console

1. Select the app and `Staging`. Open **版本发布 → 发布更新** and upload the ZIP. Enter the target binary version, description and rollout percentage. Start with an exact binary version and 100% for the first test. Record the visible JS version in the description.
2. Check for updates and sync on the device. OpenOA installs on the next restart, so fully quit and relaunch it. Compare the JS version on the device with the release label and package hash in **发布历史**.
3. For a staged rollout, change the JS version, rebuild and release at 1–99%. Use **调整灰度** to raise the same release to 100%. Redis caches decisions for seven days by package, percentage and device ID by default. Changing the percentage triggers a fresh draw. A single test device can verify the flow but cannot measure the overall distribution.
4. Use **推广至其他环境** to promote a verified package. Confirm the destination, binary version and percentage before publishing to `Production`. The destination assigns its own label to the same package.
5. To roll back, open **发布历史** and choose an enabled release with **the same target binary version and a different package hash**. Select **回滚**. The server creates a new label with the earlier content, rollout percentage and mandatory flag. Check the percentage, then sync and restart the client.

For example, `v1` contains JS `2.1.0` and `v2` contains JS `2.1.1`. Rolling back `v2` to `v1` with no intervening releases yields **`v3` running JS `2.1.0`**. The native version stays the same.

### Restore the bundled JS

This action works even after the first successful OTA. An app owner or collaborator can select **恢复内置版本** on the current release or in the details of the latest release for a native version range. Check the app, deployment and range, then type the current label. Production also requires a confirmation checkbox.

The authenticated management endpoint accepts the exact target range and current label. For example, the following request withdraws `v3` for native version `1.1.0`.

```http
POST /apps/DeviceAndroid/deployments/Staging/restore-binary
Authorization: Bearer <access-token>
Content-Type: application/json

{"label":"v3","appVersion":"1.1.0"}
```

- The server rejects stale or duplicate requests. A successful request creates a `RestoreBinary` history entry, for example `v4`. It has no ZIP, cannot be edited or promoted, and cannot serve as a rollback target. No database migration is required.
- The instruction covers **every matching device** in this deployment and native version range, including devices on earlier OTAs outside the latest rollout. While it is active, the server withholds previous packages and rejects republishing the withdrawn content. Publish a corrected package to resume updates.
- For clients with an OTA, `update_check` returns `should_run_binary_version=true` and `is_available=false`. **The running JS must support this instruction**, as the updated `@itc/hotfix` does. Older SDKs see no update and keep their installed OTA.
- A compatible client clears installed and pending OTAs on sync. The next launch uses the JS bundled with the installed app. The old package's active count drops when the device reports that launch. Offline devices must sync to receive the instruction.

### Publish with the CLI

Use [`@shm-open/code-push-cli`](https://github.com/shm-open/code-push-cli) 2.6.5. Set `SERVER` to your server root URL. Follow the browser sign-in prompt and supply the Access Key to the CLI. Skip `login` if already signed in. Change `APP` to switch platforms.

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

This example publishes a 10% rollout to Android `Staging`. Set `OTA_DIR` to the **unpacked directory** containing the bundle and assets. In OpenOA, use the printed archive path without its final `.zip` suffix.

CLI 2.6.5 creates the archive and preserves the top-level directory. For Harmony, release the directory containing `bundle.harmony.js` and its assets. The server and current Harmony SDK require exactly one nonempty entry at the root or one directory below it. The CLI path also accepts `index.harmony.bundle`. Web uploads still require `bundle.harmony.js` at the ZIP root.

```bash
APP=DeviceAndroid
BINARY=1.1.0
OTA_DIR=./android-ota
test -s "$OTA_DIR/index.android.bundle" &&
  code-push release "$APP" "$OTA_DIR" "$BINARY" -d Staging --description "JS 2.1.1" -r 10
code-push deployment history "$APP" Staging --format json
```

Read the history and substitute real labels. The following actions are independent. The `-r` flag specifies a percentage for `patch` and a target label for `rollback`.

```bash
# Expand v2 to all eligible devices
code-push patch "$APP" Staging -l v2 -r 100
```

```bash
# Only for rollback. Check the target and enter y to confirm.
code-push rollback "$APP" Staging -r v1
```

## Local quick start

Use Bash, OpenSSL and Docker Compose v2 or later from this repository's root. Select [compose.pg.yml](./compose.pg.yml) and [compose.local.yml](./compose.local.yml) explicitly. The legacy `docker-compose.yml` targets MySQL.

**Generate the configuration once for a new installation.** The script refuses to overwrite an existing `.env.pg`. Keep the original file, Compose project name and volumes for existing deployments. Check that host ports 13000, 15432 and 16379 are free.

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

To set a custom bootstrap password, read the `ADMIN_PASSWORD` option below before running initialization.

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

Initialization prints `PostgreSQL schema ready: 0.5.1`. Open the [web console](http://127.0.0.1:13000/) after startup. Inspect logs with `compose_local logs --tail=100 server`. Define the function again in new shells and use `compose_local up -d` for subsequent starts.

To set your own initial password, **replace** the `init` command above with these lines on the first run. Repeating initialization or restarting containers preserves the existing account password.

```bash
read -rs -p 'Initial admin password: ' ADMIN_PASSWORD
export ADMIN_PASSWORD
compose_local run --rm --no-deps -e ADMIN_PASSWORD server node bin/db.js init
unset ADMIN_PASSWORD
```

### LAN and USB access to the same instance

Edit these three values in `.env.pg` using the host's actual LAN address and port. The example uses `192.168.0.3`. Devices and CLI use the server root. The device must also be able to reach `DOWNLOAD_URL` including its `/download` path.

```dotenv
BIND_ADDRESS=192.168.0.3
HTTP_PORT=13000
DOWNLOAD_URL=http://192.168.0.3:13000/download
```

Leave the local databases running. Add [compose.lan.yml](./compose.lan.yml) to bind the same server container to both the LAN address and loopback. Keep using the same `compose_lan` function and project name for this instance.

```bash
compose_lan() {
  docker compose -p codepush-local --env-file .env.pg \
    -f compose.pg.yml -f compose.local.yml -f compose.lan.yml "$@"
}
compose_lan up -d --no-deps server
```

LAN builds connect directly. For test builds configured with `127.0.0.1:13000`, use `adb reverse tcp:13000 tcp:13000` on Android or `hdc rport tcp:13000 tcp:13000` on Harmony. The server returns loopback download URLs for those loopback requests.

## Operations and troubleshooting

| Symptom | What to check |
| --- | --- |
| Missing app | Verify the server URL, signed-in email and collaborator access for that app. |
| No update available | Verify the deployment key, binary version, disabled flag, current hash and rollout. [Version matching](./src/core/utils/common.ts) supports `1.2.3`, `1.2.*`, `>=1.2.3 <1.2.7` and other ranges. |
| Update found but download fails | Check `DOWNLOAD_URL`, port and connectivity from the device. `INTERNAL_DOWNLOAD_URL` is used inside the container to generate differential packages. |
| Successful installs differ from active devices | Successful installs equal `installed - failed`. Each device counts toward its latest successful OTA release per app. Its `active` count moves when it upgrades. This metric does not measure online presence. |

The default `storage` volume holds release files. Back it up together with PostgreSQL and the protected `.env.pg`. Qiniu, S3, Alibaba Cloud OSS and Tencent Cloud COS require additional [storage configuration](./src/core/config.ts) in the container. For PostgreSQL 0.5.0, back up and stop the old server before following the [upgrade procedure](./docs/postgresql.md). The `upgrade` command updates PostgreSQL schemas only. MySQL data requires a separate migration.

Based on [shm-open/code-push-server](https://github.com/shm-open/code-push-server) and [lisong/code-push-server](https://github.com/lisong/code-push-server). Distributed under the [MIT license](./LICENSE).
