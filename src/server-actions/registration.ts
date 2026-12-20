'use server';

import { redirect } from '@rsc-kit/core/redirect';
import { headers } from '@rsc-kit/core/request';
import { guest } from '@/lib/actions';
import { auth } from '@/lib/auth';
import { db } from '@/lib/database';
import { rules } from '@/lib/validation';

/** Signs the new user in at once; the verification email goes with it. */
export const store = guest
    .input(
        rules({
            name: ['required', 'max:255'],
            email: ['required', 'email', 'max:255'],
            password: ['required', 'password', 'confirmed'],
            password_confirmation: [],
        }),
    )
    .handler(async ({ input, fieldErrors }) => {
        const email = input.email.trim().toLowerCase();

        if (await db().query.users.findFirst({ where: { email } })) {
            return fieldErrors({ email: 'The email has already been taken.' });
        }

        try {
            await auth.api.signUpEmail({
                body: { name: input.name.trim(), email, password: input.password },
                headers: await headers(),
            });
        } catch {
            // Taken a moment ago, by a request beside this one.
            return fieldErrors({ email: 'The email has already been taken.' });
        }

        redirect('/dashboard');
    });
