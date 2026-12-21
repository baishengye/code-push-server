import { api, upload, part, appUrl, deployUrl } from './api.js';
import { $, esc, icon, badge, blank, btn, field, input, modal, option, size, time } from './ui.js';

const entries = {
    Android: 'index.android.bundle',
    iOS: 'main.jsbundle',
    Harmony: 'bundle.harmony.js',
};
export const platform = (app) =>
    app.os === 'Android' && /harmony|ohos/i.test(app.name) ? 'Harmony' : app.os;
const metricNames = [
    ['downloaded', '下载次数', 'download', 'violet'],
    ['succeeded', '安装成功', 'success', 'green'],
    ['active', '活跃设备', 'active', 'blue'],
    ['failed', '安装失败', 'failed', 'red'],
];

function stats(metrics = {}) {
    // installed counts all deployment reports, including failed launches.
    const counts = {
        ...metrics,
        succeeded: Math.max(0, (metrics.installed ?? 0) - (metrics.failed ?? 0)),
    };
    return `<div class="stats">${metricNames
        .map(
            ([key, title, symbol, tone]) =>
                `<div><span class="stamp ${tone}">${icon(
                    symbol,
                    21,
                )}</span><span>${title}<strong>${(
                    counts[key] ?? 0
                ).toLocaleString()}</strong></span></div>`,
        )
        .join('')}</div>`;
}
const isRestore = (pkg) => pkg.releaseMethod === 'RestoreBinary';
const canRestore = (pkg) => pkg.isCurrentForVersion && !isRestore(pkg);
const restoreButton = (pkg) =>
    canRestore(pkg) ? btn('restore-binary', '恢复内置版本', 'phone', 'link', pkg.label) : '';
