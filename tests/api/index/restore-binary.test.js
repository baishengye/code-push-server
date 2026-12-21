const assert = require('node:assert/strict');
const { once } = require('node:events');
const { ZipFile } = require('yazl');
const request = require('supertest')(require('../../../bin/app').app);
const { config } = require('../../../bin/core/config');
const { Packages } = require('../../../bin/models/packages');
const { PackagesDiff } = require('../../../bin/models/packages_diff');

const app = '/apps/RestoreBinary';
const staging = app + '/deployments/Staging';
const production = app + '/deployments/Production';
const api = '/v0.1/public/codepush/';
const version = '1.1.0';
let admin;
let key;
let prodKey;

async function publish(content, appVersion = version, base = staging, status = 200) {
    const zip = new ZipFile();
    const chunks = [];
    zip.outputStream.on('data', (data) => chunks.push(data));
    zip.addBuffer(Buffer.from(content), 'index.android.bundle');
    zip.end();
    await once(zip.outputStream, 'end');
    await request
        .post(base + '/release')
        .set('Authorization', admin)
        .field('packageInfo', JSON.stringify({ appVersion, rollout: 10 }))
        .attach('package', Buffer.concat(chunks), 'app.zip')
        .expect(status);
}

async function history() {
    return (
        await request
            .get(staging + '/history')
            .set('Authorization', admin)
            .expect(200)
    ).body.history;
}

async function check(opts = {}) {
    const { body } = await request
        .get(api + 'update_check')
        .query({
            deployment_key: key,
            app_version: version,
            client_unique_id: 'test-device',
            label: 'v1',
            package_hash: 'old-hash',
            ...opts,
        })
        .expect(200)
        .expect('Cache-Control', 'no-store');
    return body.update_info;
}

function restore(label, appVersion = version) {
    return request
        .post(staging + '/restore-binary')
        .set('Authorization', admin)
        .send({ label, appVersion });
}

