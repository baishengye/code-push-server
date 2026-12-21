// CodePush CLI and this console share the same release and deployment routes.
export const part = (value) => encodeURIComponent(value);
export const appUrl = (app) => '/apps/' + part(app.name);
export const deployUrl = (app, name) => appUrl(app) + '/deployments/' + part(name);

function decode(status, text) {
    let data = text;
    try {
        data = JSON.parse(text);
    } catch {
        /* Some CLI endpoints return plain text. */
    }
    if (status === 401 || data?.status === 401) {
        window.dispatchEvent(new Event('session-expired'));
        throw new Error('登录已失效，请重新登录');
    }
    if (status < 200 || status >= 300 || data?.status === 'ERROR') {
        const message = data?.message || text;
        if (message.includes('identical to the contents'))
            throw new Error('内容与当前版本相同，无需重复发布');
        if (message.includes('not a zipFile')) throw new Error('ZIP 无法解压，请检查文件完整性');
        if (message.includes('does not exist')) throw new Error('未找到对应的账号、应用或部署环境');
        if (/already|does exist/i.test(message)) throw new Error('该名称或成员已存在');
        if (message.includes('targetBinaryVersion')) throw new Error('请检查目标原生版本格式');
        throw new Error(
            status >= 500 ? '服务器处理失败，请查看服务日志' : message.slice(0, 300) || '请求失败',
        );
    }
    return data;
}

export async function api(path, method = 'GET', body) {
    const headers = {};
    if (path !== '/auth/login') headers.Authorization = 'Bearer ' + localStorage.getItem('auth');
    if (body) headers['Content-Type'] = 'application/json';
    const response = await fetch(path, {
        method,
        headers,
        body: JSON.stringify(body),
        cache: 'no-store',
    });
    return decode(response.status, await response.text());
}

export function upload(url, file, info, progress) {
    const data = new FormData();
    data.append('packageInfo', JSON.stringify(info));
    // Browsers use different MIME types for ZIP. The server checks the extracted bundle.
    data.append('package', file.slice(0, file.size, 'application/zip'), file.name);
    return new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', url);
        xhr.setRequestHeader('Authorization', 'Bearer ' + localStorage.getItem('auth'));
        xhr.upload.onprogress = (event) => {
            if (event.lengthComputable) progress(Math.floor((event.loaded * 100) / event.total));
        };
        xhr.onload = () => {
            try {
                resolve(decode(xhr.status, xhr.responseText));
            } catch (err) {
                reject(err);
            }
        };
        xhr.onerror = () => reject(new Error('连接中断，请先刷新发布记录，确认是否已发布'));
        xhr.send(data);
    });
}
