'use server';

import { redirect } from '@rsc-kit/core/redirect';
import { headers } from '@rsc-kit/core/request';
import { revalidate } from '@rsc-kit/core/revalidate';
import { eq } from 'drizzle-orm';
import { authed, verified } from '@/lib/actions';
import { auth } from '@/lib/auth';
import { db, users } from '@/lib/database';
import { limits, secondsUntil } from '@/lib/rate-limit';
import { rules } from '@/lib/validation';

const profile = rules({ name: ['required', 'max:255'], email: ['required', 'email', 'max:255'] });

/**
 * The form - the Laravel kit's, byte for byte - toasts `result.data`. The
 * email changes at once and is to be verified again, as Laravel's kit has it:
 * Better Auth's changeEmail would wait for a link to the new address first.
 */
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
            ...(email !== user.email && { emailVerified: false }),
            updatedAt: new Date(),
        })
        .where(eq(users.id, user.id));

    // The sidebar's name, and the form showing what was saved.
    revalidate('user-menu');
    revalidate('page');

    return 'Profile updated.';
});

export const destroy = verified.input(rules({ password: ['required'] })).handler(async ({ input, ctx: { user }, fieldErrors }) => {
    const attempt = await limits.accountDelete.attempt(`delete|${user.id}`);

    if (!attempt.allowed) {
        return fieldErrors({ password: `Too many attempts. Please try again in ${secondsUntil(attempt.resetAt)} seconds.` });
    }

    try {
        // Checks the password, then deletes the user and signs this browser
        // out; their sessions, passkeys and two-factor go with them.
        await auth.api.deleteUser({ body: { password: input.password }, headers: await headers() });
    } catch {
        return fieldErrors({ password: 'The password is incorrect.' });
    }

    redirect('/');
});
