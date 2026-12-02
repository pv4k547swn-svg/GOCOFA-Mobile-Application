import bcrypt from 'bcryptjs';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import jwt from 'jsonwebtoken';
import { createHash, randomBytes } from 'node:crypto';

import { config } from './config.js';
import { sendPasswordResetEmail } from './email.js';
import { requireAuth } from './middleware/auth.js';
import {
  parseLoginInput,
  parsePasswordChangeInput,
  parsePasswordResetInput,
  parsePasswordResetRequestInput,
  parseSignupInput,
  parseUserProfileInput,
  parseUserProfilePhotoInput,
  ValidationError,
} from './validation.js';

const router = Router();
const passwordCost = 12;
const dummyPasswordHash = await bcrypt.hash(randomBytes(32).toString('hex'), passwordCost);

const authRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts. Try again later.' },
});

const passwordResetRequestRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many password reset attempts. Try again later.' },
});

const passwordResetRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many password reset attempts. Try again later.' },
});

const passwordResetMessage =
  'If an account matches those details, a password reset link has been sent.';

function hashResetToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

function createToken(userId) {
  return jwt.sign({}, config.jwtSecret, {
    subject: userId,
    issuer: 'gocofa-api',
    audience: 'gocofa-app',
    expiresIn: '1h',
  });
}

function safeUser(row) {
  const user = {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    phone: row.phone,
    role: row.role_name,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    profilePhoto: row.profile_photo_secure_url && row.profile_photo_public_id
      ? {
          secureUrl: row.profile_photo_secure_url,
          publicId: row.profile_photo_public_id,
        }
      : null,
  };
  if (Array.isArray(row.permissions)) {
    user.permissions = row.permissions;
  }
  return user;
}

function validationResponse(error, response) {
  if (error instanceof ValidationError) {
    response.status(400).json({ error: error.message });
    return true;
  }
  return false;
}

router.post('/signup', authRateLimit, async (request, response) => {
  let input;
  try {
    input = parseSignupInput(request.body);
  } catch (error) {
    if (validationResponse(error, response)) return;
    throw error;
  }

  const passwordHash = await bcrypt.hash(input.password, passwordCost);
  let result;
  try {
    result = await request.app.locals.pool.query(
      `INSERT INTO users (full_name, email, phone, password_hash, role_id)
       VALUES ($1, $2, $3, $4, (SELECT id FROM roles WHERE name = 'user'))
       RETURNING id, full_name, email, phone, created_at, updated_at,
                 profile_photo_secure_url, profile_photo_public_id,
                 'user'::text AS role_name`,
      [input.fullName, input.email, input.phone, passwordHash],
    );
  } catch (error) {
    if (error.code === '23505') {
      return response.status(409).json({
        error: 'An account may already use those details.',
      });
    }
    throw error;
  }

  const user = safeUser(result.rows[0]);
  return response.status(201).json({ token: createToken(user.id), user });
});

router.post('/login', authRateLimit, async (request, response) => {
  let input;
  try {
    input = parseLoginInput(request.body);
  } catch (error) {
    if (validationResponse(error, response)) return;
    throw error;
  }

  const contactColumn = input.email === null ? 'phone' : 'email';
  const contactValue = input.email ?? input.phone;
  const result = await request.app.locals.pool.query(
    `SELECT users.id, users.full_name, users.email, users.phone,
            users.profile_photo_secure_url, users.profile_photo_public_id,
            users.created_at, users.updated_at,
            users.password_hash, roles.name AS role_name
     FROM users
     JOIN roles ON roles.id = users.role_id
     WHERE users.${contactColumn} = $1`,
    [contactValue],
  );
  const row = result.rows[0];
  const passwordMatches = await bcrypt.compare(
    input.password,
    row?.password_hash ?? dummyPasswordHash,
  );

  if (!row || !passwordMatches) {
    return response.status(401).json({ error: 'Invalid email/phone number or password.' });
  }

  const user = safeUser(row);
  return response.json({ token: createToken(user.id), user });
});

