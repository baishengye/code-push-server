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
    .command('upgrade', '升级 PostgreSQL 数据库并校正活跃设备数')
    .option('dbname', { default: config.db.database })
    .option('dbhost', { default: config.db.host })
    .option('dbport', { default: config.db.port })
    .option('dbuser', { default: config.db.username })
    .option('dbpassword', { type: 'string', default: config.db.password })
    .demandCommand(1, 1)
    .strict()
    .parseSync();

function readSql(filename: string) {
    return fs.readFileSync(path.resolve(__dirname, '../sql', filename), 'utf8');
}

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
            const version = result.rows[0]?.version;
            if (version === '0.5.0' && args._[0] === 'upgrade') {
                await client.query(readSql('postgres-0.5.1.sql'));
                await client.query('UPDATE versions SET version = $1 WHERE type = 1', [
                    CURRENT_DB_VERSION,
                ]);
            } else if (version !== CURRENT_DB_VERSION) {
                throw new Error('Unexpected PostgreSQL schema version. Use upgrade for 0.5.0.');
            }
        } else {
            if (args._[0] !== 'init') throw new Error('Run init first.');
            // This branch uses the documented bootstrap account only for a new database.
            const password = process.env.ADMIN_PASSWORD || '123456';
            if (!process.env.ADMIN_PASSWORD) {
                process.stderr.write(
                    'Using default admin credentials. Change them before public deployment.\n',
                );
            }
            await client.query(readSql('postgres.sql'));
            await client.query(readSql('postgres-0.5.1.sql'));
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
