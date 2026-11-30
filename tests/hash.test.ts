import { expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import { prehash } from 'ideal-auth';
import { session as signIn } from './sign-in';
import { PASSWORD, someone } from './support';
import { db, users } from '@/lib/database';
import { hash } from '@/lib/hash';

test('a password is hashed with scrypt, and only it verifies', async () => {
    const digest = await hash.make(PASSWORD);

    expect(digest).toStartWith('$scrypt$ln=10,r=8,p=3$');
    expect(await hash.verify(PASSWORD, digest)).toBe(true);
    expect(await hash.verify('not-the-password', digest)).toBe(false);
    expect(hash.needsRehash(digest)).toBe(false);

    // A password past bcrypt's 72 bytes is scrypt's whole input.
    const long = 'x'.repeat(100);
    expect(await hash.verify('x'.repeat(99), await hash.make(long))).toBe(false);
});

test('a bcrypt hash written before still verifies, and is to be hashed again', async () => {
    const digest = await Bun.password.hash(prehash(PASSWORD), { algorithm: 'bcrypt', cost: 4 });

    expect(await hash.verify(PASSWORD, digest)).toBe(true);
    expect(await hash.verify('not-the-password', digest)).toBe(false);
    expect(hash.needsRehash(digest)).toBe(true);
});

test('a hash at another cost, or one nobody wrote, is not let through', async () => {
    const cheaper = (await hash.make(PASSWORD)).replace('ln=10', 'ln=9');

    expect(await hash.verify(PASSWORD, cheaper)).toBe(false);
    expect(hash.needsRehash(cheaper)).toBe(true);
    expect(await hash.verify(PASSWORD, '$scrypt$ln=30,r=8,p=3$c2FsdA$a2V5')).toBe(false);
    expect(await hash.verify(PASSWORD, 'plain')).toBe(false);
});

test('signing in with a bcrypt hash writes the password again as scrypt', async () => {
    const user = await someone();
    expect(user.password).toStartWith('$2');

    await signIn(user);

    const after = await db().query.users.findFirst({ where: { id: user.id } });
    expect(after!.password).toStartWith('$scrypt$');
    expect(await hash.verify(PASSWORD, after!.password)).toBe(true);

    // And it still signs in.
    await signIn(after!);
    expect((await db().select({ password: users.password }).from(users).where(eq(users.id, user.id)))[0].password).toBe(after!.password);
});

test('hashing leaves the event loop free', async () => {
    const cost = process.env.SCRYPT_COST;
    process.env.SCRYPT_COST = '15';

    try {
        let ticks = 0;
        const timer = setInterval(() => ticks++, 1);
        const started = performance.now();
        await hash.make(PASSWORD);
        const took = performance.now() - started;
        clearInterval(timer);

        // A hash on the main thread would let no timer fire until it ended.
        expect(took).toBeGreaterThan(20);
        expect(ticks).toBeGreaterThan(took / 10);
    } finally {
        process.env.SCRYPT_COST = cost;
    }
});
