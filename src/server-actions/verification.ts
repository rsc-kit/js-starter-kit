'use server';

import { refuse } from '@rsc-kit/core/action';
import { redirect } from '@rsc-kit/core/redirect';
import { authed } from '@/lib/actions';
import { back } from '@/lib/back';
import { sendEmailVerification } from '@/lib/mail';
import { limits, secondsUntil } from '@/lib/rate-limit';
import { flash } from '@rsc-kit/core/flash';

/** Another verification link, six a minute at most. */
export const send = authed.handler(async ({ ctx: { user } }) => {

    if (user.email_verified_at) {
        redirect('/dashboard');
    }

    const attempt = await limits.verification.attempt(`verification|${user.id}`);

    if (!attempt.allowed) {
        refuse('Too many attempts. Please try again in a minute.', undefined, { status: 429, retryAfter: secondsUntil(attempt.resetAt) });
    }

    sendEmailVerification(user);
    await flash('verification-link-sent');
    await back();
});
