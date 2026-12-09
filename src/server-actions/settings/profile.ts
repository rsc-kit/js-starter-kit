'use server';

import { redirect } from '@rsc-kit/core/redirect';
import { revalidate } from '@rsc-kit/core/revalidate';
import { eq } from 'drizzle-orm';
import { authed, verified } from '@/lib/actions';
import { findUser, logout } from '@/lib/auth';
import { db, users } from '@/lib/database';
import { hash } from '@/lib/hash';
import { limits, secondsUntil } from '@/lib/rate-limit';
import { rules } from '@/lib/validation';

const profile = rules({ name: ['required', 'max:255'], email: ['required', 'email', 'max:255'] });

/** The form - the Laravel kit's, byte for byte - toasts `result.data`. */
export const update = authed.input(profile).handler(async ({ input, ctx: { user }, fieldErrors }) => {
    const email = input.email.trim().toLowerCase();

    const taken = await db().query.users.findFirst({ where: { email, id: { ne: user.id } } });

    if (taken) {
        return fieldErrors({ email: 'The email has already been taken.' });
    }

    await db()
        .update(users)
        .set({
            name: input.name.trim(),
            email,
            // A new address has to be verified again.
            ...(email !== user.email && { email_verified_at: null }),
            updated_at: new Date(),
        })
        .where(eq(users.id, user.id));

    // The sidebar's name, and the form showing what was saved.
    revalidate('user-menu');
    revalidate('page');

    return 'Profile updated.';
});

export const destroy = verified.input(rules({ password: ['required'] })).handler(async ({ input, ctx: { user: signedIn }, fieldErrors }) => {
    const attempt = await limits.accountDelete.attempt(`delete|${signedIn.id}`);

    if (!attempt.allowed) {
        return fieldErrors({ password: `Too many attempts. Please try again in ${secondsUntil(attempt.resetAt)} seconds.` });
    }

    const user = await findUser(signedIn.id);

    if (!user || !(await hash.verify(input.password, user.password))) {
        return fieldErrors({ password: 'The password is incorrect.' });
    }

    await logout();
    // Its passkeys go with it: the foreign key cascades.
    await db().delete(users).where(eq(users.id, user.id));
    redirect('/');
});
