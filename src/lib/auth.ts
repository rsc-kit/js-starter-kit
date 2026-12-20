import { passkey } from '@better-auth/passkey';
import { rscKitCookies } from '@rsc-kit/core/better-auth';
import { cache } from '@rsc-kit/core/cache';
import { connection, cookies, headers } from '@rsc-kit/core/request';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { APIError } from 'better-auth/api';
import { generateRandomString } from 'better-auth/crypto';
import { twoFactor } from 'better-auth/plugins/two-factor';
import { eq } from 'drizzle-orm';
import type { User } from '@/types';
import { config } from './config';
import { type Database, db, passkeys } from './database';
import * as schema from './database/schema';
import { sendEmailVerification, sendPasswordResetLink } from './mail';

/**
 * The database, opened when Better Auth first asks for it rather than when
 * this module loads: the build imports the app, and has no database to open.
 */
const database = new Proxy({} as Database, {
    get: (_, key) => Reflect.get(db(), key),
});

/**
 * The user a confirmation with a passkey is for, while one is being checked:
 * a passkey of anyone else's is turned away before it starts a session.
 */
export const passkeyConfirmation = cache((): { for: string | null } => ({ for: null }));

const { hostname: rpID } = new URL(config.url);

const part = () => generateRandomString(10, 'a-z', 'A-Z', '0-9');

/** Eight recovery codes of two groups of ten letters and digits, as Fortify's. */
export const newRecoveryCodes = () => Array.from({ length: 8 }, () => `${part()}-${part()}`);

/**
 * Better Auth: email and password, email verification, two-factor and
 * passkeys, with the sessions in the app's own database. The forms post to the
 * kit's actions, which call `auth.api`; rscKitCookies() - last - puts the
 * cookies those calls set on rsc-kit's response.
 */
export const auth = betterAuth({
    appName: config.name,
    baseURL: config.url,
    secret: config.secret,
    database: drizzleAdapter(database, { provider: 'sqlite', schema, usePlural: true }),
    // Reached through /api/auth, these would step around what the kit's own
    // actions and routes check first - the login's rate limit, the password
    // confirmation before a passkey is added - so only `auth.api` calls them.
    disabledPaths: [
        '/sign-in/email',
        '/sign-up/email',
        '/passkey/generate-register-options',
        '/passkey/verify-registration',
    ],
    advanced: {
        // Integer ids, as the kit's tables have always had.
        database: { generateId: 'serial' },
        useSecureCookies: config.secureCookies,
    },
    emailAndPassword: {
        enabled: true,
        // 12 in production, 8 elsewhere, as the kit's own rules ask.
        minPasswordLength: config.passwordMin,
        autoSignIn: true,
        // A reset ends every session, as a changed password does.
        revokeSessionsOnPasswordReset: true,
        sendResetPassword: async ({ user, token }) => sendPasswordResetLink(user, token),
    },
    emailVerification: {
        // Registering signs in at once; the `verified` guard keeps the app's
        // pages until the link is followed.
        sendOnSignUp: true,
        sendVerificationEmail: async ({ user, token }) => sendEmailVerification(user, token),
    },
    session: {
        // The kit asks for the password again itself - see guards.ts - so a
        // session is not refused for being a day old.
        freshAge: 0,
        additionalFields: {
            passwordConfirmedAt: { type: 'date', required: false, input: false },
        },
    },
    user: {
        deleteUser: { enabled: true },
    },
    plugins: [
        twoFactor({
            issuer: config.name,
            backupCodeOptions: { customBackupCodesGenerate: () => newRecoveryCodes(), storeBackupCodes: 'encrypted' },
        }),
        passkey({
            rpID,
            rpName: config.name,
            origin: new URL(config.url).origin,
            // A passkey is both factors at once, so it proves the person too.
            authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
            authentication: {
                async afterVerification({ clientData }) {
                    const key = await db().query.passkeys.findFirst({ where: { credentialID: clientData.id } });
                    const expected = passkeyConfirmation().for;

                    if (!key || (expected !== null && String(key.userId) !== expected)) {
                        throw new APIError('UNAUTHORIZED', { message: 'Passkey not found' });
                    }

                    await db().update(passkeys).set({ lastUsedAt: new Date() }).where(eq(passkeys.id, key.id));
                },
            },
        }),
        rscKitCookies(),
    ],
});

type Session = typeof auth.$Infer.Session;

/** The signed-in user as the app holds it, with the id the database counts. */
export type AuthUser = Omit<Session['user'], 'id'> & { id: number };

/**
 * The visitor's session and user, once per request, or null. Waits for the
 * request: during a build there is nobody, and the component asking becomes
 * a hole.
 */
export const currentSession = cache(async (): Promise<Session | null> => {
    await connection();

    return auth.api.getSession({ headers: await withWrittenCookies() });
});

const unescaped = (value: string) => {
    try {
        return decodeURIComponent(value);
    } catch {
        return value;
    }
};

/**
 * The request's headers, its cookies as this request has left them.
 *
 * Confirming two-factor and changing the password each hand the visitor a new
 * session, and the page they were on is rendered again in the same request,
 * after the action. headers() is what arrived - the session just ended - so
 * the page found nobody signed in and sent them to /login. cookies() has the
 * new one; written as Better Auth wrote it, escaped, where what arrived is
 * read unescaped, so each is unescaped once and escaped again.
 */
async function withWrittenCookies(): Promise<Headers> {
    const sent = new Headers(await headers());
    const jar = (await cookies()).getAll();

    sent.set('cookie', jar.map(({ name, value }) => `${name}=${encodeURIComponent(unescaped(value))}`).join('; '));

    return sent;
}

/** Who is signed in, or null. */
export async function currentUser(): Promise<AuthUser | null> {
    const user = (await currentSession())?.user;

    return user ? { ...user, id: Number(user.id) } : null;
}

/** The user as pages receive it: the `User` type the shared components take. */
export function toUser(user: AuthUser): User {
    return {
        id: user.id,
        name: user.name,
        email: user.email,
        // Better Auth keeps whether, not when: the last change stands in.
        email_verified_at: user.emailVerified ? user.updatedAt.toISOString() : null,
        two_factor_enabled: user.twoFactorEnabled === true,
        created_at: user.createdAt.toISOString(),
        updated_at: user.updatedAt.toISOString(),
    };
}
