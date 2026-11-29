'use server';

import { redirect } from '@rsc-kit/core/redirect';
import { eq } from 'drizzle-orm';
import { action } from '@/lib/actions';
import { findUser, login } from '@/lib/auth';
import { db, users } from '@/lib/database';
import { intended, requireGuest } from '@/lib/guards';
import { limits, secondsUntil } from '@/lib/rate-limit';
import { session } from '@/lib/session';
import { matchRecoveryCode, newRecoveryCodes, recoveryCodesOf, seal, secretOf, totp } from '@/lib/two-factor-secrets';
import { rules } from '@/lib/validation';

/** The second half of a login: a code from the app, or a recovery code. */
export const store = action
    .input(rules({ code: [], recovery_code: [] }))
    .handler(async ({ input, fieldErrors }) => {
        await requireGuest();

        const { loginId, loginRemember } = await session();
        const user = loginId ? await findUser(loginId) : undefined;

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

            // Spent: replaced by a new one, as Fortify does.
            const remaining = codes.map((code) => (code === used ? newRecoveryCodes(1)[0] : code));
            await db()
                .update(users)
                .set({ two_factor_recovery_codes: await seal(JSON.stringify(remaining)) })
                .where(eq(users.id, user.id));
        } else {
            const secret = await secretOf(user);
            const result = secret ? totp.verify(input.code.trim(), secret, user.two_factor_last_used) : null;

            if (!result?.valid) {
                return fieldErrors({ code: 'The provided two factor authentication code was invalid.' });
            }

            await db().update(users).set({ two_factor_last_used: result.counter }).where(eq(users.id, user.id));
        }

        await limits.twoFactor.reset(`two-factor|${user.id}`);

        const to = await intended();
        await login(user.id, loginRemember ?? false);
        redirect(to);
    });
