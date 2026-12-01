'use server';

import { fieldErrors, refuse } from '@rsc-kit/core/action';
import type { FormFields } from '@rsc-kit/core/form';
import { eq } from 'drizzle-orm';
import { endingSessionsNow, findUser, login, remembered } from '@/lib/auth';
import { db, users } from '@/lib/database';
import { confirmPassword, requireVerified } from '@/lib/guards';
import { hash } from '@/lib/hash';
import { limits } from '@/lib/rate-limit';
import { rules, validate } from '@/lib/validation';

const passwords = rules({
    current_password: ['required'],
    password: ['required', 'password', 'confirmed'],
    password_confirmation: [],
});

/**
 * A plain function, as profile's update is, so it asks for its user itself
 * rather than through the `verified` client: the form is the Laravel kit's,
 * byte for byte, and toasts the string it returns, where a client-built
 * action answers `{ data }`.
 */
export async function update(form: FormFields<'current_password' | 'password' | 'password_confirmation'>): Promise<string> {
    const input = await validate(passwords, form);
    const signedIn = await requireVerified();

    if (!(await limits.passwordUpdate.attempt(`password|${signedIn.id}`)).allowed) {
        refuse('Too many attempts. Please try again in a minute.', undefined, { status: 429 });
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
}
