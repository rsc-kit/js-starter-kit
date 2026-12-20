import { afterEach, expect, test } from 'bun:test';
import { config } from '@/lib/config';
import { db } from '@/lib/database';
import { limiter, rateKey } from '@/lib/rate-limit';
import { sql } from 'drizzle-orm';

const secret = process.env.BETTER_AUTH_SECRET;

afterEach(() => {
    process.env.BETTER_AUTH_SECRET = secret;
    delete process.env.SKIP_ENV_VALIDATION;
});

test('a secret that is missing or too short is refused by name', () => {
    for (const short of ['', 'x'.repeat(31)]) {
        process.env.BETTER_AUTH_SECRET = short;

        expect(() => config.secret).toThrow(/BETTER_AUTH_SECRET must be at least 32 characters/);
    }

    process.env.BETTER_AUTH_SECRET = 'x'.repeat(32);
    expect(config.secret).toHaveLength(32);

    // A build machine without it says so, and is let through.
    process.env.BETTER_AUTH_SECRET = '';
    process.env.SKIP_ENV_VALIDATION = '1';
    expect(config.secret).toBe('');
});

test('a flood of made-up keys locks no real visitor out, and reaches no other limiter', async () => {
    const flooded = limiter(5);
    const other = limiter(5);

    for (let i = 0; i < 5; i++) await other.attempt('someone');
    for (let i = 0; i < 10_050; i++) await flooded.attempt(rateKey(`2001:db8:${i.toString(16)}::1`));

    // Full of live counts, it forgets the oldest rather than refuse someone new.
    expect((await flooded.attempt('9.9.9.9')).allowed).toBe(true);
    expect((await other.attempt('someone')).allowed).toBe(false);
});

test('a full limiter forgets the window that ends first', async () => {
    const flooded = limiter(5);

    for (let i = 0; i < 6; i++) await flooded.attempt('first');
    expect((await flooded.attempt('first')).allowed).toBe(false);

    for (let i = 0; i < 10_000; i++) await flooded.attempt(`made-up-${i}`);
    expect((await flooded.attempt('first')).allowed).toBe(true);
});

test('an IPv6 visitor is counted by their /64, whichever address they use', async () => {
    expect(rateKey(null)).toBe('');
    expect(rateKey('9.9.9.9')).toBe('9.9.9.9');
    expect(rateKey('::ffff:9.9.9.9')).toBe('9.9.9.9');
    expect(rateKey('2001:0DB8:abcd:0012:ffff::1')).toBe('2001:db8:abcd:12::/64');
    expect(rateKey('2001:db8::1')).toBe('2001:db8:0:0::/64');
    expect(rateKey('fe80::1%eth0')).toBe('fe80:0:0:0::/64');

    const limited = limiter(5);
    const answers = [];

    for (let i = 1; i <= 6; i++) answers.push((await limited.attempt(rateKey(`2001:db8:1:2::${i}`))).allowed);
    expect(answers).toEqual([true, true, true, true, true, false]);
});

test('a write that finds the database busy waits for it', () => {
    const [{ timeout }] = db().all<{ timeout: number }>(sql`PRAGMA busy_timeout`);

    expect(timeout).toBe(5000);
});
