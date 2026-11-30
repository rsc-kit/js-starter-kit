'use server';

import { redirect } from '@rsc-kit/core/redirect';
import { and, eq, isNull, lt, or } from 'drizzle-orm';
import { action } from '@/lib/actions';
import { findUser, login } from '@/lib/auth';
import { db, users } from '@/lib/database';
import { intended, requireGuest } from '@/lib/guards';
import { limits, secondsUntil } from '@/lib/rate-limit';
import { pendingLogin } from '@/lib/session';
import { matchRecoveryCode, newRecoveryCodes, recoveryCodesOf, seal, secretOf, totp } from '@/lib/two-factor-secrets';
import { rules } from '@/lib/validation';

/** The second half of a login: a code from the app, or a recovery code. */
export const store = action
    .input(rules({ code: [], recovery_code: [] }))
    .handler(async ({ input, fieldErrors }) => {
        await requireGuest();

        // Ten minutes from the password: the cookie that says it was given
        // is not a way in to keep for later.
        const pending = await pendingLogin();
        const user = pending ? await findUser(pending.id) : undefined;

        if (!user?.two_factor_confirmed_at) {
            redirect('/login');
        }

        const field = input.recovery_code ? 'recovery_code' : 'code';
        const attempt = await limits.twoFactor.attempt(`two-factor|${user.id}`);

        if (!attempt.allowed) {
            return fieldErrors({ [field]: `Too many attempts. Please try again in ${secondsUntil(attempt.resetAt)} seconds.` });
        }

        if (input.recovery_code) {
            const codes = await recoveryCodesOf(user);
            const used = matchRecoveryCode(input.recovery_code.trim(), codes);

            if (!used) {
                return fieldErrors({ recovery_code: 'The provided two factor recovery code was invalid.' });
            }

            // Spent: replaced by a new one, as Fortify does. Only over the
            // codes that were read: two requests with one code both found it
            // unspent, and the second is refused here rather than signed in.
            const remaining = codes.map((code) => (code === used ? newRecoveryCodes(1)[0] : code));
            const spent = await db()
                .update(users)
                .set({ two_factor_recovery_codes: await seal(JSON.stringify(remaining)) })
                .where(and(eq(users.id, user.id), eq(users.two_factor_recovery_codes, user.two_factor_recovery_codes ?? '')))
                .returning({ id: users.id });

            if (spent.length === 0) {
                return fieldErrors({ recovery_code: 'The provided two factor recovery code was invalid.' });
            }
        } else {
            const secret = await secretOf(user);
            const result = secret ? totp.verify(input.code.trim(), secret, user.two_factor_last_used) : null;

            if (!result?.valid || result.counter === null) {
                return fieldErrors({ code: 'The provided two factor authentication code was invalid.' });
            }

            // Only forward: of two requests with one code, the second finds
            // the counter already there and is refused.
            const spent = await db()
                .update(users)
                .set({ two_factor_last_used: result.counter })
                .where(
                    and(
                        eq(users.id, user.id),
                        or(isNull(users.two_factor_last_used), lt(users.two_factor_last_used, result.counter)),
                    ),
                )
                .returning({ id: users.id });

            if (spent.length === 0) {
                return fieldErrors({ code: 'The provided two factor authentication code was invalid.' });
            }
        }

        await limits.twoFactor.reset(`two-factor|${user.id}`);

        const to = await intended();
        await login(user.id, pending?.remember ?? false);
        redirect(to);
    });
