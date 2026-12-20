'use server';

import { redirect } from '@rsc-kit/core/redirect';
import { cookies, headers, requestClientIp } from '@rsc-kit/core/request';
import { isAPIError } from 'better-auth/api';
import { guest } from '@/lib/actions';
import { auth } from '@/lib/auth';
import { intended, twoFactorCookie } from '@/lib/guards';
import { limits, rateKey, secondsUntil } from '@/lib/rate-limit';
import { rules } from '@/lib/validation';

/**
 * The second half of a login: a code from the app, or a recovery code.
 * Better Auth holds the login in a signed cookie for ten minutes and checks
 * the code; a recovery code is spent by using it.
 */
export const store = guest
    .input(rules({ code: [], recovery_code: [] }))
    .handler(async ({ input, fieldErrors }) => {
        const pending = (await cookies()).get(await twoFactorCookie())?.value;

        if (!pending) {
            redirect('/login');
        }

        const field = input.recovery_code ? 'recovery_code' : 'code';
        const limit = `two-factor|${pending}|${rateKey(requestClientIp())}`;
        const attempt = await limits.twoFactor.attempt(limit);

        if (!attempt.allowed) {
            return fieldErrors({ [field]: `Too many attempts. Please try again in ${secondsUntil(attempt.resetAt)} seconds.` });
        }

        try {
            if (input.recovery_code) {
                await auth.api.verifyBackupCode({ body: { code: input.recovery_code.trim() }, headers: await headers() });
            } else {
                await auth.api.verifyTOTP({ body: { code: input.code.trim() }, headers: await headers() });
            }
        } catch (error) {
            // The ten minutes are up, or the login was never this browser's.
            if (isAPIError(error) && error.body?.code === 'INVALID_TWO_FACTOR_COOKIE') {
                redirect('/login');
            }

            return input.recovery_code
                ? fieldErrors({ recovery_code: 'The provided two factor recovery code was invalid.' })
                : fieldErrors({ code: 'The provided two factor authentication code was invalid.' });
        }

        await limits.twoFactor.reset(limit);
        redirect(await intended());
    });
