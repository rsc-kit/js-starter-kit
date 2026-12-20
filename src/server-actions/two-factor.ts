'use server';

import { headers } from '@rsc-kit/core/request';
import { revalidate } from '@rsc-kit/core/revalidate';
import { confirmed } from '@/lib/actions';
import { auth } from '@/lib/auth';
import {
    beginTwoFactor,
    endTwoFactor,
    newCodes,
    otpauthUrl,
    qrCodeSvg,
    recoveryCodesOf,
    secretKeyOf,
    twoFactorOf,
} from '@/lib/two-factor-secrets';
import { rules } from '@/lib/validation';

/**
 * Two-factor settings. Every one goes through the `confirmed` client, which
 * asks for a recently confirmed password first and sends the visitor to give
 * it when it is not: the forms' actions, and the three reads at the bottom
 * the setup modal calls for the QR code, the key and the recovery codes -
 * actions like the Laravel kit's, answering an ActionResult the shared hook
 * reads the same way from either backend.
 */

/** A secret and recovery codes, not yet confirmed: the modal asks for a code next. */
export const enable = confirmed.handler(async ({ ctx: { user } }) => {
    if (!user.twoFactorEnabled) {
        await beginTwoFactor(user.id);
    }

    revalidate('page');
});

/**
 * The code from the app, checked by Better Auth: it marks the setup
 * confirmed and turns two-factor on, and starts the session again.
 */
export const confirm = confirmed.input(rules({ code: ['required'] })).handler(async ({ input, fieldErrors }) => {
    try {
        await auth.api.verifyTOTP({ body: { code: input.code.trim() }, headers: await headers() });
    } catch {
        return fieldErrors({ code: 'The provided two factor authentication code was invalid.' });
    }

    revalidate('page');
});

export const disable = confirmed.handler(async ({ ctx: { user } }) => {
    await endTwoFactor(user.id);

    revalidate('page');
});

export const regenerateRecoveryCodes = confirmed.handler(async ({ ctx: { user } }) => {
    // Codes for a second factor that is not there are codes for nothing.
    if (await twoFactorOf(user.id)) {
        await newCodes(user.id);
    }
});

export const qrCode = confirmed.handler(async ({ ctx: { user } }): Promise<{ svg: string; url: string } | null> => {
    const secret = await secretKeyOf(user.id);

    if (!secret) {
        return null;
    }

    const url = otpauthUrl(user.email, secret);

    return { svg: await qrCodeSvg(url), url };
});

export const secretKey = confirmed.handler(async ({ ctx: { user } }): Promise<{ secretKey: string }> => {
    const secret = await secretKeyOf(user.id);

    if (!secret) {
        throw new Error('Two-factor authentication is not enabled.');
    }

    return { secretKey: secret };
});

export const recoveryCodes = confirmed.handler(async ({ ctx: { user } }): Promise<string[]> => recoveryCodesOf(user.id));
