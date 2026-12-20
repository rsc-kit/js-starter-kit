'use server';

import { refuse } from '@rsc-kit/core/action';
import { flash } from '@rsc-kit/core/flash';
import { redirect } from '@rsc-kit/core/redirect';
import { headers } from '@rsc-kit/core/request';
import { authed } from '@/lib/actions';
import { auth } from '@/lib/auth';
import { back } from '@/lib/back';
import { limits, secondsUntil } from '@/lib/rate-limit';

/** Another verification link, six a minute at most. */
export const send = authed.handler(async ({ ctx: { user } }) => {
    if (user.emailVerified) {
        redirect('/dashboard');
    }

    const attempt = await limits.verification.attempt(`verification|${user.id}`);

    if (!attempt.allowed) {
        refuse('Too many attempts. Please try again in a minute.', undefined, { status: 429, retryAfter: secondsUntil(attempt.resetAt) });
    }

    // Better Auth makes the token and calls sendVerificationEmail with it.
    await auth.api.sendVerificationEmail({ body: { email: user.email }, headers: await headers() });
    await flash('verification-link-sent');
    await back();
});