function source(pkg) {
    if (isRestore(pkg)) return '撤回 ' + pkg.originalLabel + ' · 恢复内置版本';
    if (pkg.releaseMethod === 'Rollback') return '回滚自 ' + pkg.originalLabel;
    if (pkg.releaseMethod === 'Promote')
        return '来自 ' + pkg.originalDeployment + ' ' + pkg.originalLabel;
    return '上传发布';
}
function status(pkg) {
    if (isRestore(pkg)) return badge('恢复内置版本', 'amber');
    if (pkg.isDisabled) return badge('已停用', 'gray');
    return pkg.rollout < 100 ? badge('灰度中', 'amber') : badge('全量发布', 'green');
}
function canRollback(pkg, latest) {
    return (
        latest &&
        !isRestore(pkg) &&
        !(isRestore(latest) && pkg.label === latest.originalLabel) &&
        pkg.appVersion === latest.appVersion &&
        pkg.packageHash !== latest.packageHash &&
        !pkg.isDisabled
    );
}
function bar(pkg) {
    return `<span class="bar"><progress value="${Number(
        pkg.rollout,
    )}" max="100"></progress>${Number(pkg.rollout)}%</span>`;
}
export function overview(state) {
    const { dep, metrics, deployments } = state;
    const pkg = dep.package;
    if (!pkg)
        return `<section>${blank(
            'box',
            '尚未发布更新',
            '选择包含 JS Bundle 和资源文件的 ZIP，发布到 ' + dep.name + '。',
            btn('publish', '发布首个版本', 'upload', 'primary'),
        )}</section>`;
    const current = isRestore(pkg)
        ? `<section class="current">
        <div class="current-top"><div class="version">
        <div class="line"><h2>${esc(pkg.label)}</h2>${status(pkg)}
        <span class="muted">原生版本 ${esc(pkg.appVersion)}</span></div>
        <p class="description">已停止分发 ${esc(
            pkg.originalLabel,
        )}。支持恢复的设备同步后，将在重启时使用安装包中的 JS。</p>
        <small>${time(pkg.uploadTime)} · ${esc(pkg.releasedBy)}</small></div>
        </div></section>`
        : `<section class="current">
        <div class="current-top"><div class="version">
            <div class="line"><h2>${esc(pkg.label)}</h2>${status(pkg)}${
              pkg.isMandatory ? badge('强制更新', 'amber') : ''
          }<span class="muted">原生版本 ${esc(pkg.appVersion)}</span></div>
            <p class="description">${esc(pkg.description || '暂无发布说明')}</p>
            <small>${esc(source(pkg))} · ${time(pkg.uploadTime)} · ${size(pkg.size)}</small></div>
            <div class="rollout"><div class="line between"><span>发布比例</span>${btn(
                'edit-release',
                '调整灰度',
                'settings',
                'link',
                pkg.label,
            )}</div>
            ${bar(pkg)}${
              deployments.length > 1 && !pkg.isDisabled
                  ? btn('promote', '推广至其他环境', 'arrow', 'link', pkg.label)
                  : ''
          }${restoreButton(pkg)}</div>
        </div>${stats(metrics[pkg.label])}</section>`;
    return `${current}
        <section class="history"><div class="section-title"><h2>发布历史</h2>
        <label class="search">${icon(
            'search',
            16,
        )}<input type="search" id="search" aria-label="搜索已加载记录" placeholder="搜索已加载版本、说明或哈希"></label></div>
        <div id="records"></div></section>`;
}
export function records({ history, dep, metrics, hasMore }, search = '') {
    const items = history.filter((pkg) =>
        [pkg.label, pkg.description, pkg.appVersion, pkg.packageHash, pkg.releasedBy]
            .join(' ')
            .toLowerCase()
            .includes(search.trim().toLowerCase()),
    );
    const rows = items
        .map((pkg) => {
            const latest = pkg.label === dep.package.label;
            const count = metrics[pkg.label] || {};
            return `<tr>
            <td><div class="line">${btn('details', pkg.label, null, 'link label', pkg.label)}${
                latest ? badge('最新', 'violet') : ''
            }</div>
                <small>${esc(source(pkg))}</small></td>
            <td><div class="truncate" title="${esc(pkg.description)}">${esc(
                pkg.description || '暂无说明',
            )}</div><small>${time(pkg.uploadTime)}</small></td>
            <td>${esc(pkg.appVersion)}<small class="mono">${esc(
                isRestore(pkg) ? '内置 JS' : pkg.packageHash.slice(0, 9),
            )}</small></td>
            <td>${isRestore(pkg) || pkg.isDisabled ? status(pkg) : bar(pkg)}${
                pkg.isMandatory ? '<small>强制更新</small>' : ''
            }</td>
            <td>${
                isRestore(pkg)
                    ? '—'
                    : `${count.active ?? 0} / ${count.installed ?? 0}<small>失败 ${
                          count.failed ?? 0
                      }</small>`
            }</td>
            <td><div class="actions">${btn('details', '详情', null, 'link', pkg.label)}
            ${
                canRollback(pkg, dep.package)
                    ? btn('rollback', '回滚', null, 'link', pkg.label)
                    : ''
            }</div></td>
        </tr>`;
        })
        .join('');
    $('#records').innerHTML = `<div class="table-wrap"><table><thead><tr>
        <th>版本</th><th>发布说明 / 时间</th><th>原生版本 / 哈希</th><th>发布比例</th><th>活跃 / 总安装</th><th>操作</th>
        </tr></thead><tbody>${rows}</tbody></table></div>
        ${rows ? '' : '<p class="center muted">未找到匹配的记录</p>'}
        <div class="table-footer"><span>已加载 ${history.length} 条记录</span>${
        hasMore ? btn('more', '加载更早版本', 'down', 'link') : ''
    }</div>`;
}
const rolloutField = (n) =>
    field(
        '发布比例（%）',
        input('rollout', '', 'type="number" required min="1" max="100" step="1"', n),
        '1–99 为灰度发布，100 为全量发布。',
    );
const check = (name, label, checked = false) =>
    `<label class="check"><input type="checkbox" name="${name}" ${checked ? 'checked' : ''}>${esc(
        label,
    )}</label>`;
const destination = (app, name) =>
    `<div class="context">${icon('layers')} ${esc(app.name)} ${icon('chevron', 14)} <b>${esc(
        name,
    )}</b></div>`;
const confirmProduction = (name) =>
    name.toLowerCase() === 'production'
        ? `<label class="check warning"><input type="checkbox" required>我确认此次操作将影响 Production 生产环境</label>`
        : '';
const flags = (pkg = {}) =>
    `<div class="line wrap">${check('isMandatory', '强制更新', pkg.isMandatory)}${check(
        'isDisabled',
        '停用此版本',
        pkg.isDisabled,
    )}</div>`;
