const assert = require('node:assert/strict');
const request = require('supertest')(require('../../../bin/app').app);

async function signIn(account, password) {
    const { body } = await request.post('/auth/login').send({ account, password }).expect(200);
    assert.equal(body.status, 'OK');
    return 'Bearer ' + body.results.tokens;
}

describe('Web console', function () {
    const email = 'console-publisher@example.com';
    const password = 'TestPass123';
    let admin;
    let member;
    before(async function () {
        admin = await signIn('admin', '123456');
    });

    it('serves the console and keeps CLI login available', async function () {
        await request.get('/').expect(200, /console\/app.js/);
        await request.get('/auth/login?hostname=test').expect(200, /console\/app.js/);
        await request.get('/console/app.js').expect(200, /CodePush/);
    });

    it('provisions a publisher without exposing credentials', async function () {
        const users = () => request.post('/account/users').set('Authorization', admin);
        await users().send({ email, password: 'short' }).expect(400);
        await users().send({ email: 'invalid', password }).expect(400);
        const result = await users().send({ email, password }).expect(201);
        assert.deepEqual(result.body, { email });
        await users().send({ email, password }).expect(409);
        const { body } = await request
            .get('/account/users')
            .set('Authorization', admin)
            .expect(200);
        assert(body.users.some((user) => user.email === email));
        for (const user of body.users) {
            assert.deepEqual(Object.keys(user).sort(), ['created_at', 'email', 'username']);
        }
        member = await signIn(email, password);
    });

    it('restricts user management to the admin session', async function () {
        const { body } = await request
            .post('/accessKeys')
            .set('Authorization', admin)
            .send({
                createdBy: 'test',
                friendlyName: 'console-automation',
                ttl: 60000,
                description: 'test',
            })
            .expect(200);
        for (const token of [member, 'Bearer ' + body.accessKey.name]) {
            await request.get('/account/users').set('Authorization', token).expect(403);
            await request
                .post('/account/users')
                .set('Authorization', token)
                .send({ email: 'blocked@example.com', password })
                .expect(403);
        }
    });

    it('keeps deployment and collaborator management with the app owner', async function () {
        const url = '/apps/ConsoleHarmony';
        await request
            .post('/apps')
            .set('Authorization', admin)
            .send({ name: 'ConsoleHarmony', os: 'harmony', platform: 'react-native' })
            .expect(200);
        await request
            .post(url + '/collaborators/' + email)
            .set('Authorization', admin)
            .expect(200);
        const { body } = await request.get('/apps').set('Authorization', member).expect(200);
        assert.equal(body.apps[0].os, 'Harmony');
        assert.equal(body.apps[0].collaborators[email].permission, 'Collaborator');
        await request
            .post(url + '/deployments')
            .set('Authorization', member)
            .send({ name: 'Blocked' })
            .expect(406);
        await request
            .delete(url + '/collaborators/' + email)
            .set('Authorization', admin)
            .expect(200);
        await request
            .get(url + '/deployments')
            .set('Authorization', member)
            .expect(406);
        await request.delete(url).set('Authorization', admin).expect(200);
    });
});

describe('Console ZIP releases', function () {
    const { ZipFile } = require('yazl');
    const { config } = require('../../../bin/core/config');
    const { once } = require('node:events');
    let admin;
    before(async function () {
        admin = await signIn('admin', '123456');
    });
    it('keeps self registration closed while the administrator can create accounts', async function () {
        const previous = config.common.allowRegistration;
        config.common.allowRegistration = false;
        try {
            await request.post('/users/registerCode').send({}).expect(403);
            await request.post('/users').send({}).expect(403);
            await request.get('/account/users').set('Authorization', admin).expect(200);
            await request.get('/account/users').expect(401);
        } finally {
            config.common.allowRegistration = previous;
        }
    });
    async function bundle(...entries) {
        const zip = new ZipFile();
        const chunks = [];
        zip.outputStream.on('data', (data) => chunks.push(data));
        for (const entry of entries) zip.addBuffer(Buffer.from('console.log("test")'), entry);
        zip.end();
        await once(zip.outputStream, 'end');
        return Buffer.concat(chunks);
    }
    it('accepts a single Harmony CLI entry and rejects layouts the SDK cannot resolve', async function () {
        const name = 'Console-Harmony-CLI';
        await request
            .post('/apps')
            .set('Authorization', admin)
            .send({ name, os: 'Harmony', platform: 'React-Native' })
            .expect(200);
        async function publish(status, ...entries) {
            await request
                .post('/apps/' + name + '/deployments/Staging/release')
                .set('Authorization', admin)
                .field('packageInfo', JSON.stringify({ appVersion: '1.1.0' }))
                .attach('package', await bundle(...entries), 'package.zip')
                .expect(status);
        }
        try {
            await publish(406, 'outer/inner/bundle.harmony.js');
            await publish(406, 'bundle.harmony.js', 'ota/index.harmony.bundle');
            await publish(406, 'ota/bundle.harmony.js', 'other/bundle.harmony.js');
            await publish(406, '__MACOSX/bundle.harmony.js');
            await publish(200, 'ota/bundle.harmony.js', 'ota/__packages/icon.png');
            await publish(200, 'next/index.harmony.bundle');
        } finally {
            await request.delete('/apps/' + name).set('Authorization', admin).expect(200);
        }
    });
    for (const [os, entry] of [
        ['Harmony', 'bundle.harmony.js'],
        ['Android', 'index.android.bundle'],
        ['iOS', 'main.jsbundle'],
        ['Android', 'bundle.harmony.js'],
    ]) {
        it('checks ' + entry + ' before publishing to ' + os, async function () {
            const name = 'Console-' + os + '-' + entry;
            const base = '/apps/' + name + '/deployments/Staging';
            await request
                .post('/apps')
                .set('Authorization', admin)
                .send({ name, os, platform: 'React-Native' })
                .expect(200);
            async function publish(filename, code) {
                const info = { bundleName: entry, appVersion: '1.1.0', rollout: 10 };
                await request
                    .post(base + '/release')
                    .set('Authorization', admin)
                    .field('packageInfo', JSON.stringify(info))
                    .attach('package', await bundle(filename), 'web.zip')
                    .expect(code);
            }
            await publish('wrong/' + entry, 406);
            await publish(entry, 200);
            const history = async (offset = 0) =>
                (
                    await request
                        .get(base + '/history?offset=' + offset)
                        .set('Authorization', admin)
                        .expect(200)
                ).body.history;
            const [first] = await history();
            assert.equal(first.rollout, 10);
            await request
                .patch(base + '/release')
                .set('Authorization', admin)
                .send({ packageInfo: { appVersion: null, label: first.label, rollout: 100 } })
                .expect(200);
            const [updated] = await history();
            assert.equal(updated.uploadTime, first.uploadTime);
            assert.equal(updated.rollout, 100);
            assert.equal((await history(1)).length, 0);
            await request
                .delete('/apps/' + name)
                .set('Authorization', admin)
                .expect(200);
        });
    }
});
