import { generateRandomString, symmetricDecrypt, symmetricEncrypt } from 'better-auth/crypto';
import { eq } from 'drizzle-orm';
import { toString as qrSvg } from 'qrcode';
import { auth, newRecoveryCodes } from './auth';
import { config } from './config';
import { db, twoFactors, users } from './database';

/**
 * The two-factor settings, on the row Better Auth's twoFactor plugin reads.
 *
 * Its own endpoints for these ask for the password every time. The kit asks
 * once, at /user/confirm-password, and keeps the answer three hours - the
 * `confirmed` client - so the settings write the row here, encrypted with the
 * same key and in the same form, and the plugin does the rest: confirming
 * the setup with a code, the code at sign-in, and spending a recovery code.
 */
async function key() {
    return (await auth.$context).secretConfig;
}

const seal = async (data: string) => symmetricEncrypt({ key: await key(), data });
const open = async (data: string) => symmetricDecrypt({ key: await key(), data });

export async function twoFactorOf(userId: number) {
    return db().query.twoFactors.findFirst({ where: { userId } });
}

/** A new secret and recovery codes, not yet confirmed: the modal asks for a code next. */
export async function beginTwoFactor(userId: number): Promise<void> {
    const values = {
        secret: await seal(generateRandomString(32)),
        backupCodes: await seal(JSON.stringify(newRecoveryCodes())),
        verified: false,
        failedVerificationCount: 0,
        lockedUntil: null,
    };

    await db().delete(twoFactors).where(eq(twoFactors.userId, userId));
    await db().insert(twoFactors).values({ userId, ...values });
}

export async function endTwoFactor(userId: number): Promise<void> {
    await db().delete(twoFactors).where(eq(twoFactors.userId, userId));
    await db().update(users).set({ twoFactorEnabled: false, updatedAt: new Date() }).where(eq(users.id, userId));
}

export async function newCodes(userId: number): Promise<void> {
    await db()
        .update(twoFactors)
        .set({ backupCodes: await seal(JSON.stringify(newRecoveryCodes())) })
        .where(eq(twoFactors.userId, userId));
}

export async function recoveryCodesOf(userId: number): Promise<string[]> {
    const row = await twoFactorOf(userId);

    return row ? (JSON.parse(await open(row.backupCodes)) as string[]) : [];
}

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/** The secret as an authenticator app is given it: base32, without padding. */
function base32(text: string): string {
    let bits = '';
    for (const byte of new TextEncoder().encode(text)) bits += byte.toString(2).padStart(8, '0');

    return (bits.match(/.{1,5}/g) ?? []).map((group) => BASE32[parseInt(group.padEnd(5, '0'), 2)]).join('');
}

/** The secret an app is to be set up with, or null when there is none. */
export async function secretKeyOf(userId: number): Promise<string | null> {
    const row = await twoFactorOf(userId);

    return row ? base32(await open(row.secret)) : null;
}

/** The otpauth:// url the QR code holds, as Better Auth's getTOTPURI writes it. */
export function otpauthUrl(email: string, secret: string): string {
    const label = encodeURIComponent(`${config.name}:${email}`);
    const query = new URLSearchParams({ secret, issuer: config.name, digits: '6', period: '30' });

    return `otpauth://totp/${label}?${query.toString()}`;
}

export function qrCodeSvg(url: string): Promise<string> {
    return qrSvg(url, { type: 'svg', margin: 0, width: 192 });
}
