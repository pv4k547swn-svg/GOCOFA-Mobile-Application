import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import { assertConfig, config } from './config.js';
import { promoteExistingAccountToAdmin } from './admin-bootstrap.js';
import { pool } from './db.js';

const migrationsDirectory = new URL('./migrations/', import.meta.url);

async function migrate() {
  assertConfig();
  const migrationFiles = (await readdir(fileURLToPath(migrationsDirectory)))
    .filter((file) => /^\d+_[a-z0-9_-]+\.sql$/i.test(file))
    .sort();
  if (migrationFiles.length === 0) {
    throw new Error('No database migrations were found.');
  }

  try {
    const client = await pool.connect();
    try {
      await client.query(`
        CREATE TABLE IF NOT EXISTS schema_migrations (
          name TEXT PRIMARY KEY,
          applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `);

      for (const migrationFile of migrationFiles) {
        const migrationName = migrationFile.replace(/\.sql$/i, '');
        const migrationSql = await readFile(
          fileURLToPath(new URL(migrationFile, migrationsDirectory)),
          'utf8',
        );

        await client.query('BEGIN');
        try {
          const applied = await client.query(
            'SELECT 1 FROM schema_migrations WHERE name = $1',
            [migrationName],
          );
          if (applied.rowCount === 0) {
            await client.query(migrationSql);
            await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [
              migrationName,
            ]);
            console.info(`Migration ${migrationName} applied.`);
          } else {
            console.info(`Migration ${migrationName} is up to date.`);
          }
          await client.query('COMMIT');
        } catch (error) {
          await client.query('ROLLBACK');
          throw error;
        }
      }
    } finally {
      client.release();
    }

    if (config.adminBootstrapEmail) {
      const result = await promoteExistingAccountToAdmin(pool, config.adminBootstrapEmail);
      console.info(
        result === 'promoted'
          ? 'Configured account is now an administrator.'
          : 'Configured account is already an administrator.',
      );
    }
  } finally {
    await pool.end();
  }
}

migrate().catch((error) => {
  console.error('Database migration failed:', error instanceof Error ? error.message : 'Unknown error');
  process.exitCode = 1;
});
