'use server';

import { revalidate } from '@rsc-kit/core/revalidate';
import { eq } from 'drizzle-orm';
import { confirmed } from '@/lib/actions';
import { findUser } from '@/lib/auth';
import { db, users } from '@/lib/database';
import { requirePasswordConfirmed } from '@/lib/guards';
import {
    newRecoveryCodes,
    otpauthUrl,
    qrCodeSvg,
    recoveryCodesOf,
    seal,
    secretOf,
    totp,
} from '@/lib/two-factor-secrets';
import { rules } from '@/lib/validation';

/**
 * Two-factor settings. Every one asks for a recently confirmed password
 * first, and sends the visitor to give it when it is not: the forms' actions
 * through the `confirmed` client, and the three plain functions at the
 * bottom - which the setup modal calls for the QR code, the key and the
 * recovery codes, and which are reads rather than forms - by asking here.
 */
async function signedIn() {
    const user = await findUser((await requirePasswordConfirmed()).id);

    if (!user) {
        throw new Error('The signed-in user is gone.');
    }

    return user;
}

async function saveCodes(id: number, codes: string[]) {
    await db()
        .update(users)
        .set({ two_factor_recovery_codes: await seal(JSON.stringify(codes)) })
        .where(eq(users.id, id));
}

/** A secret and recovery codes, not yet confirmed: the modal asks for a code next. */
export const enable = confirmed.handler(async ({ ctx: { user } }) => {

    if (!user.two_factor_confirmed_at) {
        await db()
            .update(users)
            .set({
                two_factor_secret: await seal(totp.generateSecret()),
                two_factor_recovery_codes: await seal(JSON.stringify(newRecoveryCodes())),
                two_factor_confirmed_at: null,
                two_factor_last_used: null,
            })
            .where(eq(users.id, user.id));
    }

    revalidate('page');
});

export const confirm = confirmed.input(rules({ code: ['required'] })).handler(async ({ input, ctx: { user }, fieldErrors }) => {
    const secret = await secretOf(user);
    const result = secret ? totp.verify(input.code.trim(), secret, user.two_factor_last_used) : null;

    if (!result?.valid) {
        return fieldErrors({ code: 'The provided two factor authentication code was invalid.' });
    }

    await db()
        .update(users)
        .set({ two_factor_confirmed_at: new Date(), two_factor_last_used: result.counter })
        .where(eq(users.id, user.id));

    revalidate('page');
});

export const disable = confirmed.handler(async ({ ctx: { user } }) => {

    await db()
        .update(users)
        .set({
            two_factor_secret: null,
            two_factor_recovery_codes: null,
            two_factor_confirmed_at: null,
            two_factor_last_used: null,
        })
        .where(eq(users.id, user.id));

    revalidate('page');
});

export const regenerateRecoveryCodes = confirmed.handler(async ({ ctx: { user } }) => {

    // Codes for a second factor that is not there are codes for nothing.
    if (user.two_factor_secret) {
        await saveCodes(user.id, newRecoveryCodes());
    }
});

export async function qrCode(): Promise<{ svg: string; url: string } | null> {
    const user = await signedIn();
    const secret = await secretOf(user);

    if (!secret) {
        return null;
    }

    const url = otpauthUrl(user, secret);

    return { svg: await qrCodeSvg(url), url };
}

export async function secretKey(): Promise<{ secretKey: string }> {
    const user = await signedIn();
    const secret = await secretOf(user);

    if (!secret) {
        throw new Error('Two-factor authentication is not enabled.');
    }

    return { secretKey: secret };
}

export async function recoveryCodes(): Promise<string[]> {
    return recoveryCodesOf(await signedIn());
}
