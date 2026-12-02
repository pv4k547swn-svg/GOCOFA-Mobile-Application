import 'dotenv/config';

const port = Number(process.env.PORT ?? 3001);

export const config = {
  port,
  databaseUrl: process.env.DATABASE_URL,
  databaseHostOverride: process.env.DATABASE_HOST_OVERRIDE?.trim(),
  databaseSsl: process.env.DATABASE_SSL === 'true',
  redisUrl: process.env.REDIS_URL ?? 'redis://127.0.0.1:6379',
  jwtSecret: process.env.JWT_SECRET ?? '',
  cloudinary: {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME?.trim() ?? '',
    apiKey: process.env.CLOUDINARY_API_KEY?.trim() ?? '',
    apiSecret: process.env.CLOUDINARY_API_SECRET?.trim() ?? '',
  },
  mail: {
    host: process.env.SMTP_HOST?.trim() ?? '',
    port: Number(process.env.SMTP_PORT ?? 587),
    secure: process.env.SMTP_SECURE === 'true',
    user: process.env.SMTP_USER?.trim() ?? '',
    password: process.env.SMTP_PASSWORD ?? '',
    from: process.env.SMTP_FROM?.trim() ?? '',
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
  if (config.mail.host) {
    if (
      !Number.isInteger(config.mail.port) ||
      config.mail.port < 1 ||
      config.mail.port > 65535
    ) {
      throw new Error('SMTP_PORT must be a valid TCP port.');
    }
    if (!config.mail.from) {
      throw new Error('SMTP_FROM must be set when SMTP_HOST is configured.');
    }
  }
}
