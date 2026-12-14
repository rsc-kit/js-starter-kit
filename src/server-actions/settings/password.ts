'use server';

import { refuse } from '@rsc-kit/core/action';
import { eq } from 'drizzle-orm';
import { endingSessionsNow, findUser, login, remembered } from '@/lib/auth';
import { verified } from '@/lib/actions';
import { db, users } from '@/lib/database';
import { confirmPassword } from '@/lib/guards';
import { hash } from '@/lib/hash';
import { limits, secondsUntil } from '@/lib/rate-limit';
import { rules } from '@/lib/validation';

const passwords = rules({
    current_password: ['required'],
    password: ['required', 'password', 'confirmed'],
    password_confirmation: [],
});

/** The form - the Laravel kit's, byte for byte - toasts `result.data`. */
export const update = verified.input(passwords).handler(async ({ input, ctx: { user: signedIn }, fieldErrors }) => {

    const attempt = await limits.passwordUpdate.attempt(`password|${signedIn.id}`);

    if (!attempt.allowed) {
        refuse('Too many attempts. Please try again in a minute.', undefined, { status: 429, retryAfter: secondsUntil(attempt.resetAt) });
    }

    const user = await findUser(signedIn.id);

    if (!user || !(await hash.verify(input.current_password, user.password))) {
        return fieldErrors({ current_password: 'The password is incorrect.' });
    }

    // Asked of the session that is about to end.
    const remember = await remembered();

    await db()
        .update(users)
        .set({ password: await hash.make(input.password), sessions_valid_from: endingSessionsNow(), updated_at: new Date() })
        .where(eq(users.id, user.id));

    // Every other device is signed out with the old password. This one
    // begins again, remembered if it was, still past password.confirm.
    await login(user.id, remember);
    await confirmPassword(signedIn);

    return 'Password updated.';
});
