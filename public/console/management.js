import { api, part, appUrl, deployUrl } from './api.js';
import { btn, icon, blank, badge, esc, time, modal, field, input, option, copy, $ } from './ui.js';
import { platform } from './releases.js';

export const owner = (app) =>
    Object.values(app.collaborators).some((c) => c.isCurrentAccount && c.permission === 'Owner');
const role = (isOwner) => (isOwner ? badge('所有者', 'violet') : badge('协作者'));
const emailField = field(
    '邮箱',
    input('email', 'name@example.com', 'type="email" required maxlength="100" autocomplete="off"'),
);
const passwordField = (name, title, autocomplete = 'new-password') =>
    field(title, input(name, '', 'type="password" required autocomplete="' + autocomplete + '"'));
const heading = (title, action) =>
    `<div class="section-title"><h2>${esc(title)}</h2>${action}</div>`;
const row = (
    symbol,
    title,
    note,
    controls,
) => `<div class="item"><div class="line"><span class="stamp">${icon(symbol, 20)}</span>
    <div><b>${esc(title)}</b><small>${esc(
    note,
)}</small></div></div><div class="actions wrap">${controls}</div></div>`;

export function management({ page, app, apps, deployments, account, users, keys }) {
    if (page === 'apps')
        return `<section>${heading(
            '全部应用 · ' + apps.length,
            btn('add-app', '新建应用', 'plus', 'primary'),
        )}
        ${
            apps
                .map((item) =>
                    row(
                        'phone',
                        item.name,
                        platform(item) +
                            ' · ' +
                            item.platform +
                            ' · ' +
                            item.deployments.length +
                            ' 个环境',
                        role(owner(item)) +
                            btn('open-app', '查看发布', null, 'link', item.id) +
                            (owner(item)
                                ? btn('rename-app', '重命名', null, 'link', item.id) +
                                  btn('remove-app', '删除', null, 'link risk', item.id)
                                : ''),
                    ),
                )
                .join('') ||
            blank('apps', '还没有可管理的应用', '创建一个应用，或请所有者将你的邮箱添加为协作者。')
        }</section>`;
    if (page === 'layers')
        return `<section>${heading(
            '部署环境 · ' + deployments.length,
            owner(app) ? btn('add-dep', '新建环境', 'plus', 'primary') : '',
        )}
        ${
            deployments
                .map((d) =>
                    row(
                        'layers',
                        d.name,
                        d.package
                            ? '最新版本 ' + d.package.label + ' · ' + time(d.package.uploadTime)
                            : '尚未发布',
                        btn('open-dep', '查看发布', null, 'link', d.id) +
                            btn('key', '部署密钥', 'key', 'link', d.id) +
                            (owner(app)
                                ? btn('rename-dep', '重命名', null, 'link', d.id) +
                                  btn('remove-dep', '删除', null, 'link risk', d.id)
                                : ''),
                    ),
                )
                .join('') || blank('layers', '暂无部署环境', '请由应用所有者新建部署环境。')
        }</section>
        <p class="note">每个环境拥有独立的 Deployment Key，客户端使用对应密钥检查更新。重命名会影响 CLI 中的环境参数。</p>`;
    if (page === 'people')
        return `<section>${heading(
            '应用成员 · ' + Object.keys(app.collaborators).length,
            owner(app) ? btn('invite', '添加协作者', 'plus', 'primary') : '',
        )}
        ${Object.entries(app.collaborators)
            .map(([email, c]) =>
                row(
                    'account',
                    email,
                    c.isCurrentAccount ? '当前账号' : '应用成员',
                    role(c.permission === 'Owner') +
                        (owner(app) && c.permission !== 'Owner'
                            ? btn('remove-member', '移除', null, 'link risk', email)
                            : ''),
                ),
            )
            .join('')}</section>
        <p class="note">协作者可发布、推广、调整灰度和回滚。仅应用所有者可管理部署环境和成员。</p>`;
    if (page === 'users')
        return `<section>${heading(
            '服务器账号 · ' + users.length,
            btn('create-user', '新建账号', 'plus', 'primary'),
        )}
        ${users
            .map((u) =>
                row(
                    'account',
                    u.email,
                    (u.username ? u.username + ' · ' : '') + '创建于 ' + time(u.created_at),
                    u.username === 'admin' ? badge('管理员', 'violet') : badge('普通账号'),
                ),
            )
            .join('')}</section>
        <p class="note">新账号可以创建自己的应用。要管理已有应用，请由应用所有者在「应用成员」中添加协作者。</p>`;
    if (page === 'account')
        return `<section>${row(
            'account',
            account.name || account.email,
            account.email + ' · ' + location.host,
            btn('password', '修改密码', 'key') + btn('logout', '退出登录', 'logout'),
        )}</section>
        <section>${heading('CLI 访问令牌', btn('token', '生成令牌', 'plus', 'primary'))}
        ${
            keys
                .map((key) =>
                    row(
                        'key',
                        key.friendlyName,
                        '到期时间 ' + time(key.expires),
                        (Date.now() > key.expires
                            ? badge('已过期', 'gray')
                            : badge('有效', 'green')) +
                            btn('revoke', '撤销', null, 'link risk', key.friendlyName),
                    ),
                )
                .join('') || blank('key', '暂无访问令牌', '通过网页发布无需创建令牌。')
        }</section>`;
}
function editName(kind, item, done, app) {
    const isApp = kind === 'app';
    const base = isApp ? '/apps' : appUrl(app) + '/deployments';
    const label = isApp ? '应用' : '环境';
    const title = (item ? '重命名' : '新建') + label;
    modal(
        title,
        field(
            label + '名称',
            input(
                'name',
                isApp ? '例如 OpenOA' : '例如 QA',
                'required maxlength="' + (isApp ? 50 : 20) + '"',
                item?.name,
            ),
        ) +
            (isApp && !item
                ? field(
                      '目标平台',
                      `<select name="os">${['Android', 'iOS', 'Harmony']
                          .map((os) => option(os))
                          .join('')}</select>`,
                      'React Native 应用默认创建 Staging 和 Production。',
                  )
                : ''),
        item ? '保存' : '创建',
        async (data) => {
            const name = data.name.trim();
            if (!name || name === '.' || name === '..' || /[\\/?#]/.test(name))
                throw new Error('请输入有效名称，不能包含路径分隔符、问号或井号');
            await api(
                item ? base + '/' + part(item.name) : base,
                item ? 'PATCH' : 'POST',
                data.os ? { name, os: data.os, platform: 'React-Native' } : { name },
            );
            done(
                title + '成功',
                isApp ? { appName: name, depName: '', page: 'releases' } : { depName: name },
            );
        },
    );
}
function remove(kind, item, done, app) {
    const isApp = kind === 'app';
    const title = isApp ? '删除应用' : '删除环境';
    const url = isApp ? appUrl(item) : deployUrl(app, item.name);
    modal(
        title,
        `<p class="warning">此操作会使关联的部署密钥失效，无法通过控制台恢复。</p>` +
            field(
                '请输入 ' + item.name + ' 确认',
                input('confirm', '', 'required autocomplete="off"'),
            ),
        title,
        async (data) => {
            if (data.confirm !== item.name) throw new Error('名称不匹配');
            await api(url, 'DELETE');
            done(title + '成功');
        },
        true,
    );
}
export function manageAction(action, state, id, done, logout) {
    const { apps, deployments, app } = state;
    const item = apps.find((a) => String(a.id) === id);
    const dep = deployments.find((d) => String(d.id) === id);
    switch (action) {
        case 'add-app':
            return editName('app', null, done);
        case 'rename-app':
            return editName('app', item, done);
        case 'remove-app':
            return remove('app', item, done);
        case 'add-dep':
            return editName('dep', null, done, app);
        case 'rename-dep':
            return editName('dep', dep, done, app);
        case 'remove-dep':
            return remove('dep', dep, done, app);
        case 'open-app':
            return done('', { appName: item.name, depName: '', page: 'releases' });
        case 'open-dep':
            return done('', { depName: dep.name, page: 'releases' });
        case 'key':
            modal(
                'Deployment Key · ' + dep.name,
                `<p>${esc(app.name)} / ${esc(dep.name)}</p>
                <div class="secret"><code>${esc(dep.key)}</code>${btn(
                    'copy-key',
                    '复制',
                    'copy',
                    'square flat',
                    id,
                )}</div>`,
            );
            break;
        case 'copy-key':
            return copy(dep.key);
        case 'invite':
            modal(
                '添加协作者',
                `<p>授权已注册的账号管理 ${esc(app.name)} 的所有发布。</p>${emailField}`,
                '添加',
                async (data) => {
                    await api(appUrl(app) + '/collaborators/' + part(data.email.trim()), 'POST');
                    done('已添加协作者');
                },
            );
            break;
        case 'remove-member':
            modal(
                '移除协作者',
                `<p>${esc(id)} 将无法访问 ${esc(app.name)}。</p>`,
                '确认移除',
                async () => {
                    await api(appUrl(app) + '/collaborators/' + part(id), 'DELETE');
                    done('已移除协作者');
                },
                true,
            );
            break;
        case 'create-user':
            modal(
                '新建账号',
                emailField +
                    passwordField('password', '初始密码') +
                    '<small>至少 8 位、最多 72 字节。请通过安全渠道交付，并提醒同事首次登录后修改密码。</small>',
                '创建账号',
                async (data) => {
                    await api('/account/users', 'POST', data);
                    done('已创建账号，请在应用成员中分配权限');
                },
            );
            break;
        case 'password':
            modal(
                '修改密码',
                passwordField('oldPassword', '当前密码', 'current-password') +
                    passwordField('newPassword', '新密码') +
                    passwordField('confirm', '确认新密码') +
                    '<small>修改后需重新登录，已有 CLI 令牌仍然有效。</small>',
                '保存',
                async (data) => {
                    if (data.confirm !== data.newPassword) throw new Error('两次密码输入不一致');
                    if (
                        data.newPassword !== data.newPassword.trim() ||
                        data.newPassword.length < 8 ||
                        new TextEncoder().encode(data.newPassword).length > 72
                    )
                        throw new Error('新密码至少 8 位、最多 72 字节，首尾不能有空格');
                    await api('/users/password', 'PATCH', {
                        oldPassword: data.oldPassword,
                        newPassword: data.newPassword,
                    });
                    logout('密码已修改，请重新登录');
                },
            );
            break;
        case 'token':
            modal(
                '生成 CLI 访问令牌',
                field('令牌名称', input('name', '例如 release-mac', 'required maxlength="50"')) +
                    field(
                        '有效期',
                        `<select name="days">${[1, 7, 30]
                            .map((n) => option(n, n + ' 天'))
                            .join('')}</select>`,
                    ),
                '生成令牌',
                async (data) => {
                    const name = data.name.trim();
                    if (!name || /[\\/?#]/.test(name) || /^\.{1,2}$/.test(name))
                        throw new Error('请填写有效名称');
                    const { accessKey } = await api('/accessKeys', 'POST', {
                        friendlyName: name,
                        description: name,
                        createdBy: 'Web',
                        ttl: Number(data.days) * 86400000,
                    });
                    modal(
                        '请立即保存令牌',
                        `<p>关闭后无法再次查看，请妥善保管。</p>
                        <div class="secret"><code>${esc(accessKey.name)}</code>${btn(
                            'copy-token',
                            '复制',
                            'copy',
                            'square flat',
                        )}</div>`,
                    );
                    done('');
                },
            );
            break;
        case 'copy-token':
            return copy($('#modal code').textContent);
        case 'revoke':
            modal(
                '撤销访问令牌',
                `<p>令牌 ${esc(id)} 将立即失效，使用它的 CLI 需要重新登录。</p>`,
                '确认撤销',
                async () => {
                    await api('/accessKeys/' + part(id), 'DELETE');
                    done('已撤销令牌');
                },
                true,
            );
    }
}