const releaseOptions = (data) => ({
    rollout: Number(data.rollout),
    isMandatory: !!data.isMandatory,
    isDisabled: !!data.isDisabled,
});
function details(state, pkg) {
    if (isRestore(pkg)) {
        return modal(
            '恢复内置版本 · ' + pkg.label,
            `
            ${destination(state.app, state.dep.name)}
            <p>原生版本 ${esc(pkg.appVersion)} · 撤回 ${esc(pkg.originalLabel)}</p>
            <p>${pkg.isCurrentForVersion ? '当前生效' : '已被后续发布替代'} · ${time(
                pkg.uploadTime,
            )} · ${esc(pkg.releasedBy)}</p>
            <p class="note">此记录没有更新包。设备启动内置 JS 并成功上报后，原热更新包的活跃数会相应减少。</p>`,
        );
    }
    const url = /^https?:\/\//i.test(pkg.blobUrl)
        ? `<a href="${esc(pkg.blobUrl)}" download rel="noreferrer">下载 ZIP</a>`
        : '';
    modal(
        '版本详情 · ' + pkg.label,
        `${destination(state.app, state.dep.name)}
        <div class="line">${status(pkg)}${badge(pkg.isMandatory ? '强制更新' : '可选更新')}${bar(
            pkg,
        )}</div>
        <p class="description">${esc(pkg.description || '暂无发布说明')}</p>
        <dl>${[
            ['原生版本', pkg.appVersion],
            ['发布来源', source(pkg)],
            ['发布时间', time(pkg.uploadTime)],
            ['发布人', pkg.releasedBy],
            ['包大小', size(pkg.size)],
            ['总安装次数', state.metrics[pkg.label]?.installed ?? 0],
        ]
            .map(([term, value]) => `<dt>${term}</dt><dd>${esc(value)}</dd>`)
            .join('')}
        <dt>包哈希</dt><dd class="mono">${esc(pkg.packageHash)} ${btn(
            'copy-hash',
            '复制哈希',
            'copy',
            'square flat',
            pkg.label,
        )}</dd></dl>
        ${stats(state.metrics[pkg.label])}
        <div class="line wrap">${url}${
            pkg.isCurrentForVersion
                ? btn('edit-release', '调整灰度', 'settings', 'link', pkg.label)
                : ''
        }
        ${
            canRollback(pkg, state.dep.package)
                ? btn('rollback', '回滚到此版本', 'rollback', 'link', pkg.label)
                : ''
        }${restoreButton(pkg)}</div>`,
    );
}
function publish({ app, dep }, done) {
    const bundle = app.platform === 'React-Native' ? entries[platform(app)] : undefined;
    const form = modal(
        '发布更新',
        `${destination(app, dep.name)}
        <label class="drop">${icon(
            'upload',
            26,
        )}<strong id="file-name">选择 ZIP 文件或拖放到这里</strong>
        <small>${bundle ? '根目录需包含 ' + bundle : '请上传 CodePush 更新包'}</small>
        <input type="file" name="file" accept=".zip,application/zip" required></label>
        ${
            bundle && app.os === 'Android' && platform(app) === 'Harmony'
                ? field(
                      '目标平台',
                      `<select name="bundle">${option(entries.Harmony, 'Harmony')}${option(
                          entries.Android,
                          'Android',
                      )}</select>`,
                      '此应用在旧服务中登记为 Android，已按应用名称预选 Harmony。',
                  )
                : ''
        }
        <div class="grid">${field(
            '目标原生版本',
            input('version', '例如 1.1.0', 'required maxlength="100"', dep.package?.appVersion),
            '填写 APK、HAP 或 IPA 的版本号。',
        )}${rolloutField(100)}</div>
        ${field(
            '发布说明',
            '<textarea name="description" rows="3" maxlength="500" placeholder="建议注明 JS 版本号和更新内容"></textarea>',
        )}
        ${flags()}${confirmProduction(dep.name)}<progress hidden max="100"></progress>`,
        '确认发布',
        async (data, node) => {
            const file = node.elements.file.files[0];
            if (!file?.size || !/\.zip$/i.test(file.name)) throw new Error('请选择有效的 ZIP 文件');
            const progress = node.querySelector('progress');
            progress.hidden = false;
            await upload(
                deployUrl(app, dep.name) + '/release',
                file,
                {
                    ...releaseOptions(data),
                    appVersion: data.version.trim(),
                    description: data.description.trim(),
                    bundleName: data.bundle || bundle,
                },
                (value) => {
                    progress.value = value;
                    node.querySelector('.feedback').textContent =
                        value < 100 ? `已上传 ${value}%` : '服务端正在处理…';
                },
            ).finally(() => {
                progress.hidden = true;
                node.querySelector('.feedback').textContent = '';
            });
            done('更新已发布');
        },
    );
    if (form.elements.bundle) {
        form.elements.bundle.onchange = () => {
            form.querySelector('.drop small').textContent =
                '根目录需包含 ' + form.elements.bundle.value;
        };
    }
    const picker = form.elements.file;
    picker.onchange = () => {
        const file = picker.files[0];
        $('#file-name').textContent = file
            ? file.name + ' · ' + size(file.size)
            : '选择 ZIP 文件或拖放到这里';
    };
}

