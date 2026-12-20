'use server';

import { refuse } from '@rsc-kit/core/action';
import { headers } from '@rsc-kit/core/request';
import { verified } from '@/lib/actions';
import { auth } from '@/lib/auth';
import { confirmPassword } from '@/lib/guards';
import { limits, secondsUntil } from '@/lib/rate-limit';
import { rules } from '@/lib/validation';

const passwords = rules({
    current_password: ['required'],
    password: ['required', 'password', 'confirmed'],
    password_confirmation: [],
});

/** The form - the Laravel kit's, byte for byte - toasts `result.data`. */
export const update = verified.input(passwords).handler(async ({ input, ctx: { user }, fieldErrors }) => {
    const attempt = await limits.passwordUpdate.attempt(`password|${user.id}`);

    if (!attempt.allowed) {
        refuse('Too many attempts. Please try again in a minute.', undefined, { status: 429, retryAfter: secondsUntil(attempt.resetAt) });
    }

    let changed;
    try {
        // Every other device is signed out with the old password. This one
        // begins again, in a new session Better Auth starts.
        changed = await auth.api.changePassword({
            body: { currentPassword: input.current_password, newPassword: input.password, revokeOtherSessions: true },
            headers: await headers(),
        });
    } catch {
        return fieldErrors({ current_password: 'The password is incorrect.' });
    }

    // The password was given just now: the new session is past password.confirm.
    await confirmPassword(changed.token ?? undefined);

    return 'Password updated.';
});
