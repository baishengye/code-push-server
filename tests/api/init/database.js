const { execFileSync } = require('child_process');
const assert = require('node:assert/strict');
const { readFileSync } = require('fs');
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

    it('rebuilds active from the last success per app and device on a 0.5.0 schema', async function () {
        const { database, username, host, port, password } = config.db;
        const client = new Client({ database, user: username, host, port, password });
        await client.connect();
        try {
            await client.query('BEGIN');
            await client.query('CREATE SCHEMA migration_test');
            await client.query('SET LOCAL search_path TO migration_test');
            await client.query(readFileSync('sql/postgres.sql', 'utf8'));
            await client.query(`
                INSERT INTO deployments (id, appid, deployment_key)
                    VALUES (1, 1, 'staging'), (2, 1, 'production'), (3, 2, 'other');
                INSERT INTO packages (id, deployment_id)
                    VALUES (1, 1), (2, 2), (3, 2), (4, 3);
                INSERT INTO packages_metrics (package_id, active, installed, failed, downloaded)
                    SELECT id, 9, 4, 1, 6 FROM packages;
                INSERT INTO log_report_deploy (package_id, client_unique_id, status)
                    VALUES (1, 'a', 1), (2, 'a', 1), (2, 'a', 1), (3, 'a', 2),
                           (1, 'b', 1), (1, 'c', 1), (3, '', 1), (4, 'a', 1);
            `);
            await client.query(readFileSync('sql/postgres-0.5.1.sql', 'utf8'));
            const result = await client.query(
                'SELECT active, installed, failed, downloaded FROM packages_metrics ORDER BY package_id',
            );
            assert.deepEqual(
                result.rows.map((row) => row.active),
                [2, 1, 0, 1],
            );
            for (const row of result.rows) {
                assert.deepEqual([row.installed, row.failed, row.downloaded], [4, 1, 6]);
            }
        } finally {
            await client.query('ROLLBACK');
            await client.end();
        }
    });
});
