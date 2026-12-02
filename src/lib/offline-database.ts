import type * as SQLite from 'expo-sqlite';

export function getOfflineDatabase(): Promise<SQLite.SQLiteDatabase> {
  throw new Error('Persistent offline storage is unavailable on this platform.');
}
