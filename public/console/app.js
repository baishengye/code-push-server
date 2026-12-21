import { api, appUrl, deployUrl } from './api.js';
import {
    $,
    esc,
    icon,
    brand,
    btn,
    blank,
    field,
    input,
    option,
    alertBox,
    dialog,
    copy,
    toast,
} from './ui.js';
import { overview, records, platform, releaseAction } from './releases.js';
import { management, manageAction } from './management.js';

const root = $('#app');
const pages = {
    releases: '版本发布',
    layers: '部署管理',
    people: '应用成员',
    apps: '应用管理',
    users: '账号管理',
    account: '个人设置',
};
const appPages = ['releases', 'layers', 'people'];
let state;
let generation = 0;
const query = new URLSearchParams(location.search);
const cliLogin = location.pathname.startsWith('/auth/login') && query.has('hostname');

function login(message = '') {
    root.innerHTML = `<main class="login"><div class="sign-in">
        <aside>${brand}
            <div class="intro"><h1>热更新发布控制台</h1>
            <p>管理应用版本、灰度发布与回滚</p></div>
            <div class="illustration" aria-hidden="true"><div class="stack"><i></i><i></i><i>${icon(
                'upload',
                54,
            )}</i></div></div>
            <span class="host">${icon('server', 16)} ${esc(location.host)}</span>
        </aside>
        <form method="post" action="/auth/login">
            <h2>登录 CodePush</h2><p>${
                cliLogin ? '登录后即可获取 CLI 访问令牌。' : '使用当前服务器的账号继续。'
            }</p>
            ${field(
                '账号',
                input(
                    'account',
                    '用户名或邮箱',
                    'required autocomplete="username"',
                    query.get('email'),
                ),
            )}
            ${field(
                '密码',
                input(
                    'password',
                    '请输入密码',
                    'type="password" required autocomplete="current-password"',
                ),
            )}
            ${alertBox}
            <button class="primary">登录 ${icon('arrow')}</button>
            ${
                document.body.dataset.registration === 'true'
                    ? '<a href="/auth/register">注册账号</a>'
                    : ''
            }
        </form></div></main>`;
    const form = $('.login form');
    form.querySelector('.error').textContent = message;
    form.onsubmit = async (event) => {
        event.preventDefault();
        const button = form.querySelector('button');
        button.disabled = true;
        try {
            const result = await api('/auth/login', 'POST', Object.fromEntries(new FormData(form)));
            localStorage.setItem('auth', result.results.tokens);
            form.reset();
            await boot();
        } catch (err) {
            form.querySelector('.error').textContent = err.message;
        } finally {
            button.disabled = false;
        }
    };
}

function logout(message = '') {
    localStorage.removeItem('auth');
    generation++;
    state = undefined;
    root.removeAttribute('aria-busy');
    if (dialog.open) dialog.close();
    login(message);
}
window.addEventListener('session-expired', () => logout('登录已失效，请重新登录'));
window.addEventListener('storage', (event) => {
    if (event.key === 'auth' || event.key === null) location.reload();
});

