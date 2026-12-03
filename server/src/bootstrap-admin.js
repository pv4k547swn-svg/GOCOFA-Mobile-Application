import { pool } from './db.js';
import { promoteExistingAccountToAdmin } from './admin-bootstrap.js';

try {
  const result = await promoteExistingAccountToAdmin(pool, process.env.ADMIN_BOOTSTRAP_EMAIL);
  console.info(
    result === 'promoted'
      ? 'Configured account is now an administrator.'
      : 'Configured account is already an administrator.',
  );
} catch (error) {
  console.error(
    'Admin bootstrap failed:',
    error instanceof Error ? error.message : 'Unknown error',
  );
  process.exitCode = 1;
} finally {
  await pool.end();
}
