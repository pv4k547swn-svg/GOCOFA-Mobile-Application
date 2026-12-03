import 'dotenv/config';

const port = Number(process.env.PORT ?? 3001);

export const config = {
  port,
  nodeEnv: process.env.NODE_ENV ?? 'development',
  databaseUrl: process.env.DATABASE_URL,
  databaseHostOverride: process.env.DATABASE_HOST_OVERRIDE?.trim(),
  databaseSsl: process.env.DATABASE_SSL === 'true',
  adminBootstrapEmail: process.env.ADMIN_BOOTSTRAP_EMAIL?.trim() ?? '',
  redisEnabled: process.env.REDIS_ENABLED?.trim().toLowerCase() !== 'false',
  redisUrl: process.env.REDIS_URL ?? 'redis://127.0.0.1:6379',
  jwtSecret: process.env.JWT_SECRET ?? '',
  cloudinary: {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME?.trim() ?? '',
    apiKey: process.env.CLOUDINARY_API_KEY?.trim() ?? '',
    apiSecret: process.env.CLOUDINARY_API_SECRET?.trim() ?? '',
  },
  mail: {
    resendApiKey: process.env.RESEND_API_KEY?.trim() ?? '',
    from: process.env.RESEND_FROM?.trim() || 'Gocofa <no-reply@connectsierraleone.com>',
    passwordResetUrl:
      process.env.PASSWORD_RESET_URL?.trim() || 'gocofa://reset-password',
  },
  clientOrigins: (process.env.CLIENT_ORIGIN ?? 'http://localhost:8081')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
};

export function assertConfig() {
  if (!Number.isInteger(config.port) || config.port < 1 || config.port > 65535) {
    throw new Error('PORT must be a valid TCP port.');
  }
  if (!config.databaseUrl) {
    throw new Error('DATABASE_URL must be set.');
  }
  if (
    Buffer.byteLength(config.jwtSecret, 'utf8') < 32 ||
    config.jwtSecret.startsWith('replace-this-with-a-random-secret')
  ) {
    throw new Error('JWT_SECRET must be at least 32 bytes.');
  }
}
