'use server';

import { redirect } from '@rsc-kit/core/redirect';
import { action } from '@/lib/actions';
import { login } from '@/lib/auth';
import { db, users } from '@/lib/database';
import { requireGuest } from '@/lib/guards';
import { hash } from '@/lib/hash';
import { sendEmailVerification } from '@/lib/mail';
import { rules } from '@/lib/validation';

export const store = action
    .input(
        rules({
            name: ['required', 'max:255'],
            email: ['required', 'email', 'max:255'],
            password: ['required', 'password', 'confirmed'],
            password_confirmation: [],
        }),
    )
    .handler(async ({ input, fieldErrors }) => {
        await requireGuest();

        const email = input.email.trim().toLowerCase();

        if (await db().query.users.findFirst({ where: { email } })) {
            return fieldErrors({ email: 'The email has already been taken.' });
        }

        const now = new Date();
        const [user] = await db()
            .insert(users)
            .values({ name: input.name.trim(), email, password: await hash.make(input.password), created_at: now, updated_at: now })
            .returning();

        sendEmailVerification(user);
        await login(user.id);
        redirect('/dashboard');
    });