router.post('/password/forgot', passwordResetRequestRateLimit, async (request, response) => {
  let input;
  try {
    input = parsePasswordResetRequestInput(request.body);
  } catch (error) {
    if (validationResponse(error, response)) return;
    throw error;
  }

  const contactColumn = input.email === null ? 'phone' : 'email';
  const contactValue = input.email ?? input.phone;
  const result = await request.app.locals.pool.query(
    `SELECT id, full_name, email
     FROM users
     WHERE ${contactColumn} = $1`,
    [contactValue],
  );
  const user = result.rows[0];

  // Always return the same response so the endpoint cannot be used to discover accounts.
  if (!user || !user.email) {
    if (user && !user.email) {
      console.info(
        `Password reset requested for phone-only account ${user.id}; an email address is required to deliver the link.`,
      );
    }
    return response.json({ message: passwordResetMessage });
  }

  const token = randomBytes(32).toString('hex');
  await request.app.locals.pool.query(
    `WITH cleared AS (
       DELETE FROM password_reset_tokens WHERE user_id = $1
     )
     INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
     VALUES ($1, $2, NOW() + INTERVAL '30 minutes')`,
    [user.id, hashResetToken(token)],
  );

  try {
    await sendPasswordResetEmail({ user, token });
  } catch (error) {
    console.error(
      'Unable to send password reset email:',
      error instanceof Error ? error.message : 'Unknown error',
    );
  }

  return response.json({ message: passwordResetMessage });
});

router.post('/password/reset', passwordResetRateLimit, async (request, response) => {
  let input;
  try {
    input = parsePasswordResetInput(request.body);
  } catch (error) {
    if (validationResponse(error, response)) return;
    throw error;
  }

  const tokenResult = await request.app.locals.pool.query(
    `SELECT tokens.user_id, users.password_hash
     FROM password_reset_tokens AS tokens
     JOIN users ON users.id = tokens.user_id
     WHERE tokens.token_hash = $1
       AND tokens.used_at IS NULL
       AND tokens.expires_at > NOW()`,
    [hashResetToken(input.token)],
  );
  const token = tokenResult.rows[0];
  if (!token) {
    return response.status(400).json({
      error: 'This password reset link is invalid or has expired.',
    });
  }

  if (await bcrypt.compare(input.newPassword, token.password_hash)) {
    return response.status(400).json({
      error: 'Choose a new password different from your current password.',
    });
  }

  const consumed = await request.app.locals.pool.query(
    `UPDATE password_reset_tokens
     SET used_at = NOW()
     WHERE token_hash = $1
       AND used_at IS NULL
       AND expires_at > NOW()
     RETURNING user_id`,
    [hashResetToken(input.token)],
  );
  if (consumed.rowCount === 0) {
    return response.status(400).json({
      error: 'This password reset link is invalid or has expired.',
    });
  }

  const passwordHash = await bcrypt.hash(input.newPassword, passwordCost);
  await request.app.locals.pool.query(
    'UPDATE users SET password_hash = $2 WHERE id = $1',
    [token.user_id, passwordHash],
  );
  await request.app.locals.pool.query(
    `UPDATE password_reset_tokens
     SET used_at = COALESCE(used_at, NOW())
     WHERE user_id = $1`,
    [token.user_id],
  );

  return response.json({
    message: 'Your password has been reset. You can now log in.',
  });
});

router.get('/me', requireAuth, async (request, response) => {
  const result = await request.app.locals.pool.query(
    `SELECT users.id, users.full_name, users.email, users.phone,
            users.profile_photo_secure_url, users.profile_photo_public_id,
            users.created_at, users.updated_at,
            roles.name AS role_name,
            COALESCE(
              array_agg(DISTINCT permissions.resource || ':' || permissions.action)
                FILTER (WHERE permissions.id IS NOT NULL),
              ARRAY[]::text[]
            ) AS permissions
     FROM users
     JOIN roles ON roles.id = users.role_id
     LEFT JOIN role_permissions ON role_permissions.role_id = roles.id
     LEFT JOIN permissions ON permissions.id = role_permissions.permission_id
     WHERE users.id = $1
     GROUP BY users.id, users.full_name, users.email, users.phone,
              users.profile_photo_secure_url, users.profile_photo_public_id,
              users.created_at, users.updated_at, roles.name`,
    [request.auth.userId],
  );
  if (!result.rows[0]) {
    return response.status(401).json({ error: 'Authentication required.' });
  }
  return response.json({ user: safeUser(result.rows[0]) });
});

