import { createHmac, randomUUID } from 'node:crypto';
import { expect, type Page } from '@playwright/test';

const MAIL = `http://127.0.0.1:${process.env.E2E_MAIL_PORT || 2526}/messages`;

export const PASSWORD = 'correct-horse-battery';

export type User = { name: string; email: string; password: string };

/** A user no other test has: every journey starts from its own account. */
export function someone(): User {
    const id = randomUUID().slice(0, 8);

    return { name: `Test ${id}`, email: `e2e-${id}@example.com`, password: PASSWORD };
}

/**
 * The first link in the newest mail to this address whose url matches, waited
 * for: the kit sends it after the response that asked for it.
 */
export async function linkMailedTo(email: string, path: RegExp): Promise<string> {
    let found: string | undefined;

    await expect
        .poll(
            async () => {
                const messages = (await (await fetch(MAIL)).json()) as { to: string[]; text: string }[];
                const mine = messages.filter((m) => m.to.includes(email.toLowerCase())).reverse();

                for (const message of mine) {
                    found = message.text
                        .match(/https?:\/\/[^\s"'<>)\]]+/g)
                        ?.map((url) => url.replace(/&amp;/g, '&'))
                        .find((url) => path.test(new URL(url).pathname));

                    if (found) return found;
                }

                return undefined;
            },
            { message: `a mail to ${email} with a link to ${path}`, timeout: 15_000 },
        )
        .toBeTruthy();

    // The link names APP_URL; the suite follows it on the server under test.
    const url = new URL(found!);

    return url.pathname + url.search;
}

/** The six digits an authenticator app would show now, for a base32 secret. */
export function totp(secret: string, at = Date.now()): string {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    const bits = secret
        .replace(/[\s=]/g, '')
        .toUpperCase()
        .split('')
        .map((c) => alphabet.indexOf(c).toString(2).padStart(5, '0'))
        .join('');
    const key = Buffer.from(bits.match(/.{8}/g)!.map((byte) => parseInt(byte, 2)));
    const counter = Buffer.alloc(8);

    counter.writeBigUInt64BE(BigInt(Math.floor(at / 1000 / 30)));

    const hmac = createHmac('sha1', key).update(counter).digest();
    const offset = hmac[hmac.length - 1]! & 0xf;
    const code = (hmac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000;

    return code.toString().padStart(6, '0');
}

export async function register(page: Page, user: User): Promise<void> {
    await page.goto('/register');
    await page.getByLabel('Name').filter({ visible: true }).fill(user.name);
    await page.getByLabel('Email address').filter({ visible: true }).fill(user.email);
    await page.getByLabel('Password', { exact: true }).filter({ visible: true }).fill(user.password);
    await page.getByLabel('Confirm password').filter({ visible: true }).fill(user.password);
    await page.getByTestId('register-user-button').click();
}

/** Registered, verified and signed in, on the dashboard. */
export async function signedUp(page: Page, user = someone()): Promise<User> {
    await register(page, user);
    await expect(page).toHaveURL(/\/email\/verify/);
    await page.goto(await linkMailedTo(user.email, /verify/));
    await expect(page).toHaveURL(/\/dashboard/);

    return user;
}

export async function logIn(page: Page, user: Pick<User, 'email' | 'password'>): Promise<void> {
    await page.goto('/login');
    await page.getByLabel('Email address').filter({ visible: true }).fill(user.email);
    await page.getByLabel('Password', { exact: true }).filter({ visible: true }).fill(user.password);
    await page.getByTestId('login-button').click();
}

export async function logOut(page: Page): Promise<void> {
    await page.getByTestId('sidebar-menu-button').click();
    await page.getByTestId('logout-button').click();
    await expect(page).toHaveURL(/\/$|\/login/);
}

/** Past password.confirm, on the security page. */
export async function onSecurityPage(page: Page, user: User): Promise<void> {
    await page.goto('/settings/security');
    await expect(page).toHaveURL(/\/user\/confirm-password/);
    await page.getByLabel('Password', { exact: true }).filter({ visible: true }).fill(user.password);
    await page.getByTestId('confirm-password-button').click();
    await expect(page).toHaveURL(/\/settings\/security/);
}

/**
 * Two-factor turned on from the security page: the secret it was set up with,
 * and the recovery codes it shows.
 */
export async function enableTwoFactor(page: Page): Promise<{ secret: string; recoveryCodes: string[] }> {
    await page.getByRole('button', { name: 'Enable 2FA' }).click();

    const dialog = page.getByRole('dialog');
    const key = dialog.getByRole('textbox');

    await expect(key).toHaveValue(/[A-Z2-7]{16,}/);
    const secret = await key.inputValue();

    await dialog.getByRole('button', { name: 'Continue' }).click();
    await dialog.locator('input[name="code"]').fill(totp(secret));
    await dialog.getByRole('button', { name: 'Confirm' }).click();
    await expect(dialog).toBeHidden();

    await page.getByRole('button', { name: 'View recovery codes' }).click();
    const codes = page.getByRole('list', { name: 'Recovery codes' }).getByRole('listitem');

    await expect(codes.first()).toBeVisible();

    return { secret, recoveryCodes: await codes.allInnerTexts() };
}

/** The wait until an authenticator would show a code not yet used: the next 30s window. */
export async function nextTotpWindow(page: Page): Promise<void> {
    await page.waitForTimeout(30_000 - (Date.now() % 30_000) + 500);
}
