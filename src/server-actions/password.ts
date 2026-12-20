'use server';

import { refuse } from '@rsc-kit/core/action';
import { flash } from '@rsc-kit/core/flash';
import { redirect } from '@rsc-kit/core/redirect';
import { headers, requestClientIp } from '@rsc-kit/core/request';
import { authed, guest } from '@/lib/actions';
import { auth } from '@/lib/auth';
import { back } from '@/lib/back';
import { db } from '@/lib/database';
import { confirmPassword, intended } from '@/lib/guards';
import { limits, rateKey, secondsUntil } from '@/lib/rate-limit';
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

    const email = input.email.trim().toLowerCase();
    const user = await db().query.users.findFirst({ where: { email } });

    // Better Auth makes the token and calls sendResetPassword with it.
    if (user && (await limits.resetLink.attempt(`reset|${user.id}`)).allowed) {
        await auth.api.requestPasswordReset({ body: { email }, headers: await headers() });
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
        const invalid = () => fieldErrors({ email: 'This password reset token is invalid.' });
        const user = await db().query.users.findFirst({ where: { email: input.email.trim().toLowerCase() } });

        // The link is for one account: the token Better Auth stored names
        // whose, and the email the form was given must be that account's.
        const pending = await db().query.verifications.findFirst({ where: { identifier: `reset-password:${input.token}` } });

        if (!user || !pending || pending.value !== String(user.id)) {
            return invalid();
        }

        try {
            // Spends the token, and ends every session the account has.
            await auth.api.resetPassword({ body: { newPassword: input.password, token: input.token }, headers: await headers() });
        } catch {
            return invalid();
        }

        await flash('Your password has been reset.');
        redirect('/login');
    });

/** Asked for again before the security settings, for three hours. */
export const confirm = authed.input(rules({ password: ['required'] })).handler(async ({ input, ctx: { user }, fieldErrors }) => {
    // A session someone else is holding is not a place to guess from.
    const attempt = await limits.passwordConfirm.attempt(`confirm|${user.id}`);

    if (!attempt.allowed) {
        return fieldErrors({ password: `Too many attempts. Please try again in ${secondsUntil(attempt.resetAt)} seconds.` });
    }

    try {
        await auth.api.verifyPassword({ body: { password: input.password }, headers: await headers() });
    } catch {
        return fieldErrors({ password: 'The provided password was incorrect.' });
    }

    await confirmPassword();
    redirect(await intended());
});
