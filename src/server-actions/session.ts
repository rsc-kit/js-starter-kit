'use server';

import { redirect } from '@rsc-kit/core/redirect';
import { headers, requestClientIp } from '@rsc-kit/core/request';
import { authed, guest } from '@/lib/actions';
import { auth } from '@/lib/auth';
import { intended } from '@/lib/guards';
import { limits, rateKey, secondsUntil } from '@/lib/rate-limit';
import { rules } from '@/lib/validation';

/**
 * Fortify's login: five tries a minute per email and address, then a wait.
 * And twenty in fifteen minutes for the email alone, so guesses at one
 * account spread over many addresses are stopped too. Better Auth's own rate
 * limit counts requests to its handler, and a call through `auth.api` is not
 * one, so the action keeps counting.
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

        let answer;
        try {
            answer = await auth.api.signInEmail({
                body: { email, password: input.password, rememberMe: ['on', '1', 'true'].includes(input.remember) },
                headers: await headers(),
            });
        } catch {
            return fieldErrors({ email: 'These credentials do not match our records.' });
        }

        await Promise.all([limits.login.reset(key), limits.loginAccount.reset(email)]);

        // A password is half of it when two-factor is on: Better Auth keeps
        // who this is in a cookie of its own, and the code comes next.
        if ('twoFactorRedirect' in answer && answer.twoFactorRedirect) {
            redirect('/two-factor-challenge');
        }

        redirect(await intended());
    });

/** Behind `auth`, as the Laravel kit's logout is. */
export const destroy = authed.handler(async () => {
    await auth.api.signOut({ headers: await headers() });
    redirect('/');
});
