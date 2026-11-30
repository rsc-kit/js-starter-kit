import { mock } from 'bun:test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// A test run has its own database and its own secret: `bun test` reads .env,
// and nothing here is to touch the app's.
process.env.DB_DATABASE = join(mkdtempSync(join(tmpdir(), 'kit-test-')), 'test.sqlite');
process.env.IDEAL_AUTH_SECRET = 'a-secret-for-tests-and-nothing-else-0123456789';
process.env.APP_URL = 'http://localhost:3000';
process.env.MAIL_HOST = '';
// Passwords hashed cheaply, as Laravel's phpunit.xml sets BCRYPT_ROUNDS=4.
process.env.SCRYPT_COST = '10';

mock.module('server-only', () => ({}));
mock.module('client-only', () => ({}));
