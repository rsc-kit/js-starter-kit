import { redirect } from '@rsc-kit/core/redirect';
import { prefetching, url } from '@rsc-kit/core/request';
import type { Route } from '@rsc-kit/core/routes';
import { type AuthUser, currentUser } from './auth';
import { session, updateSession } from './session';

/**
 * The checks a middleware.ts runs, each named after the Laravel middleware it
 * stands in for. Each redirects and so never returns when it fails; the user
 * it checked is what it returns when it passes.
 */

/** How long a confirmed password lasts: Laravel's auth.password_timeout. */
export const PASSWORD_TIMEOUT_MS = 3 * 60 * 60 * 1000;

/**
 * Remember where the visitor was going, for after they sign in or confirm.
 * Not on a prefetch: a link scrolled past is not where anyone was going.
 */
async function rememberIntended(): Promise<void> {
    if (prefetching()) {
        return;
    }

    const here = await url();

    if (here) {
        const { pathname, search } = new URL(here);
        await updateSession((data) => ({ ...data, intended: pathname + search }));
    }
}

/** Where to go after signing in: the intended url, once, or the fallback. */
export async function intended(fallback: Route = '/dashboard'): Promise<Route> {
    const target = (await session()).intended;

    if (target) {
        await updateSession(({ intended: _gone, ...data }) => data);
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

    if (!user.email_verified_at) {
        redirect('/email/verify');
    }

    return user;
}

/** The inverse of `verified`, for the page that asks for a verification. */
export async function requireUnverified(): Promise<AuthUser> {
    const user = await requireUser();

    if (user.email_verified_at) {
        redirect('/dashboard');
    }

    return user;
}

/** Whether the signed-in user gave their password within the timeout. */
export async function passwordRecentlyConfirmed(user: AuthUser): Promise<boolean> {
    const { uid, confirmedAt } = await session();

    return uid === String(user.id) && confirmedAt !== undefined && Date.now() - confirmedAt < PASSWORD_TIMEOUT_MS;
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

/** Mark the password as just given. */
export async function confirmPassword(user: AuthUser): Promise<void> {
    await updateSession((data) => ({ ...data, uid: String(user.id), confirmedAt: Date.now() }));
}

/** Someone the login sent to the two-factor challenge, with a code still owed. */
export async function requireTwoFactorChallenge(): Promise<void> {
    if (!(await session()).loginId) {
        redirect('/login');
    }
}