async function boot() {
    if (!localStorage.getItem('auth')) return login();
    const request = ++generation;
    root.innerHTML = '<div class="loading" role="status">正在连接 CodePush…</div>';
    try {
        const { account } = await api('/account');
        if (request !== generation) return;
        if (!account) return logout('请重新登录');
        if (cliLogin) return location.replace('/tokens/' + location.search);
        if (location.pathname !== '/') history.replaceState(null, '', '/');
        const preference = 'console.app.' + account.email;
        state = {
            account,
            preference,
            appName: localStorage.getItem(preference),
            depName: '',
            page: 'releases',
        };
        await load();
    } catch (err) {
        if (request === generation) login(err.message);
    }
}
function nav(page) {
    return btn(
        'nav',
        pages[page],
        page === 'users' ? 'people' : page,
        state.page === page ? 'selected' : '',
        page,
    );
}
function layout(content) {
    const { account, app, apps, dep, deployments, page } = state;
    const user = account.name || account.email;
    const selector = app
        ? `<div class="picker"><small>当前应用</small>
        <select aria-label="切换应用" id="app-picker">${apps
            .map((a) => option(a.name, a.name, a.id === app.id))
            .join('')}</select></div>`
        : '';
    const current = app && appPages.includes(page);
    const publish = page === 'releases' && dep;
    root.innerHTML = `<div class="shell">
        <button type="button" class="scrim" data-action="menu" aria-label="收起导航"></button>
        <aside class="sidebar">${brand}${selector}
            <nav>${app ? appPages.map(nav).join('') : ''}<small>管理</small>${nav('apps')}${
        account.canManageUsers ? nav('users') : ''
    }</nav>
            <div class="bottom"><div class="host" title="${esc(location.host)}">${icon(
        'server',
        15,
    )} ${esc(location.host)}</div>
            <div class="profile"><button data-action="nav" data-id="account" aria-label="个人设置">
                <span class="avatar">${esc(user[0].toUpperCase())}</span>
                <span>${esc(user)}<small>个人设置</small></span></button>${btn(
        'logout',
        '退出登录',
        'logout',
        'flat square',
    )}</div></div>
        </aside>
        <main class="workspace"><header class="top"><div class="line">
            ${btn('menu', '菜单', 'menu', 'square flat mobile')}
            <span class="crumb">${current ? esc(app.name) : 'CodePush'}</span>${icon(
        'chevron',
        15,
    )}<b>${pages[page]}</b></div>
            <div class="line">${btn('refresh', '刷新', 'refresh', 'flat square')}${btn(
        'add-app',
        '新建应用',
        'plus',
        'flat desktop',
    )}</div></header>
            <div class="content"><div class="page-title"><div><h1>${
                current ? esc(app.name) : pages[page]
            }</h1>
            <p>${
                current ? esc(platform(app)) + ' · ' + esc(app.platform) : esc(location.host)
            }</p></div>
            ${
                publish
                    ? `<div class="line"><select id="dep-picker" aria-label="部署环境">
                ${deployments.map((d) => option(d.name, d.name, d.id === dep.id)).join('')}</select>
                ${btn('publish', '发布更新', 'upload', 'primary')}</div>`
                    : ''
            }</div>
            ${content}</div>
        </main>
    </div>`;
}
async function load(changes = {}) {
    const request = ++generation;
    const next = {
        ...state,
        ...changes,
        dep: null,
        deployments: [],
        history: [],
        metrics: {},
        keys: [],
        users: [],
    };
    root.setAttribute('aria-busy', 'true');
    try {
        const { apps } = await api('/apps');
        next.apps = apps.sort((a, b) => a.name.localeCompare(b.name));
        next.app = apps.find((item) => item.name === next.appName) || apps[0];
        if (!next.app && appPages.includes(next.page)) next.page = 'apps';
        if (next.page === 'users') next.users = (await api('/account/users')).users;
        if (next.page === 'account') next.keys = (await api('/accessKeys')).accessKeys;
        if (next.app && ['releases', 'layers'].includes(next.page)) {
            const { deployments } = await api(appUrl(next.app) + '/deployments');
            next.deployments = deployments;
            next.dep =
                deployments.find((d) => d.name === next.depName) ||
                deployments.find((d) => d.name === 'Staging') ||
                deployments[0];
            next.depName = next.dep?.name;
            if (next.page === 'releases' && next.dep?.package) {
                const url = deployUrl(next.app, next.dep.name);
                const [{ history }, { metrics }] = await Promise.all([
                    api(url + '/history'),
                    api(url + '/metrics'),
                ]);
                next.history = history;
                next.hasMore = history.length === 15;
                next.metrics = metrics;
            }
        }
        if (request !== generation) return;
        next.appName = next.app?.name;
        localStorage.setItem(next.preference, next.appName || '');
        state = next;
        if (next.page === 'releases') {
            layout(
                next.dep
                    ? overview(next)
                    : `<section>${blank(
                          'layers',
                          '还没有部署环境',
                          '请先创建部署环境并配置客户端密钥。',
                          btn('nav', '部署管理', 'layers', 'primary', 'layers'),
                      )}</section>`,
            );
            if (next.dep?.package) records(next);
        } else layout(management(next));
    } catch (err) {
        if (request !== generation) return;
        state = { ...next, apps: next.apps || [], dep: null };
        layout(
            `<section>${blank(
                'failed',
                '加载失败',
                err.message,
                btn('refresh', '重试', 'refresh'),
            )}</section>`,
        );
    } finally {
        if (request === generation || !state) root.removeAttribute('aria-busy');
    }
}
function done(message, changes) {
    if (message) toast(message);
    return load(changes);
}
async function more(button) {
    button.disabled = true;
    const { app, dep, history } = state;
    const request = generation;
    try {
        const page = await api(deployUrl(app, dep.name) + '/history?offset=' + history.length);
        if (request !== generation) return;
        const labels = new Set(history.map((p) => p.label));
        if (page.history.some((p) => labels.has(p.label))) {
            return done('发布历史已变化，已刷新至最新记录');
        }
        history.push(...page.history);
        state.hasMore = page.history.length === 15;
        records(state, $('#search').value);
    } finally {
        button.disabled = false;
    }
}

document.addEventListener('change', (event) => {
    if (event.target.id === 'app-picker')
        load({ appName: event.target.value, depName: '', page: 'releases' });
    if (event.target.id === 'dep-picker') load({ depName: event.target.value });
});
document.addEventListener('input', (event) => {
    if (event.target.id === 'search') records(state, event.target.value);
});
document.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-action]');
    if (!button || button.disabled) return;
    const { action, id } = button.dataset;
    try {
        if (action === 'menu') return $('.shell').classList.toggle('show-menu');
        if (action === 'close') return dialog.close();
        if (action === 'logout') return logout();
        if (action === 'nav') return load({ page: id });
        if (action === 'refresh') return load();
        if (action === 'more') return await more(button);
        if (action === 'copy-hash')
            return await copy(state.history.find((pkg) => pkg.label === id).packageHash);
        if (['publish', 'details', 'rollback', 'promote', 'edit-release', 'restore-binary'].includes(action)) {
            return releaseAction(action, state, id, done);
        }
        await manageAction(action, state, id, done, logout);
    } catch (err) {
        if (dialog.open) $('#modal .error').textContent = err.message;
        else toast(err.message);
    }
});
boot();
