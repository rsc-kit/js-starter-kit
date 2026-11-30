import { cache } from '@rsc-kit/core/cache';
import { connection, cookies, type CookieOptions, prefetching } from '@rsc-kit/core/request';
import { and, eq, lt } from 'drizzle-orm';
import { createAuth, type SessionInfo } from 'ideal-auth';
import type { User } from '@/types';
import { config } from './config';
import { db, revokedSessions, type UserRow } from './database';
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
 * Laravel's default session lifetime: two hours without a request, not two
 * hours from signing in - slideSession() pushes it back as the visitor uses
 * the app.
 */
const SESSION_MAX_AGE = 60 * 60 * 2;

/** Laravel's remember-me, and the longest any session lasts, slid or not. */
const REMEMBER_MAX_AGE = 60 * 60 * 24 * 400;

/** How often an active session's expiry is pushed back: not on every request. */
const SLIDE_EVERY_MS = 60_000;

// The session this request arrived with, as ideal-auth read it: kept so a
// logout can name the one session it ends.
const arrived = cache((): { session: SessionInfo | null } => ({ session: null }));

// The second a session begun in this request began, once login() has run.
const begun = cache((): { at: number | null } => ({ at: null }));

const seconds = () => Math.floor(Date.now() / 1000);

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
        maxAge: SESSION_MAX_AGE,
        rememberMaxAge: REMEMBER_MAX_AGE,
        cookie: { secure: config.secureCookies, sameSite: 'lax', path: '/' },
    },
    // The cookie is the whole session, so nothing can be deleted to end one.
    // A session is over when it began before the user's sessions_valid_from -
    // every session, after a password change - or when it was logged out of,
    // which revoked_sessions records for that one session alone. A session
    // that slides has no end of its own, so none outlives remember-me's, and
    // a logout is kept until then: a copy of the cookie slid on its own would
    // otherwise come back once the record of the logout was gone.
    validateSession: async (session) => {
        const { uid, issuedAt } = session;

        if (Date.now() - issuedAt.getTime() > REMEMBER_MAX_AGE * 1000) return false;

        const from = (await findUser(uid))?.sessions_valid_from;

        if (from && issuedAt.getTime() < from.getTime()) return false;

        const [revoked] = await db()
            .select({ id: revokedSessions.id })
            .from(revokedSessions)
            .where(and(eq(revokedSessions.user_id, Number(uid)), eq(revokedSessions.issued_at, issuedAt)))
            .limit(1);

        if (revoked) return false;

        arrived().session = session;

        return true;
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

    // ideal-auth stamps the session with the second it is written in and
    // does not say which: begun again in the rare case one ended meanwhile.
    for (;;) {
        const before = seconds();
        await auth().loginById(String(id), { remember });

        if (seconds() === before) {
            begun().at = before;

            return;
        }
    }
}

/**
 * The second this request's session began - the one login() just started, or
 * the one the request arrived with - or null for a guest. It names the
 * session, as it does in revoked_sessions.
 */
export async function sessionBegan(): Promise<number | null> {
    const { at } = begun();

    if (at !== null) {
        return at;
    }

    await auth().check();

    const { session } = arrived();

    return session ? Math.floor(session.issuedAt.getTime() / 1000) : null;
}

/**
 * Sign out of this session, here and wherever its cookie was copied to: the
 * cookie is cleared, and the session is written down as ended until it would
 * have expired. Other devices stay signed in.
 */
export async function logout(): Promise<void> {
    // Reading who is signed in is what has ideal-auth read the session.
    await auth().check();

    const { session } = arrived();

    if (session) {
        await db().delete(revokedSessions).where(lt(revokedSessions.expires_at, new Date()));
        await db().insert(revokedSessions).values({
            user_id: Number(session.uid),
            issued_at: session.issuedAt,
            expires_at: new Date(session.issuedAt.getTime() + REMEMBER_MAX_AGE * 1000),
        });
    }

    await auth().logout();
    await clearSession();
}

/**
 * Keep an active visitor signed in: a plain session's expiry goes back to two
 * hours from now, as Laravel's session lifetime is two hours idle. Called by
 * the signed-in area's middleware, where a response can still take a cookie.
 *
 * At most once a minute - the cookie is rewritten, not checked - and never on
 * a prefetch, which is a page nobody opened. A remembered session is left as
 * it is: it outlasts any slide.
 */
export async function slideSession(): Promise<void> {
    if (prefetching()) {
        return;
    }

    await auth().check();

    const { session } = arrived();

    if (!session || session.expiresAt.getTime() - Date.now() > SESSION_MAX_AGE * 1000 - SLIDE_EVERY_MS) {
        return;
    }

    // ideal-auth reseals with the session's own lifetime and keeps the second
    // it began, which is what names it in revoked_sessions.
    await auth({ autoTouch: true }).touch();
}

/** Whether this request's session was begun with "remember me": it outlasts a plain one. */
export async function remembered(): Promise<boolean> {
    await auth().check();

    const { session } = arrived();

    return session !== null && session.expiresAt.getTime() - Date.now() > SESSION_MAX_AGE * 1000;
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
