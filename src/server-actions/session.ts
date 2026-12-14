'use server';

import { redirect } from '@rsc-kit/core/redirect';
import { requestClientIp } from '@rsc-kit/core/request';
import { eq } from 'drizzle-orm';
import { authed, guest } from '@/lib/actions';
import { login, logout } from '@/lib/auth';
import { db, users } from '@/lib/database';
import { intended } from '@/lib/guards';
import { dummyHash, hash } from '@/lib/hash';
import { limits, rateKey, secondsUntil } from '@/lib/rate-limit';
import { clearSession, LOGIN_PENDING_MS, session } from '@/lib/session';
import { rules } from '@/lib/validation';

/**
 * Fortify's login: five tries a minute per email and address, then a wait.
 * And twenty in fifteen minutes for the email alone, so guesses at one
 * account spread over many addresses are stopped too.
 */
export const store = guest
    .input(rules({ email: ['required', 'email'], password: ['required'], remember: [] }))
    .handler(async ({ input, fieldErrors }) => {
        const email = input.email.trim().toLowerCase();
        const key = `${email}|${rateKey(requestClientIp())}`;
        const attempts = await Promise.all([limits.login.attempt(key), limits.loginAccount.attempt(email)]);
        const refused = attempts.filter((attempt) => !attempt.allowed);

        if (refused.length > 0) {
            const wait = Math.max(...refused.map((attempt) => secondsUntil(attempt.resetAt)));

            return fieldErrors({ email: `Too many login attempts. Please try again in ${wait} seconds.` });
        }

        const user = await db().query.users.findFirst({ where: { email } });
        const valid = await hash.verify(input.password, user?.password ?? (await dummyHash()));

        if (!user || !valid) {
            return fieldErrors({ email: 'These credentials do not match our records.' });
        }

        // A password hashed before - bcrypt, or scrypt at another cost - is
        // hashed again now, while it is in hand.
        if (hash.needsRehash(user.password)) {
            await db().update(users).set({ password: await hash.make(input.password) }).where(eq(users.id, user.id));
        }

        await Promise.all([limits.login.reset(key), limits.loginAccount.reset(email)]);

        const remember = ['on', '1', 'true'].includes(input.remember);

        // A password is half of it when two-factor is on: keep who this is,
        // and ask for the code before signing them in.
        if (user.two_factor_confirmed_at) {
            const { intended: going } = await session();
            await clearSession({
                intended: going,
                loginId: String(user.id),
                loginRemember: remember,
                loginExpires: Date.now() + LOGIN_PENDING_MS,
            });
            redirect('/two-factor-challenge');
        }

        const to = await intended();
        await login(user.id, remember);
        redirect(to);
    });

/** Behind `auth`, as the Laravel kit's logout is. */
export const destroy = authed.handler(async () => {
    await logout();
    redirect('/');
});
