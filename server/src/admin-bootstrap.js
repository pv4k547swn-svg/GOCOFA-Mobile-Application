export async function promoteExistingAccountToAdmin(pool, email) {
  if (typeof email !== 'string' || !email.trim()) {
    throw new Error('ADMIN_BOOTSTRAP_EMAIL must be set.');
  }

  const client = await pool.connect();
  let transactionStarted = false;
  try {
    await client.query('BEGIN');
    transactionStarted = true;
    const result = await client.query(
      `SELECT users.id, roles.name AS role_name
       FROM users
       JOIN roles ON roles.id = users.role_id
       WHERE LOWER(users.email) = LOWER($1)
       FOR UPDATE OF users`,
      [email.trim()],
    );

    if (result.rows.length === 0) {
      throw new Error('No existing account matches ADMIN_BOOTSTRAP_EMAIL.');
    }
    if (result.rows.length > 1) {
      throw new Error('ADMIN_BOOTSTRAP_EMAIL matches multiple accounts; resolve duplicates first.');
    }

    const [account] = result.rows;
    if (account.role_name === 'admin') {
      await client.query('COMMIT');
      return 'already-admin';
    }

    await client.query(
      `UPDATE users
       SET role_id = (SELECT id FROM roles WHERE name = 'admin')
       WHERE id = $1`,
      [account.id],
    );
    await client.query('COMMIT');
    return 'promoted';
  } catch (error) {
    if (transactionStarted) {
      await client.query('ROLLBACK');
    }
    throw error;
  } finally {
    client.release();
  }
}
