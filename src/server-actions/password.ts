'use server';

import { refuse } from '@rsc-kit/core/action';
import { redirect } from '@rsc-kit/core/redirect';
import { requestClientIp } from '@rsc-kit/core/request';
import { eq } from 'drizzle-orm';
import { authed, guest } from '@/lib/actions';
import { back } from '@/lib/back';
import { db, users } from '@/lib/database';
import { confirmPassword, intended } from '@/lib/guards';
import { endingSessionsNow } from '@/lib/auth';
import { hash } from '@/lib/hash';
import { sendPasswordResetLink } from '@/lib/mail';
import { limits, rateKey, secondsUntil } from '@/lib/rate-limit';
import { flash } from '@rsc-kit/core/flash';
import { passwordReset } from '@/lib/tokens';
import { rules } from '@/lib/validation';

/**
 * Fortify's forgot-password: a link, at most one a minute per account, and
 * six requests a minute from one address - counted before anyone is looked
 * up. The answer is the same whether or not the address is an account's, or
 * was sent a link a moment ago: the form is not a way to ask who is here.
 */
export const email = guest.input(rules({ email: ['required', 'email'] })).handler(async ({ input }) => {
    const attempt = await limits.resetRequests.attempt(`reset-requests|${rateKey(requestClientIp())}`);

    if (!attempt.allowed) {
        refuse('Too many attempts. Please try again in a minute.', undefined, { status: 429, retryAfter: secondsUntil(attempt.resetAt) });
    }

    const user = await db().query.users.findFirst({ where: { email: input.email.trim().toLowerCase() } });

    if (user && (await limits.resetLink.attempt(`reset|${user.id}`)).allowed) {
        sendPasswordResetLink(user);
    }

    await flash('We have emailed your password reset link.');
    await back();
});

export const reset = guest
    .input(
        rules({
            token: ['required'],
            email: ['required', 'email'],
            password: ['required', 'password', 'confirmed'],
            password_confirmation: [],
        }),
    )
    .handler(async ({ input, fieldErrors }) => {
        const user = await db().query.users.findFirst({ where: { email: input.email.trim().toLowerCase() } });

        if (!user || !passwordReset.verify(input.token, user)) {
            return fieldErrors({ email: 'This password reset token is invalid.' });
        }

        await db()
            .update(users)
            .set({ password: await hash.make(input.password), sessions_valid_from: endingSessionsNow(), updated_at: new Date() })
            .where(eq(users.id, user.id));

        await flash('Your password has been reset.');
        redirect('/login');
    });

/** Asked for again before the security settings, for three hours. */
export const confirm = authed.input(rules({ password: ['required'] })).handler(async ({ input, ctx: { user: signedIn }, fieldErrors }) => {

    // A session someone else is holding is not a place to guess from.
    const attempt = await limits.passwordConfirm.attempt(`confirm|${signedIn.id}`);

    if (!attempt.allowed) {
        return fieldErrors({ password: `Too many attempts. Please try again in ${secondsUntil(attempt.resetAt)} seconds.` });
    }

    const user = await db().query.users.findFirst({ where: { id: signedIn.id } });

    if (!user || !(await hash.verify(input.password, user.password))) {
        return fieldErrors({ password: 'The provided password was incorrect.' });
    }

    await confirmPassword(signedIn);
    redirect(await intended());
});
