import { redirect } from '@rsc-kit/core/redirect';
import { cookies, prefetching, url } from '@rsc-kit/core/request';
import type { Route } from '@rsc-kit/core/routes';
import { eq } from 'drizzle-orm';
import { auth, type AuthUser, currentSession, currentUser } from './auth';
import { config } from './config';
import { db, sessions } from './database';

/**
 * The checks a middleware.ts runs, each named after the Laravel middleware it
 * stands in for. Each redirects and so never returns when it fails; the user
 * it checked is what it returns when it passes.
 */

/** How long a confirmed password lasts: Laravel's auth.password_timeout. */
export const PASSWORD_TIMEOUT_MS = 3 * 60 * 60 * 1000;

/** url.intended, in a cookie of its own: where to go once signed in or confirmed. */
const INTENDED = 'kit_intended';

/**
 * Remember where the visitor was going, for after they sign in or confirm.
 * Not on a prefetch: a link scrolled past is not where anyone was going.
 */
export async function rememberIntended(): Promise<void> {
    if (prefetching()) {
        return;
    }

    const here = await url();

    if (here) {
        const { pathname, search } = new URL(here);
        (await cookies()).set(INTENDED, pathname + search, {
            path: '/',
            httpOnly: true,
            sameSite: 'lax',
            secure: config.secureCookies,
            maxAge: 60 * 60,
        });
    }
}

/** Where to go after signing in: the intended url, once, or the fallback. */
export async function intended(fallback: Route = '/dashboard'): Promise<Route> {
    const jar = await cookies();
    const target = jar.get(INTENDED)?.value;

    if (target !== undefined) {
        jar.delete(INTENDED, { path: '/' });
    }

    return (target?.startsWith('/') && !target.startsWith('//') ? target : fallback) as Route;
}

/** `auth` */
export async function requireUser(): Promise<AuthUser> {
    const user = await currentUser();

    if (!user) {
        await rememberIntended();
        redirect('/login');
    }

    return user;
}

/** `guest` */
export async function requireGuest(): Promise<void> {
    if (await currentUser()) {
        redirect('/dashboard');
    }
}

/** `verified` */
export async function requireVerified(): Promise<AuthUser> {
    const user = await requireUser();

    if (!user.emailVerified) {
        redirect('/email/verify');
    }

    return user;
}

/** The inverse of `verified`, for the page that asks for a verification. */
export async function requireUnverified(): Promise<AuthUser> {
    const user = await requireUser();

    if (user.emailVerified) {
        redirect('/dashboard');
    }

    return user;
}

/**
 * Whether the signed-in user gave their password within the timeout, in the
 * session they are signed in on now. It is kept on the session's own row, so
 * it ends with the session.
 */
export async function passwordRecentlyConfirmed(user: AuthUser): Promise<boolean> {
    const current = await currentSession();
    const at = current?.session.passwordConfirmedAt;

    return (
        current !== null &&
        Number(current.user.id) === user.id &&
        at instanceof Date &&
        Date.now() - at.getTime() < PASSWORD_TIMEOUT_MS
    );
}

/** `password.confirm` */
export async function requirePasswordConfirmed(): Promise<AuthUser> {
    const user = await requireUser();

    if (!(await passwordRecentlyConfirmed(user))) {
        await rememberIntended();
        redirect('/user/confirm-password');
    }

    return user;
}

/**
 * Mark the password as just given, in the session with this token - the
 * visitor's own, or one that has just replaced it.
 */
export async function confirmPassword(token?: string): Promise<void> {
    const session = token ?? (await currentSession())?.session.token;

    if (session) {
        await db().update(sessions).set({ passwordConfirmedAt: new Date() }).where(eq(sessions.token, session));
    }
}

/** The cookie Better Auth's two-factor plugin keeps while a login owes a code. */
export async function twoFactorCookie(): Promise<string> {
    return (await auth.$context).createAuthCookie('two_factor').name;
}

/** Someone the login sent to the two-factor challenge, with a code still owed. */
export async function requireTwoFactorChallenge(): Promise<void> {
    if (!(await cookies()).get(await twoFactorCookie())?.value) {
        redirect('/login');
    }
}