router.put('/profile', requireAuth, async (request, response) => {
  let input;
  try {
    input = parseUserProfileInput(request.body);
  } catch (error) {
    if (validationResponse(error, response)) return;
    throw error;
  }

  const existingResult = await request.app.locals.pool.query(
    `SELECT id, email, phone, password_hash
     FROM users
     WHERE id = $1`,
    [request.auth.userId],
  );
  const existing = existingResult.rows[0];
  if (!existing) {
    return response.status(401).json({ error: 'Authentication required.' });
  }

  if (input.contact) {
    if (
      (existing.email !== null && input.contact.email === null) ||
      (existing.phone !== null && input.contact.phone === null)
    ) {
      return response.status(400).json({
        error: 'You can only change the contact method used to register this account.',
      });
    }
    if (!(await bcrypt.compare(input.currentPassword, existing.password_hash))) {
      return response.status(403).json({ error: 'Current password is incorrect.' });
    }
  }

  const email = input.contact?.email ?? existing.email;
  const phone = input.contact?.phone ?? existing.phone;
  let updated;
  try {
    updated = await request.app.locals.pool.query(
      `UPDATE users
       SET full_name = $2,
           email = $3,
           phone = $4
       WHERE id = $1
       RETURNING id, full_name, email, phone, profile_photo_secure_url,
                 profile_photo_public_id, created_at, updated_at,
                 (SELECT name FROM roles WHERE id = users.role_id) AS role_name`,
      [request.auth.userId, input.fullName, email, phone],
    );
  } catch (error) {
    if (error.code === '23505') {
      return response.status(409).json({
        error: 'An account may already use those contact details.',
      });
    }
    throw error;
  }
  return response.json({ user: safeUser(updated.rows[0]) });
});

router.put('/profile/photo', requireAuth, async (request, response) => {
  let input;
  try {
    input = parseUserProfilePhotoInput(request.body, config.cloudinary.cloudName);
  } catch (error) {
    if (validationResponse(error, response)) return;
    throw error;
  }

  const result = await request.app.locals.pool.query(
    `UPDATE users
     SET profile_photo_secure_url = $2,
         profile_photo_public_id = $3
     WHERE id = $1
     RETURNING id, full_name, email, phone, profile_photo_secure_url,
               profile_photo_public_id, created_at, updated_at,
               (SELECT name FROM roles WHERE id = users.role_id) AS role_name`,
    [request.auth.userId, input.photo.secureUrl, input.photo.publicId],
  );
  if (result.rowCount === 0) {
    return response.status(401).json({ error: 'Authentication required.' });
  }
  return response.json({ user: safeUser(result.rows[0]) });
});

router.put('/password', requireAuth, async (request, response) => {
  let input;
  try {
    input = parsePasswordChangeInput(request.body);
  } catch (error) {
    if (validationResponse(error, response)) return;
    throw error;
  }

  const existing = await request.app.locals.pool.query(
    'SELECT password_hash FROM users WHERE id = $1',
    [request.auth.userId],
  );
  if (!existing.rows[0]) {
    return response.status(401).json({ error: 'Authentication required.' });
  }
  if (!(await bcrypt.compare(input.currentPassword, existing.rows[0].password_hash))) {
    return response.status(403).json({ error: 'Current password is incorrect.' });
  }

  const passwordHash = await bcrypt.hash(input.newPassword, passwordCost);
  await request.app.locals.pool.query(
    'UPDATE users SET password_hash = $2 WHERE id = $1',
    [request.auth.userId, passwordHash],
  );
  return response.json({ message: 'Password updated successfully.' });
});

export default router;
