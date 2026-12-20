import { expect, test } from 'bun:test';
import { createHash, createSign, generateKeyPairSync, type KeyObject, randomBytes } from 'node:crypto';
import { session as signIn } from './sign-in';
import { Browser, PASSWORD, someone } from './support';
import { GET as confirmOptions } from '@/app/passkeys/confirm/options/route';
import { POST as confirmWithPasskey } from '@/app/passkeys/confirm/route';
import { GET as loginOptions } from '@/app/passkeys/login/options/route';
import { POST as login } from '@/app/passkeys/login/route';
import { GET as registerOptions } from '@/app/user/passkeys/options/route';
import { POST as register } from '@/app/user/passkeys/route';
import { currentUser } from '@/lib/auth';
import { db, passkeys, type UserRow } from '@/lib/database';
import { confirm } from '@/server-actions/password';

const sha256 = (data: Buffer | string) => createHash('sha256').update(data).digest();

/** A passkey as a device holds it: the key, and a counter. */
class Authenticator {
    readonly id = randomBytes(16).toString('base64url');
    counter = 0;

    private constructor(private readonly key: KeyObject) {}

    /** A passkey of `user`'s, as registering one would have stored it. */
    static async of(user: UserRow): Promise<Authenticator> {
        const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
        const { x, y } = publicKey.export({ format: 'jwk' });
        const held = new Authenticator(privateKey);

        // The public key as COSE: { 1: 2 (EC2), 3: -7 (ES256), -1: 1 (P-256), -2: x, -3: y }.
        const cose = Buffer.concat([
            Buffer.from([0xa5, 0x01, 0x02, 0x03, 0x26, 0x20, 0x01, 0x21, 0x58, 0x20]),
            Buffer.from(x!, 'base64url'),
            Buffer.from([0x22, 0x58, 0x20]),
            Buffer.from(y!, 'base64url'),
        ]);

        await db().insert(passkeys).values({
            userId: user.id,
            name: 'Test key',
            credentialID: held.id,
            publicKey: cose.toString('base64'),
            counter: 0,
            deviceType: 'singleDevice',
            backedUp: false,
            createdAt: new Date(),
        });

        return held;
    }

    /** The credential a browser posts for a challenge, the counter moved on. */
    answer(challenge: string) {
        const counter = Buffer.alloc(4);
        counter.writeUInt32BE(++this.counter);

        // The relying party, user present and verified, the counter.
        const data = Buffer.concat([sha256('localhost'), Buffer.from([0x05]), counter]);
        const client = Buffer.from(JSON.stringify({ type: 'webauthn.get', challenge, origin: 'http://localhost:3000' }));
        const signature = createSign('sha256').update(Buffer.concat([data, sha256(client)])).sign(this.key);

        return {
            id: this.id,
            rawId: this.id,
            type: 'public-key',
            clientExtensionResults: {},
            response: {
                authenticatorData: data.toString('base64url'),
                clientDataJSON: client.toString('base64url'),
                signature: signature.toString('base64url'),
            },
        };
    }
}

const challengeOf = (body: Record<string, unknown>) => (body.options as { challenge: string }).challenge;

test('a passkey signs in, and its challenge is good for one answer', async () => {
    const user = await someone();
    const passkey = await Authenticator.of(user);
    const browser = new Browser();

    const challenge = challengeOf((await browser.get('/passkeys/login/options', loginOptions)).body);

    // The cookie the challenge waits in, kept before it is answered.
    const kept = new Map(browser.cookies);

    const answered = await browser.post('/passkeys/login', login, { credential: passkey.answer(challenge) });

    expect(answered).toEqual({ status: 200, body: { redirect: '/dashboard' } });
    expect((await browser.visit('/dashboard', () => currentUser())).result?.id).toBe(user.id);

    // Sent again with a second answer to the same challenge: it is spent.
    const again = new Browser();
    again.cookies = kept;

    const replayed = await again.post('/passkeys/login', login, { credential: passkey.answer(challenge) });

    expect(replayed).toEqual({ status: 422, body: { message: 'The passkey request expired. Please try again.' } });
    expect((await again.visit('/dashboard', () => currentUser())).result).toBeNull();
});

