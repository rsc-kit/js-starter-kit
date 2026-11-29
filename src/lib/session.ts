import { cache } from '@rsc-kit/core/cache';
import { cookies } from '@rsc-kit/core/request';
import { sealData, unsealData } from 'iron-session';
import { config } from './config';

/**
 * What the app remembers about a visitor between requests, beside who they
 * are: where a guard turned them away from, when they last gave their
 * password, the login a two-factor code is still owed for, and the challenge a
 * passkey ceremony is answering.
 *
 * ideal-auth's cookie says who is signed in and nothing else; this is a
 * second sealed cookie for the rest, the part Laravel keeps in its session.
 * It is written only where a response can still take a cookie - an action, a
 * middleware or a route.ts - and read anywhere.
 */
export interface SessionData {
    /** The signed-in user this belongs to; anything else in it is ignored for another. */
    uid?: string;
    /** url.intended: where to go once signed in or confirmed. */
    intended?: string;
    /** auth.password_confirmed_at, in ms. */
    confirmedAt?: number;
    /** login.id / login.remember: a password accepted, a code still owed. */
    loginId?: string;
    loginRemember?: boolean;
    /** The passkey challenge waiting for an answer. */
    ceremony?: { challenge: string; kind: 'register' | 'login' | 'confirm'; expires: number };
}

const COOKIE = 'kit_session';
const MAX_AGE = 60 * 60 * 24 * 30;

// One holder per request, so a write is seen by the next read in the same
// request rather than the cookie the request arrived with.
const current = cache((): { data: SessionData | null } => ({ data: null }));

export async function session(): Promise<SessionData> {
    const holder = current();

    if (holder.data) {
        return holder.data;
    }

    const sealed = (await cookies()).get(COOKIE)?.value;
    let data: SessionData = {};

    if (sealed && config.secret.length >= 32) {
        data = await unsealData<SessionData>(sealed, { password: config.secret, ttl: MAX_AGE }).catch(() => ({}));
    }

    holder.data = data;

    return data;
}

export async function updateSession(change: (data: SessionData) => SessionData): Promise<void> {
    const next = change({ ...(await session()) });
    current().data = next;

    const jar = await cookies();

    if (Object.keys(next).length === 0) {
        jar.delete(COOKIE, { path: '/' });

        return;
    }

    jar.set(COOKIE, await sealData(next, { password: config.secret, ttl: MAX_AGE }), {
        path: '/',
        httpOnly: true,
        sameSite: 'lax',
        secure: config.secureCookies,
        maxAge: MAX_AGE,
    });
}

/** Forget everything: a logout, or a login starting over. */
export async function clearSession(keep: SessionData = {}): Promise<void> {
    await updateSession(() => keep);
}