export function releaseAction(action, state, id, done) {
    const { dep, app, deployments } = state;
    const pkg = state.history.find((p) => p.label === id) || dep.package;
    const url = deployUrl(app, dep.name);
    if (action === 'publish') return publish(state, done);
    if (action === 'details') return details(state, pkg);
    if (action === 'restore-binary' && pkg?.label === id && canRestore(pkg)) {
        return modal(
            '恢复内置版本',
            `${destination(app, dep.name)}
            <h3>撤回 ${esc(pkg.label)} · 原生版本 ${esc(pkg.appVersion)}</h3>
            <p class="warning">影响该版本范围内所有匹配设备，包括未命中当前灰度的设备。同步时会清除已安装和待生效的热更新，重启后使用内置 JS。</p>
            <p>旧客户端只能停止获取此包。恢复指令将持续生效，直至为该范围发布其他可用版本。</p>
            ${field(
                '请输入发布号 ' + pkg.label + ' 确认',
                input('label', '', 'required autocomplete="off"'),
            )}
            ${confirmProduction(dep.name)}`,
            '确认恢复',
            async (data) => {
                if (data.label.trim() !== pkg.label) throw new Error('发布号不匹配');
                await api(url + '/restore-binary', 'POST', {
                    appVersion: pkg.appVersion,
                    label: pkg.label,
                });
                done('已发布恢复指令，等待设备同步并重启');
            },
            true,
        );
    }
    if (action === 'edit-release') {
        modal(
            '调整发布策略 · ' + pkg.label,
            `${destination(app, dep.name)}
            ${rolloutField(pkg.rollout)}${flags(pkg)}
            <small>比例变更只影响后续检查更新的设备，已安装的版本不会自动卸载。</small>${confirmProduction(
                dep.name,
            )}`,
            '保存变更',
            async (data) => {
                await api(url + '/release', 'PATCH', {
                    packageInfo: { label: pkg.label, appVersion: null, ...releaseOptions(data) },
                });
                done('发布策略已更新');
            },
        );
    }
    if (action === 'rollback' && canRollback(pkg, dep.package)) {
        const failures = state.metrics[pkg.label]?.failed;
        modal(
            '确认回滚',
            `${destination(app, dep.name)}
            <h3>${esc(dep.package.label)} → ${esc(pkg.label)} · 原生版本 ${esc(pkg.appVersion)}</h3>
            <p class="description">${esc(pkg.description)}</p>
            <p>服务端会创建新版本，沿用 ${esc(pkg.label)} 的内容、${Number(
                pkg.rollout,
            )}% 发布比例和${pkg.isMandatory ? '强制' : '可选'}更新策略。</p>
            ${
                failures
                    ? `<p class="warning">此版本曾有 ${Number(
                          failures,
                      )} 次安装失败，请确认已排查。</p>`
                    : ''
            }${confirmProduction(dep.name)}`,
            '确认回滚',
            async () => {
                const { deployments: current } = await api(appUrl(app) + '/deployments');
                if (current.find((d) => d.key === dep.key)?.package?.label !== dep.package.label)
                    throw new Error('最新版本已经变化，请刷新后重试');
                await api(url + '/rollback/' + part(pkg.label), 'POST');
                done('已用 ' + pkg.label + ' 的内容发布回滚版本');
            },
            true,
        );
    }
    if (action === 'promote') {
        const targets = deployments.filter((d) => d.name !== dep.name);
        const form = modal(
            '推广版本 · ' + pkg.label,
            `${destination(app, dep.name)}
            ${field(
                '目标环境',
                `<select name="target">${targets.map((d) => option(d.name)).join('')}</select>`,
            )}
            <p>沿用原生版本 ${esc(pkg.appVersion)}、更新内容及强制更新设置。</p>${rolloutField(100)}
            <div id="confirm-target"></div>`,
            '确认推广',
            async (data) => {
                await api(url + '/promote/' + part(data.target), 'POST', {
                    packageInfo: { label: pkg.label, rollout: Number(data.rollout) },
                });
                done('已推广至 ' + data.target, { depName: data.target });
            },
        );
        form.elements.target.onchange = () => {
            $('#confirm-target').innerHTML = confirmProduction(form.elements.target.value);
        };
        form.elements.target.onchange();
    }
}
