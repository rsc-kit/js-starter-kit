import { afterEach, expect, setSystemTime, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import { generateTOTP } from './totp';
import { session as signIn } from './sign-in';
import { Browser, form, PASSWORD, type Refused, someone } from './support';
import { currentUser, findUser } from '@/lib/auth';
import { db, users } from '@/lib/database';
import { passwordRecentlyConfirmed, requireTwoFactorChallenge } from '@/lib/guards';
import { recoveryCodesOf, seal, totp } from '@/lib/two-factor-secrets';
import { confirm } from '@/server-actions/password';
import { destroy as logOut } from '@/server-actions/session';
import { update as changePassword } from '@/server-actions/settings/password';
import { regenerateRecoveryCodes } from '@/server-actions/two-factor';
import { store as challenge } from '@/server-actions/two-factor-challenge';

afterEach(() => {
    setSystemTime();
});

/** Whether the visitor's password counts as recently given, as a guard would ask. */
const confirmed = (browser: Browser) =>
    browser.visit('/settings/security', async () => {
        const user = await currentUser();

        return user !== null && (await passwordRecentlyConfirmed(user));
    });

const givePassword = (browser: Browser) =>
    browser.visit('/user/confirm-password', () => confirm({ password: PASSWORD } as never));

// Sessions are named by the second they began: one begun in the same second
// as the last is, to everything here, the same session.
const aSecondLater = () => new Promise((resolve) => setTimeout(resolve, 1100));

test('a confirmed password is confirmed for the session it was given in, and no other', async () => {
    const user = await someone();
    const browser = await signIn(user);

    expect((await confirmed(browser)).result).toBe(false);
    expect((await givePassword(browser)).redirect).toBe('/dashboard');
    expect((await confirmed(browser)).result).toBe(true);

    // The cookie that says so, kept.
    const kept = browser.cookies.get('kit_session')!;

    await browser.visit('/', () => logOut());
    await aSecondLater();
    await signIn(user, browser);

    // Signed in again: not confirmed, and not by sending the old cookie back.
    expect((await confirmed(browser)).result).toBe(false);

    browser.cookies.set('kit_session', kept);
    expect((await confirmed(browser)).result).toBe(false);
});

test('changing the password leaves this session signed in and still confirmed', async () => {
    const user = await someone();
    const browser = await signIn(user);
    await givePassword(browser);
    await aSecondLater();

    const { result } = await browser.visit('/settings/security', () =>
        changePassword(form({ current_password: PASSWORD, password: 'another-password', password_confirmation: 'another-password' }) as never),
    );

    expect(result).toBe('Password updated.');
    expect((await confirmed(browser)).result).toBe(true);
});

/** Two-factor on and confirmed for `user`; the secret to make codes from. */
async function withTwoFactor(id: number): Promise<string> {
    const secret = totp.generateSecret();

    await db()
        .update(users)
        .set({ two_factor_secret: await seal(secret), two_factor_recovery_codes: await seal('[]'), two_factor_confirmed_at: new Date() })
        .where(eq(users.id, id));

    return secret;
}

const code = (browser: Browser, secret: string) =>
    browser.visit('/two-factor-challenge', () => challenge({ code: generateTOTP(secret), recovery_code: '' } as never) as Promise<Refused | undefined>);

const owed = (browser: Browser) => browser.visit('/two-factor-challenge', () => requireTwoFactorChallenge());

test('a password stands for ten minutes while the two-factor code is owed', async () => {
    const user = await someone();
    const secret = await withTwoFactor(user.id);

    const browser = await signIn(user);
    expect((await owed(browser)).redirect).toBeUndefined();

    // The cookie that says the password was given, kept for later.
    setSystemTime(new Date(Date.now() + 11 * 60 * 1000));

    expect((await owed(browser)).redirect).toBe('/login');
    expect((await code(browser, secret)).redirect).toBe('/login');
    expect((await browser.visit('/dashboard', () => currentUser())).result).toBeNull();

    // Starting over, in time, signs in.
    await signIn(user, browser);
    expect((await code(browser, secret)).redirect).toBe('/dashboard');
    expect((await browser.visit('/dashboard', () => currentUser())).result?.id).toBe(user.id);
});

test('recovery codes are not made for an account without two-factor', async () => {
    const user = await someone();
    const browser = await signIn(user);
    await givePassword(browser);

    await browser.visit('/settings/security', () => regenerateRecoveryCodes(undefined as never));
    expect((await findUser(user.id))?.two_factor_recovery_codes).toBeNull();

    // With it on, they are replaced.
    await withTwoFactor(user.id);
    await browser.visit('/settings/security', () => regenerateRecoveryCodes(undefined as never));

    expect(await recoveryCodesOf((await findUser(user.id))!)).toHaveLength(8);
});
