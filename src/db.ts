#!/usr/bin/env node
import fs from 'fs';
import path from 'path';
import { Client } from 'pg';
import yargs from 'yargs';
import { config } from './core/config';
import { CURRENT_DB_VERSION } from './core/const';
import { passwordHashSync, randToken } from './core/utils/security';

const args = yargs
    .command('init', '初始化已创建的 PostgreSQL 数据库')
    .command('upgrade', '检查 PostgreSQL 数据库版本')
    .option('dbname', { default: config.db.database })
    .option('dbhost', { default: config.db.host })
    .option('dbport', { default: config.db.port })
    .option('dbuser', { default: config.db.username })
    .option('dbpassword', { type: 'string', default: config.db.password })
    .demandCommand(1, 1)
    .strict()
    .parseSync();

async function main() {
    const client = new Client({
        database: args.dbname,
        host: args.dbhost,
        port: args.dbport,
        user: args.dbuser,
        password: args.dbpassword,
    });
    await client.connect();
    try {
        await client.query('BEGIN');
        await client.query("SELECT pg_advisory_xact_lock(hashtext('codepush-schema'))");
        const schema = await client.query("SELECT to_regclass('versions') AS name");
        if (schema.rows[0].name) {
            const result = await client.query('SELECT version FROM versions WHERE type = 1');
            if (result.rows[0]?.version !== CURRENT_DB_VERSION) {
                throw new Error('Unsupported PostgreSQL schema version. Migration required.');
            }
        } else {
            if (args._[0] !== 'init') throw new Error('Run init first.');
            const password = process.env.ADMIN_PASSWORD;
            if (!password) throw new Error('ADMIN_PASSWORD is required for initial setup.');
            await client.query(
                fs.readFileSync(path.resolve(__dirname, '../sql/postgres.sql'), 'utf8'),
            );
            await client.query(
                'INSERT INTO users (username, password, email, identical, ack_code, created_at) VALUES ($1, $2, $3, $4, $5, NOW())',
                [
                    'admin',
                    passwordHashSync(password),
                    process.env.ADMIN_EMAIL || 'admin@example.invalid',
                    randToken(9),
                    randToken(5),
                ],
            );
            await client.query('INSERT INTO versions (type, version) VALUES (1, $1)', [
                CURRENT_DB_VERSION,
            ]);
        }
        await client.query('COMMIT');
        process.stdout.write(`PostgreSQL schema ready: ${CURRENT_DB_VERSION}\n`);
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally {
        await client.end();
    }
}

main().catch((error) => {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
});
