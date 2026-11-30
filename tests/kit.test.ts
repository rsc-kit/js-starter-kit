import { afterEach, expect, test } from 'bun:test';
import { config } from '@/lib/config';
import { db } from '@/lib/database';
import { limiter } from '@/lib/rate-limit';
import { sql } from 'drizzle-orm';

const secret = process.env.IDEAL_AUTH_SECRET;

afterEach(() => {
    process.env.IDEAL_AUTH_SECRET = secret;
    delete process.env.SKIP_ENV_VALIDATION;
});

test('a secret that is missing or too short is refused by name', () => {
    for (const short of ['', 'x'.repeat(31)]) {
        process.env.IDEAL_AUTH_SECRET = short;

        expect(() => config.secret).toThrow(/IDEAL_AUTH_SECRET must be at least 32 characters/);
    }

    process.env.IDEAL_AUTH_SECRET = 'x'.repeat(32);
    expect(config.secret).toHaveLength(32);

    // A build machine without it says so, and is let through.
    process.env.IDEAL_AUTH_SECRET = '';
    process.env.SKIP_ENV_VALIDATION = '1';
    expect(config.secret).toBe('');
});

test('one limiter flooded leaves another counting', async () => {
    const flooded = limiter(5);
    const other = limiter(5);

    for (let i = 0; i < 10_050; i++) await flooded.attempt(`made-up-${i}`);

    // Full, it still counts someone new, and nobody else's limit is its.
    expect((await flooded.attempt('someone-new')).allowed).toBe(true);
    expect((await other.attempt('someone')).allowed).toBe(true);
});

test('a write that finds the database busy waits for it', () => {
    const [{ timeout }] = db().all<{ timeout: number }>(sql`PRAGMA busy_timeout`);

    expect(timeout).toBe(5000);
});
