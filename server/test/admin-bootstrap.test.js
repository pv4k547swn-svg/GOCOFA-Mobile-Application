import assert from 'node:assert/strict';
import test from 'node:test';

import { promoteExistingAccountToAdmin } from '../src/admin-bootstrap.js';

function createPool(account) {
  const statements = [];
  return {
    statements,
    async connect() {
      return {
        async query(sql, values) {
          statements.push({ sql, values });
          if (sql.includes('SELECT users.id')) {
            return { rows: account ? [{ ...account }] : [] };
          }
          if (sql.startsWith('UPDATE users')) {
            account.role_name = 'admin';
            return { rowCount: 1, rows: [] };
          }
          return { rows: [] };
        },
        release() {},
      };
    },
  };
}

test('bootstrap promotes a matching existing account', async () => {
  const account = { id: 'user-id', role_name: 'user' };
  const pool = createPool(account);

  const result = await promoteExistingAccountToAdmin(pool, 'Admin@Example.com');

  assert.equal(result, 'promoted');
  assert.equal(account.role_name, 'admin');
  assert.deepEqual(pool.statements.find(({ sql }) => sql.includes('SELECT users.id')).values, [
    'Admin@Example.com',
  ]);
});

test('bootstrap leaves an existing admin unchanged', async () => {
  const pool = createPool({ id: 'admin-id', role_name: 'admin' });

  const result = await promoteExistingAccountToAdmin(pool, 'admin@example.com');

  assert.equal(result, 'already-admin');
  assert.equal(pool.statements.some(({ sql }) => sql.startsWith('UPDATE users')), false);
});

test('bootstrap rejects missing accounts and rolls back', async () => {
  const pool = createPool(null);

  await assert.rejects(
    promoteExistingAccountToAdmin(pool, 'missing@example.com'),
    /No existing account matches/,
  );
  assert.equal(pool.statements.at(-1).sql, 'ROLLBACK');
});
