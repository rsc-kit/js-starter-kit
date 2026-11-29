import { randomInt } from 'node:crypto';
import { createTOTP, decrypt, encrypt, timingSafeEqual } from 'ideal-auth';
import { toString as qrSvg } from 'qrcode';
import { config } from './config';
import type { UserRow } from './database';

/**
 * Fortify's two-factor, on ideal-auth: a TOTP secret and eight recovery
 * codes, both encrypted with the app secret. The codes are kept encrypted
 * rather than hashed because the settings page shows them again.
 */
export const totp = createTOTP();

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

function randomString(length: number): string {
    return Array.from({ length }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
}

/** Two groups of ten letters and digits, as Fortify's. */
export function newRecoveryCodes(count = 8): string[] {
    return Array.from({ length: count }, () => `${randomString(10)}-${randomString(10)}`);
}

export const seal = (plain: string) => encrypt(plain, config.secret);
export const open = (sealed: string) => decrypt(sealed, config.secret);

export async function secretOf(user: UserRow): Promise<string | null> {
    return user.two_factor_secret ? open(user.two_factor_secret) : null;
}

export async function recoveryCodesOf(user: UserRow): Promise<string[]> {
    return user.two_factor_recovery_codes ? (JSON.parse(await open(user.two_factor_recovery_codes)) as string[]) : [];
}

export function matchRecoveryCode(given: string, codes: string[]): string | null {
    return codes.find((code) => code.length === given.length && timingSafeEqual(code, given)) ?? null;
}

export function otpauthUrl(user: UserRow, secret: string): string {
    return totp.generateQrUri({ secret, issuer: config.name, account: user.email });
}

export function qrCodeSvg(url: string): Promise<string> {
    return qrSvg(url, { type: 'svg', margin: 0, width: 192 });
}
