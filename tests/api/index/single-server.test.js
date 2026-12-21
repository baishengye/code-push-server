const assert = require('node:assert/strict');
const { config } = require('../../../bin/core/config');
const { clientDownloadUrl } = require('../../../bin/core/utils/common');

describe('One CodePush server for LAN and USB clients', function () {
    it('uses the configured loopback download path only for the USB endpoint', function () {
        const before = config.local.loopbackDownloadUrl;
        const base = config.local.downloadUrl;
        const file = '/ab/abc';
        try {
            const loopback = 'http://127.0.0.1:13000/download';
            config.local.loopbackDownloadUrl = loopback;
            assert.equal(clientDownloadUrl(base + file, '127.0.0.1:13000'), loopback + file);
            for (const host of ['192.168.0.3:13000', '127.0.0.1:9999', 'other.test', undefined]) {
                assert.equal(clientDownloadUrl(base + file, host), base + file);
            }
            assert.equal(clientDownloadUrl('', '127.0.0.1:13000'), '');
            const external = 'https://cdn.example.com/file';
            assert.equal(clientDownloadUrl(external, '127.0.0.1:13000'), external);
            config.local.loopbackDownloadUrl = undefined;
            assert.equal(clientDownloadUrl(base + file, '127.0.0.1:13000'), base + file);
        } finally {
            config.local.loopbackDownloadUrl = before;
        }
    });
});
