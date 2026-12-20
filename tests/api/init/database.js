const { execFileSync } = require('child_process');
const { Client } = require('pg');
const { config } = require('../../../bin/core/config');

describe('PostgreSQL test database', function () {
    it('creates a fresh isolated schema and admin', async function () {
        const { database, username, host, port, password } = config.db;
        if (!/^codepush_test_[a-z0-9_]+$/.test(database) || process.env.NODE_ENV !== 'test') {
            throw new Error('Use NODE_ENV=test and a fresh RDS_DATABASE=codepush_test_<id>');
        }
        const client = new Client({ database: 'postgres', user: username, host, port, password });
        await client.connect();
        try {
            await client.query(`CREATE DATABASE "${database}"`);
        } finally {
            await client.end();
        }
        execFileSync(process.execPath, ['bin/db.js', 'init'], {
            env: { ...process.env, ADMIN_EMAIL: 'lisong2010@gmail.com', ADMIN_PASSWORD: '123456' },
            stdio: 'inherit',
        });
    });
});
