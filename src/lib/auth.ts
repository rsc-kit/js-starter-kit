import { cache } from '@rsc-kit/core/cache';
import { connection, cookies, type CookieOptions } from '@rsc-kit/core/request';
import { createAuth } from 'ideal-auth';
import type { User } from '@/types';
import { config } from './config';
import { db, type UserRow } from './database';
import { hash } from './hash';
import { clearSession } from './session';

/** The signed-in user as the app holds it: the row, without what is secret. */
export type AuthUser = Omit<UserRow, 'password' | 'two_factor_secret' | 'two_factor_recovery_codes' | 'sessions_valid_from'>;

const cookieBridge = {
    async get(name: string) {
        return (await cookies()).get(name)?.value;
    },
    async set(name: string, value: string, options: CookieOptions) {
        (await cookies()).set(name, value, options);
    },
    async delete(name: string) {
        (await cookies()).delete(name, { path: '/' });
    },
};

export async function findUser(id: string | number) {
    return db().query.users.findFirst({ where: { id: Number(id) } });
}

function withoutSecrets(row: UserRow): AuthUser {
    const { password: _password, two_factor_secret: _secret, two_factor_recovery_codes: _codes, sessions_valid_from: _from, ...user } = row;

    return user;
}

/**
 * ideal-auth, with the session in a sealed cookie and the user read from the
 * database on each request, so a rename shows on the next render.
 */
export const auth = createAuth<AuthUser>({
    secret: config.secret,
    cookie: cookieBridge,
    hash,
    session: {
        cookieName: 'kit_auth',
        // Laravel's default session lifetime, and its remember-me.
        maxAge: 60 * 60 * 2,
        rememberMaxAge: 60 * 60 * 24 * 400,
        cookie: { secure: config.secureCookies, sameSite: 'lax', path: '/' },
    },
    // The cookie is the whole session, so nothing can be deleted to end one:
    // a session is over when it began before the user's sessions_valid_from.
    validateSession: async ({ uid, issuedAt }) => {
        const from = (await findUser(uid))?.sessions_valid_from;

        return !from || issuedAt.getTime() >= from.getTime();
    },
    resolveUser: async (id) => {
        const row = await findUser(id);

        return row ? withoutSecrets(row) : null;
    },
});

/**
 * Who is signed in, once per request, or null. Waits for the request: during
 * a build there is nobody, and the component asking becomes a hole.
 */
export const currentUser = cache(async (): Promise<AuthUser | null> => {
    await connection();

    const user = await auth().user();

    return user ? { ...user, id: Number(user.id) } : null;
});

/**
 * Sign someone in: a fresh session. Signing in is not confirming the password -
 * Laravel's kit asks again at password.confirm, and so does this one.
 */
export async function login(id: number, remember = false): Promise<void> {
    await clearSession({ uid: String(id) });
    await auth().loginById(String(id), { remember });
}

export async function logout(): Promise<void> {
    await auth().logout();
    await clearSession();
}

/** The user as pages receive it: the `User` type the shared components take. */
export function toUser(user: AuthUser): User {
    return {
        id: user.id,
        name: user.name,
        email: user.email,
        email_verified_at: user.email_verified_at?.toISOString() ?? null,
        two_factor_enabled: user.two_factor_confirmed_at !== null,
        created_at: user.created_at.toISOString(),
        updated_at: user.updated_at.toISOString(),
    };
}

/**
 * The moment a user's earlier sessions end, to the second a session's start
 * is kept to: one begun in this same second still counts as after it.
 */
export function endingSessionsNow(): Date {
    return new Date(Math.floor(Date.now() / 1000) * 1000);
}
