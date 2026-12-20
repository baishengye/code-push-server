const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const request = require('supertest')(require('../../../bin/app').app);
const { Deployments } = require('../../../bin/models/deployments');
const { LogReportDeploy } = require('../../../bin/models/log_report_deploy');
const { Packages } = require('../../../bin/models/packages');
const { PackagesMetrics } = require('../../../bin/models/packages_metrics');
const { Apps } = require('../../../bin/models/apps');

const modern = '/v0.1/public/codepush/report_status/deploy';
const legacy = '/reportStatus/deploy';
const success = 'DeploymentSucceeded';
const failure = 'DeploymentFailed';

async function deployment(app) {
    const key = randomUUID();
    const dep = await Deployments.create({ appid: app.id, deployment_key: key });
    const ids = {};
    for (const label of ['v1', 'v2', 'v3']) {
        const pkg = await Packages.create({ deployment_id: dep.id, label });
        await PackagesMetrics.create({ package_id: pkg.id });
        ids[label] = pkg.id;
    }
    return { key, ids };
}

function report(dep, device, label, previous, status = success) {
    return request
        .post(modern)
        .send({
            deployment_key: dep.key,
            client_unique_id: device,
            app_version: '1.1.0',
            label,
            status: label ? status : undefined,
            previous_label_or_app_version: previous,
            previous_deployment_key: previous ? dep.key : undefined,
        })
        .expect(200, 'OK');
}

async function metrics(dep, label, active, installed, failed = 0) {
    const row = await PackagesMetrics.findOne({ where: { package_id: dep.ids[label] } });
    assert.deepEqual([row.active, row.installed, row.failed], [active, installed, failed], label);
}

describe('CodePush deployment metrics', function () {
    let app;
    let stage;

    beforeEach(async function () {
        app = await Apps.create({ name: randomUUID() });
        stage = await deployment(app);
    });

    it('transfers one of two devices exactly once even with concurrent SDK retries', async function () {
        await Promise.all(Array.from({ length: 6 }, () => report(stage, 'a', 'v1', '1.1.0')));
        await report(stage, 'b', 'v1');
        await metrics(stage, 'v1', 2, 2);
        await Promise.all(Array.from({ length: 6 }, () => report(stage, 'a', 'v2', 'v1')));
        await report(stage, 'a', 'v1', '1.1.0');
        await metrics(stage, 'v1', 1, 2);
        await metrics(stage, 'v2', 1, 1);
        const rows = await LogReportDeploy.findAll({
            where: { appid: app.id },
            order: [['id', 'ASC']],
        });
        assert.equal(rows.length, 3);
        assert.equal(rows[2].previous_label, 'v1');
        assert.equal(rows[2].previous_deployment_key, stage.key);
    });

    it('keeps the good package on rollback and accepts the next success without previous fields', async function () {
        await report(stage, 'a', 'v1');
        await Promise.all(Array.from({ length: 4 }, () => report(stage, 'a', 'v2', 'v1', failure)));
        await metrics(stage, 'v1', 1, 1);
        await metrics(stage, 'v2', 0, 1, 1);
        await report(stage, 'a', 'v3');
        await report(stage, 'a', 'v2', 'v1', failure);
        await metrics(stage, 'v1', 0, 1);
        await metrics(stage, 'v2', 0, 1, 1);
        await metrics(stage, 'v3', 1, 1);
    });

    it('supports camelCase and keeps the same device independent across apps', async function () {
        const prod = await deployment(app);
        const other = await deployment(await Apps.create({ name: randomUUID() }));
        await report(other, 'a', 'v1');
        await report(stage, 'a', 'v2');
        await request
            .post(legacy)
            .send({
                deploymentKey: prod.key,
                clientUniqueId: 'a',
                label: 'v1',
                status: success,
                previousDeploymentKey: stage.key,
                previousLabelOrAppVersion: 'v2',
            })
            .expect(200, 'OK');
        const row = await LogReportDeploy.findOne({ where: { package_id: prod.ids.v1 } });
        assert.equal(row.previous_label, 'v2');
        assert.equal(row.previous_deployment_key, stage.key);
        await metrics(stage, 'v2', 0, 1);
        await metrics(prod, 'v1', 1, 1);
        await metrics(other, 'v1', 1, 1);
    });

    it('serializes opposite switches and ignores stale previous labels on another device', async function () {
        const prod = await deployment(app);
        await report(stage, 'a', 'v1');
        await report(prod, 'b', 'v1');
        await Promise.all([report(prod, 'a', 'v1'), report(stage, 'b', 'v1')]);
        await report(stage, 'c', 'v2', 'v1');
        await metrics(stage, 'v1', 1, 2);
        await metrics(prod, 'v1', 1, 2);
        await metrics(stage, 'v2', 1, 1);
    });

    it('clears only the reporting device on a binary launch, once', async function () {
        await report(stage, 'a', 'v1');
        await report(stage, 'b', 'v1');
        await report(stage, 'a', undefined, 'v1');
        await report(stage, 'a', undefined, 'v1');
        await metrics(stage, 'v1', 1, 2);
        await report(stage, 'a', 'v2', '1.1.0');
        await metrics(stage, 'v1', 1, 2);
        await metrics(stage, 'v2', 1, 1);
    });

    it('does not credit anonymous reports or deduct from an unrelated device', async function () {
        await report(stage, 'a', 'v1');
        await report(stage, undefined, 'v2', 'v1');
        await report(stage, '', 'v2', 'v1', failure);
        await metrics(stage, 'v1', 1, 1);
        await metrics(stage, 'v2', 0, 2, 1);
    });

    it('rolls back the log and returns an error when target metrics are missing', async function () {
        await report(stage, 'a', 'v1');
        const where = { package_id: stage.ids.v2 };
        await PackagesMetrics.destroy({ where });
        await request
            .post(modern)
            .send({
                deployment_key: stage.key,
                client_unique_id: 'a',
                label: 'v2',
                status: success,
            })
            .expect(500);
        assert.equal(await LogReportDeploy.count({ where }), 0);
        await metrics(stage, 'v1', 1, 1);
        await PackagesMetrics.restore({ where });
        await report(stage, 'a', 'v2', 'v1');
        await metrics(stage, 'v1', 0, 1);
        await metrics(stage, 'v2', 1, 1);
    });
});
