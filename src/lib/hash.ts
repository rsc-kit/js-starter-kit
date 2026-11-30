import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { type HashInstance, prehash } from 'ideal-auth';

/**
 * Passwords, hashed with scrypt from node:crypto under either runtime - the
 * second and last place the runtime decides anything.
 *
 * scrypt runs on the runtime's thread pool, Bun's and Node's alike, so a
 * login does not hold up every other request while it hashes: bcryptjs, which
 * Node used before, is JavaScript on the main thread, and each sign-in stalled
 * the server for a quarter of a second. One algorithm on both runtimes keeps a
 * database good under either.
 *
 * Hashes written before are bcrypt (`$2b$`) and still verify - Bun natively,
 * Node through bcryptjs - and a login that verifies one writes the password
 * again as scrypt: `needsRehash` says when, as it does when the cost changes.
 */
export interface PasswordHash extends HashInstance {
    /** Whether a hash is not what `make` writes now, and the password should be hashed again. */
    needsRehash(digest: string): boolean;
}

// OWASP's scrypt parameters for 32 MiB: N = 2^15, r = 8, p = 3. SCRYPT_COST
// is log2(N), lowered by the tests as Laravel's phpunit.xml lowers
// BCRYPT_ROUNDS.
const R = 8;
const P = 3;
const KEY_LENGTH = 64;

const cost = () => Number(process.env.SCRYPT_COST) || 15;

const PHC = /^\$scrypt\$ln=(\d{1,2}),r=(\d{1,2}),p=(\d{1,2})\$([A-Za-z0-9+/]+)\$([A-Za-z0-9+/]+)$/;

const b64 = (bytes: Buffer) => bytes.toString('base64').replace(/=+$/, '');

function derive(password: string, salt: Buffer, ln: number, r: number, p: number, length: number): Promise<Buffer> {
    const N = 2 ** ln;

    return new Promise((resolve, reject) => {
        scrypt(password, salt, length, { N, r, p, maxmem: 256 * N * r }, (error, key) => (error ? reject(error) : resolve(key)));
    });
}

function parse(digest: string) {
    const match = PHC.exec(digest);

    if (!match) return null;

    const [ln, r, p] = [Number(match[1]), Number(match[2]), Number(match[3])];

    // A hash is read back from the database: one asking for more than this
    // is not one this app wrote.
    if (ln < 1 || ln > 20 || r < 1 || r > 32 || p < 1 || p > 16) return null;

    return { ln, r, p, salt: Buffer.from(match[4], 'base64'), key: Buffer.from(match[5], 'base64') };
}

/** bcrypt, for hashes written before scrypt. Over 72 bytes, ideal-auth's prehash came first. */
async function verifyBcrypt(password: string, digest: string): Promise<boolean> {
    if (typeof Bun !== 'undefined') {
        return Bun.password.verify(prehash(password), digest, 'bcrypt').catch(() => false);
    }

    const bcrypt = await import('bcryptjs');

    return bcrypt.compare(prehash(password), digest).catch(() => false);
}

export const hash: PasswordHash = {
    async make(password) {
        if (!password) throw new Error('password must not be empty');

        const ln = cost();
        const salt = randomBytes(16);
        const key = await derive(password, salt, ln, R, P, KEY_LENGTH);

        return `$scrypt$ln=${ln},r=${R},p=${P}$${b64(salt)}$${b64(key)}`;
    },

    async verify(password, digest) {
        if (digest.startsWith('$2')) return verifyBcrypt(password, digest);

        const parsed = parse(digest);

        if (!parsed || parsed.key.length === 0) return false;

        const key = await derive(password, parsed.salt, parsed.ln, parsed.r, parsed.p, parsed.key.length);

        return timingSafeEqual(key, parsed.key);
    },

    needsRehash(digest) {
        const parsed = parse(digest);

        return !parsed || parsed.ln !== cost() || parsed.r !== R || parsed.p !== P || parsed.key.length !== KEY_LENGTH;
    },
};

let dummy: Promise<string> | undefined;

/**
 * Something to verify against when there is no user, so a login for an
 * address nobody registered takes as long as one with the wrong password.
 * Made once, at the cost `make` uses.
 */
export function dummyHash(): Promise<string> {
    dummy ??= hash.make('a password nobody has');

    return dummy;
}
