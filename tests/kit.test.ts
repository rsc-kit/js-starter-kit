import { afterEach, expect, setSystemTime, test } from 'bun:test';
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

test('a flood of made-up keys erases nobody\'s count, and keeps nobody from another limiter', async () => {
    const flooded = limiter(5);
    const other = limiter(5);

    for (let i = 0; i < 5; i++) await flooded.attempt('someone');
    for (let i = 0; i < 10_050; i++) await flooded.attempt(`made-up-${i}`);

    // Full of live counts, it still counts the one it was limiting, and
    // answers someone new as limited rather than forget anyone.
    expect((await flooded.attempt('someone')).allowed).toBe(false);
    expect((await flooded.attempt('someone-new')).allowed).toBe(false);
    expect((await other.attempt('someone')).allowed).toBe(true);
});

test('a full limiter lets expired counts go before it refuses anyone', async () => {
    const flooded = limiter(5, 1000);

    for (let i = 0; i < 10_000; i++) await flooded.attempt(`made-up-${i}`);
    expect((await flooded.attempt('someone-new')).allowed).toBe(false);

    setSystemTime(new Date(Date.now() + 1500));
    try {
        expect((await flooded.attempt('someone-new')).allowed).toBe(true);
    } finally {
        setSystemTime();
    }
});

test('a write that finds the database busy waits for it', () => {
    const [{ timeout }] = db().all<{ timeout: number }>(sql`PRAGMA busy_timeout`);

    expect(timeout).toBe(5000);
});
