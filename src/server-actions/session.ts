'use server';

import { redirect } from '@rsc-kit/core/redirect';
import { requestClientIp } from '@rsc-kit/core/request';
import { action } from '@/lib/actions';
import { login, logout } from '@/lib/auth';
import { db } from '@/lib/database';
import { intended, requireGuest } from '@/lib/guards';
import { DUMMY_HASH, hash } from '@/lib/hash';
import { limits, secondsUntil } from '@/lib/rate-limit';
import { clearSession, LOGIN_PENDING_MS, session } from '@/lib/session';
import { rules } from '@/lib/validation';

/** Fortify's login: five tries a minute per address and IP, then a wait. */
export const store = action
    .input(rules({ email: ['required', 'email'], password: ['required'], remember: [] }))
    .handler(async ({ input, fieldErrors }) => {
        await requireGuest();

        const email = input.email.trim().toLowerCase();
        const key = `${email}|${requestClientIp() ?? ''}`;
        const attempt = await limits.login.attempt(key);

        if (!attempt.allowed) {
            return fieldErrors({
                email: `Too many login attempts. Please try again in ${secondsUntil(attempt.resetAt)} seconds.`,
            });
        }

        const user = await db().query.users.findFirst({ where: { email } });
        const valid = await hash.verify(input.password, user?.password ?? DUMMY_HASH);

        if (!user || !valid) {
            return fieldErrors({ email: 'These credentials do not match our records.' });
        }

        await limits.login.reset(key);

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

export const destroy = action.handler(async () => {
    await logout();
    redirect('/');
});
