'use server';

import { refuse } from '@rsc-kit/core/action';
import { redirect } from '@rsc-kit/core/redirect';
import { action } from '@/lib/actions';
import { back } from '@/lib/back';
import { requireUser } from '@/lib/guards';
import { sendEmailVerification } from '@/lib/mail';
import { limits } from '@/lib/rate-limit';
import { flashStatus } from '@/lib/status';

/** Another verification link, six a minute at most. */
export const send = action.handler(async () => {
    const user = await requireUser();

    if (user.email_verified_at) {
        redirect('/dashboard');
    }

    if (!(await limits.verification.attempt(`verification|${user.id}`)).allowed) {
        refuse('Too many attempts. Please try again in a minute.', undefined, { status: 429 });
    }

    sendEmailVerification(user);
    await flashStatus('verification-link-sent');
    await back();
});
