import * as SQLite from 'expo-sqlite';

let databasePromise: Promise<SQLite.SQLiteDatabase> | null = null;

export function getOfflineDatabase() {
  databasePromise ??= SQLite.openDatabaseAsync('gocofa-offline.db').then(async (database) => {
    await database.execAsync(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS offline_cache (
        user_id TEXT NOT NULL,
        url TEXT NOT NULL,
        body TEXT NOT NULL,
        headers TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (user_id, url)
      );
      CREATE TABLE IF NOT EXISTS offline_mutations (
        id TEXT PRIMARY KEY NOT NULL,
        local_record_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        path TEXT NOT NULL,
        body TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('pending', 'needs_review')),
        created_at TEXT NOT NULL,
        last_error TEXT
      );
      CREATE INDEX IF NOT EXISTS offline_mutations_user_created_idx
        ON offline_mutations(user_id, created_at);
      CREATE TABLE IF NOT EXISTS offline_images (
        id TEXT PRIMARY KEY NOT NULL,
        user_id TEXT NOT NULL,
        uri TEXT NOT NULL,
        file_name TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        scope TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS offline_id_mappings (
        user_id TEXT NOT NULL,
        local_id TEXT NOT NULL,
        server_id TEXT NOT NULL,
        PRIMARY KEY (user_id, local_id)
      );
    `);
    const mutationColumns = await database.getAllAsync<{ name: string }>(
      'PRAGMA table_info(offline_mutations)',
    );
    if (!mutationColumns.some((column) => column.name === 'local_record_id')) {
      await database.execAsync(
        'ALTER TABLE offline_mutations ADD COLUMN local_record_id TEXT',
      );
      await database.runAsync(
        'UPDATE offline_mutations SET local_record_id = id WHERE local_record_id IS NULL',
      );
    }
    return database;
  });
  return databasePromise;
}