test('a confirmation by passkey cannot be replayed either', async () => {
    const user = await someone();
    const passkey = await Authenticator.of(user);
    const browser = await signIn(user);

    const challenge = challengeOf((await browser.get('/passkeys/confirm/options', confirmOptions)).body);
    const kept = new Map(browser.cookies);

    expect((await browser.post('/passkeys/confirm', confirmWithPasskey, { credential: passkey.answer(challenge) })).status).toBe(200);

    // The challenge's cookie sent again, in the session the confirmation moved to.
    const session = 'better-auth.session_token';
    browser.cookies = new Map([...kept, [session, browser.cookies.get(session)!]]);

    expect(await browser.post('/passkeys/confirm', confirmWithPasskey, { credential: passkey.answer(challenge) })).toEqual({
        status: 422,
        body: { message: 'The passkey request expired. Please try again.' },
    });
});

test('passkey sign-in is limited by the passkey and the address', async () => {
    const passkey = await Authenticator.of(await someone());
    const other = await Authenticator.of(await someone());

    // No challenge was asked for: every one of these is refused on its merits.
    const attempt = (from: string, held: Authenticator) =>
        new Browser(from).post('/passkeys/login', login, { credential: held.answer('none') });

    for (let i = 0; i < 10; i++) {
        expect((await attempt('192.0.2.1', passkey)).status).toBe(422);
    }

    expect(await attempt('192.0.2.1', passkey)).toEqual({
        status: 429,
        body: { message: 'Too many attempts. Please try again in a minute.' },
    });

    // Nobody else is kept out by it: not that passkey from another address,
    // not another passkey from that address.
    expect((await attempt('192.0.2.2', passkey)).status).toBe(422);
    expect((await attempt('192.0.2.1', other)).status).toBe(422);
});

/** One sign-in ceremony, from a browser at an address. */
async function signInWith(passkey: Authenticator, browser: Browser) {
    const challenge = challengeOf((await browser.get('/passkeys/login/options', loginOptions)).body);

    return browser.post('/passkeys/login', login, { credential: passkey.answer(challenge) });
}

test('only a failed passkey answer counts', async () => {
    const passkey = await Authenticator.of(await someone());

    // Signing in is not trying: more than the limit in a minute, each one good, from one place.
    for (let i = 0; i < 12; i++) {
        expect((await signInWith(passkey, new Browser('192.0.2.10'))).status).toBe(200);
    }

    // Someone elsewhere with the passkey's ID and none of its key fails, and
    // keeps its owner out of nothing.
    const stranger = await Authenticator.of(await someone());
    const forged = (challenge: string) => ({ ...stranger.answer(challenge), id: passkey.id, rawId: passkey.id });

    for (let i = 0; i < 10; i++) {
        const browser = new Browser('198.51.100.66');
        const challenge = challengeOf((await browser.get('/passkeys/login/options', loginOptions)).body);
        expect((await browser.post('/passkeys/login', login, { credential: forged(challenge) })).status).toBe(422);
    }
    expect((await new Browser('198.51.100.66').post('/passkeys/login', login, { credential: forged('none') })).status).toBe(429);

    expect((await signInWith(passkey, new Browser('192.0.2.10'))).status).toBe(200);
});

test('with no address known, passkey failures are counted by the passkey', async () => {
    const passkey = await Authenticator.of(await someone());
    const other = await Authenticator.of(await someone());

    for (let i = 0; i < 10; i++) {
        expect((await new Browser(null).post('/passkeys/login', login, { credential: passkey.answer('none') })).status).toBe(422);
    }
    expect((await new Browser(null).post('/passkeys/login', login, { credential: passkey.answer('none') })).status).toBe(429);

    // Not every visitor at once: another passkey, also with no address, still signs in.
    expect((await signInWith(other, new Browser(null))).status).toBe(200);
});

test('a passkey is added only with the password confirmed', async () => {
    const user = await someone();
    const browser = await signIn(user);

    const refusal = { status: 403, body: { message: 'Confirm your password to add a passkey.' } };

    expect(await browser.get('/user/passkeys/options', registerOptions)).toEqual(refusal);
    expect(await browser.post('/user/passkeys', register, { name: 'Laptop', credential: {} })).toEqual(refusal);
    expect((await new Browser().get('/user/passkeys/options', registerOptions)).status).toBe(401);

    await browser.visit('/user/confirm-password', () => confirm({ password: PASSWORD } as never));

    expect((await browser.get('/user/passkeys/options', registerOptions)).status).toBe(200);
});