describe('Restore the built-in bundle', function () {
    const beforeCache = config.common.updateCheckCache;
    before(async function () {
        config.common.updateCheckCache = true;
        const { body } = await request
            .post('/auth/login')
            .send({ account: 'admin', password: '123456' })
            .expect(200);
        admin = 'Bearer ' + body.results.tokens;
        await request
            .post('/apps')
            .set('Authorization', admin)
            .send({ name: 'RestoreBinary', os: 'Android', platform: 'React-Native' })
            .expect(200);
        const { deployments } = (
            await request
                .get(app + '/deployments')
                .set('Authorization', admin)
                .expect(200)
        ).body;
        key = deployments.find((d) => d.name === 'Staging').key;
        prodKey = deployments.find((d) => d.name === 'Production').key;
        await publish('production', version, production);
        await publish('withdrawn');
        await publish('second binary', '2.0.0');
    });
    after(async function () {
        config.common.updateCheckCache = beforeCache;
        await request.delete(app).set('Authorization', admin);
    });

    it('requires authentication, scope and the current label for that range', async function () {
        await request
            .post(staging + '/restore-binary')
            .send({ label: 'v1', appVersion: version })
            .expect(401);
        await restore('').expect(400);
        await restore('v2').expect(406);
        await restore('v1', '1.0.0').expect(406);
        await restore('v1', '*').expect(406);
        assert.equal((await history()).length, 2);
    });

    it('serializes concurrent requests without creating duplicate releases or stale cache hits', async function () {
        assert.equal((await check()).label, 'v1');
        const replies = await Promise.all([restore('v1'), restore('v1')]);
        assert.deepEqual(replies.map((r) => r.status).sort(), [200, 406]);
        const result = await check();
        assert.equal(result.should_run_binary_version, true);
        assert.equal(result.is_available, false);
        assert.equal(result.is_disabled, false);
        assert.equal(result.label, 'v3');
        assert.equal(result.target_binary_range, version);
        assert.equal(result.download_url, '');
        assert.equal(result.package_hash, '');
        const [entry, second, first] = await history();
        assert.equal(entry.releaseMethod, 'RestoreBinary');
        assert.equal(entry.originalLabel, 'v1');
        assert.equal(entry.isCurrentForVersion, true);
        assert.equal(second.isCurrentForVersion, true);
        assert.equal(first.isCurrentForVersion, false);
        assert.equal(entry.blobUrl, '');
        assert.equal(entry.manifestBlobUrl, '');
        assert.equal(entry.size, 0);
    });

    it('targets all installed OTAs but leaves the binary, other deployments and versions alone', async function () {
        assert.equal((await check({ label: 'v10' })).should_run_binary_version, true);
        for (const opts of [
            { label: '', package_hash: '' },
            { label: '', package_hash: 'ios-binary' },
        ]) {
            const binary = await check(opts);
            assert.equal(binary.should_run_binary_version, false);
            assert.equal(binary.is_available, false);
        }
        assert.equal((await check({ deployment_key: prodKey })).should_run_binary_version, false);
        assert.equal((await check({ app_version: '2.0.0' })).label, 'v2');
        const legacy = await request
            .get('/updateCheck')
            .query({
                deploymentKey: key,
                appVersion: version,
                label: 'v1',
                packageHash: 'old-hash',
            })
            .expect(200);
        assert.equal(legacy.body.updateInfo.shouldRunBinaryVersion, true);
        assert.equal(legacy.body.updateInfo.isAvailable, false);
    });

    it('keeps the instruction out of promotions, package edits, downloads and rollback targets', async function () {
        await restore('v3').expect(406);
        await request
            .post(staging + '/promote/Production')
            .set('Authorization', admin)
            .send({ packageInfo: { label: 'v3' } })
            .expect(406);
        await request
            .patch(staging + '/release')
            .set('Authorization', admin)
            .send({ packageInfo: { appVersion: null, label: 'v3', rollout: 50 } })
            .expect(406);
        await request
            .post(staging + '/rollback/v1')
            .set('Authorization', admin)
            .expect(406);
        await request
            .post(staging + '/rollback/v3')
            .set('Authorization', admin)
            .expect(406);
        await publish('withdrawn', version, staging, 406);
        assert.equal((await check()).should_run_binary_version, true);
    });

    it('accepts a binary launch report, releases the active device and accepts a new fix', async function () {
        const client = { deployment_key: key, app_version: version, client_unique_id: 'phone' };
        const report = (body) =>
            request
                .post(api + 'report_status/deploy')
                .send({ ...client, ...body })
                .expect(200);
        const metrics = async () =>
            (await request.get(staging + '/metrics').set('Authorization', admin)).body.metrics;
        await report({ label: 'v1', status: 'DeploymentSucceeded' });
        assert.equal((await metrics()).v1.active, 1);
        await report({ previous_label_or_app_version: 'v1' });
        assert.equal((await metrics()).v1.active, 0);
        assert.equal((await metrics()).v3.installed, 0);
        await publish('corrected');
        const fix = await check();
        assert.equal(fix.should_run_binary_version, false);
        assert.equal(fix.label, 'v4');
        assert.match(fix.download_url, /^https?:/);
        await request
            .post(staging + '/rollback/v3')
            .set('Authorization', admin)
            .expect(406);
        const [entry, restoreEntry] = await history();
        assert.equal(entry.isCurrentForVersion, true);
        assert.equal(restoreEntry.isCurrentForVersion, false);
        const pkg = await Packages.findOne({ where: { package_hash: entry.packageHash } });
        assert.equal(
            await PackagesDiff.count({
                where: { package_id: pkg.id, diff_against_package_hash: '' },
            }),
            0,
        );
    });

    it('matches a native version range and keeps a later, more specific release available', async function () {
        await publish('range', '3.1.*');
        await publish('specific', '3.1.5');
        const [specific, range] = await history();
        await restore(range.label, '3.1.*').expect(200);
        for (const app_version of ['3.1.0', '3.1.9']) {
            const result = await check({ app_version });
            assert.equal(result.should_run_binary_version, true);
            assert.equal(result.target_binary_range, app_version);
        }
        const other = await check({ app_version: '3.1.5' });
        assert.equal(other.label, specific.label);
        assert.equal(other.should_run_binary_version, false);
        assert.equal((await check({ app_version: '3.2.0' })).should_run_binary_version, false);
    });
});
