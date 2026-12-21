const paths = {
    apps: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
    releases:
        'M3 16V6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2ZM8 22h8M12 18v4M6 12h3l2-4 3 6 2-3h2',
    layers: 'm12 3 10 5-10 5L2 8zM2 12l10 5 10-5M2 16l10 5 10-5',
    people: 'M16 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2M9.5 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM16 3.3a4 4 0 0 1 0 7.4M21 21v-2a4 4 0 0 0-3-3.8',
    account:
        'M12 22A10 10 0 1 0 12 2a10 10 0 0 0 0 20ZM12 13a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM5 19c2-6 12-6 14 0',
    key: 'M14 13A6 6 0 1 0 11 10L3 18v3h4v-3h3v-2zM17 7h.01',
    logout: 'M10 4H4v16h6M15 7l5 5-5 5M8 12h12',
    plus: 'M12 5v14M5 12h14',
    upload: 'M12 16V3m-5 5 5-5 5 5M3 15v4q0 2 2 2h14q2 0 2-2v-4',
    download: 'M12 3v13m-5-5 5 5 5-5M3 15v4q0 2 2 2h14q2 0 2-2v-4',
    success: 'M21 12a9 9 0 1 1-9-9 9 9 0 0 1 9 9ZM8 12l3 3 5-6',
    active: 'M2 12h5l3-9 4 18 3-9h5',
    failed: 'M21 12a9 9 0 1 1-9-9 9 9 0 0 1 9 9ZM12 7v6m0 3v.1',
    refresh: 'M21 4v6h-6M3 20v-6h6M4 9a8.5 8.5 0 0 1 16-1l1 2M3 14l1 2a8.5 8.5 0 0 0 16-1',
    chevron: 'm9 6 6 6-6 6',
    down: 'm6 9 6 6 6-6',
    copy: 'M9 9h12v12H9zM15 6V3H3v12h3',
    rollback: 'M3 4v6h6M3 10l3-3a8 8 0 1 1-1 11',
    settings: 'M4 7h8M16 7h4M4 17h4M12 17h8M12 5h4v4h-4zM8 15h4v4H8z',
    menu: 'M3 6h18M3 12h18M3 18h18',
    close: 'M6 6l12 12M6 18 18 6',
    box: 'm12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10M7.5 4.5l9 5',
    history: 'M3 4v6h6M3 10a9 9 0 1 1 1 7M12 7v5l3 2',
    search: 'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0ZM16 16l5 5',
    arrow: 'M4 12h16m-6-6 6 6-6 6',
    server: 'M3 4h18v6H3zM3 14h18v6H3zM7 7h.1M7 17h.1',
    phone: 'M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2ZM11 19h2',
};
export const $ = (selector) => document.querySelector(selector);
export const esc = (value) =>
    String(value ?? '').replace(
        /[&<>"']/g,
        (c) =>
            ({
                '&': '&amp;',
                '<': '&lt;',
                '>': '&gt;',
                '"': '&quot;',
                "'": '&#39;',
            }[c]),
    );
export const icon = (name, size = 18) =>
    `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]}"/></svg>`;
export const brand = `<div class="brand"><img src="/console/mark.svg" width="36" height="36" alt="">CodePush</div>`;
export const btn = (action, text, symbol, style = '', id = '') =>
    `<button type="button" data-action="${action}" data-id="${esc(
        id,
    )}" class="${style}" aria-label="${esc(text)}">${symbol ? icon(symbol) : ''}${
        style.includes('square') ? '' : esc(text)
    }</button>`;
export const badge = (text, tone = '') => `<span class="badge ${tone}">${esc(text)}</span>`;
export const time = (date) =>
    date ? new Date(date).toLocaleString('sv-SE', { hour12: false }).slice(0, 16) : '—';
export const size = (bytes) =>
    bytes >= 1048576 ? (bytes / 1048576).toFixed(2) + ' MB' : Math.ceil(bytes / 1024) + ' KB';
export const field = (title, content, hint = '') =>
    `<label class="field">${esc(title)}${content}${
        hint ? `<small>${esc(hint)}</small>` : ''
    }</label>`;
export const input = (name, placeholder = '', attrs = '', value = '') =>
    `<input name="${name}" placeholder="${esc(placeholder)}" value="${esc(value)}" ${attrs}>`;
export const option = (value, label = value, selected = false) =>
    `<option value="${esc(value)}" ${selected ? 'selected' : ''}>${esc(label)}</option>`;
export const blank = (symbol, title, note, button = '') =>
    `<div class="blank"><span class="stamp">${icon(symbol, 26)}</span><h3>${esc(
        title,
    )}</h3><p>${esc(note)}</p>${button}</div>`;
export const alertBox = '<p class="error" role="alert"></p>';
export const dialog = $('#modal');
let timer;
export function toast(message) {
    const item = $('#toast');
    item.textContent = message;
    clearTimeout(timer);
    timer = setTimeout(() => {
        item.textContent = '';
    }, 3300);
}
export async function copy(value) {
    try {
        await navigator.clipboard.writeText(value);
    } catch {
        // A LAN HTTP origin cannot use the secure-context Clipboard API.
        const helper = document.createElement('textarea');
        helper.value = value;
        (dialog.open ? dialog : document.body).append(helper);
        helper.select();
        try {
            if (!document.execCommand('copy')) throw new Error('请选中文本后手动复制');
        } finally {
            helper.remove();
        }
    }
    if (dialog.open) $('#modal .feedback').textContent = '已复制';
    else toast('已复制到剪贴板');
}

dialog.addEventListener('cancel', (e) => {
    if (dialog.querySelector('[aria-busy="true"]')) e.preventDefault();
});
dialog.addEventListener('close', () => {
    if (!dialog.open) dialog.replaceChildren();
});

export function modal(title, body, submit, handler, danger = false) {
    dialog.innerHTML = `<form>
        <header><h2 id="modal-title">${esc(title)}</h2>${btn(
        'close',
        '关闭',
        'close',
        'square flat',
    )}</header>
        <div class="fields">${body}${alertBox}</div>
        <footer><span class="feedback" role="status"></span>${btn(
            'close',
            submit ? '取消' : '关闭',
        )}
        ${
            submit ? `<button class="${danger ? 'danger' : 'primary'}">${esc(submit)}</button>` : ''
        }</footer>
        </form>`;
    if (!dialog.open) dialog.showModal();
    const form = dialog.querySelector('form');
    form.onsubmit = async (event) => {
        event.preventDefault();
        if (!handler || form.ariaBusy === 'true') return;
        const error = form.querySelector('.error');
        error.textContent = '';
        form.ariaBusy = 'true';
        const data = Object.fromEntries(new FormData(form));
        form.querySelectorAll('button,input,select,textarea').forEach((b) => (b.disabled = true));
        try {
            await handler(data, form);
            if (form.isConnected) dialog.close();
        } catch (err) {
            error.textContent = err.message;
            error.scrollIntoView({ block: 'nearest' });
        } finally {
            form.ariaBusy = 'false';
            form.querySelectorAll('button,input,select,textarea').forEach(
                (b) => (b.disabled = false),
            );
        }
    };
    return form;
}
