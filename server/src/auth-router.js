import bcrypt from 'bcryptjs';
import { createHash, randomBytes } from 'node:crypto';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import jwt from 'jsonwebtoken';

import { config } from './config.js';
import { requireAuth } from './middleware/auth.js';
import {
  parseForgotPasswordInput,
  parseLoginInput,
  parseResetPasswordInput,
  parseSignupInput,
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

function hashResetToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

async function sendPasswordResetEmail(email, token) {
  const resetLink = `gocofa://reset-password?token=${encodeURIComponent(token)}`;
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.resendApiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: config.resendFromEmail,
      to: [email],
      subject: 'Reset your Gocofa password',
      text: `Use this link within 30 minutes to reset your Gocofa password: ${resetLink}`,
      html: `<p>Use this link within 30 minutes to reset your Gocofa password:</p><p><a href="${resetLink}">Reset password</a></p>`,
    }),
  });
  if (!response.ok) {
    throw new Error(`Password reset email delivery failed with status ${response.status}.`);
  }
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
       RETURNING id, full_name, email, phone, 'user'::text AS role_name`,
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

router.post('/forgot-password', authRateLimit, async (request, response) => {
  let input;
  try {
    input = parseForgotPasswordInput(request.body);
  } catch (error) {
    if (validationResponse(error, response)) return;
    throw error;
  }

  const sendEmail = request.app.locals.sendPasswordResetEmail ?? sendPasswordResetEmail;
  if (
    !request.app.locals.sendPasswordResetEmail &&
    (!config.resendApiKey || !config.resendFromEmail)
  ) {
    return response.status(503).json({ error: 'Password reset email is not configured.' });
  }

  const result = await request.app.locals.pool.query(
    'SELECT id FROM users WHERE email = $1',
    [input.email],
  );
  const user = result.rows[0];
  if (user) {
    const token = randomBytes(32).toString('hex');
    await request.app.locals.pool.query(
      `UPDATE users
       SET password_reset_token_hash = $1,
           password_reset_expires_at = NOW() + INTERVAL '30 minutes'
       WHERE id = $2`,
      [hashResetToken(token), user.id],
    );
    await sendEmail(input.email, token);
  }

  return response.json({
    message: 'If an account uses that email, a password reset link has been sent.',
  });
});

router.post('/reset-password', authRateLimit, async (request, response) => {
  let input;
  try {
    input = parseResetPasswordInput(request.body);
  } catch (error) {
    if (validationResponse(error, response)) return;
    throw error;
  }

  const passwordHash = await bcrypt.hash(input.password, passwordCost);
  const result = await request.app.locals.pool.query(
    `UPDATE users
     SET password_hash = $1,
         password_reset_token_hash = NULL,
         password_reset_expires_at = NULL
     WHERE password_reset_token_hash = $2
       AND password_reset_expires_at > NOW()
     RETURNING id`,
    [passwordHash, hashResetToken(input.token)],
  );
  if (result.rowCount === 0) {
    return response.status(400).json({
      error: 'The password reset link is invalid or expired.',
    });
  }

  return response.json({ message: 'Password has been reset. You can now log in.' });
});

router.get('/me', requireAuth, async (request, response) => {
  const result = await request.app.locals.pool.query(
    `SELECT users.id, users.full_name, users.email, users.phone,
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
     GROUP BY users.id, users.full_name, users.email, users.phone, roles.name`,
    [request.auth.userId],
  );
  if (!result.rows[0]) {
    return response.status(401).json({ error: 'Authentication required.' });
  }
  return response.json({ user: safeUser(result.rows[0]) });
});

export default router;
