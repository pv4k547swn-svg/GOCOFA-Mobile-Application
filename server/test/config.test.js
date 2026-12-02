import assert from 'node:assert/strict';
import test from 'node:test';

process.env.DATABASE_URL = 'postgresql://test:test@127.0.0.1:5432/gocofa_test';
process.env.JWT_SECRET = 'test-secret-with-more-than-thirty-two-bytes';
process.env.REDIS_ENABLED = 'false';

const { assertConfig, config } = await import('../src/config.js');

test('Redis can be disabled for deployments without a cache service', () => {
  assert.equal(config.redisEnabled, false);
  assert.doesNotThrow(assertConfig);
});
